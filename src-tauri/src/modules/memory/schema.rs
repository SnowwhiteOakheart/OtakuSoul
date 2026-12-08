//! Versioned schema migrations (`PRAGMA user_version`).

use super::*;

/// Schema migrations in order: after step `i` the database has `PRAGMA user_version = i + 1`.
/// Append new steps for schema changes; never edit a step that has shipped.
pub(super) const MIGRATIONS: &[fn(&Connection) -> rusqlite::Result<()>] = &[
    migrate_v1_baseline,
    migrate_v2_chat_summary_attachments,
    migrate_v3_chat_bookmarks,
    migrate_v4_memory_sources,
    migrate_v5_chat_style,
    migrate_v6_group_chats,
    migrate_v7_memory_fts,
    migrate_v8_memory_versions,
    migrate_v9_memory_intentions,
    migrate_v10_journal,
    migrate_v11_memory_branches,
    migrate_v12_pet_bond,
    migrate_v13_group_whispers,
    migrate_v14_chat_search,
];

/// Brings the database to the latest schema, one transaction per step. A database written by a
/// newer OtakuSoul is left untouched.
pub(super) fn migrate(conn: &mut Connection) -> rusqlite::Result<()> {
    let current: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    let current = usize::try_from(current).unwrap_or(0);
    if current > MIGRATIONS.len() {
        warn!(
            "Datenbank-Schema v{} ist neuer als diese Version (v{}); keine Migration.",
            current,
            MIGRATIONS.len()
        );
        return Ok(());
    }
    for (index, step) in MIGRATIONS.iter().enumerate().skip(current) {
        let tx = conn.transaction()?;
        step(&tx)?;
        tx.pragma_update(None, "user_version", (index + 1) as i64)?;
        tx.commit()?;
        info!("Datenbank-Schema auf v{} migriert.", index + 1);
    }
    Ok(())
}

/// v1: the schema as it was when versioning was introduced. Databases from before that have
/// no version yet and may lack columns that were added over time, so those are added if missing.
pub(super) fn migrate_v1_baseline(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS soul_psychology (
            character_id TEXT PRIMARY KEY,
            primary_emotion TEXT NOT NULL DEFAULT 'Calm',
            intensity INTEGER NOT NULL DEFAULT 3,
            psychological_tension TEXT NOT NULL DEFAULT 'Keine.',
            emotional_decay_counter INTEGER NOT NULL DEFAULT 0,
            active_agenda TEXT NOT NULL DEFAULT 'Beobachten und Antworten.',
            immediate_focus TEXT NOT NULL DEFAULT 'Das aktuelle Gespräch.',
            core_identity TEXT NOT NULL DEFAULT '[]',
            cognitive_dissonance TEXT NOT NULL DEFAULT 'Keine.',
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS soul_relationship (
            character_id TEXT NOT NULL,
            user_name TEXT NOT NULL,
            role_in_story TEXT NOT NULL DEFAULT 'User',
            known_attributes TEXT NOT NULL DEFAULT 'Keine.',
            trust_level TEXT NOT NULL DEFAULT 'Neutral',
            dynamic_description TEXT NOT NULL DEFAULT 'Keine.',
            unspoken_tension TEXT NOT NULL DEFAULT 'Keine.',
            preferences_habits TEXT NOT NULL DEFAULT '[]',
            shared_milestones TEXT NOT NULL DEFAULT '[]',
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (character_id, user_name)
        );

        CREATE TABLE IF NOT EXISTS soul_episodic_memory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            character_id TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'fact',
            content TEXT NOT NULL,
            significance INTEGER NOT NULL DEFAULT 3,
            created_at INTEGER NOT NULL,
            last_accessed_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_mem_char ON soul_episodic_memory(character_id);

        CREATE TABLE IF NOT EXISTS soul_diary (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            character_id TEXT NOT NULL,
            title TEXT NOT NULL,
            entry_text TEXT NOT NULL,
            mood TEXT NOT NULL DEFAULT 'Neutral',
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_diary_char ON soul_diary(character_id);

        CREATE TABLE IF NOT EXISTS soul_healing_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            character_id TEXT NOT NULL,
            action TEXT NOT NULL,
            details TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS chat_sessions (
            id TEXT PRIMARY KEY,
            character_id TEXT NOT NULL,
            title TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            author_note TEXT NOT NULL DEFAULT '',
            author_note_depth INTEGER NOT NULL DEFAULT 2
        );
        CREATE INDEX IF NOT EXISTS idx_chat_char ON chat_sessions(character_id);

        CREATE TABLE IF NOT EXISTS chat_messages (
            id TEXT PRIMARY KEY,
            chat_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            thought TEXT,
            order_index INTEGER NOT NULL,
            swipe_index INTEGER NOT NULL DEFAULT 0,
            swipes_json TEXT NOT NULL DEFAULT '[]',
            created_at INTEGER NOT NULL,
            FOREIGN KEY(chat_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_msg_chat ON chat_messages(chat_id, order_index);
        "#,
    )?;

    for (table, column, definition) in [
        (
            "soul_psychology",
            "core_identity",
            "TEXT NOT NULL DEFAULT '[]'",
        ),
        (
            "soul_psychology",
            "cognitive_dissonance",
            "TEXT NOT NULL DEFAULT 'Keine.'",
        ),
        (
            "soul_relationship",
            "role_in_story",
            "TEXT NOT NULL DEFAULT 'User'",
        ),
        (
            "soul_relationship",
            "known_attributes",
            "TEXT NOT NULL DEFAULT 'Keine.'",
        ),
        (
            "soul_relationship",
            "dynamic_description",
            "TEXT NOT NULL DEFAULT 'Keine.'",
        ),
    ] {
        add_column_if_missing(conn, table, column, definition)?;
    }
    Ok(())
}

/// v2: chat summaries and message attachments. These columns were briefly added to v1, so
/// databases created in that window already have them; hence the existence check.
pub(super) fn migrate_v2_chat_summary_attachments(conn: &Connection) -> rusqlite::Result<()> {
    for (table, column, definition) in [
        ("chat_sessions", "summary", "TEXT NOT NULL DEFAULT ''"),
        (
            "chat_sessions",
            "summary_until",
            "INTEGER NOT NULL DEFAULT -1",
        ),
        (
            "chat_messages",
            "attachments_json",
            "TEXT NOT NULL DEFAULT '[]'",
        ),
    ] {
        add_column_if_missing(conn, table, column, definition)?;
    }
    Ok(())
}

/// v3: bookmarks on chat messages (important scenes in long stories).
pub(super) fn migrate_v3_chat_bookmarks(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS chat_bookmarks (
            message_id TEXT PRIMARY KEY,
            chat_id TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_chat_bookmarks_chat ON chat_bookmarks(chat_id);",
    )
}

const MEMORY_SOURCE_COLUMNS: [(&str, &str); 5] = [
    ("source_chat_id", "TEXT"),
    ("source_message_ids", "TEXT NOT NULL DEFAULT '[]'"),
    // '' = from before v4 (unknown), 'auto', 'manual', 'edited'
    ("origin", "TEXT NOT NULL DEFAULT ''"),
    ("pinned", "INTEGER NOT NULL DEFAULT 0"),
    ("needs_review", "INTEGER NOT NULL DEFAULT 0"),
];

/// v4: where an episodic memory comes from (chat and messages, auto/manual/edited), pinned
/// memories, a review flag when a source message changed, and a change history.
pub(super) fn migrate_v4_memory_sources(conn: &Connection) -> rusqlite::Result<()> {
    // Created by v1; only partial test databases lack it.
    let has_memories: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'soul_episodic_memory')",
        [],
        |row| row.get(0),
    )?;
    let columns: &[(&str, &str)] = if has_memories {
        &MEMORY_SOURCE_COLUMNS
    } else {
        &[]
    };
    for &(column, definition) in columns {
        add_column_if_missing(conn, "soul_episodic_memory", column, definition)?;
    }
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS soul_memory_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            memory_id INTEGER NOT NULL,
            character_id TEXT NOT NULL,
            action TEXT NOT NULL,
            content_before TEXT NOT NULL DEFAULT '',
            content_after TEXT NOT NULL DEFAULT '',
            at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_memory_history ON soul_memory_history(memory_id);",
    )
}

/// v5: look and sound per chat (background, text size, bubbles, ambient) as JSON.
pub(super) fn migrate_v5_chat_style(conn: &Connection) -> rusqlite::Result<()> {
    let has_sessions: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'chat_sessions')",
        [],
        |row| row.get(0),
    )?;
    if has_sessions {
        add_column_if_missing(
            conn,
            "chat_sessions",
            "style_json",
            "TEXT NOT NULL DEFAULT ''",
        )?;
    }
    Ok(())
}

/// v6: group chats – invited characters per chat and the speaker of each reply.
pub(super) fn migrate_v6_group_chats(conn: &Connection) -> rusqlite::Result<()> {
    let has_table = |name: &str| -> rusqlite::Result<bool> {
        conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
            [name],
            |row| row.get(0),
        )
    };
    if has_table("chat_sessions")? {
        add_column_if_missing(
            conn,
            "chat_sessions",
            "members_json",
            "TEXT NOT NULL DEFAULT '[]'",
        )?;
    }
    if has_table("chat_messages")? {
        add_column_if_missing(
            conn,
            "chat_messages",
            "speaker_id",
            "TEXT NOT NULL DEFAULT ''",
        )?;
    }
    Ok(())
}

/// v7: full-text index over episodic memories, so the prompt can recall the ones that fit the
/// conversation. Trigrams also find parts of words (German compounds, Russian word forms).
/// Triggers keep the index in sync; an external-content index only accepts the `'delete'` form.
pub(super) fn migrate_v7_memory_fts(conn: &Connection) -> rusqlite::Result<()> {
    // Created by v1; only partial test databases lack it.
    let has_memories: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'soul_episodic_memory')",
        [],
        |row| row.get(0),
    )?;
    if !has_memories {
        return Ok(());
    }
    conn.execute_batch(
        "CREATE VIRTUAL TABLE IF NOT EXISTS soul_episodic_memory_fts USING fts5(
            content,
            content='soul_episodic_memory',
            content_rowid='id',
            tokenize='trigram remove_diacritics 1'
        );
        CREATE TRIGGER IF NOT EXISTS soul_mem_fts_ai AFTER INSERT ON soul_episodic_memory BEGIN
            INSERT INTO soul_episodic_memory_fts(rowid, content) VALUES (new.id, new.content);
        END;
        CREATE TRIGGER IF NOT EXISTS soul_mem_fts_ad AFTER DELETE ON soul_episodic_memory BEGIN
            INSERT INTO soul_episodic_memory_fts(soul_episodic_memory_fts, rowid, content)
            VALUES ('delete', old.id, old.content);
        END;
        CREATE TRIGGER IF NOT EXISTS soul_mem_fts_au AFTER UPDATE OF content ON soul_episodic_memory BEGIN
            INSERT INTO soul_episodic_memory_fts(soul_episodic_memory_fts, rowid, content)
            VALUES ('delete', old.id, old.content);
            INSERT INTO soul_episodic_memory_fts(rowid, content) VALUES (new.id, new.content);
        END;
        INSERT INTO soul_episodic_memory_fts(soul_episodic_memory_fts) VALUES ('rebuild');",
    )
}

/// v8: versioned memories. A newer version supersedes an older one (`superseded_at` set =
/// outdated, kept for the history but never in a prompt). Topic files of the archivist get a
/// key from their `[Topic: name]` header; of several active versions of one topic only the
/// newest stays active.
pub(super) fn migrate_v8_memory_versions(conn: &Connection) -> rusqlite::Result<()> {
    let has_memories: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'soul_episodic_memory')",
        [],
        |row| row.get(0),
    )?;
    if !has_memories {
        return Ok(());
    }
    for (column, definition) in [
        ("topic_key", "TEXT"),
        ("superseded_by", "INTEGER"),
        ("superseded_at", "INTEGER"),
        ("supersede_reason", "TEXT NOT NULL DEFAULT ''"),
    ] {
        add_column_if_missing(conn, "soul_episodic_memory", column, definition)?;
    }
    conn.execute_batch(
        "CREATE INDEX IF NOT EXISTS idx_mem_topic ON soul_episodic_memory(character_id, topic_key);",
    )?;

    let topics: Vec<(i64, String, String)> = {
        let mut stmt = conn.prepare(
            "SELECT id, character_id, content FROM soul_episodic_memory
             WHERE category = 'topic' AND topic_key IS NULL ORDER BY id ASC",
        )?;
        stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
            .collect::<Result<_, _>>()?
    };
    // Newest active version per character and topic; older ones are superseded by it.
    let mut newest: std::collections::HashMap<(String, String), i64> =
        std::collections::HashMap::new();
    for (id, char_id, content) in topics {
        let Some(key) = super::soul::topic_key_of_content(&content) else {
            continue;
        };
        conn.execute(
            "UPDATE soul_episodic_memory SET topic_key = ?1 WHERE id = ?2",
            params![key, id],
        )?;
        newest.insert((char_id, key), id);
    }
    let now = current_timestamp();
    for ((char_id, key), newest_id) in newest {
        let older: Vec<(i64, String)> = {
            let mut stmt = conn.prepare(
                "SELECT id, content FROM soul_episodic_memory
                 WHERE character_id = ?1 AND topic_key = ?2 AND id != ?3 AND superseded_at IS NULL
                   AND pinned = 0 AND origin NOT IN ('manual', 'edited')",
            )?;
            stmt.query_map(params![char_id, key, newest_id], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })?
            .collect::<Result<_, _>>()?
        };
        for (id, content) in older {
            conn.execute(
                "UPDATE soul_episodic_memory SET superseded_by = ?1, superseded_at = ?2 WHERE id = ?3",
                params![newest_id, now, id],
            )?;
            conn.execute(
                "INSERT INTO soul_memory_history (memory_id, character_id, action, content_before, content_after, at)
                 SELECT ?1, ?2, 'superseded', ?3, '', ?4
                 WHERE EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'soul_memory_history')",
                params![id, char_id, content, now],
            )?;
        }
    }
    Ok(())
}

/// v9: intentions and promises with a time basis (`real` clock or `story` time), a status and,
/// for `real` ones, a due date. A resolved one becomes an episodic memory (`memory_id`).
pub(super) fn migrate_v9_memory_intentions(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS soul_intentions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            character_id TEXT NOT NULL,
            user_name TEXT NOT NULL,
            title TEXT NOT NULL,
            details TEXT NOT NULL DEFAULT '',
            initiator TEXT NOT NULL DEFAULT 'both',
            time_basis TEXT NOT NULL DEFAULT 'story',
            status TEXT NOT NULL DEFAULT 'pending',
            due_at INTEGER,
            due_has_time INTEGER NOT NULL DEFAULT 0,
            origin TEXT NOT NULL DEFAULT 'auto',
            source_chat_id TEXT,
            created_at INTEGER NOT NULL,
            resolved_at INTEGER,
            memory_id INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_intentions_char_status
            ON soul_intentions(character_id, user_name, status);",
    )
}

/// v10: journal entries in the diary. `kind` is `evening` or `monthly` ('' = an ordinary entry),
/// `period` the day (`2026-11-05`) or month (`2026-10`) it looks back on; one per kind and period.
pub(super) fn migrate_v10_journal(conn: &Connection) -> rusqlite::Result<()> {
    // Very old partial databases may lack the diary; the baseline is not run again for them.
    let has_diary: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'soul_diary')",
        [],
        |row| row.get(0),
    )?;
    if !has_diary {
        return Ok(());
    }
    add_column_if_missing(conn, "soul_diary", "kind", "TEXT NOT NULL DEFAULT ''")?;
    add_column_if_missing(conn, "soul_diary", "period", "TEXT NOT NULL DEFAULT ''")?;
    conn.execute_batch(
        "CREATE INDEX IF NOT EXISTS idx_diary_journal ON soul_diary(character_id, kind, period);",
    )
}

/// v11: a chat branched off with its own memory names its branch (`''` = the shared memory).
pub(super) fn migrate_v11_memory_branches(conn: &Connection) -> rusqlite::Result<()> {
    add_column_if_missing(
        conn,
        "chat_sessions",
        "memory_branch",
        "TEXT NOT NULL DEFAULT ''",
    )
}

/// v12: the desktop pet's bond with a character (points, meals, last play; JSON from the
/// frontend's `petBond.ts`), so backups and device sync carry it.
pub(super) fn migrate_v12_pet_bond(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS pet_bond (
            character_id TEXT PRIMARY KEY,
            state TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );",
    )
}

/// v13: private whispers in group chats (`whisper_to`: the character a message is meant for,
/// NULL = everyone) and notes on how the characters of a chat stand to each other.
pub(super) fn migrate_v13_group_whispers(conn: &Connection) -> rusqlite::Result<()> {
    let has_table = |name: &str| -> rusqlite::Result<bool> {
        conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
            [name],
            |row| row.get(0),
        )
    };
    if has_table("chat_messages")? {
        add_column_if_missing(conn, "chat_messages", "whisper_to", "TEXT")?;
    }
    if has_table("chat_sessions")? {
        add_column_if_missing(
            conn,
            "chat_sessions",
            "relations_json",
            "TEXT NOT NULL DEFAULT '[]'",
        )?;
    }
    Ok(())
}

/// v14: a full-text index over chat messages for the search across all chats (command palette).
/// `chat_messages` has no integer key, so the index follows its implicit `rowid`; a copy made
/// with `VACUUM INTO` may renumber those, which is why a restored database rebuilds the index
/// ([`rebuild_chat_search`]).
pub(super) fn migrate_v14_chat_search(conn: &Connection) -> rusqlite::Result<()> {
    let has_messages: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'chat_messages')",
        [],
        |row| row.get(0),
    )?;
    if !has_messages {
        return Ok(());
    }
    conn.execute_batch(
        "CREATE VIRTUAL TABLE IF NOT EXISTS chat_messages_fts USING fts5(
            content,
            content='chat_messages',
            content_rowid='rowid',
            tokenize='trigram remove_diacritics 1'
        );
        CREATE TRIGGER IF NOT EXISTS chat_msg_fts_ai AFTER INSERT ON chat_messages BEGIN
            INSERT INTO chat_messages_fts(rowid, content) VALUES (new.rowid, new.content);
        END;
        CREATE TRIGGER IF NOT EXISTS chat_msg_fts_ad AFTER DELETE ON chat_messages BEGIN
            INSERT INTO chat_messages_fts(chat_messages_fts, rowid, content)
            VALUES ('delete', old.rowid, old.content);
        END;
        CREATE TRIGGER IF NOT EXISTS chat_msg_fts_au AFTER UPDATE OF content ON chat_messages BEGIN
            INSERT INTO chat_messages_fts(chat_messages_fts, rowid, content)
            VALUES ('delete', old.rowid, old.content);
            INSERT INTO chat_messages_fts(rowid, content) VALUES (new.rowid, new.content);
        END;
        INSERT INTO chat_messages_fts(chat_messages_fts) VALUES ('rebuild');",
    )
}

/// Rebuilds the chat search index (after a database was swapped in from a backup).
pub(super) fn rebuild_chat_search(conn: &Connection) -> rusqlite::Result<()> {
    let has_index: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE name = 'chat_messages_fts')",
        [],
        |row| row.get(0),
    )?;
    if has_index {
        conn.execute(
            "INSERT INTO chat_messages_fts(chat_messages_fts) VALUES ('rebuild')",
            [],
        )?;
    }
    Ok(())
}

fn add_column_if_missing(
    conn: &Connection,
    table: &str,
    column: &str,
    definition: &str,
) -> rusqlite::Result<()> {
    if !has_column(conn, table, column)? {
        conn.execute(
            &format!("ALTER TABLE {table} ADD COLUMN {column} {definition}"),
            [],
        )?;
    }
    Ok(())
}

pub(super) fn has_column(conn: &Connection, table: &str, column: &str) -> rusqlite::Result<bool> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let mut names = stmt.query_map([], |row| row.get::<_, String>(1))?;
    names.try_fold(false, |found, name| Ok(found || name? == column))
}
