use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use tracing::{info, warn};
use ts_rs::TS;

use crate::modules::inference::SamplingParams;
use crate::modules::llama_manager::LlamaServerConfig;
use crate::modules::paths::{
    resolve_app_paths, scan_available_characters, scan_available_models, scan_available_vrm_models,
};
use crate::modules::secrets;

const CLOUD_API_KEY_ACCOUNT: &str = "cloud_api_key";

fn default_cloud_context_tokens() -> u32 {
    32_768
}

fn default_cloud_provider() -> String {
    "open_router".to_string()
}

/// One regex script (find/replace rule): plain text, or a regular expression (JavaScript syntax,
/// `/pattern/flags` allowed, `$1` in `replace` for groups) when `regex` is set. Applied in the
/// frontend (`utils/replyFilters.ts`); SillyTavern regex scripts import into it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, TS)]
#[serde(default)]
#[ts(export)]
pub struct ReplyReplacement {
    pub find: String,
    pub replace: String,
    pub regex: bool,
    /// Shown in the list; imported scripts keep their name.
    pub name: String,
    /// Kept in the list but not applied.
    pub disabled: bool,
    /// Applies to the user's messages.
    pub on_input: bool,
    /// Applies to the AI's replies (rules from before input rules existed did only this).
    pub on_output: bool,
    /// `save` changes the stored text, `display` only what the chat shows, `prompt` only what
    /// the model reads.
    pub mode: String,
    /// JavaScript with `transform(text, info)` (C9): when set, the rule runs this code in the
    /// sandbox (QuickJS/WebAssembly, `services/scriptSandbox`) instead of `find`/`replace`.
    /// Only `save` and `prompt`; empty for find/replace rules.
    pub code: String,
}

impl Default for ReplyReplacement {
    fn default() -> Self {
        Self {
            find: String::new(),
            replace: String::new(),
            regex: false,
            name: String::new(),
            disabled: false,
            on_input: false,
            on_output: true,
            mode: "save".into(),
            code: String::new(),
        }
    }
}

/// A button above the chat input with a prepared message (`{{char}}`, `{{user}}`, `{{input}}` are
/// filled in); SillyTavern quick reply sets import into it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, TS)]
#[serde(default)]
#[ts(export)]
pub struct QuickReply {
    pub label: String,
    pub message: String,
    /// `send` sends at once, `insert` puts the text into the input field.
    pub mode: String,
}

impl Default for QuickReply {
    fn default() -> Self {
        Self {
            label: String::new(),
            message: String::new(),
            mode: "send".into(),
        }
    }
}

/// The chat character writes on their own after a pause or when a plan is due. Off by default:
/// it uses the AI (and with a cloud provider, the user's credit) without being asked.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, TS)]
#[serde(default)]
#[ts(export)]
pub struct ProactiveSettings {
    pub enabled: bool,
    /// Quiet time after the last message before the character writes.
    pub idle_minutes: u32,
    /// No messages from this hour (local time) until `quiet_end_hour`; equal hours = no quiet time.
    pub quiet_start_hour: u8,
    pub quiet_end_hour: u8,
    /// Messages per calendar day at most, over all characters.
    pub max_per_day: u32,
    /// A system notification when the app is not in front.
    pub notify: bool,
    /// After a pause the character also sends a selfie (uses the image engine).
    pub with_selfie: bool,
    /// After a long pause the first message on start is a dream woven from older memories
    /// (also kept in the diary).
    pub dreams: bool,
    /// The dream comes with a picture of it (uses the image engine).
    pub dream_image: bool,
    /// In a group chat the character tells instead what they did with a guest while the user was
    /// away (kept in both characters' memories).
    pub offscreen: bool,
    /// Characters whose chat is not open write too (into their latest chat, in the background).
    pub other_chats: bool,
    /// Characters that never write on their own.
    pub muted_character_ids: Vec<String>,
    /// Messages already sent, newest last (the app keeps the latest few).
    pub sent: Vec<ProactiveSent>,
}

impl Default for ProactiveSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            idle_minutes: 240,
            quiet_start_hour: 22,
            quiet_end_hour: 8,
            max_per_day: 2,
            notify: true,
            with_selfie: false,
            dreams: true,
            dream_image: false,
            offscreen: true,
            other_chats: true,
            muted_character_ids: Vec::new(),
            sent: Vec::new(),
        }
    }
}

/// Journaling mode (opt-in, uses the AI unasked): in the evening the character reflects on the
/// day in their diary and may send a short good-night message; at the start of a month they
/// write a review of the last one.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, TS)]
#[serde(default)]
#[ts(export)]
pub struct JournalSettings {
    pub enabled: bool,
    /// Local hour from which the evening reflection is written (until midnight).
    pub evening_hour: u8,
    /// After the reflection the character writes a short message in the open chat.
    pub check_in: bool,
    /// A review of the past month at the start of a new one.
    pub monthly: bool,
}

impl Default for JournalSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            evening_hour: 21,
            check_in: true,
            monthly: true,
        }
    }
}

/// One message a character wrote on their own.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, TS)]
#[serde(default)]
#[ts(export)]
pub struct ProactiveSent {
    /// UNIX seconds.
    pub at: u64,
    pub chat_id: String,
    pub message_id: String,
    /// The due intention it followed up on, if any (each is brought up once).
    pub intention_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
// Missing fields fall back to the defaults instead of discarding the whole file.
#[serde(default)]
pub struct AppSettings {
    pub server_config: LlamaServerConfig,
    pub sampling: SamplingParams,
    pub selected_backend: String, // "local" | "cloud"
    #[serde(default = "default_cloud_provider")]
    pub cloud_provider: String,
    pub cloud_endpoint: String,
    pub cloud_api_key: String,
    pub cloud_model: String,
    /// Context window sent to cloud models; older messages are left out beyond it.
    #[serde(default = "default_cloud_context_tokens")]
    pub cloud_context_tokens: u32,
    #[serde(default)]
    pub active_preset_id: Option<String>,
    pub reply_language: String,
    pub lorebook_scan_depth: u32,
    pub active_character_id: Option<String>,
    pub active_persona_id: Option<String>,
    pub active_vrm_path: Option<String>,
    #[serde(default)]
    pub active_live2d_path: Option<String>,
    #[serde(default)]
    pub global_lorebooks: Vec<String>,
    #[serde(default = "default_true")]
    pub scene_tension_enabled: bool,
    #[serde(default)]
    pub hidden_character_ids: Vec<String>,
    #[serde(default = "default_avatar_mode")]
    pub avatar_mode: String,
    #[serde(default = "default_app_language")]
    pub app_language: String,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_color_mode")]
    pub color_mode: String,
    /// Look of the whole interface (`data-ui-style`): "glow" or "pop". Older files may still
    /// say "classic", which loads as Glow. Independent of `theme` and `color_mode`.
    #[serde(default = "default_ui_style")]
    pub ui_style: String,
    /// The navigation keeps its labels open and pushes the content aside.
    #[serde(default)]
    pub nav_pinned: bool,
    /// Without the pin: the navigation shows its labels while the pointer is over it.
    #[serde(default = "default_true")]
    pub nav_hover: bool,
    /// False only on a fresh install, so the first-run wizard shows once. Settings files
    /// from before the wizard existed count as already set up.
    #[serde(default = "default_true")]
    pub onboarding_completed: bool,
    /// Closing the window keeps the app (and its loaded models) running in the tray.
    #[serde(default = "default_true")]
    pub close_to_tray: bool,
    /// Content for adults (the NSFW hub source and installed NSFW content) is shown; only together
    /// with `adult_confirmed`.
    #[serde(default)]
    pub nsfw_enabled: bool,
    /// The user confirmed once to be at least 18 years old (no birth date is stored).
    #[serde(default)]
    pub adult_confirmed: bool,
    /// A reply that nearly repeats one of the last replies is written anew once (as a new swipe).
    #[serde(default = "default_true")]
    pub reroll_repeats: bool,
    /// The hint about the tray was shown on the first close.
    #[serde(default)]
    pub tray_hint_shown: bool,
    /// Scene that Stage reopens on the next start; empty = Stage starts with the story gallery.
    #[serde(default)]
    pub stage_last_scene: String,
    /// Page the app opens with: `home` (start page) or `chat` (straight into the last chat).
    #[serde(default = "default_start_tab")]
    pub start_tab: String,
    /// Shows technical options (server tuning, raw sampler values, prompt editor, GPU and logs in
    /// the header); off by default so beginners see a simple app.
    #[serde(default)]
    pub expert_mode: bool,
    /// Experience level chosen in the first-run wizard: "beginner", "normal" or "pro" (pro
    /// goes with `expert_mode`). Empty for settings from before the levels; the frontend then
    /// derives it from `expert_mode`.
    #[serde(default)]
    pub experience_level: String,
    /// The chat model may use tools (date/time, calculator, web search); off by default
    /// because a web search sends the query to a search engine.
    #[serde(default)]
    pub chat_tools: bool,
    /// Words and phrases the AI is asked not to use (one entry each).
    #[serde(default)]
    pub avoid_phrases: Vec<String>,
    /// Find/replace rules applied to every reply before it is shown and saved (expert mode).
    #[serde(default)]
    pub reply_replacements: Vec<ReplyReplacement>,
    /// Editable parts of the chat system prompt.
    pub prompt_template: crate::modules::prompt_builder::PromptTemplate,
    /// The character writes on their own (opt-in).
    #[serde(default)]
    pub proactive: ProactiveSettings,
    /// Evening reflection and monthly review (opt-in).
    #[serde(default)]
    pub journal: JournalSettings,
    /// Buttons above the chat input.
    #[serde(default)]
    pub quick_replies: Vec<QuickReply>,
    /// Server and sampler settings per local model, by file name; loaded when the model is
    /// chosen again.
    #[serde(default)]
    pub model_profiles: std::collections::HashMap<String, ModelProfile>,
    /// With a local model the companion may look at the screen without asking each time (the
    /// picture never leaves the computer); with a cloud model it always asks.
    #[serde(default)]
    pub screen_without_asking_local: bool,
}

/// What the app remembers for one local model.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ModelProfile {
    pub server_config: LlamaServerConfig,
    pub sampling: SamplingParams,
    #[serde(default)]
    pub active_preset_id: Option<String>,
}

fn default_true() -> bool {
    true
}

/// New profiles show the character's picture; 3D and Live2D are a choice (every card has a
/// portrait, few have their own model).
fn default_avatar_mode() -> String {
    "2d".to_string()
}

fn default_app_language() -> String {
    "de".to_string()
}

fn default_start_tab() -> String {
    "home".to_string()
}

fn default_theme() -> String {
    "obsidian".to_string()
}

fn default_color_mode() -> String {
    "system".to_string()
}

fn default_ui_style() -> String {
    "glow".to_string()
}

/// Glow or Pop; the retired "classic" look and anything unknown become Glow.
pub fn normalize_ui_style(settings: &mut AppSettings) {
    if !matches!(settings.ui_style.as_str(), "glow" | "pop") {
        settings.ui_style = default_ui_style();
    }
}

impl Default for AppSettings {
    fn default() -> Self {
        // Automatically discover defaults from scanned assets
        let models = scan_available_models();
        let default_model_path = models.first().map(|m| m.path.clone()).unwrap_or_default();

        let vrms = scan_available_vrm_models();
        let default_vrm_path = vrms.first().map(|v| v.path.clone());

        let characters = scan_available_characters();
        let default_char_id = characters.first().map(|c| c.id.clone());

        let live2ds = crate::modules::live2d::scan_available_live2d_models();
        let default_live2d_path = live2ds.first().map(|l| l.model_path.clone());

        Self {
            server_config: LlamaServerConfig {
                model_path: default_model_path,
                ..Default::default()
            },
            sampling: SamplingParams::default(),
            selected_backend: "local".to_string(),
            cloud_provider: "open_router".to_string(),
            cloud_endpoint: "https://openrouter.ai/api/v1/chat/completions".to_string(),
            cloud_api_key: String::new(),
            cloud_model: "anthropic/claude-sonnet-5".to_string(),
            cloud_context_tokens: default_cloud_context_tokens(),
            active_preset_id: Some("storytelling_kreativ".to_string()),
            reply_language: "Deutsch".to_string(),
            lorebook_scan_depth: 5,
            active_character_id: default_char_id,
            active_persona_id: None,
            active_vrm_path: default_vrm_path,
            active_live2d_path: default_live2d_path,
            global_lorebooks: Vec::new(),
            scene_tension_enabled: true,
            hidden_character_ids: Vec::new(),
            avatar_mode: default_avatar_mode(),
            app_language: "de".to_string(),
            theme: "obsidian".to_string(),
            color_mode: "system".to_string(),
            ui_style: default_ui_style(),
            nav_pinned: false,
            nav_hover: true,
            onboarding_completed: false,
            close_to_tray: true,
            nsfw_enabled: false,
            adult_confirmed: false,
            reroll_repeats: true,
            tray_hint_shown: false,
            stage_last_scene: String::new(),
            start_tab: default_start_tab(),
            expert_mode: false,
            experience_level: String::new(),
            chat_tools: false,
            avoid_phrases: Vec::new(),
            reply_replacements: Vec::new(),
            prompt_template: Default::default(),
            proactive: ProactiveSettings::default(),
            journal: JournalSettings::default(),
            quick_replies: Vec::new(),
            model_profiles: Default::default(),
            screen_without_asking_local: false,
        }
    }
}

pub fn get_settings_file_path() -> PathBuf {
    let paths = resolve_app_paths();
    PathBuf::from(paths.config_dir).join("settings.json")
}

/// Adult content may be fetched and shown: NSFW is on and the age was confirmed. Checked by the
/// backend itself, so a request from the page cannot get around the setting. Reads only these two
/// fields: a full settings load scans the characters, which ask this while scanning.
pub fn nsfw_allowed() -> bool {
    let value = fs::read_to_string(get_settings_file_path())
        .ok()
        .and_then(|content| serde_json::from_str::<serde_json::Value>(&content).ok());
    let flag = |key: &str| {
        value
            .as_ref()
            .and_then(|v| v.get(key)?.as_bool())
            .unwrap_or(false)
    };
    flag("nsfw_enabled") && flag("adult_confirmed")
}

/// Whether a local model is in use, and whether the user lets the companion look at the screen
/// without asking then. Reads only these fields (a full settings load scans the characters).
pub fn screen_trust() -> (bool, bool) {
    let value = fs::read_to_string(get_settings_file_path())
        .ok()
        .and_then(|content| serde_json::from_str::<serde_json::Value>(&content).ok());
    let field = |key: &str| value.as_ref().and_then(|v| v.get(key).cloned());
    let local = field("selected_backend")
        .and_then(|v| v.as_str().map(|s| s == "local"))
        .unwrap_or(false);
    let trusted = field("screen_without_asking_local")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    (local, trusted)
}

/// Settings of a new installation: Glow starts dark, while `AppSettings::default()` keeps the
/// system colour mode for older settings files and unreadable ones.
pub fn fresh_install_settings() -> AppSettings {
    AppSettings {
        color_mode: "dark".to_string(),
        ..AppSettings::default()
    }
}

pub fn load_app_settings() -> AppSettings {
    let path = get_settings_file_path();
    if path.exists() {
        let content = match fs::read_to_string(&path) {
            Ok(content) => content,
            Err(e) => {
                warn!("settings.json konnte nicht gelesen werden: {e}");
                return AppSettings::default();
            }
        };
        if let Ok(mut settings) = serde_json::from_str::<AppSettings>(&content) {
            normalize_ui_style(&mut settings);
            if secrets::hydrate(CLOUD_API_KEY_ACCOUNT, &mut settings.cloud_api_key) {
                let _ = save_app_settings(&settings);
            }
            // If model path or vrm path is empty, try populating from scan
            if settings.server_config.model_path.is_empty() {
                let models = scan_available_models();
                if let Some(first_model) = models.first() {
                    settings.server_config.model_path = first_model.path.clone();
                }
            }
            if settings.active_vrm_path.is_none() {
                let vrms = scan_available_vrm_models();
                if let Some(first_vrm) = vrms.first() {
                    settings.active_vrm_path = Some(first_vrm.path.clone());
                }
            }
            if !kv_cache_migrated() {
                if migrate_kv_cache(&mut settings) {
                    info!("KV-Cache der gespeicherten Einstellungen von f16 auf q8_0 umgestellt");
                    let _ = save_app_settings(&settings);
                }
                mark_kv_cache_migrated();
            }
            return settings;
        } else {
            warn!("settings.json ist beschädigt; die Datei wird zur Wiederherstellung aufbewahrt.");
            let recovery_path = path.with_file_name(format!(
                "settings.corrupt-{}-{:016x}.json",
                chrono::Utc::now().format("%Y%m%d_%H%M%S"),
                rand::random::<u64>()
            ));
            if let Err(e) = fs::rename(&path, &recovery_path) {
                warn!("Beschädigte Einstellungen konnten nicht gesichert werden: {e}");
                return AppSettings::default();
            }
            warn!(
                "Beschädigte Einstellungen gesichert unter {:?}",
                recovery_path
            );
        }
    }

    let defaults = fresh_install_settings();
    let _ = save_app_settings(&defaults);
    // New settings start with q8_0 already; a later f16 is the user's choice.
    mark_kv_cache_migrated();
    defaults
}

/// Marks that saved settings went from the old f16 KV cache default to q8_0 once. A file of its
/// own, so the frontend (which writes the whole settings) can't reset it.
fn kv_cache_marker() -> PathBuf {
    get_settings_file_path().with_file_name("kv-cache-q8.migrated")
}

fn kv_cache_migrated() -> bool {
    kv_cache_marker().exists()
}

fn mark_kv_cache_migrated() {
    if let Err(e) = fs::write(kv_cache_marker(), "1") {
        warn!("Merker für die KV-Cache-Umstellung nicht geschrieben: {e}");
    }
}

/// f16 was the default KV cache until q8_0 replaced it; configs still on f16 (and profiles of
/// single models) get q8_0. Other choices (q4_0 for Bonsai) stay. `true` when anything changed.
fn migrate_kv_cache(settings: &mut AppSettings) -> bool {
    let mut changed = false;
    let configs = std::iter::once(&mut settings.server_config).chain(
        settings
            .model_profiles
            .values_mut()
            .map(|profile| &mut profile.server_config),
    );
    for config in configs {
        let f16 =
            |cache: &Option<String>| cache.as_deref().is_none_or(|t| t.is_empty() || t == "f16");
        if f16(&config.cache_type_k) && f16(&config.cache_type_v) {
            config.cache_type_k = Some("q8_0".to_string());
            config.cache_type_v = Some("q8_0".to_string());
            changed = true;
        }
    }
    changed
}

pub fn save_app_settings(settings: &AppSettings) -> Result<(), String> {
    let path = get_settings_file_path();
    let mut on_disk = settings.clone();
    secrets::externalize(CLOUD_API_KEY_ACCOUNT, &mut on_disk.cloud_api_key);
    save_app_settings_to_path(&on_disk, &path)?;
    info!("Einstellungen erfolgreich in {:?} gespeichert.", path);
    Ok(())
}

/// Saves settings coming from the frontend. The frontend does not know the hidden character
/// list (it is managed by the backend), so the stored list is carried over instead of being
/// reset, which would bring deleted characters back.
pub fn save_frontend_settings(mut settings: AppSettings) -> Result<(), String> {
    settings.hidden_character_ids = stored_hidden_character_ids(&get_settings_file_path());
    save_app_settings(&settings)
}

/// What closing the window does: `(close_to_tray, tray_hint_shown)`. Reads only these two
/// fields, so a close doesn't rescan models like a full settings load.
pub fn close_behaviour() -> (bool, bool) {
    let value = fs::read_to_string(get_settings_file_path())
        .ok()
        .and_then(|content| serde_json::from_str::<serde_json::Value>(&content).ok());
    let flag = |key: &str, default: bool| {
        value
            .as_ref()
            .and_then(|v| v.get(key)?.as_bool())
            .unwrap_or(default)
    };
    (flag("close_to_tray", true), flag("tray_hint_shown", false))
}

fn stored_hidden_character_ids(path: &std::path::Path) -> Vec<String> {
    fs::read_to_string(path)
        .ok()
        .and_then(|content| serde_json::from_str::<serde_json::Value>(&content).ok())
        .and_then(|value| serde_json::from_value(value.get("hidden_character_ids")?.clone()).ok())
        .unwrap_or_default()
}

fn save_app_settings_to_path(settings: &AppSettings, path: &std::path::Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| crate::err!("backend.settings.dir", error = e))?;
    }

    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| crate::err!("backend.settings.serialize", error = e))?;

    let temporary_path =
        path.with_file_name(format!(".settings-{:016x}.tmp", rand::random::<u64>()));
    let result = (|| -> Result<(), std::io::Error> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary_path)?;
        file.write_all(json.as_bytes())?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temporary_path, path)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary_path);
    }
    result.map_err(|e| {
        crate::err!(
            "backend.common.fileWritePath",
            path = format!("{:?}", path),
            error = e
        )
    })?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_old_f16_kv_cache_becomes_q8_0_and_other_choices_stay() {
        let config = |k: Option<&str>, v: Option<&str>| LlamaServerConfig {
            cache_type_k: k.map(str::to_string),
            cache_type_v: v.map(str::to_string),
            ..LlamaServerConfig::default()
        };
        let profile = |server_config| ModelProfile {
            server_config,
            sampling: SamplingParams::default(),
            active_preset_id: None,
        };
        let mut settings: AppSettings = serde_json::from_str("{}").unwrap();
        settings.server_config = config(Some("f16"), Some("f16"));
        settings.model_profiles = [
            ("old.gguf".to_string(), profile(config(None, None))),
            (
                "bonsai.gguf".to_string(),
                profile(config(Some("q4_0"), Some("q4_0"))),
            ),
            (
                "mixed.gguf".to_string(),
                profile(config(Some("q8_0"), Some("f16"))),
            ),
        ]
        .into();
        assert!(migrate_kv_cache(&mut settings));
        let types = |c: &LlamaServerConfig| (c.cache_type_k.clone(), c.cache_type_v.clone());
        let q8 = (Some("q8_0".to_string()), Some("q8_0".to_string()));
        assert_eq!(types(&settings.server_config), q8);
        assert_eq!(
            types(&settings.model_profiles["old.gguf"].server_config),
            q8
        );
        assert_eq!(
            types(&settings.model_profiles["bonsai.gguf"].server_config),
            (Some("q4_0".to_string()), Some("q4_0".to_string()))
        );
        assert_eq!(
            types(&settings.model_profiles["mixed.gguf"].server_config),
            (Some("q8_0".to_string()), Some("f16".to_string()))
        );
        assert!(!migrate_kv_cache(&mut settings));
    }

    #[test]
    fn older_replacement_rules_keep_working_on_replies() {
        let rule: ReplyReplacement =
            serde_json::from_str(r#"{"find": "Ah,", "replace": "", "regex": false}"#).unwrap();
        assert!(rule.on_output && !rule.on_input && !rule.disabled);
        assert_eq!(rule.mode, "save");
    }

    #[test]
    fn test_settings_load_save() {
        let test_dir = std::env::temp_dir().join(format!(
            "otakusoul-settings-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let path = test_dir.join("settings.json");
        let settings = AppSettings {
            reply_language: "English".to_string(),
            ..Default::default()
        };
        let save_res = save_app_settings_to_path(&settings, &path);
        assert!(save_res.is_ok());

        let content = fs::read_to_string(&path).unwrap();
        let loaded: AppSettings = serde_json::from_str(&content).unwrap();
        assert_eq!(loaded.reply_language, "English");
        let _ = fs::remove_dir_all(test_dir);
    }

    #[test]
    fn test_stored_hidden_character_ids() {
        let test_dir =
            std::env::temp_dir().join(format!("otakusoul-hidden-test-{}", std::process::id()));
        let path = test_dir.join("settings.json");
        assert!(stored_hidden_character_ids(&path).is_empty());

        let settings = AppSettings {
            hidden_character_ids: vec!["ayu_ikue".to_string()],
            ..Default::default()
        };
        save_app_settings_to_path(&settings, &path).unwrap();
        assert_eq!(stored_hidden_character_ids(&path), vec!["ayu_ikue"]);
        let _ = fs::remove_dir_all(test_dir);
    }

    #[test]
    fn test_onboarding_flag_defaults() {
        assert!(!AppSettings::default().onboarding_completed);

        // A settings file written before the wizard existed means the user is already set up.
        let mut legacy = serde_json::to_value(AppSettings::default()).unwrap();
        legacy
            .as_object_mut()
            .unwrap()
            .remove("onboarding_completed");
        let loaded: AppSettings = serde_json::from_value(legacy).unwrap();
        assert!(loaded.onboarding_completed);
    }

    #[test]
    fn test_color_mode_defaults_for_legacy_settings() {
        let mut legacy = serde_json::to_value(AppSettings::default()).unwrap();
        legacy.as_object_mut().unwrap().remove("color_mode");
        let loaded: AppSettings = serde_json::from_value(legacy).unwrap();
        assert_eq!(loaded.color_mode, "system");
    }

    #[test]
    fn test_fresh_install_starts_in_glow_dark_without_level() {
        let fresh = fresh_install_settings();
        assert_eq!(fresh.ui_style, "glow");
        assert_eq!(fresh.color_mode, "dark");
        assert!(fresh.experience_level.is_empty());
        assert!(!fresh.onboarding_completed);
    }

    #[test]
    fn test_experience_level_empty_for_legacy_settings() {
        let mut legacy = serde_json::to_value(AppSettings::default()).unwrap();
        legacy.as_object_mut().unwrap().remove("experience_level");
        let parsed: AppSettings = serde_json::from_value(legacy).unwrap();
        assert!(parsed.experience_level.is_empty());
    }

    #[test]
    fn test_ui_style_defaults_to_glow_for_legacy_settings() {
        let mut legacy = serde_json::to_value(AppSettings::default()).unwrap();
        legacy.as_object_mut().unwrap().remove("ui_style");
        let loaded: AppSettings = serde_json::from_value(legacy).unwrap();
        assert_eq!(loaded.ui_style, "glow");
    }

    #[test]
    fn test_navigation_opens_on_hover_for_legacy_settings() {
        let mut legacy = serde_json::to_value(AppSettings::default()).unwrap();
        let fields = legacy.as_object_mut().unwrap();
        fields.remove("nav_pinned");
        fields.remove("nav_hover");
        let loaded: AppSettings = serde_json::from_value(legacy).unwrap();
        assert!(!loaded.nav_pinned);
        assert!(loaded.nav_hover);
    }

    #[test]
    fn test_retired_classic_style_loads_as_glow() {
        for (saved, expected) in [
            ("classic", "glow"),
            ("", "glow"),
            ("pop", "pop"),
            ("glow", "glow"),
        ] {
            let mut settings = AppSettings {
                ui_style: saved.to_string(),
                ..AppSettings::default()
            };
            normalize_ui_style(&mut settings);
            assert_eq!(settings.ui_style, expected);
        }
    }
}
