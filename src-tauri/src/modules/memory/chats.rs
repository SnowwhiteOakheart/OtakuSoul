//! Chat sessions, messages, swipes and JSONL import/export.

use super::*;
use rusqlite::OptionalExtension;

/// A message row copied by `branch_chat`: id, role, content, thought, order, swipe index,
/// swipes, created, attachments.
type BranchRow = (
    String,
    String,
    String,
    Option<String>,
    i64,
    i64,
    String,
    u64,
    String,
    String,
    Option<String>,
);

/// Invited characters a group chat can have besides its own (5 speakers in all).
pub const MAX_CHAT_GUESTS: usize = 4;

/// A message the running summary already covers changed (edit, swipe, delete): the summary
/// still tells the old version, so it is dropped and rebuilt from the start the next time
/// messages leave the context window. Later messages don't touch it.
fn discard_stale_summary(
    conn: &rusqlite::Connection,
    chat_id: &str,
    order_index: i64,
) -> Result<(), rusqlite::Error> {
    conn.execute(
        "UPDATE chat_sessions SET summary = '', summary_until = -1 WHERE id = ?1 AND summary_until >= ?2",
        params![chat_id, order_index],
    )?;
    Ok(())
}

impl MemoryDb {
    // --- Chat Sessions & Messages (Phase 9) ---

    pub fn create_chat_session(
        &self,
        character_id: &str,
        title: &str,
    ) -> Result<ChatSession, rusqlite::Error> {
        self.create_chat_session_with_greeting(character_id, title, &[])
    }

    /// A new chat together with the character's first message, in one transaction: a failure
    /// leaves neither an empty session nor a lone greeting behind. Each greeting (main, then the
    /// card's alternatives) becomes a swipe of that message; the first one is shown.
    pub fn create_chat_session_with_greeting(
        &self,
        character_id: &str,
        title: &str,
        greetings: &[&str],
    ) -> Result<ChatSession, rusqlite::Error> {
        let conn = self.conn.lock();
        let tx = conn.unchecked_transaction()?;
        let now = current_timestamp();
        let id = format!("chat_{}_{:08x}", now, rand::random::<u32>());
        let effective_title = if title.trim().is_empty() {
            "Neuer Chat".to_string()
        } else {
            title.trim().to_string()
        };

        tx.execute(
            "INSERT INTO chat_sessions (id, character_id, title, created_at, updated_at, author_note, author_note_depth)
             VALUES (?1, ?2, ?3, ?4, ?4, '', 2)",
            params![id, character_id, effective_title, now],
        )?;
        let variants: Vec<SwipeVariant> = greetings
            .iter()
            .map(|text| text.trim())
            .filter(|text| !text.is_empty())
            .map(|text| SwipeVariant {
                content: text.to_string(),
                thought: None,
            })
            .collect();
        let greeting = variants.first().map(|variant| variant.content.clone());
        if let Some(text) = &greeting {
            let swipes = serde_json::to_string(&variants).unwrap_or_else(|_| "[]".into());
            tx.execute(
                "INSERT INTO chat_messages (id, chat_id, role, content, thought, order_index, swipe_index, swipes_json, created_at, attachments_json)
                 VALUES (?1, ?2, 'assistant', ?3, NULL, 0, 0, ?4, ?5, '[]')",
                params![format!("msg_{}_{:08x}", now, rand::random::<u32>()), id, text, swipes, now],
            )?;
        }
        tx.commit()?;

        Ok(ChatSession {
            id,
            character_id: character_id.to_string(),
            title: effective_title,
            created_at: now,
            updated_at: now,
            author_note: String::new(),
            author_note_depth: 2,
            message_count: usize::from(greeting.is_some()),
            summary: String::new(),
            summary_until: -1,
            style: None,
            members: Vec::new(),
            memory_branch: String::new(),
            relations: Vec::new(),
        })
    }

    /// Stores the notes on how the characters of a chat stand to each other: one per pair,
    /// trimmed, empty notes and self-pairs dropped, at most 300 characters each.
    pub fn set_chat_relations(
        &self,
        chat_id: &str,
        relations: &[ChatRelation],
    ) -> Result<Vec<ChatRelation>, rusqlite::Error> {
        let mut clean: Vec<ChatRelation> = Vec::new();
        for r in relations {
            let (a, b) = (r.a.trim(), r.b.trim());
            let note: String = r.note.trim().chars().take(300).collect();
            if a.is_empty() || b.is_empty() || a == b || note.is_empty() {
                continue;
            }
            let same = |c: &ChatRelation| (c.a == a && c.b == b) || (c.a == b && c.b == a);
            clean.retain(|c| !same(c));
            clean.push(ChatRelation {
                a: a.to_string(),
                b: b.to_string(),
                note,
            });
        }
        self.conn.lock().execute(
            "UPDATE chat_sessions SET relations_json = ?1 WHERE id = ?2",
            params![
                serde_json::to_string(&clean).unwrap_or_else(|_| "[]".into()),
                chat_id
            ],
        )?;
        Ok(clean)
    }

    /// Stores the look and sound of a chat; `None` restores the defaults.
    /// Sets the guests of a group chat: known IDs only once, never the chat's own character,
    /// at most [`MAX_CHAT_GUESTS`]. Returns the stored list.
    pub fn set_chat_members(
        &self,
        chat_id: &str,
        members: &[String],
    ) -> Result<Vec<String>, rusqlite::Error> {
        let conn = self.conn.lock();
        let host: String = conn.query_row(
            "SELECT character_id FROM chat_sessions WHERE id = ?1",
            params![chat_id],
            |row| row.get(0),
        )?;
        let mut clean: Vec<String> = Vec::new();
        for id in members.iter().map(|m| m.trim()) {
            if !id.is_empty() && id != host && !clean.iter().any(|c| c == id) {
                clean.push(id.to_string());
            }
        }
        clean.truncate(MAX_CHAT_GUESTS);
        conn.execute(
            "UPDATE chat_sessions SET members_json = ?1 WHERE id = ?2",
            params![
                serde_json::to_string(&clean).unwrap_or_else(|_| "[]".into()),
                chat_id
            ],
        )?;
        Ok(clean)
    }

    pub fn update_chat_style(
        &self,
        chat_id: &str,
        style: Option<&ChatStyle>,
    ) -> Result<(), rusqlite::Error> {
        let json = match style {
            Some(style) if *style != ChatStyle::default() => {
                serde_json::to_string(style).unwrap_or_default()
            }
            _ => String::new(),
        };
        let conn = self.conn.lock();
        let changed = conn.execute(
            "UPDATE chat_sessions SET style_json = ?1 WHERE id = ?2",
            params![json, chat_id],
        )?;
        if changed == 0 {
            return Err(rusqlite::Error::QueryReturnedNoRows);
        }
        Ok(())
    }

    /// Every stored attachment reference (`chat/file`) and every chat id, for cleaning up
    /// attachment files no message uses anymore.
    pub fn attachment_references(
        &self,
    ) -> Result<
        (
            std::collections::HashSet<String>,
            std::collections::HashSet<String>,
        ),
        rusqlite::Error,
    > {
        let conn = self.conn.lock();
        let chats = conn
            .prepare("SELECT id FROM chat_sessions")?
            .query_map([], |row| row.get::<_, String>(0))?
            .collect::<Result<_, _>>()?;
        let mut files = std::collections::HashSet::new();
        let mut stmt = conn.prepare(
            "SELECT attachments_json FROM chat_messages WHERE attachments_json NOT IN ('', '[]')",
        )?;
        for json in stmt.query_map([], |row| row.get::<_, String>(0))? {
            let stored: Vec<crate::modules::attachments::Attachment> =
                serde_json::from_str(&json?).unwrap_or_default();
            files.extend(stored.into_iter().map(|attachment| attachment.file));
        }
        Ok((files, chats))
    }

    pub fn list_chat_sessions(
        &self,
        character_id: &str,
    ) -> Result<Vec<ChatSession>, rusqlite::Error> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT s.id, s.character_id, s.title, s.created_at, s.updated_at, s.author_note, s.author_note_depth,
                    (SELECT COUNT(*) FROM chat_messages m WHERE m.chat_id = s.id) AS msg_count,
                    s.summary, s.summary_until, s.style_json, s.members_json, s.memory_branch, s.relations_json
             FROM chat_sessions s
             WHERE s.character_id = ?1
             ORDER BY s.updated_at DESC",
        )?;

        let rows = stmt.query_map(params![character_id], |row| {
            let count: i64 = row.get(7)?;
            Ok(ChatSession {
                id: row.get(0)?,
                character_id: row.get(1)?,
                title: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                author_note: row.get(5)?,
                author_note_depth: row.get(6)?,
                message_count: count as usize,
                summary: row.get(8)?,
                summary_until: row.get(9)?,
                style: parse_style(&row.get::<_, String>(10)?),
                members: serde_json::from_str(&row.get::<_, String>(11)?).unwrap_or_default(),
                memory_branch: row.get(12)?,
                relations: serde_json::from_str(&row.get::<_, String>(13)?).unwrap_or_default(),
            })
        })?;

        let mut sessions = Vec::new();
        for r in rows {
            sessions.push(r?);
        }
        Ok(sessions)
    }

    pub fn get_chat_session(&self, chat_id: &str) -> Result<Option<ChatSession>, rusqlite::Error> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT s.id, s.character_id, s.title, s.created_at, s.updated_at, s.author_note, s.author_note_depth,
                    (SELECT COUNT(*) FROM chat_messages m WHERE m.chat_id = s.id) AS msg_count,
                    s.summary, s.summary_until, s.style_json, s.members_json, s.memory_branch, s.relations_json
             FROM chat_sessions s
             WHERE s.id = ?1",
        )?;

        let mut rows = stmt.query(params![chat_id])?;
        if let Some(row) = rows.next()? {
            let count: i64 = row.get(7)?;
            Ok(Some(ChatSession {
                id: row.get(0)?,
                character_id: row.get(1)?,
                title: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                author_note: row.get(5)?,
                author_note_depth: row.get(6)?,
                message_count: count as usize,
                summary: row.get(8)?,
                summary_until: row.get(9)?,
                style: parse_style(&row.get::<_, String>(10)?),
                members: serde_json::from_str(&row.get::<_, String>(11)?).unwrap_or_default(),
                memory_branch: row.get(12)?,
                relations: serde_json::from_str(&row.get::<_, String>(13)?).unwrap_or_default(),
            }))
        } else {
            Ok(None)
        }
    }

    pub fn delete_chat_session(&self, chat_id: &str) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock();
        // The last chat of a memory branch takes the branch's memory with it.
        let branch: Option<(String, String)> = conn
            .query_row(
                "SELECT character_id, memory_branch FROM chat_sessions WHERE id = ?1",
                params![chat_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?;
        if let Some((character_id, branch)) = branch.filter(|(_, b)| !b.is_empty()) {
            let others: i64 = conn.query_row(
                "SELECT COUNT(*) FROM chat_sessions WHERE character_id = ?1 AND memory_branch = ?2 AND id != ?3",
                params![character_id, branch, chat_id],
                |row| row.get(0),
            )?;
            if others == 0 {
                Self::delete_memory_scope_on(
                    &conn,
                    &super::branches::memory_id(&character_id, &branch),
                )?;
            }
        }
        conn.execute(
            "DELETE FROM chat_messages WHERE chat_id = ?1",
            params![chat_id],
        )?;
        conn.execute(
            "DELETE FROM chat_bookmarks WHERE chat_id = ?1",
            params![chat_id],
        )?;
        conn.execute("DELETE FROM chat_sessions WHERE id = ?1", params![chat_id])?;
        crate::modules::attachments::remove_chat(chat_id);
        Ok(())
    }

    pub fn rename_chat_session(
        &self,
        chat_id: &str,
        new_title: &str,
    ) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock();
        let now = current_timestamp();
        conn.execute(
            "UPDATE chat_sessions SET title = ?1, updated_at = ?2 WHERE id = ?3",
            params![new_title, now, chat_id],
        )?;
        Ok(())
    }

    pub fn update_chat_author_note(
        &self,
        chat_id: &str,
        author_note: &str,
        author_note_depth: u32,
    ) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock();
        let now = current_timestamp();
        conn.execute(
            "UPDATE chat_sessions SET author_note = ?1, author_note_depth = ?2, updated_at = ?3 WHERE id = ?4",
            params![author_note, author_note_depth, now, chat_id],
        )?;
        Ok(())
    }

    pub fn update_chat_summary(
        &self,
        chat_id: &str,
        summary: &str,
        summary_until: i64,
    ) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock();
        conn.execute(
            "UPDATE chat_sessions SET summary = ?1, summary_until = ?2 WHERE id = ?3",
            params![summary, summary_until, chat_id],
        )?;
        Ok(())
    }

    /// Continues a chat as a new one: copies the history up to and including `message_id`
    /// (variants, attachments, bookmarks) and the author's note; the running summary only
    /// when it covers nothing after that point. The new chat stays with the memory of its
    /// source (shared or its branch); with `own_memory` it gets a branch of its own that starts
    /// as that memory at the branch point (`branches.rs`).
    pub fn branch_chat(
        &self,
        chat_id: &str,
        message_id: &str,
        title: &str,
        own_memory: bool,
    ) -> Result<ChatSession, rusqlite::Error> {
        let new_id = {
            let conn = self.conn.lock();
            let tx = conn.unchecked_transaction()?;
            type Source = (String, String, i64, String, i64, String);
            let (character_id, author_note, depth, summary, summary_until, source_branch): Source = tx.query_row(
                "SELECT character_id, author_note, author_note_depth, summary, summary_until, memory_branch FROM chat_sessions WHERE id = ?1",
                params![chat_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?)),
            )?;
            let mut copied: std::collections::HashMap<String, String> =
                std::collections::HashMap::new();
            let mut cut_at: u64 = 0;
            let up_to: i64 = tx.query_row(
                "SELECT order_index FROM chat_messages WHERE id = ?1 AND chat_id = ?2",
                params![message_id, chat_id],
                |row| row.get(0),
            )?;
            let now = current_timestamp();
            let new_id = format!("chat_{}_{:08x}", now, rand::random::<u32>());
            let (summary, summary_until) = if summary_until <= up_to {
                (summary, summary_until)
            } else {
                (String::new(), -1)
            };
            tx.execute(
                "INSERT INTO chat_sessions (id, character_id, title, created_at, updated_at, author_note, author_note_depth, summary, summary_until)
                 VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?7, ?8)",
                params![new_id, character_id, title.trim(), now, author_note, depth, summary, summary_until],
            )?;
            // The continued story keeps the look and sound and the guests of its chat.
            tx.execute(
                "UPDATE chat_sessions SET (style_json, members_json, relations_json) = (SELECT style_json, members_json, relations_json FROM chat_sessions WHERE id = ?1) WHERE id = ?2",
                params![chat_id, new_id],
            )?;

            let bookmarked: std::collections::HashSet<String> = {
                let mut stmt =
                    tx.prepare("SELECT message_id FROM chat_bookmarks WHERE chat_id = ?1")?;
                stmt.query_map(params![chat_id], |row| row.get(0))?
                    .collect::<Result<_, _>>()?
            };
            let rows: Vec<BranchRow> = {
                let mut stmt = tx.prepare(
                    "SELECT id, role, content, thought, order_index, swipe_index, swipes_json, created_at, attachments_json, speaker_id, whisper_to
                     FROM chat_messages WHERE chat_id = ?1 AND order_index <= ?2 ORDER BY order_index ASC",
                )?;
                stmt.query_map(params![chat_id, up_to], |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                        row.get(6)?,
                        row.get(7)?,
                        row.get(8)?,
                        row.get(9)?,
                        row.get(10)?,
                    ))
                })?
                .collect::<Result<_, _>>()?
            };
            for (
                index,
                (
                    old_id,
                    role,
                    content,
                    thought,
                    order_index,
                    swipe_index,
                    swipes_json,
                    created_at,
                    attachments_json,
                    speaker_id,
                    whisper_to,
                ),
            ) in rows.into_iter().enumerate()
            {
                let id = format!("msg_{}_{:08x}_{index}", now, rand::random::<u32>());
                copied.insert(old_id.clone(), id.clone());
                cut_at = cut_at.max(created_at);
                let attachments: Vec<crate::modules::attachments::Attachment> =
                    serde_json::from_str(&attachments_json).unwrap_or_default();
                let attachments: Vec<_> = attachments
                    .iter()
                    .map(|a| crate::modules::attachments::copy_to_chat(a, &new_id))
                    .collect();
                tx.execute(
                    "INSERT INTO chat_messages (id, chat_id, role, content, thought, order_index, swipe_index, swipes_json, created_at, attachments_json, speaker_id, whisper_to)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                    params![
                        id,
                        new_id,
                        role,
                        content,
                        thought,
                        order_index,
                        swipe_index,
                        swipes_json,
                        created_at,
                        serde_json::to_string(&attachments).unwrap_or_else(|_| "[]".into()),
                        speaker_id,
                        whisper_to
                    ],
                )?;
                if bookmarked.contains(&old_id) {
                    tx.execute(
                        "INSERT INTO chat_bookmarks (message_id, chat_id, created_at) VALUES (?1, ?2, ?3)",
                        params![id, new_id, now],
                    )?;
                }
            }
            let branch = if own_memory {
                let branch = format!("{:08x}", rand::random::<u32>());
                let cut = super::branches::BranchCut {
                    at: cut_at,
                    source_chat: chat_id,
                    new_chat: &new_id,
                    messages: &copied,
                };
                Self::copy_memory_scope_on(
                    &tx,
                    &super::branches::memory_id(&character_id, &source_branch),
                    &super::branches::memory_id(&character_id, &branch),
                    &cut,
                )?;
                branch
            } else {
                source_branch
            };
            tx.execute(
                "UPDATE chat_sessions SET memory_branch = ?1 WHERE id = ?2",
                params![branch, new_id],
            )?;
            tx.commit()?;
            new_id
        };
        self.get_chat_session(&new_id)?
            .ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    /// Bookmarked messages of a chat, in story order. Bookmarks of deleted messages are skipped.
    pub fn list_chat_bookmarks(&self, chat_id: &str) -> Result<Vec<String>, rusqlite::Error> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT b.message_id FROM chat_bookmarks b
             JOIN chat_messages m ON m.id = b.message_id
             WHERE b.chat_id = ?1
             ORDER BY m.order_index ASC",
        )?;
        let ids = stmt
            .query_map(params![chat_id], |row| row.get(0))?
            .collect::<Result<Vec<String>, _>>()?;
        Ok(ids)
    }

    pub fn set_chat_bookmark(
        &self,
        chat_id: &str,
        message_id: &str,
        bookmarked: bool,
    ) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock();
        if bookmarked {
            conn.execute(
                "INSERT OR IGNORE INTO chat_bookmarks (message_id, chat_id, created_at) VALUES (?1, ?2, ?3)",
                params![message_id, chat_id, current_timestamp()],
            )?;
        } else {
            conn.execute(
                "DELETE FROM chat_bookmarks WHERE message_id = ?1",
                params![message_id],
            )?;
        }
        Ok(())
    }

    pub fn get_chat_messages(
        &self,
        chat_id: &str,
    ) -> Result<Vec<StoredChatMessage>, rusqlite::Error> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT id, chat_id, role, content, thought, order_index, swipe_index, swipes_json, created_at,
                    attachments_json, speaker_id, whisper_to
             FROM chat_messages
             WHERE chat_id = ?1
             ORDER BY order_index ASC",
        )?;

        let rows = stmt.query_map(params![chat_id], |row| {
            let content: String = row.get(3)?;
            let thought: Option<String> = row.get(4)?;
            let swipe_idx: i64 = row.get(6)?;
            let swipes_json: String = row.get(7)?;

            let swipes: Vec<SwipeVariant> =
                serde_json::from_str(&swipes_json).unwrap_or_else(|_| {
                    vec![SwipeVariant {
                        content: content.clone(),
                        thought: thought.clone(),
                    }]
                });

            Ok(StoredChatMessage {
                id: row.get(0)?,
                chat_id: row.get(1)?,
                role: row.get(2)?,
                content,
                thought,
                order_index: row.get(5)?,
                swipe_index: swipe_idx as usize,
                swipes,
                created_at: row.get(8)?,
                attachments: parse_attachments(&row.get::<_, String>(9)?),
                speaker_id: row.get(10)?,
                whisper_to: row.get(11)?,
            })
        })?;

        let mut messages = Vec::new();
        for r in rows {
            messages.push(r?);
        }
        Ok(messages)
    }

    pub fn add_chat_message(
        &self,
        chat_id: &str,
        role: &str,
        content: &str,
        thought: Option<&str>,
        attachments: &[crate::modules::attachments::Attachment],
    ) -> Result<StoredChatMessage, rusqlite::Error> {
        self.add_chat_message_by(chat_id, role, content, thought, attachments, "", None)
    }

    /// A new message; `speaker_id` names the character of a reply in a group chat ('' = the
    /// chat's own character), `whisper_to` the only character meant to read it (by ID).
    #[allow(clippy::too_many_arguments)]
    pub fn add_chat_message_by(
        &self,
        chat_id: &str,
        role: &str,
        content: &str,
        thought: Option<&str>,
        attachments: &[crate::modules::attachments::Attachment],
        speaker_id: &str,
        whisper_to: Option<&str>,
    ) -> Result<StoredChatMessage, rusqlite::Error> {
        let whisper_to = whisper_to.map(str::trim).filter(|t| !t.is_empty());
        let conn = self.conn.lock();
        let now = current_timestamp();
        let id = format!("msg_{}_{:08x}", now, rand::random::<u32>());
        let attachments_json = serde_json::to_string(attachments).unwrap_or_else(|_| "[]".into());

        let mut stmt = conn.prepare(
            "SELECT COALESCE(MAX(order_index) + 1, 0) FROM chat_messages WHERE chat_id = ?1",
        )?;
        let next_order: i32 = stmt.query_row(params![chat_id], |row| row.get(0))?;

        let swipes = vec![SwipeVariant {
            content: content.to_string(),
            thought: thought.map(|s| s.to_string()),
        }];
        let swipes_json = serde_json::to_string(&swipes).unwrap_or_else(|_| "[]".to_string());

        conn.execute(
            "INSERT INTO chat_messages (id, chat_id, role, content, thought, order_index, swipe_index, swipes_json, created_at, attachments_json, speaker_id, whisper_to)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?8, ?9, ?10, ?11)",
            params![id, chat_id, role, content, thought, next_order, swipes_json, now, attachments_json, speaker_id, whisper_to],
        )?;

        conn.execute(
            "UPDATE chat_sessions SET updated_at = ?1 WHERE id = ?2",
            params![now, chat_id],
        )?;

        Ok(StoredChatMessage {
            id,
            chat_id: chat_id.to_string(),
            role: role.to_string(),
            content: content.to_string(),
            thought: thought.map(|s| s.to_string()),
            order_index: next_order,
            swipe_index: 0,
            swipes,
            created_at: now,
            attachments: attachments.to_vec(),
            speaker_id: speaker_id.to_string(),
            whisper_to: whisper_to.map(str::to_string),
        })
    }

    pub fn update_chat_message(
        &self,
        msg_id: &str,
        content: &str,
        thought: Option<&str>,
    ) -> Result<StoredChatMessage, rusqlite::Error> {
        let conn = self.conn.lock();
        let now = current_timestamp();

        let mut stmt = conn.prepare(
            "SELECT chat_id, role, order_index, swipe_index, swipes_json, created_at FROM chat_messages WHERE id = ?1",
        )?;
        let (chat_id, role, order_index, swipe_idx, swipes_json, created_at): (
            String,
            String,
            i32,
            i64,
            String,
            u64,
        ) = stmt.query_row(params![msg_id], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
            ))
        })?;

        let mut swipes: Vec<SwipeVariant> = serde_json::from_str(&swipes_json).unwrap_or_default();
        let cur_index = swipe_idx as usize;
        let new_variant = SwipeVariant {
            content: content.to_string(),
            thought: thought.map(|s| s.to_string()),
        };

        if cur_index < swipes.len() {
            swipes[cur_index] = new_variant;
        } else {
            swipes.push(new_variant);
        }

        let new_swipes_json = serde_json::to_string(&swipes).unwrap_or_else(|_| "[]".to_string());

        conn.execute(
            "UPDATE chat_messages SET content = ?1, thought = ?2, swipes_json = ?3 WHERE id = ?4",
            params![content, thought, new_swipes_json, msg_id],
        )?;
        discard_stale_summary(&conn, &chat_id, i64::from(order_index))?;
        super::soul::flag_memories_from_messages(&conn, &chat_id, &[msg_id.to_string()])?;

        conn.execute(
            "UPDATE chat_sessions SET updated_at = ?1 WHERE id = ?2",
            params![now, chat_id],
        )?;

        Ok(StoredChatMessage {
            id: msg_id.to_string(),
            chat_id,
            role,
            content: content.to_string(),
            thought: thought.map(|s| s.to_string()),
            order_index,
            swipe_index: cur_index,
            swipes,
            created_at,
            attachments: stored_attachments(&conn, msg_id),
            speaker_id: stored_speaker(&conn, msg_id),
            whisper_to: stored_whisper(&conn, msg_id),
        })
    }

    pub fn add_message_swipe(
        &self,
        msg_id: &str,
        content: &str,
        thought: Option<&str>,
    ) -> Result<StoredChatMessage, rusqlite::Error> {
        let conn = self.conn.lock();
        let now = current_timestamp();

        let mut stmt = conn.prepare(
            "SELECT chat_id, role, order_index, swipes_json, created_at FROM chat_messages WHERE id = ?1",
        )?;
        let (chat_id, role, order_index, swipes_json, created_at): (
            String,
            String,
            i32,
            String,
            u64,
        ) = stmt.query_row(params![msg_id], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        })?;

        let mut swipes: Vec<SwipeVariant> = serde_json::from_str(&swipes_json).unwrap_or_default();
        swipes.push(SwipeVariant {
            content: content.to_string(),
            thought: thought.map(|s| s.to_string()),
        });
        let new_swipe_idx = swipes.len() - 1;
        let new_swipes_json = serde_json::to_string(&swipes).unwrap_or_else(|_| "[]".to_string());

        conn.execute(
            "UPDATE chat_messages SET content = ?1, thought = ?2, swipe_index = ?3, swipes_json = ?4 WHERE id = ?5",
            params![content, thought, new_swipe_idx as i64, new_swipes_json, msg_id],
        )?;
        discard_stale_summary(&conn, &chat_id, i64::from(order_index))?;
        super::soul::flag_memories_from_messages(&conn, &chat_id, &[msg_id.to_string()])?;

        conn.execute(
            "UPDATE chat_sessions SET updated_at = ?1 WHERE id = ?2",
            params![now, chat_id],
        )?;

        Ok(StoredChatMessage {
            id: msg_id.to_string(),
            chat_id,
            role,
            content: content.to_string(),
            thought: thought.map(|s| s.to_string()),
            order_index,
            swipe_index: new_swipe_idx,
            swipes,
            created_at,
            attachments: stored_attachments(&conn, msg_id),
            speaker_id: stored_speaker(&conn, msg_id),
            whisper_to: stored_whisper(&conn, msg_id),
        })
    }

    pub fn switch_message_swipe(
        &self,
        msg_id: &str,
        new_swipe_index: usize,
    ) -> Result<StoredChatMessage, rusqlite::Error> {
        let conn = self.conn.lock();
        let mut stmt = conn.prepare(
            "SELECT chat_id, role, order_index, swipes_json, created_at FROM chat_messages WHERE id = ?1",
        )?;
        let (chat_id, role, order_index, swipes_json, created_at): (
            String,
            String,
            i32,
            String,
            u64,
        ) = stmt.query_row(params![msg_id], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        })?;

        let swipes: Vec<SwipeVariant> = serde_json::from_str(&swipes_json).unwrap_or_default();
        if new_swipe_index >= swipes.len() {
            return Err(rusqlite::Error::InvalidQuery);
        }

        let variant = &swipes[new_swipe_index];
        conn.execute(
            "UPDATE chat_messages SET content = ?1, thought = ?2, swipe_index = ?3 WHERE id = ?4",
            params![
                variant.content,
                variant.thought,
                new_swipe_index as i64,
                msg_id
            ],
        )?;
        discard_stale_summary(&conn, &chat_id, i64::from(order_index))?;
        super::soul::flag_memories_from_messages(&conn, &chat_id, &[msg_id.to_string()])?;

        Ok(StoredChatMessage {
            id: msg_id.to_string(),
            chat_id,
            role,
            content: variant.content.clone(),
            thought: variant.thought.clone(),
            order_index,
            swipe_index: new_swipe_index,
            swipes,
            created_at,
            attachments: stored_attachments(&conn, msg_id),
            speaker_id: stored_speaker(&conn, msg_id),
            whisper_to: stored_whisper(&conn, msg_id),
        })
    }

    pub fn delete_chat_message(&self, msg_id: &str) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock();
        let position: Option<(String, i64)> = conn
            .query_row(
                "SELECT chat_id, order_index FROM chat_messages WHERE id = ?1",
                params![msg_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?;
        conn.execute("DELETE FROM chat_messages WHERE id = ?1", params![msg_id])?;
        if let Some((chat_id, order_index)) = position {
            discard_stale_summary(&conn, &chat_id, order_index)?;
            super::soul::flag_memories_from_messages(&conn, &chat_id, &[msg_id.to_string()])?;
        }
        Ok(())
    }

    pub fn delete_messages_after(
        &self,
        chat_id: &str,
        order_index: i32,
    ) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock();
        let removed: Vec<String> = {
            let mut stmt = conn
                .prepare("SELECT id FROM chat_messages WHERE chat_id = ?1 AND order_index >= ?2")?;
            stmt.query_map(params![chat_id, order_index], |row| row.get(0))?
                .collect::<Result<_, _>>()?
        };
        conn.execute(
            "DELETE FROM chat_messages WHERE chat_id = ?1 AND order_index >= ?2",
            params![chat_id, order_index],
        )?;
        super::soul::flag_memories_from_messages(&conn, chat_id, &removed)?;
        discard_stale_summary(&conn, chat_id, i64::from(order_index))?;
        Ok(())
    }

    /// `speaker_names` maps the guests of a group chat (IDs) to their names; replies show the
    /// speaker's name, as SillyTavern stores group chats.
    pub fn export_chat_jsonl(
        &self,
        chat_id: &str,
        char_name: &str,
        user_name: &str,
        speaker_names: &std::collections::HashMap<String, String>,
    ) -> Result<String, rusqlite::Error> {
        let session = match self.get_chat_session(chat_id)? {
            Some(s) => s,
            None => return Err(rusqlite::Error::QueryReturnedNoRows),
        };
        let messages = self.get_chat_messages(chat_id)?;

        let mut lines = Vec::new();

        // 1. SillyTavern Header Line
        let header = serde_json::json!({
            "user_name": user_name,
            "character_name": char_name,
            "create_date": session.created_at * 1000,
            "chat_metadata": {
                "title": session.title,
                "author_note": session.author_note,
                "author_note_depth": session.author_note_depth,
                // SillyTavern's Author's Note extension reads these.
                "note_prompt": session.author_note,
                "note_depth": session.author_note_depth
            }
        });
        lines.push(header.to_string());

        // 2. Messages
        for msg in messages {
            let is_user = msg.role == "user";
            let is_system = msg.role == "system";
            let name = if is_user {
                user_name
            } else {
                speaker_names
                    .get(&msg.speaker_id)
                    .map_or(char_name, String::as_str)
            };

            let swipe_texts: Vec<String> = msg.swipes.iter().map(|s| s.content.clone()).collect();
            let swipe_variants: Vec<serde_json::Value> = msg
                .swipes
                .iter()
                .map(|s| {
                    serde_json::json!({
                        "content": s.content,
                        "thought": s.thought
                    })
                })
                .collect();

            // SillyTavern keeps each swipe's reasoning in `swipe_info[i].extra.reasoning`.
            let swipe_info: Vec<serde_json::Value> = msg
                .swipes
                .iter()
                .map(|s| {
                    serde_json::json!({
                        "send_date": msg.created_at * 1000,
                        "extra": { "reasoning": s.thought.clone().unwrap_or_default() }
                    })
                })
                .collect();

            let msg_obj = serde_json::json!({
                "name": name,
                "role": msg.role,
                "is_user": is_user,
                "is_system": is_system,
                "send_date": msg.created_at * 1000,
                "mes": msg.content,
                "extra": {
                    "thought": msg.thought,
                    "reasoning": msg.thought.clone().unwrap_or_default()
                },
                "swipes": swipe_texts,
                "swipe_info": swipe_info,
                "swipe_variants": swipe_variants,
                "swipe_id": msg.swipe_index,
                "speaker_id": msg.speaker_id,
                // A private whisper stays private after an import.
                "whisper_to": msg.whisper_to
            });
            lines.push(msg_obj.to_string());
        }

        Ok(lines.join("\n"))
    }

    /// `known_speakers` maps lower-case character names to IDs: replies by another known
    /// character than the chat's own (a SillyTavern group chat) keep their speaker, and those
    /// characters become guests of the imported chat.
    pub fn import_chat_jsonl(
        &self,
        character_id: &str,
        jsonl_content: &str,
        title_override: Option<&str>,
        known_speakers: &std::collections::HashMap<String, String>,
    ) -> Result<ChatSession, rusqlite::Error> {
        let raw_lines: Vec<&str> = jsonl_content
            .lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .collect();
        if raw_lines.is_empty() {
            return self
                .create_chat_session(character_id, title_override.unwrap_or("Importierter Chat"));
        }

        let mut initial_title = title_override.map(|s| s.to_string());
        let mut host_name = String::new();
        let mut author_note = String::new();
        let mut author_note_depth: u32 = 2;
        let mut start_idx = 0;

        // Try parsing first line as header
        if let Ok(first_val) = serde_json::from_str::<serde_json::Value>(raw_lines[0])
            && first_val.get("mes").is_none()
            && (first_val.get("character_name").is_some()
                || first_val.get("chat_metadata").is_some())
        {
            start_idx = 1;
            host_name = first_val
                .get("character_name")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_lowercase();
            if initial_title.is_none()
                && let Some(t) = first_val
                    .pointer("/chat_metadata/title")
                    .and_then(|v| v.as_str())
            {
                initial_title = Some(t.to_string());
            }
            // Own exports write `author_note`, SillyTavern `note_prompt`/`note_depth`.
            if let Some(an) = first_val
                .pointer("/chat_metadata/author_note")
                .or_else(|| first_val.pointer("/chat_metadata/note_prompt"))
                .and_then(|v| v.as_str())
            {
                author_note = an.to_string();
            }
            if let Some(d) = first_val
                .pointer("/chat_metadata/author_note_depth")
                .or_else(|| first_val.pointer("/chat_metadata/note_depth"))
                .and_then(|v| v.as_u64())
            {
                author_note_depth = d as u32;
            }
        }

        let title = initial_title.unwrap_or_else(|| "Importierter Chat".to_string());
        let mut parsed = Vec::new();
        for line in &raw_lines[start_idx..] {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(line) {
                let content = v
                    .get("mes")
                    .or_else(|| v.get("content"))
                    .and_then(|s| s.as_str())
                    .unwrap_or("")
                    .to_string();

                if content.is_empty() {
                    continue;
                }

                let role = if let Some(r) = v.get("role").and_then(|s| s.as_str()) {
                    r.to_string()
                } else if v.get("is_user").and_then(|b| b.as_bool()).unwrap_or(false) {
                    "user".to_string()
                } else if v
                    .get("is_system")
                    .and_then(|b| b.as_bool())
                    .unwrap_or(false)
                {
                    // In SillyTavern `is_system` hides a message from the AI: leave it out.
                    continue;
                } else {
                    "assistant".to_string()
                };

                let thought = v
                    .pointer("/extra/thought")
                    .or_else(|| v.pointer("/extra/reasoning"))
                    .or_else(|| v.get("thought"))
                    .and_then(|s| s.as_str())
                    .filter(|s| !s.trim().is_empty())
                    .map(|s| s.to_string());
                let created_at = v.get("send_date").and_then(send_date_secs);

                // Read swipes
                let mut parsed_swipes = Vec::new();
                if let Some(arr) = v.get("swipe_variants").and_then(|a| a.as_array()) {
                    for it in arr {
                        if let Some(c) = it.get("content").and_then(|s| s.as_str()) {
                            let th = it
                                .get("thought")
                                .and_then(|s| s.as_str())
                                .map(|s| s.to_string());
                            parsed_swipes.push(SwipeVariant {
                                content: c.to_string(),
                                thought: th,
                            });
                        }
                    }
                } else if let Some(arr) = v.get("swipes").and_then(|a| a.as_array()) {
                    // SillyTavern: texts in `swipes`, each one's reasoning in `swipe_info`.
                    let info = v.get("swipe_info").and_then(|a| a.as_array());
                    for (i, it) in arr.iter().enumerate() {
                        if let Some(c) = it.as_str() {
                            let th = info
                                .and_then(|info| info.get(i))
                                .and_then(|entry| entry.pointer("/extra/reasoning"))
                                .and_then(|s| s.as_str())
                                .filter(|s| !s.trim().is_empty())
                                .map(|s| s.to_string());
                            parsed_swipes.push(SwipeVariant {
                                content: c.to_string(),
                                thought: th,
                            });
                        }
                    }
                }

                let swipe_idx = v
                    .get("swipe_id")
                    .or_else(|| v.get("swipe_index"))
                    .and_then(|n| n.as_u64())
                    .unwrap_or(0) as usize;

                if parsed_swipes.is_empty() {
                    parsed_swipes.push(SwipeVariant { content, thought });
                }
                let swipe_idx = if swipe_idx < parsed_swipes.len() {
                    swipe_idx
                } else {
                    0
                };
                // Own exports name the speaker by ID, SillyTavern by name.
                let speaker_id = if role == "assistant" {
                    v.get("speaker_id")
                        .and_then(|s| s.as_str())
                        .map(str::to_string)
                        .filter(|id| !id.is_empty() && id != character_id)
                        .or_else(|| {
                            let name = v
                                .get("name")
                                .and_then(|s| s.as_str())?
                                .trim()
                                .to_lowercase();
                            (name != host_name)
                                .then(|| known_speakers.get(&name).cloned())
                                .flatten()
                                .filter(|id| id != character_id)
                        })
                        .unwrap_or_default()
                } else {
                    String::new()
                };
                let whisper_to = v
                    .get("whisper_to")
                    .and_then(|s| s.as_str())
                    .map(str::trim)
                    .filter(|t| !t.is_empty())
                    .map(str::to_string);
                parsed.push((
                    role,
                    parsed_swipes,
                    swipe_idx,
                    created_at,
                    speaker_id,
                    whisper_to,
                ));
            }
        }

        // Session, note and every message in one transaction: a failure leaves no half chat.
        let id = {
            let conn = self.conn.lock();
            let tx = conn.unchecked_transaction()?;
            let now = current_timestamp();
            let id = format!("chat_{}_{:08x}", now, rand::random::<u32>());
            let title = if title.trim().is_empty() {
                "Importierter Chat"
            } else {
                title.trim()
            };
            let mut members: Vec<&String> = Vec::new();
            for (_, _, _, _, speaker, _) in &parsed {
                if !speaker.is_empty() && !members.contains(&speaker) {
                    members.push(speaker);
                }
            }
            tx.execute(
                "INSERT INTO chat_sessions (id, character_id, title, created_at, updated_at, author_note, author_note_depth, members_json)
                 VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?7)",
                params![
                    id,
                    character_id,
                    title,
                    now,
                    author_note,
                    author_note_depth,
                    serde_json::to_string(&members).unwrap_or_else(|_| "[]".into())
                ],
            )?;
            for (order, (role, swipes, swipe_idx, created_at, speaker, whisper_to)) in
                parsed.iter().enumerate()
            {
                let active = &swipes[*swipe_idx];
                let swipes_json =
                    serde_json::to_string(swipes).unwrap_or_else(|_| "[]".to_string());
                tx.execute(
                    "INSERT INTO chat_messages (id, chat_id, role, content, thought, order_index, swipe_index, swipes_json, created_at, attachments_json, speaker_id, whisper_to)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, '[]', ?10, ?11)",
                    params![
                        format!("msg_{}_{:08x}", now, rand::random::<u32>()),
                        id,
                        role,
                        active.content,
                        active.thought,
                        order as i64,
                        *swipe_idx as i64,
                        swipes_json,
                        created_at.unwrap_or(now),
                        speaker,
                        whisper_to
                    ],
                )?;
            }
            tx.commit()?;
            id
        };
        self.get_chat_session(&id)?
            .ok_or(rusqlite::Error::QueryReturnedNoRows)
    }
}

/// When a message was sent, in seconds: milliseconds or seconds as a number (own exports, older
/// SillyTavern) or SillyTavern's text ("October 18, 2026 9:05am", ISO 8601), read as local time.
pub(crate) fn send_date_secs(value: &serde_json::Value) -> Option<u64> {
    use chrono::{Local, NaiveDateTime, TimeZone};
    if let Some(n) = value.as_f64() {
        let secs = if n > 1e11 { n / 1000.0 } else { n };
        return (secs > 0.0).then_some(secs as u64);
    }
    let text = value.as_str()?.trim();
    if let Ok(date) = chrono::DateTime::parse_from_rfc3339(text) {
        return u64::try_from(date.timestamp()).ok();
    }
    [
        "%B %d, %Y %I:%M%p",
        "%B %d, %Y %I:%M %p",
        "%Y-%m-%d@%Hh%Mm%Ss",
        "%Y-%m-%d %H:%M:%S",
    ]
    .iter()
    .find_map(|format| NaiveDateTime::parse_from_str(text, format).ok())
    .and_then(|naive| Local.from_local_datetime(&naive).earliest())
    .and_then(|date| u64::try_from(date.timestamp()).ok())
}

fn parse_attachments(json: &str) -> Vec<crate::modules::attachments::Attachment> {
    serde_json::from_str(json).unwrap_or_default()
}

fn stored_attachments(
    conn: &rusqlite::Connection,
    msg_id: &str,
) -> Vec<crate::modules::attachments::Attachment> {
    conn.query_row(
        "SELECT attachments_json FROM chat_messages WHERE id = ?1",
        params![msg_id],
        |row| row.get::<_, String>(0),
    )
    .map(|json| parse_attachments(&json))
    .unwrap_or_default()
}

fn stored_speaker(conn: &rusqlite::Connection, msg_id: &str) -> String {
    conn.query_row(
        "SELECT speaker_id FROM chat_messages WHERE id = ?1",
        params![msg_id],
        |row| row.get(0),
    )
    .unwrap_or_default()
}

fn stored_whisper(conn: &rusqlite::Connection, msg_id: &str) -> Option<String> {
    conn.query_row(
        "SELECT whisper_to FROM chat_messages WHERE id = ?1",
        params![msg_id],
        |row| row.get(0),
    )
    .unwrap_or_default()
}

/// The stored style of a chat; empty or unreadable means the defaults.
fn parse_style(json: &str) -> Option<ChatStyle> {
    if json.is_empty() {
        None
    } else {
        serde_json::from_str(json).ok()
    }
}
