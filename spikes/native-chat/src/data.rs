//! Daten direkt aus dem Backend der App: dieselben Rust-Funktionen, die heute hinter den
//! Tauri-Befehlen liegen, nur ohne IPC, JSON und ts-rs dazwischen.

use std::path::PathBuf;
use std::sync::Arc;

use anyhow::{Context as _, Result};
use otakusoul_lib::modules::characters::{CharacterProfile, load_character_from_file};
use otakusoul_lib::modules::memory::{MemoryDb, StoredChatMessage};

pub struct Profile {
    pub db: Arc<MemoryDb>,
    pub character: CharacterProfile,
    pub chat_id: String,
    pub messages: Vec<StoredChatMessage>,
    /// Port des lokalen llama-servers aus den Einstellungen.
    pub llama_port: u16,
    pub avatar_vrm: Option<PathBuf>,
}

pub fn load(character_name: &str) -> Result<Profile> {
    let (config_dir, data_dir) = otakusoul_lib::modules::paths::base_dirs();
    let db = Arc::new(MemoryDb::new(&MemoryDb::default_path()).context("Datenbank öffnen")?);

    let card = data_dir.join("characters").join(format!("{character_name}.png"));
    let character = load_character_from_file(&card)
        .map_err(|e| anyhow::anyhow!("Charakter laden: {e}"))?;

    // Der neueste Chat dieser Figur, wie beim Öffnen der Chat-Seite.
    let sessions = db.list_chat_sessions(&character.id)?;
    let session = sessions
        .iter()
        .max_by_key(|s| s.updated_at)
        .with_context(|| format!("kein Chat für {}", character.id))?;
    let messages = db.get_chat_messages(&session.id)?;

    let settings: serde_json::Value =
        std::fs::read(config_dir.join("settings.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let llama_port = settings["server_config"]["port"].as_u64().unwrap_or(48596) as u16;

    Ok(Profile {
        avatar_vrm: avatar_for(&data_dir, &character.card.data.name),
        chat_id: session.id.clone(),
        db,
        character,
        messages,
        llama_port,
    })
}

/// `avatar_names.json` ordnet VRM-Dateien Figuren zu; sonst gilt eine Datei mit dem Namen der Figur.
fn avatar_for(data_dir: &std::path::Path, name: &str) -> Option<PathBuf> {
    let dir = data_dir.join("avatars");
    let names: serde_json::Value = std::fs::read(data_dir.join("avatar_names.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    if let Some(map) = names["vrm"].as_object() {
        for (file, who) in map {
            if who.as_str() == Some(name) {
                return Some(dir.join(file));
            }
        }
    }
    let direct = dir.join(format!("{name}.vrm"));
    direct.exists().then_some(direct)
}

/// Stark vereinfachter Prompt. Die App baut ihn heute teils im Frontend (`resolvePromptWithLore`)
/// und teils in `prompt_builder.rs`; Gedächtnis, Lorebooks und Makros fehlen hier bewusst.
pub fn system_prompt(c: &CharacterProfile) -> String {
    let d = &c.card.data;
    let mut s = format!(
        "Du bist {name}. Bleib immer in der Rolle und antworte auf Deutsch, kurz und natürlich.\n\n",
        name = d.name
    );
    for (label, text) in [("Beschreibung", &d.description), ("Persönlichkeit", &d.personality), ("Szenario", &d.scenario)] {
        if !text.trim().is_empty() {
            s.push_str(&format!("{label}:\n{}\n\n", text.trim()));
        }
    }
    s.replace("{{char}}", &d.name).replace("{{user}}", "Du")
}
