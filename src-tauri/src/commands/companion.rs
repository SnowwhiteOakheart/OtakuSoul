//! Desktop companion: hormones, tool calls, MCP servers and plugins (the desktop pet window: `desktop_pet.rs`).

use crate::state::AppState;
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub fn get_companion_state(
    state: State<'_, AppState>,
) -> crate::modules::companion::CompanionState {
    state.companion_engine.get_state()
}

#[tauri::command]
pub fn apply_hormone_interaction(
    state: State<'_, AppState>,
    interaction_type: String,
) -> Result<crate::modules::companion::Neurohormones, String> {
    Ok(state
        .companion_engine
        .apply_hormone_interaction(&interaction_type))
}

/// Tells the main window that a call waits for the user's answer: one asked from the pet window
/// would otherwise only show up there with the next refresh.
fn announce_pending(app: &AppHandle, request: &crate::modules::companion::ToolCallRequest) {
    if request.requires_confirmation {
        let _ = app.emit_to("main", PENDING_EVENT, &request.id);
    }
}

/// Event to the main window: a tool call waits for approval (payload: its id).
pub const PENDING_EVENT: &str = "companion:pending";

#[tauri::command]
pub async fn request_tool_call(
    app: AppHandle,
    state: State<'_, AppState>,
    tool_name: String,
    arguments: serde_json::Value,
) -> Result<crate::modules::companion::ToolCallRequest, String> {
    let request =
        state
            .companion_engine
            .request_tool_call_with(&tool_name, arguments, screen_trust())?;
    announce_pending(&app, &request);
    Ok(request)
}

/// The settings' word on looking at the screen without asking (`settings::screen_trust`).
fn screen_trust() -> crate::modules::companion::ScreenTrust {
    let (local, always) = crate::modules::settings::screen_trust();
    crate::modules::companion::ScreenTrust { local, always }
}

/// The pet took one webcam photo on the user's click: it waits for the user's yes in the main
/// window, where the photo is shown (`peek_webcam_photo`).
#[tauri::command]
pub fn request_webcam_look(
    app: AppHandle,
    state: State<'_, AppState>,
    photo: String,
) -> Result<crate::modules::companion::ToolCallRequest, String> {
    let request = state.companion_engine.request_webcam(photo)?;
    announce_pending(&app, &request);
    Ok(request)
}

/// The webcam photo waiting for approval, to show it with the question; `None` when gone.
#[tauri::command]
pub fn peek_webcam_photo(state: State<'_, AppState>, call_id: String) -> Option<String> {
    state.companion_engine.peek_webcam(&call_id)
}

/// The open windows of other programs, to choose one the character may see in a voice call.
#[tauri::command]
pub async fn list_look_windows() -> Vec<crate::modules::screen_capture::OpenWindow> {
    tokio::task::spawn_blocking(crate::modules::screen_capture::open_windows)
        .await
        .unwrap_or_default()
}

/// Forgets an approved picture that is not needed any more (taken back, call ended).
#[tauri::command]
pub fn discard_look(state: State<'_, AppState>, call_id: String) {
    let _ = state.companion_engine.take_screen(&call_id);
}

#[tauri::command]
pub async fn resolve_tool_call(
    app: AppHandle,
    state: State<'_, AppState>,
    call_id: String,
    approved: bool,
    for_session: Option<bool>,
) -> Result<crate::modules::companion::ToolExecutionResult, String> {
    // A look at the screen the pet asked for: the main window, up for this approval, would cover
    // what the user wanted to show (async: hiding needs the main thread free).
    let screen = state
        .companion_engine
        .get_state()
        .pending_tool_calls
        .iter()
        .any(|c| c.id == call_id && c.tool_name == "take_screenshot");
    let again = if screen && approved {
        super::desktop_pet::step_aside(&app).await
    } else {
        if screen {
            super::desktop_pet::forget_consent();
        }
        false
    };
    let result = state.companion_engine.resolve_tool_call(&call_id, approved);
    super::desktop_pet::step_back(&app, again);
    let result = result?;
    // "For this session" applies to looking at the screen with a local model only.
    if approved && for_session == Some(true) && result.tool_name == "take_screenshot" {
        state
            .companion_engine
            .grant_screen_for_session(screen_trust());
    }
    Ok(result)
}

#[tauri::command]
pub fn update_companion_settings(
    state: State<'_, AppState>,
    settings: crate::modules::companion::CompanionSettings,
) -> Result<(), String> {
    state.companion_engine.update_settings(settings);
    Ok(())
}

#[tauri::command]
pub fn get_companion_environment_snapshot() -> crate::modules::companion_tools::EnvironmentSnapshot
{
    crate::modules::companion_tools::CompanionTools::get_environment_snapshot()
}

#[tauri::command]
pub fn detect_desktop_window(state: State<'_, AppState>) -> String {
    let title = state.companion_engine.detect_active_window();
    state.companion_engine.set_active_window(&title);
    title
}

#[tauri::command]
pub fn list_mcp_servers(
    state: State<'_, AppState>,
) -> Vec<crate::modules::mcp_client::McpServerConfig> {
    state.companion_engine.mcp().list_servers()
}

#[tauri::command]
pub fn save_mcp_servers(
    state: State<'_, AppState>,
    servers: Vec<crate::modules::mcp_client::McpServerConfig>,
) -> Result<(), String> {
    state.companion_engine.mcp().save_servers(servers)
}

#[tauri::command]
pub fn toggle_mcp_server(
    state: State<'_, AppState>,
    server_id: String,
    enabled: bool,
) -> Result<Vec<crate::modules::mcp_client::McpServerConfig>, String> {
    state
        .companion_engine
        .mcp()
        .toggle_server(&server_id, enabled)
}

#[tauri::command]
pub async fn fetch_mcp_server_tools(
    state: State<'_, AppState>,
    server_id: String,
) -> Result<Vec<crate::modules::mcp_client::McpToolInfo>, String> {
    state
        .companion_engine
        .mcp()
        .fetch_server_tools(&server_id)
        .await
}

#[tauri::command]
pub async fn call_mcp_tool(
    state: State<'_, AppState>,
    server_id: String,
    tool_name: String,
    arguments: serde_json::Value,
) -> Result<String, String> {
    state
        .companion_engine
        .mcp()
        .call_mcp_tool(&server_id, &tool_name, arguments)
        .await
}

#[tauri::command]
pub fn list_companion_plugins(
    state: State<'_, AppState>,
) -> Vec<crate::modules::mcp_client::CompanionPlugin> {
    state.companion_engine.mcp().list_plugins()
}

#[tauri::command]
pub fn save_companion_plugin(
    state: State<'_, AppState>,
    plugin: crate::modules::mcp_client::CompanionPlugin,
) -> Result<(), String> {
    state.companion_engine.mcp().save_plugin(plugin)
}

#[tauri::command]
pub async fn execute_companion_plugin(
    state: State<'_, AppState>,
    plugin_id: String,
    arguments: serde_json::Value,
) -> Result<String, String> {
    state
        .companion_engine
        .mcp()
        .execute_plugin(&plugin_id, arguments)
        .await
}
