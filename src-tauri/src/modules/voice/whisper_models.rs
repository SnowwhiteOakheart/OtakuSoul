//! Speech recognition models for the native whisper.cpp engine, downloaded on request from the
//! source (`ggerganov/whisper.cpp` on Hugging Face, MIT), pinned to a revision and checked by
//! SHA-256, so a user never has to look for a `.bin` file.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Emitter;
use ts_rs::TS;

use crate::modules::model_files::RemoteFile;

const REPO: &str = "ggerganov/whisper.cpp";
/// The revision the checksums belong to (the repository may change its files later).
const REVISION: &str = "5359861c739e955e79d9a303bcbc70fb988958b1";

struct WhisperModel {
    id: &'static str,
    file: RemoteFile,
    /// The one to offer first: good German at a size most computers handle.
    recommended: bool,
}

const MODELS: &[WhisperModel] = &[
    WhisperModel {
        id: "large-v3-turbo-q5_0",
        file: RemoteFile {
            repo: REPO,
            path: "ggml-large-v3-turbo-q5_0.bin",
            size: 574_041_195,
            sha256: Some("394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2"),
        },
        recommended: true,
    },
    WhisperModel {
        id: "small-q8_0",
        file: RemoteFile {
            repo: REPO,
            path: "ggml-small-q8_0.bin",
            size: 264_464_607,
            sha256: Some("49c8fb02b65e6049d5fa6c04f81f53b867b5ec9540406812c643f177317f779f"),
        },
        recommended: false,
    },
];

/// A whisper.cpp model the app can fetch, and where it is once it is there.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WhisperModelInfo {
    pub id: String,
    pub file_name: String,
    #[ts(type = "number")]
    pub size_bytes: u64,
    pub recommended: bool,
    /// The downloaded file; `None` while it is not (completely) there.
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WhisperModelProgress {
    pub model_id: String,
    #[ts(type = "number")]
    pub downloaded_bytes: u64,
    #[ts(type = "number")]
    pub total_bytes: u64,
    pub finished: bool,
}

/// Event with the download's progress.
pub const WHISPER_PROGRESS_EVENT: &str = "whisper-model-progress";

static CANCEL: AtomicBool = AtomicBool::new(false);

fn models_dir() -> PathBuf {
    PathBuf::from(crate::modules::paths::resolve_app_paths().data_dir).join("stt-models")
}

fn model(id: &str) -> Result<&'static WhisperModel, String> {
    MODELS
        .iter()
        .find(|m| m.id == id)
        .ok_or_else(|| crate::err!("backend.stt.unknownModel", model = id))
}

/// The models on offer, with the path of those already downloaded.
pub fn list_whisper_models() -> Vec<WhisperModelInfo> {
    let dir = models_dir();
    MODELS
        .iter()
        .map(|m| WhisperModelInfo {
            id: m.id.to_string(),
            file_name: m.file.file_name().to_string(),
            size_bytes: m.file.size,
            recommended: m.recommended,
            path: m
                .file
                .is_complete(&dir)
                .then(|| m.file.path_in(&dir).to_string_lossy().into_owned()),
        })
        .collect()
}

pub fn cancel_whisper_download() {
    CANCEL.store(true, Ordering::SeqCst);
}

/// Downloads `id` (resuming a part already there) and returns the file's path.
pub async fn download_whisper_model<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    id: &str,
) -> Result<String, String> {
    let m = model(id)?;
    let dir = models_dir();
    let target = m.file.path_in(&dir);
    if m.file.is_complete(&dir) {
        return Ok(target.to_string_lossy().into_owned());
    }
    CANCEL.store(false, Ordering::SeqCst);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| crate::err!("backend.common.dirCreate", error = e))?;
    let client = crate::modules::model_files::http_client()?;
    let emit = |bytes: u64, finished: bool| {
        let _ = app.emit(
            WHISPER_PROGRESS_EVENT,
            WhisperModelProgress {
                model_id: m.id.to_string(),
                downloaded_bytes: bytes,
                total_bytes: m.file.size,
                finished,
            },
        );
    };
    let url = format!(
        "https://huggingface.co/{REPO}/resolve/{REVISION}/{}",
        m.file.path
    );
    crate::modules::model_files::download_file_from(
        &client,
        &url,
        &m.file,
        &target,
        &CANCEL,
        &|bytes| emit(bytes, false),
    )
    .await?;
    emit(m.file.size, true);
    tracing::info!("Spracherkennungsmodell {} heruntergeladen", m.id);
    Ok(target.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_model_is_pinned_and_checked() {
        assert_eq!(MODELS.iter().filter(|m| m.recommended).count(), 1);
        for m in MODELS {
            assert_eq!(m.file.sha256.map(str::len), Some(64), "{}", m.id);
            assert!(m.file.path.starts_with("ggml-") && m.file.path.ends_with(".bin"));
        }
        assert!(model("nope").is_err());
    }
}
