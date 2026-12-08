//! Cognitive soul memory: psychology, relationship, diary, reflection and snapshots.

use crate::modules::inference::ChatRequest;
use crate::state::AppState;
use tauri::State;

/// The desktop pet's bond with a character (JSON of `petBond.ts`), `None` before the first meeting.
#[tauri::command]
pub fn get_pet_bond(state: State<'_, AppState>, char_id: String) -> Result<Option<String>, String> {
    state
        .memory_db
        .get_pet_bond(&char_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_pet_bond(
    state: State<'_, AppState>,
    char_id: String,
    bond: String,
) -> Result<(), String> {
    if bond.len() > 64 * 1024 || serde_json::from_str::<serde_json::Value>(&bond).is_err() {
        return Err(crate::err!("backend.memory.petBondInvalid"));
    }
    state
        .memory_db
        .save_pet_bond(&char_id, &bond)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_cognitive_overview(
    state: State<'_, AppState>,
    char_id: String,
    user_name: String,
) -> Result<crate::modules::memory::CognitiveOverview, String> {
    state
        .memory_db
        .get_cognitive_overview(&char_id, &user_name)
        .map_err(|e| e.to_string())
}

/// Memories for the next reply: a stable core and the ones that fit `query` (recent messages).
#[tauri::command]
pub fn get_prompt_memories(
    state: State<'_, AppState>,
    char_id: String,
    user_name: String,
    query: String,
) -> Result<crate::modules::memory::PromptMemories, String> {
    // Out-of-character directions to the AI say nothing about what to remember.
    let mut memories = state
        .memory_db
        .select_prompt_memories(
            &char_id,
            &crate::modules::ooc::strip(&query),
            crate::modules::memory::PROMPT_MEMORY_BUDGET,
        )
        .map_err(|e| e.to_string())?;
    memories.intentions = state
        .memory_db
        .prompt_intentions(&char_id, &user_name, chrono::Local::now())
        .map_err(|e| e.to_string())?;
    Ok(memories)
}

#[tauri::command]
pub fn get_intentions(
    state: State<'_, AppState>,
    char_id: String,
    user_name: String,
    include_resolved: bool,
) -> Result<Vec<crate::modules::memory::IntentionEntry>, String> {
    state
        .memory_db
        .get_intentions(&char_id, &user_name, include_resolved)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_intention(
    state: State<'_, AppState>,
    char_id: String,
    user_name: String,
    draft: crate::modules::memory::IntentionDraft,
) -> Result<Option<i64>, String> {
    state
        .memory_db
        .add_intention(&char_id, &user_name, &draft)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_intention(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
    draft: crate::modules::memory::IntentionDraft,
) -> Result<(), String> {
    state
        .memory_db
        .update_intention(&char_id, id, &draft)
        .map_err(|e| e.to_string())
}

/// `fulfilled` or `abandoned`: the intention becomes an episodic memory.
#[tauri::command]
pub fn set_intention_status(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
    status: String,
) -> Result<bool, String> {
    state
        .memory_db
        .set_intention_status(&char_id, id, &status)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_intention(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
) -> Result<(), String> {
    state
        .memory_db
        .delete_intention(&char_id, id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn search_episodic_memories(
    state: State<'_, AppState>,
    char_id: String,
    query: String,
) -> Result<Vec<crate::modules::memory::EpisodicMemory>, String> {
    state
        .memory_db
        .search_episodic_memories(&char_id, &query, 50)
        .map_err(|e| e.to_string())
}

/// One diary entry of a character (a search hit beyond the latest entries).
#[tauri::command]
pub fn get_diary_entry(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
) -> Result<Option<crate::modules::memory::DiaryEntry>, String> {
    state
        .memory_db
        .get_diary_entry(&char_id, id)
        .map_err(|e| e.to_string())
}

/// Hits of each kind the search across chats, diaries, memories and stories returns at most.
const GLOBAL_SEARCH_PER_KIND: usize = 20;

/// Search across all chats, diary entries, memories and saved stories (command palette).
#[tauri::command]
pub async fn global_search(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<crate::modules::memory::SearchHit>, String> {
    let db = state.memory_db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut hits = db
            .global_search(&query, GLOBAL_SEARCH_PER_KIND)
            .map_err(|e| e.to_string())?;
        hits.extend(crate::modules::stage::search_scene_logs(
            &query,
            GLOBAL_SEARCH_PER_KIND,
        ));
        Ok(hits)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn get_superseded_memories(
    state: State<'_, AppState>,
    char_id: String,
) -> Result<Vec<crate::modules::memory::EpisodicMemory>, String> {
    state
        .memory_db
        .get_superseded_memories(&char_id, 200)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn restore_superseded_memory(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
) -> Result<(), String> {
    state
        .memory_db
        .restore_superseded_memory(&char_id, id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_psychology(
    state: State<'_, AppState>,
    char_id: String,
    psychology: crate::modules::memory::PsychologyState,
) -> Result<(), String> {
    state
        .memory_db
        .update_psychology(&char_id, &psychology)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_relationship(
    state: State<'_, AppState>,
    char_id: String,
    relationship: crate::modules::memory::RelationshipState,
) -> Result<(), String> {
    state
        .memory_db
        .update_relationship(&char_id, &relationship)
        .map_err(|e| e.to_string())
}

#[tauri::command]
/// A memory the user adds; `chat_id`/`message_ids` name the message it was taken from
/// ("Remember this message"), so a later change to that message flags it for review.
pub fn add_episodic_memory(
    state: State<'_, AppState>,
    char_id: String,
    category: String,
    content: String,
    significance: u32,
    chat_id: Option<String>,
    message_ids: Option<Vec<String>>,
) -> Result<i64, String> {
    let message_ids = message_ids.unwrap_or_default();
    let source = crate::modules::memory::MemorySource {
        chat_id: chat_id.as_deref(),
        message_ids: &message_ids,
        ..crate::modules::memory::MemorySource::manual()
    };
    state
        .memory_db
        .add_episodic_memory_from(&char_id, &category, &content, significance, &source)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_episodic_memory(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
    category: String,
    content: String,
    significance: u32,
) -> Result<(), String> {
    state
        .memory_db
        .update_episodic_memory(&char_id, id, &category, &content, significance)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn forget_episodic_memory(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
) -> Result<(), String> {
    state
        .memory_db
        .forget_episodic_memory(&char_id, id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_episodic_memory_pinned(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
    pinned: bool,
) -> Result<(), String> {
    state
        .memory_db
        .set_episodic_memory_pinned(&char_id, id, pinned)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn confirm_episodic_memory(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
) -> Result<(), String> {
    state
        .memory_db
        .confirm_episodic_memory(&char_id, id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_memory_history(
    state: State<'_, AppState>,
    char_id: String,
    id: i64,
) -> Result<Vec<crate::modules::memory::MemoryChange>, String> {
    state
        .memory_db
        .get_memory_history(&char_id, id)
        .map_err(|e| e.to_string())
}

/// How many memories were learned from this message (hint after changing it).
#[tauri::command]
pub fn count_memories_from_message(
    state: State<'_, AppState>,
    chat_id: String,
    message_id: String,
) -> Result<usize, String> {
    state
        .memory_db
        .count_memories_from_message(&chat_id, &message_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_diary_entry(
    state: State<'_, AppState>,
    char_id: String,
    title: String,
    entry_text: String,
    mood: String,
) -> Result<i64, String> {
    state
        .memory_db
        .add_diary_entry(&char_id, &title, &entry_text, &mood)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn apply_emotional_decay(
    state: State<'_, AppState>,
    char_id: String,
) -> Result<Option<String>, String> {
    state
        .memory_db
        .apply_emotional_decay(&char_id)
        .map_err(|e| e.to_string())
}

/// Asks the model which memories could be merged; writes nothing.
#[tauri::command]
pub async fn propose_memory_cleanup(
    state: State<'_, AppState>,
    req: crate::modules::memory_pipeline::MemoryCleanupRequest,
) -> Result<crate::modules::memory::CleanupProposal, String> {
    crate::modules::memory_pipeline::propose_memory_cleanup(&state, req).await
}

/// Writes the confirmed groups after a snapshot (every merge can be taken back).
#[tauri::command]
pub fn apply_memory_cleanup(
    state: State<'_, AppState>,
    char_id: String,
    user_name: String,
    groups: Vec<crate::modules::memory::CleanupGroup>,
) -> Result<usize, String> {
    state
        .memory_db
        .backup_memory_state(&char_id, Some(&user_name), None)?;
    state
        .memory_db
        .apply_memory_cleanup(&char_id, &groups)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn trigger_memory_pipeline(
    state: State<'_, AppState>,
    req: crate::modules::memory_pipeline::SoulMemoryPipelineRequest,
) -> Result<crate::modules::memory_pipeline::SoulMemoryPipelineResult, String> {
    crate::modules::memory_pipeline::execute_soul_memory_pipeline(&state, req).await
}

#[tauri::command]
pub fn get_character_memory_markdown(
    state: State<'_, AppState>,
    char_id: String,
) -> Result<String, String> {
    state
        .memory_db
        .render_character_markdown(&char_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_character_memory_markdown(
    state: State<'_, AppState>,
    char_id: String,
    markdown: String,
) -> Result<(), String> {
    state
        .memory_db
        .parse_and_sync_character_markdown(&char_id, &markdown)
}

#[tauri::command]
pub fn get_user_memory_markdown(
    state: State<'_, AppState>,
    char_id: String,
    user_name: String,
) -> Result<String, String> {
    state
        .memory_db
        .render_user_markdown(&char_id, &user_name)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_user_memory_markdown(
    state: State<'_, AppState>,
    char_id: String,
    user_name: String,
    markdown: String,
) -> Result<(), String> {
    state
        .memory_db
        .parse_and_sync_user_markdown(&char_id, &user_name, &markdown)
}

#[tauri::command]
pub async fn generate_manual_diary_entry(
    state: State<'_, AppState>,
    req: crate::modules::memory_pipeline::SoulMemoryPipelineRequest,
) -> Result<crate::modules::memory::DiaryEntry, String> {
    let char_id = &req.character_id;
    let user_name = &req.user_name;
    let psych = state
        .memory_db
        .get_or_create_psychology(char_id)
        .map_err(|e| e.to_string())?;

    let messages = if let Some(cid) = &req.chat_id {
        state.memory_db.get_chat_messages(cid).unwrap_or_default()
    } else {
        let sessions = state
            .memory_db
            .list_chat_sessions(crate::modules::memory::base_character_id(char_id))
            .unwrap_or_default();
        if let Some(first) = sessions.first() {
            state
                .memory_db
                .get_chat_messages(&first.id)
                .unwrap_or_default()
        } else {
            Vec::new()
        }
    };
    // A whisper to someone else in a group chat is not part of this character's day.
    let reader = crate::modules::memory::base_character_id(char_id);
    let messages: Vec<_> = messages
        .into_iter()
        .filter(|m| m.visible_to(reader))
        .collect();

    let recent = if messages.len() > 8 {
        &messages[messages.len() - 8..]
    } else {
        &messages[..]
    };

    let mut dialog_formatted = String::new();
    for msg in recent {
        dialog_formatted.push_str(&format!("{}: {}\n", msg.role, msg.content));
    }

    let diary_sys = crate::modules::memory_pipeline::DIARY_SYSTEM_PROMPT
        .replace(
            "{character}",
            crate::modules::memory::base_character_id(char_id),
        )
        .replace("{user_name}", user_name)
        .replace(
            "{language}",
            &crate::modules::content_lang::ContentLang::reply_language_name(),
        );

    let diary_user = format!(
        "Latest conversation with {}:\n{}\n\nYour current emotion: {} (intensity: {}/5)",
        user_name, dialog_formatted, psych.primary_emotion, psych.intensity
    );

    let diary_req = ChatRequest {
        endpoint_url: req.endpoint_url.clone(),
        api_key: req.api_key.clone(),
        model: req.model.clone(),
        messages: vec![
            crate::modules::inference::ChatMessage {
                role: "system".to_string(),
                content: diary_sys,
                attachments: Vec::new(),
            },
            crate::modules::inference::ChatMessage {
                role: "user".to_string(),
                content: diary_user,
                attachments: Vec::new(),
            },
        ],
        sampling: Some(crate::modules::inference::SamplingParams {
            temperature: Some(0.6),
            max_tokens: Some(400),
            ..Default::default()
        }),
        reasoning_mode: Some(false),
        provider: req.provider.clone(),
    };

    let diary_raw = state.inference_client.generate_direct(diary_req).await?;
    let diary_text = diary_raw.trim();
    if diary_text.is_empty() {
        return Err(crate::err!("backend.memory.emptyDiary"));
    }

    let id = state
        .memory_db
        .add_diary_entry(
            char_id,
            "Innere Reflexion",
            diary_text,
            &psych.primary_emotion,
        )
        .map_err(|e| e.to_string())?;

    Ok(crate::modules::memory::DiaryEntry {
        id,
        title: "Innere Reflexion".to_string(),
        entry_text: diary_text.to_string(),
        mood: psych.primary_emotion.clone(),
        created_at: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
        kind: String::new(),
        period: String::new(),
    })
}

#[tauri::command]
pub fn backup_memory_state(
    state: State<'_, AppState>,
    char_id: String,
    user_name: Option<String>,
) -> Result<crate::modules::memory::MemoryBackupInfo, String> {
    state
        .memory_db
        .backup_memory_state(&char_id, user_name.as_deref(), None)
}

#[tauri::command(async)]
pub fn list_memory_backups(
    state: State<'_, AppState>,
    char_id: String,
) -> Result<Vec<crate::modules::memory::MemoryBackupInfo>, String> {
    state.memory_db.list_memory_backups(&char_id, None)
}

#[tauri::command]
pub fn restore_memory_backup(
    state: State<'_, AppState>,
    backup_file_path: String,
    char_id: String,
) -> Result<(), String> {
    let path = std::path::Path::new(&backup_file_path);
    let resolved = if path.is_absolute() {
        path.to_path_buf()
    } else if path.components().count() == 1 && path.file_name().is_some() {
        crate::modules::memory::MemoryDb::backup_dir_for_character(&char_id).join(path)
    } else {
        return Err(crate::err!(
            "backend.memory.backupMissing",
            path = backup_file_path
        ));
    };
    state.memory_db.restore_memory_backup(&resolved)
}

/// Evening reflection or monthly review in the diary, once per period (journaling mode).
#[tauri::command]
pub async fn write_journal_entry(
    state: State<'_, AppState>,
    req: crate::modules::journal::JournalRequest,
) -> Result<crate::modules::journal::JournalOutcome, String> {
    crate::modules::journal::write_journal_entry(&state.memory_db, &state.inference_client, req)
        .await
}

/// The memory as a graph of beliefs and the experiences that shaped them (memory drawer).
#[tauri::command(async)]
pub fn get_memory_atlas(
    state: State<'_, AppState>,
    char_id: String,
    user_name: String,
    include_superseded: bool,
) -> Result<crate::modules::memory::MemoryAtlas, String> {
    state
        .memory_db
        .get_memory_atlas(&char_id, &user_name, include_superseded)
        .map_err(|e| e.to_string())
}

/// Random older memories of a character, for a dream told on the next start.
#[tauri::command]
pub fn get_dream_memories(
    state: State<'_, AppState>,
    char_id: String,
    limit: usize,
) -> Result<Vec<crate::modules::memory::EpisodicMemory>, String> {
    state
        .memory_db
        .dream_memories(&char_id, limit.min(5))
        .map_err(|e| e.to_string())
}
