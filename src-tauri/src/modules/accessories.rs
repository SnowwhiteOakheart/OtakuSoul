//! Accessories for 3D figures (halo, hat, glasses …), worn by the desktop pet on the head. A hub
//! category like the motion packs: never bundled, each `.glb` is loaded from the data repository
//! and checked (SHA-256); the registry ships with the app and is refreshed from the hub at start.
//!
//! An accessory is modelled in head units: origin at the head bone, y up, +z where the face
//! looks, 1 = from the head bone to the top of the head. The app scales and turns it per figure.

use crate::modules::paths::resolve_app_paths;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use tracing::info;
use ts_rs::TS;

const BUNDLED_REGISTRY: &str = include_str!("../../../presets/accessories_registry.json");
const REGISTRY_FILE: &str = "accessories_registry.json";
/// Where on the figure an accessory can sit.
const ANCHORS: [&str; 1] = ["head"];
/// No accessory is bigger than this (a few simple meshes).
const MAX_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize)]
struct Registry {
    version: u32,
    items: Vec<RegistryItem>,
}

#[derive(Debug, Clone, Deserialize)]
struct RegistryItem {
    id: String,
    /// Name per language (`de`, `en` …).
    name: BTreeMap<String, String>,
    author: String,
    license: String,
    #[serde(default)]
    license_url: String,
    #[serde(default)]
    source_url: String,
    anchor: String,
    file: String,
    url: String,
    sha256: String,
    size_bytes: u64,
}

/// An accessory as the hub and the pet menu show it.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct AccessoryItem {
    pub id: String,
    pub name: String,
    pub author: String,
    pub license: String,
    pub license_url: String,
    pub source_url: String,
    /// Where it sits (`head`).
    pub anchor: String,
    #[ts(type = "number")]
    pub size_bytes: u64,
    /// The downloaded file; `None` while it is not there.
    pub path: Option<String>,
}

pub(crate) fn accessories_dir() -> PathBuf {
    crate::modules::paths::base_dirs().1.join("accessories")
}

/// A plain `.glb` file name, an https source, a checksum, a sane size and a known place.
fn valid(item: &RegistryItem) -> bool {
    let name = Path::new(&item.file);
    let plain_id = !item.id.is_empty()
        && item
            .id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_');
    plain_id
        && !item.name.is_empty()
        && !item.file.contains(['/', '\\'])
        && !item.file.starts_with('.')
        && name
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("glb"))
        && item.url.starts_with("https://")
        && item.sha256.len() == 64
        && item
            .sha256
            .chars()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        && item.size_bytes > 0
        && item.size_bytes <= MAX_BYTES
        && ANCHORS.contains(&item.anchor.as_str())
}

/// Parses a registry and drops invalid items; `None` if nothing is left.
fn parse_registry(text: &str) -> Option<Registry> {
    let mut registry: Registry = serde_json::from_str(text).ok()?;
    registry.items.retain(valid);
    (!registry.items.is_empty()).then_some(registry)
}

/// The registry in use: the downloaded copy if it is newer than the shipped one.
fn registry(data_dir: &Path) -> Registry {
    let bundled = parse_registry(BUNDLED_REGISTRY).expect("shipped accessory registry is valid");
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
        tracing::debug!("Zubehör-Registry nicht geladen: {e}");
    }
}

fn describe(item: &RegistryItem, lang: &str, dir: &Path) -> AccessoryItem {
    let name = [lang, "en", "de"]
        .iter()
        .find_map(|l| item.name.get(*l))
        .or_else(|| item.name.values().next())
        .cloned()
        .unwrap_or_else(|| item.id.clone());
    let target = dir.join(&item.file);
    let complete = fs::metadata(&target).is_ok_and(|m| m.len() == item.size_bytes);
    AccessoryItem {
        id: item.id.clone(),
        name,
        author: item.author.clone(),
        license: item.license.clone(),
        license_url: item.license_url.clone(),
        source_url: item.source_url.clone(),
        anchor: item.anchor.clone(),
        size_bytes: item.size_bytes,
        path: complete.then(|| target.to_string_lossy().into_owned()),
    }
}

fn catalog_in(registry: &Registry, lang: &str, dir: &Path) -> Vec<AccessoryItem> {
    registry
        .items
        .iter()
        .map(|i| describe(i, lang, dir))
        .collect()
}

/// The offered accessories, with the path of those downloaded.
pub fn catalog(lang: &str) -> Vec<AccessoryItem> {
    let data_dir = PathBuf::from(resolve_app_paths().data_dir);
    catalog_in(&registry(&data_dir), lang, &accessories_dir())
}

fn find(id: &str) -> Result<RegistryItem, String> {
    let data_dir = PathBuf::from(resolve_app_paths().data_dir);
    registry(&data_dir)
        .items
        .into_iter()
        .find(|i| i.id == id)
        .ok_or_else(|| crate::err!("backend.accessory.unknown", name = id))
}

pub(crate) fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// Downloads an accessory into the accessories folder (checked against its SHA-256).
pub async fn download_accessory(id: &str, lang: &str) -> Result<AccessoryItem, String> {
    let item = find(id)?;
    let dir = accessories_dir();
    fs::create_dir_all(&dir).map_err(|e| crate::err!("backend.common.dirCreate", error = e))?;
    let target = dir.join(&item.file);
    if !fs::metadata(&target).is_ok_and(|m| m.len() == item.size_bytes) {
        info!("Lade Zubehör herunter: {} von {}", item.file, item.url);
        let client = reqwest::Client::builder()
            .connect_timeout(std::time::Duration::from_secs(30))
            .timeout(std::time::Duration::from_secs(120))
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
        if bytes.len() as u64 != item.size_bytes || sha256_hex(&bytes) != item.sha256 {
            return Err(crate::err!("backend.accessory.checksum", name = item.file));
        }
        let partial = dir.join(format!("{}.part", item.file));
        fs::write(&partial, &bytes)
            .map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;
        fs::rename(&partial, &target)
            .map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;
    }
    Ok(describe(&item, lang, &dir))
}

/// Removes a downloaded accessory.
pub fn delete_accessory(id: &str) -> Result<(), String> {
    let item = find(id)?;
    let target = accessories_dir().join(&item.file);
    if target.is_file() {
        fs::remove_file(&target).map_err(|e| crate::err!("backend.common.delete", error = e))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_shipped_registry_is_valid() {
        let registry = parse_registry(BUNDLED_REGISTRY).unwrap();
        assert!(registry.items.len() >= 4);
        assert!(registry.items.iter().all(valid));
        for item in &registry.items {
            for lang in ["de", "en", "ru", "ja"] {
                assert!(
                    item.name.contains_key(lang),
                    "{} ohne Namen in {lang}",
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
            {{"id":"a","name":{{"de":"A"}},"author":"x","license":"CC0","anchor":"head","file":"../evil.glb","url":"https://x/e","sha256":"{sha}","size_bytes":1}},
            {{"id":"b","name":{{"de":"B"}},"author":"x","license":"CC0","anchor":"tail","file":"b.glb","url":"https://x/b","sha256":"{sha}","size_bytes":1}},
            {{"id":"c","name":{{"de":"C"}},"author":"x","license":"CC0","anchor":"head","file":"c.glb","url":"http://x/c","sha256":"{sha}","size_bytes":1}},
            {{"id":"d","name":{{"de":"D"}},"author":"x","license":"CC0","anchor":"head","file":"d.glb","url":"https://x/d","sha256":"{sha}","size_bytes":3}}]}}"#
        );
        let registry = parse_registry(&text).unwrap();
        assert_eq!(registry.items.len(), 1);
        assert_eq!(registry.items[0].id, "d");
    }

    #[test]
    fn installed_needs_the_whole_file() {
        let dir =
            std::env::temp_dir().join(format!("otakusoul-accessories-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let registry = parse_registry(BUNDLED_REGISTRY).unwrap();
        let item = &registry.items[0];
        assert!(describe(item, "de", &dir).path.is_none());
        fs::write(dir.join(&item.file), b"x").unwrap();
        assert!(describe(item, "de", &dir).path.is_none());
        fs::write(dir.join(&item.file), vec![0u8; item.size_bytes as usize]).unwrap();
        assert!(describe(item, "en", &dir).path.is_some());
        let _ = fs::remove_dir_all(&dir);
    }
}
