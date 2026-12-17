//! Mini-games from the hub (Roadmap B17, step 2): game scripts listed in the data repository's
//! `games_registry.json`, each loaded from its source and checked (SHA-256) into
//! `<Daten>/games/hub/<id>.js`. The registry ships with the app and is refreshed at start. A game
//! is code from someone else: it only ever runs in the frontend's sandbox, never here.

use crate::modules::accessories::sha256_hex;
use crate::modules::paths::resolve_app_paths;
use crate::modules::script_games::hub_games_dir;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use tracing::info;
use ts_rs::TS;

const BUNDLED_REGISTRY: &str = include_str!("../../../presets/games_registry.json");
const REGISTRY_FILE: &str = "games_registry.json";
/// A game script is text; this is far more than any board game needs.
const MAX_BYTES: u64 = 400 * 1024;

#[derive(Debug, Clone, Deserialize)]
struct Registry {
    version: u32,
    items: Vec<RegistryItem>,
}

#[derive(Debug, Clone, Deserialize)]
struct RegistryItem {
    id: String,
    /// Name and hint per language (`de`, `en` …).
    name: BTreeMap<String, String>,
    #[serde(default)]
    hint: BTreeMap<String, String>,
    author: String,
    license: String,
    #[serde(default)]
    license_url: String,
    url: String,
    sha256: String,
    size_bytes: u64,
}

/// A hub game as the games view lists it.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct HubGameItem {
    pub id: String,
    pub name: String,
    pub hint: String,
    pub author: String,
    pub license: String,
    pub license_url: String,
    #[ts(type = "number")]
    pub size_bytes: u64,
    /// The file is there (in any version).
    pub installed: bool,
    /// Installed, but the hub has a newer version.
    pub update: bool,
}

fn valid(item: &RegistryItem) -> bool {
    !item.id.is_empty()
        && item.id.len() <= 40
        && item
            .id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
        && !item.name.is_empty()
        && item.url.starts_with("https://")
        && item.sha256.len() == 64
        && item
            .sha256
            .chars()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        && item.size_bytes > 0
        && item.size_bytes <= MAX_BYTES
}

fn parse_registry(text: &str) -> Option<Registry> {
    let mut registry: Registry = serde_json::from_str(text).ok()?;
    registry.items.retain(valid);
    Some(registry)
}

/// The registry in use: the downloaded copy if it is newer than the shipped one.
fn registry(data_dir: &Path) -> Registry {
    let bundled = parse_registry(BUNDLED_REGISTRY).expect("shipped game registry is valid");
    fs::read_to_string(data_dir.join(REGISTRY_FILE))
        .ok()
        .and_then(|text| parse_registry(&text))
        .filter(|downloaded| downloaded.version > bundled.version)
        .unwrap_or(bundled)
}

/// Fetches the registry from the data repository at start (kept for the next catalog request).
pub async fn refresh_registry() {
    let fetch = async {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .map_err(|e| e.to_string())?;
        let text = client
            .get(crate::modules::hub::hub_url(REGISTRY_FILE))
            .send()
            .await
            .and_then(reqwest::Response::error_for_status)
            .map_err(|e| e.to_string())?
            .text()
            .await
            .map_err(|e| e.to_string())?;
        parse_registry(&text).ok_or("keine gültige Registry")?;
        let data_dir = PathBuf::from(resolve_app_paths().data_dir);
        fs::create_dir_all(&data_dir).map_err(|e| e.to_string())?;
        fs::write(data_dir.join(REGISTRY_FILE), text).map_err(|e| e.to_string())
    };
    if let Err(e) = fetch.await {
        tracing::debug!("Spiele-Registry nicht geladen: {e}");
    }
}

fn text_in(texts: &BTreeMap<String, String>, lang: &str) -> String {
    let base = lang.split('-').next().unwrap_or(lang);
    [lang, base, "en", "de"]
        .iter()
        .find_map(|l| texts.get(*l))
        .or_else(|| texts.values().next())
        .cloned()
        .unwrap_or_default()
}

fn target(dir: &Path, item: &RegistryItem) -> PathBuf {
    dir.join(format!("{}.js", item.id))
}

fn describe(item: &RegistryItem, lang: &str, dir: &Path) -> HubGameItem {
    let file = target(dir, item);
    let installed = file.is_file();
    let current = installed && fs::read(&file).is_ok_and(|bytes| sha256_hex(&bytes) == item.sha256);
    HubGameItem {
        id: item.id.clone(),
        name: text_in(&item.name, lang),
        hint: text_in(&item.hint, lang),
        author: item.author.clone(),
        license: item.license.clone(),
        license_url: item.license_url.clone(),
        size_bytes: item.size_bytes,
        installed,
        update: installed && !current,
    }
}

/// The games offered in the hub, with what is installed.
pub fn catalog(lang: &str) -> Vec<HubGameItem> {
    let data_dir = PathBuf::from(resolve_app_paths().data_dir);
    let dir = hub_games_dir();
    registry(&data_dir)
        .items
        .iter()
        .map(|item| describe(item, lang, &dir))
        .collect()
}

fn find(id: &str) -> Result<RegistryItem, String> {
    let data_dir = PathBuf::from(resolve_app_paths().data_dir);
    registry(&data_dir)
        .items
        .into_iter()
        .find(|i| i.id == id)
        .ok_or_else(|| crate::err!("backend.hubGame.unknown", name = id))
}

/// Loads a game (or its newer version) from its source, checked against its SHA-256.
pub async fn install(id: &str, lang: &str) -> Result<HubGameItem, String> {
    let item = find(id)?;
    let dir = hub_games_dir();
    fs::create_dir_all(&dir).map_err(|e| crate::err!("backend.common.dirCreate", error = e))?;
    info!("Lade Spiel aus dem Hub: {} von {}", item.id, item.url);
    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(20))
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?;
    let resp = client
        .get(&item.url)
        .send()
        .await
        .map_err(|e| crate::err!("backend.common.downloadFailed", error = e))?;
    if !resp.status().is_success() {
        return Err(crate::err!(
            "backend.common.downloadStatus",
            status = resp.status()
        ));
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| crate::err!("backend.common.downloadRead", error = e))?;
    store(&dir, &item, &bytes)?;
    Ok(describe(&item, lang, &dir))
}

/// Writes the downloaded bytes when size and checksum match the registry.
fn store(dir: &Path, item: &RegistryItem, bytes: &[u8]) -> Result<(), String> {
    if bytes.len() as u64 != item.size_bytes || sha256_hex(bytes) != item.sha256 {
        return Err(crate::err!("backend.hubGame.checksum", name = item.id));
    }
    let file = target(dir, item);
    let partial = file.with_extension("js.part");
    fs::write(&partial, bytes).map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;
    fs::rename(&partial, &file).map_err(|e| crate::err!("backend.common.fileWrite", error = e))
}

/// Removes an installed hub game.
pub fn remove(id: &str) -> Result<(), String> {
    let item = find(id)?;
    let file = target(&hub_games_dir(), &item);
    if file.is_file() {
        fs::remove_file(&file).map_err(|e| crate::err!("backend.common.delete", error = e))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_shipped_registry_is_valid_and_translated() {
        let registry = parse_registry(BUNDLED_REGISTRY).unwrap();
        assert!(registry.items.len() >= 2);
        for item in &registry.items {
            for lang in ["de", "en", "ru", "ja"] {
                assert!(
                    item.name.contains_key(lang),
                    "{} ohne Namen in {lang}",
                    item.id
                );
                assert!(
                    item.hint.contains_key(lang),
                    "{} ohne Hinweis in {lang}",
                    item.id
                );
            }
        }
    }

    #[test]
    fn invalid_items_are_dropped() {
        let sha = "0".repeat(64);
        let text = format!(
            r#"{{"version":1,"items":[
            {{"id":"../evil","name":{{"de":"A"}},"author":"x","license":"CC0","url":"https://x/a.js","sha256":"{sha}","size_bytes":1}},
            {{"id":"plain","name":{{"de":"B"}},"author":"x","license":"CC0","url":"http://x/b.js","sha256":"{sha}","size_bytes":1}},
            {{"id":"big","name":{{"de":"C"}},"author":"x","license":"CC0","url":"https://x/c.js","sha256":"{sha}","size_bytes":99999999}},
            {{"id":"good","name":{{"de":"D"}},"author":"x","license":"CC0","url":"https://x/d.js","sha256":"{sha}","size_bytes":3}}]}}"#
        );
        let registry = parse_registry(&text).unwrap();
        assert_eq!(registry.items.len(), 1);
        assert_eq!(registry.items[0].id, "good");
    }

    #[test]
    fn install_checks_the_bytes_and_marks_updates() {
        let dir = std::env::temp_dir().join(format!("otakusoul-hub-games-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let code = b"var game = {};";
        let item = RegistryItem {
            id: "test".into(),
            name: BTreeMap::from([("de".into(), "Test".into())]),
            hint: BTreeMap::new(),
            author: "x".into(),
            license: "CC0".into(),
            license_url: String::new(),
            url: "https://x/test.js".into(),
            sha256: sha256_hex(code),
            size_bytes: code.len() as u64,
        };
        assert!(store(&dir, &item, b"var game = 1;").is_err());
        assert!(!describe(&item, "de", &dir).installed);
        store(&dir, &item, code).unwrap();
        let listed = describe(&item, "en", &dir);
        assert!(listed.installed && !listed.update);
        assert_eq!(listed.name, "Test");
        // The hub has a newer version: the old file stays, marked for update.
        let newer = RegistryItem {
            sha256: "f".repeat(64),
            ..item.clone()
        };
        assert!(describe(&newer, "de", &dir).update);
        let _ = fs::remove_dir_all(&dir);
    }
}
