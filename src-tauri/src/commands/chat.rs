//! Chat inference, prompt assembly, sessions, messages and swipes.

use crate::modules::inference::{ChatRequest, DoneEvent};
use crate::state::AppState;
use tauri::State;

/// Puts the picture the user approved (`call_id`) with their latest message, for this one reply:
/// it is taken out of memory, never stored with the chat.
fn attach_look(
    engine: &crate::modules::companion::CompanionEngine,
    messages: &mut [crate::modules::inference::ChatMessage],
    call_id: &str,
) -> Result<(), String> {
    use base64::Engine;
    let gone = || crate::err!("backend.pet.noScreen");
    let message = messages
        .iter_mut()
        .rev()
        .find(|m| m.role == "user")
        .ok_or_else(gone)?;
    let url = engine.take_screen(call_id).ok_or_else(gone)?;
    let bytes = url
        .split_once(',')
        .and_then(|(_, b64)| base64::engine::general_purpose::STANDARD.decode(b64).ok())
        .ok_or_else(gone)?;
    let picture = crate::modules::attachments::inline_image("look", &bytes)?;
    message.attachments.push(picture);
    Ok(())
}

/// `look`: the approved picture (tool call id) the user shows with this message in a voice call.
#[tauri::command]
pub async fn send_chat_message(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    mut request: ChatRequest,
    context_tokens: Option<u32>,
    generation_id: String,
    tools: Option<bool>,
    look: Option<String>,
) -> Result<DoneEvent, String> {
    use crate::modules::context_window::server_base;
    use crate::modules::providers::{LlmProviderType, ProviderRegistry};

    let _generation = state
        .chat_generation
        .try_lock()
        .map_err(|_| crate::err!("backend.chat.generationBusy"))?;
    state.inference_client.reset_abort();
    let aborted = |generation_id: String| DoneEvent {
        generation_id,
        full_text: String::new(),
        full_thought: String::new(),
        context: None,
        aborted: true,
    };
    // Preparation stops at once on abort. Streaming is not wrapped here: it ends on abort by
    // itself and returns the text so far, which the chat keeps (and can continue).
    let prepared = state
        .inference_client
        .with_abort(async {
            // A local llama-server reports its own context size and counts exactly; cloud models use
            // `context_tokens` from the settings.
            let local =
                ProviderRegistry::detect_provider(&request.endpoint_url, request.provider.as_ref())
                    == LlmProviderType::LocalLlama;
            // A local model sees images only with a vision projector; cloud models are trusted to.
            let vision = !local
                || state
                    .llama_manager
                    .running_config()
                    .await
                    .and_then(|c| c.mmproj_path)
                    .is_some_and(|p| !p.trim().is_empty());
            if let Some(call_id) = look.as_deref() {
                // Asked before the picture is taken: a blind model does not use it up.
                if !vision {
                    return Err(crate::err!("backend.pet.noVision"));
                }
                attach_look(&state.companion_engine, &mut request.messages, call_id)?;
            }
            crate::modules::attachments::prepare(&mut request.messages, vision);
            let base = local.then(|| server_base(&request.endpoint_url));
            let max_reply = request.sampling.as_ref().and_then(|s| s.max_tokens);
            let (messages, usage) = state
                .token_counter
                .fit(
                    std::mem::take(&mut request.messages),
                    base.as_deref(),
                    context_tokens,
                    max_reply,
                )
                .await;
            request.messages = messages;
            *state.last_prompt.lock() = Some(crate::modules::prompt_log::PromptLog::of(
                &request,
                usage.clone(),
            ));
            Ok((request, usage))
        })
        .await
        .transpose()?;
    let Some((request, usage)) = prepared else {
        return Ok(aborted(generation_id));
    };
    if state.inference_client.is_aborted() {
        return Ok(aborted(generation_id));
    }
    let mut done = state
        .inference_client
        .stream_chat_with_tools(&app, request, &generation_id, tools.unwrap_or(false))
        .await?;
    done.context = usage;
    Ok(done)
}

/// What the chat model got last (after lorebooks, template and context trimming), for debugging.
#[tauri::command]
pub fn get_last_prompt(
    state: State<'_, AppState>,
) -> Option<crate::modules::prompt_log::PromptLog> {
    state.last_prompt.lock().clone()
}

#[tauri::command]
pub fn abort_chat_generation(state: State<'_, AppState>) -> Result<(), String> {
    state.inference_client.abort();
    Ok(())
}

#[tauri::command]
pub fn assemble_prompt(
    context: crate::modules::prompt_builder::PromptContext,
) -> crate::modules::prompt_builder::PromptAssembly {
    crate::modules::prompt_builder::assemble_with_parts(&context)
}

#[tauri::command]
pub fn list_prompt_templates() -> Vec<crate::modules::prompt_builder::BuiltinPromptTemplate> {
    crate::modules::prompt_builder::builtin_prompt_templates()
}

#[tauri::command]
pub fn create_chat_session(
    state: State<'_, AppState>,
    character_id: String,
    title: String,
    greetings: Vec<String>,
) -> Result<crate::modules::memory::ChatSession, String> {
    let greetings: Vec<&str> = greetings.iter().map(String::as_str).collect();
    state
        .memory_db
        .create_chat_session_with_greeting(&character_id, &title, &greetings)
        .map_err(|e| e.to_string())
}

/// Look and sound of one chat (`None` = defaults).
#[tauri::command]
pub fn update_chat_style(
    state: State<'_, AppState>,
    chat_id: String,
    style: Option<crate::modules::memory::ChatStyle>,
) -> Result<(), String> {
    state
        .memory_db
        .update_chat_style(&chat_id, style.as_ref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_chat_sessions(
    state: State<'_, AppState>,
    character_id: String,
) -> Result<Vec<crate::modules::memory::ChatSession>, String> {
    state
        .memory_db
        .list_chat_sessions(&character_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_chat_session(
    state: State<'_, AppState>,
    chat_id: String,
) -> Result<Option<crate::modules::memory::ChatSession>, String> {
    state
        .memory_db
        .get_chat_session(&chat_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_chat_session(state: State<'_, AppState>, chat_id: String) -> Result<(), String> {
    state
        .memory_db
        .delete_chat_session(&chat_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn rename_chat_session(
    state: State<'_, AppState>,
    chat_id: String,
    new_title: String,
) -> Result<(), String> {
    state
        .memory_db
        .rename_chat_session(&chat_id, &new_title)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_chat_author_note(
    state: State<'_, AppState>,
    chat_id: String,
    author_note: String,
    author_note_depth: u32,
) -> Result<(), String> {
    state
        .memory_db
        .update_chat_author_note(&chat_id, &author_note, author_note_depth)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn summarize_chat(
    state: State<'_, AppState>,
    request: crate::modules::chat_summary::ChatSummaryRequest,
) -> Result<crate::modules::memory::ChatSession, String> {
    crate::modules::chat_summary::summarize(&state.memory_db, &state.inference_client, request)
        .await
}

/// A few short ideas for the user's next message, from the end of the chat ("What could I say?").
#[tauri::command]
pub async fn suggest_chat_replies(
    state: State<'_, AppState>,
    request: crate::modules::reply_ideas::ReplyIdeasRequest,
) -> Result<Vec<String>, String> {
    let messages = state
        .memory_db
        .get_chat_messages(&request.chat_id)
        .map_err(|e| e.to_string())?;
    crate::modules::reply_ideas::suggest(&state.inference_client, &messages, request).await
}

/// Fills the macros of texts that are stored as they are (greetings of a new chat).
#[tauri::command]
pub fn expand_macros(texts: Vec<String>, input: crate::modules::macros::MacroInput) -> Vec<String> {
    crate::modules::macros::expand_all(&texts, &input)
}

/// "Write for me": the user's next message (from their notes, if any), for the composer.
#[tauri::command]
pub async fn draft_chat_reply(
    state: State<'_, AppState>,
    request: crate::modules::reply_ideas::ReplyIdeasRequest,
) -> Result<String, String> {
    let messages = state
        .memory_db
        .get_chat_messages(&request.chat_id)
        .map_err(|e| e.to_string())?;
    crate::modules::reply_ideas::draft(&state.inference_client, &messages, request).await
}

/// Translates one chat message with the chat model.
#[tauri::command]
pub async fn translate_message(
    state: State<'_, AppState>,
    request: crate::modules::translate::TranslateRequest,
) -> Result<String, String> {
    crate::modules::translate::translate(&state.inference_client, request).await
}

#[tauri::command]
pub fn update_chat_summary(
    state: State<'_, AppState>,
    chat_id: String,
    summary: String,
    summary_until: i64,
) -> Result<(), String> {
    state
        .memory_db
        .update_chat_summary(&chat_id, &summary, summary_until)
        .map_err(|e| e.to_string())
}

/// Stores a file the user attaches to their next message (`data` is base64).
#[tauri::command]
pub async fn save_attachment(
    chat_id: String,
    name: String,
    data: String,
) -> Result<crate::modules::attachments::Attachment, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.trim())
        .map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || crate::modules::attachments::save(&chat_id, &name, &bytes))
        .await
        .map_err(|e| e.to_string())?
}

/// An image attachment as `data:` URL, for showing it in the chat.
#[tauri::command]
pub fn get_attachment_data_url(
    attachment: crate::modules::attachments::Attachment,
) -> Option<String> {
    crate::modules::attachments::data_url(&attachment)
}

/// „Ab hier als neuen Chat fortsetzen“: the history up to `message_id` in a new chat.
#[tauri::command]
pub fn branch_chat(
    state: State<'_, AppState>,
    chat_id: String,
    message_id: String,
    title: String,
    own_memory: Option<bool>,
) -> Result<crate::modules::memory::ChatSession, String> {
    state
        .memory_db
        .branch_chat(&chat_id, &message_id, &title, own_memory.unwrap_or(false))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_chat_bookmarks(
    state: State<'_, AppState>,
    chat_id: String,
) -> Result<Vec<String>, String> {
    state
        .memory_db
        .list_chat_bookmarks(&chat_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_chat_bookmark(
    state: State<'_, AppState>,
    chat_id: String,
    message_id: String,
    bookmarked: bool,
) -> Result<(), String> {
    state
        .memory_db
        .set_chat_bookmark(&chat_id, &message_id, bookmarked)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_chat_messages(
    state: State<'_, AppState>,
    chat_id: String,
) -> Result<Vec<crate::modules::memory::StoredChatMessage>, String> {
    state
        .memory_db
        .get_chat_messages(&chat_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
/// A new message; `speaker_id` names the character of a reply in a group chat, `whisper_to`
/// the only character meant to read it (a private whisper).
#[allow(clippy::too_many_arguments)]
pub fn add_chat_message(
    state: State<'_, AppState>,
    chat_id: String,
    role: String,
    content: String,
    thought: Option<String>,
    attachments: Option<Vec<crate::modules::attachments::Attachment>>,
    speaker_id: Option<String>,
    whisper_to: Option<String>,
) -> Result<crate::modules::memory::StoredChatMessage, String> {
    state
        .memory_db
        .add_chat_message_by(
            &chat_id,
            &role,
            &content,
            thought.as_deref(),
            attachments.as_deref().unwrap_or_default(),
            speaker_id.as_deref().unwrap_or_default(),
            whisper_to.as_deref(),
        )
        .map_err(|e| e.to_string())
}

/// Group chat: who answers next – a character's name or "PLAYER" (the user's turn).
#[tauri::command]
pub async fn route_group_chat(
    state: State<'_, AppState>,
    request: crate::modules::group_chat::GroupRouteRequest,
) -> Result<String, String> {
    Ok(crate::modules::group_chat::route(&state.inference_client, request).await)
}

/// Invites characters into a chat (group chat) or removes them; returns the stored guests.
#[tauri::command]
pub fn set_chat_members(
    state: State<'_, AppState>,
    chat_id: String,
    members: Vec<String>,
) -> Result<Vec<String>, String> {
    state
        .memory_db
        .set_chat_members(&chat_id, &members)
        .map_err(|e| e.to_string())
}

/// Stores how the characters of a group chat stand to each other; returns what was kept.
#[tauri::command]
pub fn set_chat_relations(
    state: State<'_, AppState>,
    chat_id: String,
    relations: Vec<crate::modules::memory::ChatRelation>,
) -> Result<Vec<crate::modules::memory::ChatRelation>, String> {
    state
        .memory_db
        .set_chat_relations(&chat_id, &relations)
        .map_err(|e| e.to_string())
}

/// Names of all known characters (lower case, also the short form before a bracket) → ID.
fn character_ids_by_name() -> std::collections::HashMap<String, String> {
    let mut map = std::collections::HashMap::new();
    for card in crate::modules::paths::scan_available_characters() {
        let name = card.card.data.name.trim().to_lowercase();
        if let Some((short, _)) = name.split_once(" (") {
            map.entry(short.trim().to_string())
                .or_insert_with(|| card.id.clone());
        }
        map.insert(name, card.id);
    }
    map
}

#[tauri::command]
pub fn update_chat_message(
    state: State<'_, AppState>,
    msg_id: String,
    content: String,
    thought: Option<String>,
) -> Result<crate::modules::memory::StoredChatMessage, String> {
    state
        .memory_db
        .update_chat_message(&msg_id, &content, thought.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_message_swipe(
    state: State<'_, AppState>,
    msg_id: String,
    content: String,
    thought: Option<String>,
) -> Result<crate::modules::memory::StoredChatMessage, String> {
    state
        .memory_db
        .add_message_swipe(&msg_id, &content, thought.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn switch_message_swipe(
    state: State<'_, AppState>,
    msg_id: String,
    swipe_index: usize,
) -> Result<crate::modules::memory::StoredChatMessage, String> {
    state
        .memory_db
        .switch_message_swipe(&msg_id, swipe_index)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_chat_message(state: State<'_, AppState>, msg_id: String) -> Result<(), String> {
    state
        .memory_db
        .delete_chat_message(&msg_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_messages_after(
    state: State<'_, AppState>,
    chat_id: String,
    order_index: i32,
) -> Result<(), String> {
    state
        .memory_db
        .delete_messages_after(&chat_id, order_index)
        .map_err(|e| e.to_string())
}

/// The guests of a group chat (IDs) with their names; empty for a chat with one figure.
fn group_speaker_names(
    state: &State<'_, AppState>,
    chat_id: &str,
) -> Result<std::collections::HashMap<String, String>, String> {
    let members = state
        .memory_db
        .get_chat_session(chat_id)
        .map_err(|e| e.to_string())?
        .map(|s| s.members)
        .unwrap_or_default();
    Ok(if members.is_empty() {
        Default::default()
    } else {
        crate::modules::paths::scan_available_characters()
            .into_iter()
            .filter(|c| members.contains(&c.id))
            .map(|c| (c.id, c.card.data.name))
            .collect()
    })
}

/// The chat as a story: an HTML page, or an EPUB book when `target_path` ends in `.epub`, written
/// there (the webview cannot download files itself).
#[tauri::command(async)]
pub fn export_chat_html(
    state: State<'_, AppState>,
    chat_id: String,
    char_name: String,
    user_name: String,
    target_path: String,
) -> Result<(), String> {
    use crate::modules::replay_export::{chat_replay, write_replay};
    let speaker_names = group_speaker_names(&state, &chat_id)?;
    let title = state
        .memory_db
        .get_chat_session(&chat_id)
        .map_err(|e| e.to_string())?
        .map(|s| s.title)
        .filter(|t| !t.trim().is_empty())
        .unwrap_or_else(|| char_name.clone());
    let messages = state
        .memory_db
        .get_chat_messages(&chat_id)
        .map_err(|e| e.to_string())?;
    let characters = crate::modules::paths::scan_available_characters();
    let lang = crate::modules::content_lang::ContentLang::current();
    let replay = chat_replay(
        &title,
        &messages,
        &char_name,
        &user_name,
        &speaker_names,
        &characters,
        &lang,
    );
    write_replay(&replay, &lang, &target_path).map_err(|e| e.to_string())
}

/// The chat in SillyTavern's JSONL format; with `target_path` also written to that file (the
/// webview cannot download files itself).
#[tauri::command(async)]
pub fn export_chat_jsonl(
    state: State<'_, AppState>,
    chat_id: String,
    char_name: String,
    user_name: String,
    target_path: Option<String>,
) -> Result<String, String> {
    let speaker_names = group_speaker_names(&state, &chat_id)?;
    let jsonl = state
        .memory_db
        .export_chat_jsonl(&chat_id, &char_name, &user_name, &speaker_names)
        .map_err(|e| e.to_string())?;
    if let Some(path) = target_path.filter(|p| !p.trim().is_empty()) {
        std::fs::write(&path, format!("{jsonl}\n")).map_err(|e| e.to_string())?;
    }
    Ok(jsonl)
}

#[tauri::command(async)]
pub fn import_chat_jsonl(
    state: State<'_, AppState>,
    character_id: String,
    jsonl_content: String,
    title_override: Option<String>,
) -> Result<crate::modules::memory::ChatSession, String> {
    state
        .memory_db
        .import_chat_jsonl(
            &character_id,
            &jsonl_content,
            title_override.as_deref(),
            &character_ids_by_name(),
        )
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn fetch_openrouter_models(
    api_key: Option<String>,
) -> Result<Vec<crate::modules::providers::OpenRouterModelInfo>, String> {
    crate::modules::providers::fetch_openrouter_models(api_key.as_deref()).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::companion::CompanionEngine;
    use crate::modules::inference::ChatMessage;

    const PIXEL: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    fn message(role: &str) -> ChatMessage {
        ChatMessage {
            role: role.into(),
            content: "Hallo".into(),
            attachments: Vec::new(),
        }
    }

    #[test]
    fn a_look_goes_once_with_the_latest_user_message_and_only_in_memory() {
        let engine = CompanionEngine::new();
        engine.keep_screen("call_1", PIXEL);
        let mut messages = vec![
            message("user"),
            message("assistant"),
            message("user"),
            message("system"),
        ];
        assert!(attach_look(&engine, &mut messages, "call_2").is_err());
        attach_look(&engine, &mut messages, "call_1").unwrap();
        let counts: Vec<_> = messages.iter().map(|m| m.attachments.len()).collect();
        assert_eq!(counts, [0, 0, 1, 0]);
        assert!(
            messages[2].attachments[0]
                .file
                .starts_with("data:image/jpeg")
        );
        // Handed out once only.
        assert!(attach_look(&engine, &mut messages, "call_1").is_err());
    }
}
