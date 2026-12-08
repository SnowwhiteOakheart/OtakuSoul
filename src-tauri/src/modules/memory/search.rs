//! Search across everything a user has written with their characters (command palette, Ctrl+K):
//! chat messages through their full-text index (migration v14), diary entries and memories of
//! the main line (branches belong to their chat). Stage chronicles live in scene files and are
//! searched in `stage::scenes`; this module holds the shared matching and snippet rules.

use super::*;
use rusqlite::params_from_iter;
use ts_rs::TS;

/// Shortest search the palette sends (two letters, so short Japanese words still find hits).
pub const MIN_QUERY_CHARS: usize = 2;
/// Most words of one search that are used.
const MAX_TERMS: usize = 8;
/// Length of a snippet around the first hit, in characters.
const SNIPPET_CHARS: usize = 140;
/// Characters a snippet keeps in front of the hit.
const SNIPPET_LEAD: usize = 40;

/// One place a search found.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SearchHit {
    /// `chat`, `diary`, `memory` or `stage`.
    pub kind: String,
    /// The hit itself: message id, diary or memory id, or the scene's turn/chronicle entry id.
    pub id: String,
    /// The character (chat, diary, memory) or the scene (stage) it belongs to.
    pub owner_id: String,
    /// The chat a message is in; empty for the other kinds.
    pub chat_id: String,
    /// Chat title, diary entry title or scene title.
    pub title: String,
    /// Plain text around the first matching word.
    pub snippet: String,
    /// Unix seconds; for stage hits the time the scene was last saved.
    #[ts(type = "number")]
    pub created_at: u64,
}

/// The words of a search: lowercased, distinct, at most eight. Empty when the search is
/// shorter than [`MIN_QUERY_CHARS`].
pub fn search_terms(query: &str) -> Vec<String> {
    if query.trim().chars().count() < MIN_QUERY_CHARS {
        return Vec::new();
    }
    let mut terms: Vec<String> = Vec::new();
    for word in query.split_whitespace() {
        let word = word.to_lowercase();
        if !terms.contains(&word) {
            terms.push(word);
        }
        if terms.len() == MAX_TERMS {
            break;
        }
    }
    terms
}

/// Whether `text` holds every term (case ignored).
pub fn matches_terms(text: &str, terms: &[String]) -> bool {
    let lower = text.to_lowercase();
    !terms.is_empty() && terms.iter().all(|term| lower.contains(term.as_str()))
}

/// Lowercases one character the way `to_lowercase` would, keeping one char per char so
/// positions stay comparable.
fn lower_char(c: char) -> char {
    c.to_lowercase().next().unwrap_or(c)
}

/// A one-line excerpt of `text` around the earliest term, with "…" where it was cut.
pub fn search_snippet(text: &str, terms: &[String]) -> String {
    let chars: Vec<char> = text
        .chars()
        .map(|c| if c.is_whitespace() { ' ' } else { c })
        .collect();
    let lower: Vec<char> = chars.iter().map(|c| lower_char(*c)).collect();
    let hit = terms
        .iter()
        .filter_map(|term| {
            let needle: Vec<char> = term.chars().collect();
            if needle.is_empty() || needle.len() > lower.len() {
                return None;
            }
            (0..=lower.len() - needle.len()).find(|&i| lower[i..i + needle.len()] == needle[..])
        })
        .min()
        .unwrap_or(0);
    let start = hit.saturating_sub(SNIPPET_LEAD);
    let end = (start + SNIPPET_CHARS).min(chars.len());
    let mut out: String = chars[start..end].iter().collect();
    // Collapse the runs of spaces that line breaks leave.
    while out.contains("  ") {
        out = out.replace("  ", " ");
    }
    let out = out.trim().to_string();
    match (start > 0, end < chars.len()) {
        (true, true) => format!("…{out}…"),
        (true, false) => format!("…{out}"),
        (false, true) => format!("{out}…"),
        (false, false) => out,
    }
}

/// A word quoted for FTS5 (inner quotes doubled).
fn fts_phrase(term: &str) -> String {
    format!("\"{}\"", term.replace('"', "\"\""))
}

/// A `LIKE` pattern that finds `term` anywhere (with `ESCAPE '\'`).
fn like_pattern(term: &str) -> String {
    let escaped = term
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    format!("%{escaped}%")
}

impl MemoryDb {
    /// Chat messages, diary entries and memories that hold every word of `query`, newest first,
    /// at most `per_kind` of each kind.
    pub fn global_search(
        &self,
        query: &str,
        per_kind: usize,
    ) -> Result<Vec<SearchHit>, rusqlite::Error> {
        let terms = search_terms(query);
        if terms.is_empty() || per_kind == 0 {
            return Ok(Vec::new());
        }
        let conn = self.conn.lock();
        let mut hits = Self::search_chats_on(&conn, &terms, per_kind)?;
        hits.extend(Self::search_diary_on(&conn, &terms, per_kind)?);
        hits.extend(Self::search_memories_on(&conn, &terms, per_kind)?);
        Ok(hits)
    }

    fn search_chats_on(
        conn: &Connection,
        terms: &[String],
        limit: usize,
    ) -> Result<Vec<SearchHit>, rusqlite::Error> {
        // The trigram index needs words of three letters or more; shorter ones are checked
        // with LIKE (alone when no longer word is left).
        let (long, short): (Vec<&String>, Vec<&String>) =
            terms.iter().partition(|t| t.chars().count() >= 3);
        let mut args: Vec<String> = Vec::new();
        let mut sql = String::from(
            "SELECT m.id, m.chat_id, m.content, m.created_at, s.character_id, s.title FROM ",
        );
        if long.is_empty() {
            sql.push_str("chat_messages m JOIN chat_sessions s ON s.id = m.chat_id WHERE 1");
        } else {
            sql.push_str(
                "chat_messages_fts f JOIN chat_messages m ON m.rowid = f.rowid \
                 JOIN chat_sessions s ON s.id = m.chat_id WHERE chat_messages_fts MATCH ?",
            );
            args.push(
                long.iter()
                    .map(|t| fts_phrase(t))
                    .collect::<Vec<_>>()
                    .join(" "),
            );
        }
        for term in short {
            sql.push_str(" AND lower(m.content) LIKE ? ESCAPE '\\'");
            args.push(like_pattern(term));
        }
        sql.push_str(&format!(
            " ORDER BY m.created_at DESC, m.order_index DESC LIMIT {limit}"
        ));
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(args.iter()), |row| {
            let content: String = row.get(2)?;
            Ok(SearchHit {
                kind: "chat".into(),
                id: row.get(0)?,
                chat_id: row.get(1)?,
                snippet: search_snippet(&content, terms),
                created_at: row.get(3)?,
                owner_id: row.get(4)?,
                title: row.get(5)?,
            })
        })?;
        rows.collect()
    }

    fn search_diary_on(
        conn: &Connection,
        terms: &[String],
        limit: usize,
    ) -> Result<Vec<SearchHit>, rusqlite::Error> {
        // Few rows per character: filtered here, so case is ignored beyond ASCII as well.
        let mut stmt = conn.prepare(
            "SELECT id, character_id, title, entry_text, created_at FROM soul_diary
             WHERE instr(character_id, ?1) = 0 ORDER BY created_at DESC, id DESC",
        )?;
        let rows = stmt.query_map([BRANCH_MARK], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, u64>(4)?,
            ))
        })?;
        let mut hits = Vec::new();
        for row in rows {
            let (id, character_id, title, text, created_at) = row?;
            if !matches_terms(&format!("{title}\n{text}"), terms) {
                continue;
            }
            hits.push(SearchHit {
                kind: "diary".into(),
                id: id.to_string(),
                owner_id: character_id,
                chat_id: String::new(),
                snippet: search_snippet(&text, terms),
                title,
                created_at,
            });
            if hits.len() == limit {
                break;
            }
        }
        Ok(hits)
    }

    fn search_memories_on(
        conn: &Connection,
        terms: &[String],
        limit: usize,
    ) -> Result<Vec<SearchHit>, rusqlite::Error> {
        let mut stmt = conn.prepare(
            "SELECT id, character_id, content, created_at FROM soul_episodic_memory
             WHERE superseded_at IS NULL AND instr(character_id, ?1) = 0
             ORDER BY created_at DESC, id DESC",
        )?;
        let rows = stmt.query_map([BRANCH_MARK], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, u64>(3)?,
            ))
        })?;
        let mut hits = Vec::new();
        for row in rows {
            let (id, character_id, content, created_at) = row?;
            if !matches_terms(&content, terms) {
                continue;
            }
            hits.push(SearchHit {
                kind: "memory".into(),
                id: id.to_string(),
                owner_id: character_id,
                chat_id: String::new(),
                title: String::new(),
                snippet: search_snippet(&content, terms),
                created_at,
            });
            if hits.len() == limit {
                break;
            }
        }
        Ok(hits)
    }
}
