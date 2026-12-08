//! The Live2D Cubism Core (proprietary, © Live2D Inc.) is not shipped with OtakuSoul. The user
//! agrees to Live2D's license in the app, which then loads the file from Live2D's own server.
//! Only the exact pinned version runs: its SHA-256 is checked on download and on every read, and
//! the release CSP allows this one script by its hash (`tauri.conf.json`, `script-src`).

use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::time::Duration;

/// Live2D's own download of the Cubism Core for Web.
pub const CORE_URL: &str = "https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js";
/// SHA-256 of the pinned core (Cubism Core for Web, as served on 08.12.2026).
pub const CORE_SHA256: &str = "25ae938cb4fe282ce189b357bcc97e603d1e1f7ec78bf04150d401c23cdc792f";
/// The license the user agrees to before the download.
pub const LICENSE_URL: &str =
    "https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html";
/// Event to every window once the core is installed: viewers waiting for it render.
pub const INSTALLED_EVENT: &str = "live2d-core-installed";
/// The core is about 200 KB; anything far larger is not it.
const MAX_BYTES: usize = 4 * 1024 * 1024;

/// Where the core lives: `<data>/runtimes/live2d/`.
pub fn core_path() -> PathBuf {
    crate::modules::paths::base_dirs()
        .1
        .join("runtimes")
        .join("live2d")
        .join("live2dcubismcore.min.js")
}

/// Download source: Live2D, or (tests) `OTAKUSOUL_LIVE2D_CORE_URL`. The pinned hash makes any
/// other source harmless: it can only deliver the same file.
fn core_url() -> String {
    std::env::var("OTAKUSOUL_LIVE2D_CORE_URL")
        .ok()
        .filter(|url| !url.trim().is_empty())
        .unwrap_or_else(|| CORE_URL.to_string())
}

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// The core's text when the file is there and is the pinned version.
fn verified(bytes: Vec<u8>) -> Option<String> {
    (sha256_hex(&bytes) == CORE_SHA256)
        .then(|| String::from_utf8(bytes).ok())
        .flatten()
}

/// Whether the pinned core is installed.
pub fn is_installed() -> bool {
    std::fs::read(core_path()).ok().and_then(verified).is_some()
}

/// The installed core, byte for byte (the CSP hash covers exactly this text).
pub fn read_core() -> Result<String, String> {
    let bytes =
        std::fs::read(core_path()).map_err(|_| crate::err!("backend.live2dCore.missing"))?;
    verified(bytes).ok_or_else(|| crate::err!("backend.live2dCore.changed"))
}

/// Loads the core from Live2D, checks it and stores it. Nothing is kept unless it matches.
pub async fn install_core() -> Result<(), String> {
    let client = reqwest::Client::builder()
        .user_agent(concat!("OtakuSoul/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?;
    let resp = client
        .get(core_url())
        .send()
        .await
        .map_err(|e| crate::err!("backend.common.downloadFailed", error = e))?;
    if !resp.status().is_success() {
        return Err(crate::err!(
            "backend.common.downloadStatus",
            status = resp.status()
        ));
    }
    if resp
        .content_length()
        .is_some_and(|len| len as usize > MAX_BYTES)
    {
        return Err(crate::err!("backend.live2dCore.changed"));
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| crate::err!("backend.common.downloadRead", error = e))?;
    if bytes.len() > MAX_BYTES || verified(bytes.to_vec()).is_none() {
        // Live2D replaced the file: this version of the app only runs the one it knows.
        return Err(crate::err!("backend.live2dCore.changed"));
    }
    let target = core_path();
    if let Some(dir) = target.parent() {
        std::fs::create_dir_all(dir)
            .map_err(|e| crate::err!("backend.common.fileCreate", error = e))?;
    }
    let partial = target.with_extension("js.part");
    std::fs::write(&partial, &bytes)
        .map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;
    std::fs::rename(&partial, &target).map_err(|e| {
        let _ = std::fs::remove_file(&partial);
        crate::err!("backend.common.fileWrite", error = e)
    })?;
    tracing::info!("Live2D Cubism Core installiert: {}", target.display());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;

    #[test]
    fn release_csp_allows_exactly_the_pinned_core() {
        let digest: Vec<u8> = (0..CORE_SHA256.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&CORE_SHA256[i..i + 2], 16).unwrap())
            .collect();
        let source = format!(
            "'sha256-{}'",
            base64::engine::general_purpose::STANDARD.encode(digest)
        );
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        let csp = conf["app"]["security"]["csp"].as_str().unwrap();
        let script_src = csp
            .split(';')
            .map(str::trim)
            .find(|d| d.starts_with("script-src"))
            .unwrap();
        assert!(
            script_src.split_whitespace().any(|s| s == source),
            "{source} fehlt in script-src"
        );
        // The dev CSP keeps 'unsafe-inline' for Vite; a hash there would switch it off.
        let dev = conf["app"]["security"]["devCsp"].as_str().unwrap();
        assert!(!dev.contains(&source));
    }

    #[test]
    fn only_the_pinned_bytes_count() {
        assert!(verified(b"var Live2DCubismCore;".to_vec()).is_none());
        assert!(verified(Vec::new()).is_none());
        assert_eq!(CORE_SHA256.len(), 64);
    }
}
