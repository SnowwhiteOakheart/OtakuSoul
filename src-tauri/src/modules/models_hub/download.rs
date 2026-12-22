//! Downloads of GGUF files (single or split), checked, resumable and cancellable.

use super::{DownloadProgressEvent, HfGgufPart, estimate_eta, verify_download};
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use std::path::PathBuf;
use tauri::Emitter;
use tokio::io::AsyncWriteExt;
use tracing::info;

/// GGUF downloads the user stopped, by file name; the download loop checks it per chunk.
static CANCELLED_DOWNLOADS: std::sync::LazyLock<
    parking_lot::Mutex<std::collections::HashSet<String>>,
> = std::sync::LazyLock::new(Default::default);

/// GGUF downloads in progress, by file name, so the same model never downloads twice at once.
static ACTIVE_DOWNLOADS: std::sync::LazyLock<
    parking_lot::Mutex<std::collections::HashSet<String>>,
> = std::sync::LazyLock::new(Default::default);

/// Marks a download as running while it lives.
pub(super) struct ActiveDownload(String);

impl ActiveDownload {
    pub(super) fn claim(name: &str) -> Option<Self> {
        ACTIVE_DOWNLOADS
            .lock()
            .insert(name.to_string())
            .then(|| Self(name.to_string()))
    }
}

impl Drop for ActiveDownload {
    fn drop(&mut self) {
        ACTIVE_DOWNLOADS.lock().remove(&self.0);
    }
}

/// Stops the running download of `filename`; its partial file is removed.
pub fn cancel_gguf_download(filename: &str) {
    if let Some(name) = std::path::Path::new(filename)
        .file_name()
        .and_then(|n| n.to_str())
    {
        CANCELLED_DOWNLOADS.lock().insert(name.to_string());
    }
}

/// Downloads a GGUF model into the models folder and returns the path to load: the file itself,
/// or the first part of a model split into `parts`. All parts are verified before any of them
/// appears in the folder, so a failed download never leaves half a model behind.
pub async fn download_gguf_file<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    download_url: &str,
    target_filename: &str,
    expected_size: u64,
    expected_sha256: Option<&str>,
    parts: &[HfGgufPart],
) -> Result<String, String> {
    let dir = PathBuf::from(crate::modules::paths::resolve_app_paths().bundled_models_dir);
    download_gguf_into(
        app,
        &dir,
        download_url,
        target_filename,
        expected_size,
        expected_sha256,
        parts,
    )
    .await
}

/// [`download_gguf_file`] into `target_dir`.
pub(super) async fn download_gguf_into<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    target_dir: &std::path::Path,
    download_url: &str,
    target_filename: &str,
    expected_size: u64,
    expected_sha256: Option<&str>,
    parts: &[HfGgufPart],
) -> Result<String, String> {
    let parts = if parts.is_empty() {
        vec![HfGgufPart {
            filename: target_filename.to_string(),
            size_bytes: expected_size,
            sha256: expected_sha256.map(str::to_string),
            download_url: download_url.to_string(),
        }]
    } else {
        parts.to_vec()
    };

    let safe_name = |filename: &str| {
        PathBuf::from(filename)
            .file_name()
            .and_then(|name| name.to_str())
            .map(str::to_string)
            .ok_or_else(|| crate::err!("backend.models.invalidFilename"))
    };
    // Progress and cancelling go by the name of the whole model (its first part).
    let progress_name = safe_name(target_filename)?;
    let Some(_active) = ActiveDownload::claim(&progress_name) else {
        return Err(crate::err!("backend.models.downloadRunning"));
    };
    std::fs::create_dir_all(target_dir).map_err(|e| e.to_string())?;

    let mut dest_paths = Vec::with_capacity(parts.len());
    for part in &parts {
        let url = reqwest::Url::parse(&part.download_url)
            .map_err(|error| crate::err!("backend.common.downloadFailed", error = error))?;
        if url.scheme() != "https" || url.host_str() != Some("huggingface.co") {
            return Err(crate::err!(
                "backend.common.downloadFailed",
                error = "Nur HTTPS-Downloads von huggingface.co sind zulässig"
            ));
        }
        let dest_path = target_dir.join(safe_name(&part.filename)?);
        if dest_path.exists() {
            return Err(crate::err!(
                "backend.models.activate",
                error = format!("{} ist bereits installiert", dest_path.display())
            ));
        }
        dest_paths.push(dest_path);
    }

    // A stop from an earlier attempt must not end this one.
    CANCELLED_DOWNLOADS.lock().remove(&progress_name);
    let client = crate::modules::model_files::http_client()?;
    let mut progress = Progress {
        name: progress_name.clone(),
        done_bytes: 0,
        total_bytes: parts.iter().map(|p| p.size_bytes).sum(),
        start: std::time::Instant::now(),
        last_emit: std::time::Instant::now(),
    };
    let emit = |event: DownloadProgressEvent| {
        let _ = app.emit("model-download-progress", event);
    };
    let mut downloaded = Vec::with_capacity(parts.len());
    for (part, dest_path) in parts.iter().zip(&dest_paths) {
        let partial = download_part(&emit, &client, part, dest_path, &mut progress).await?;
        downloaded.push(partial);
    }

    // hard_link fails if the destination appeared while downloading, so an existing
    // model is never replaced by a concurrent download.
    for (i, (partial, dest_path)) in downloaded.iter().zip(&dest_paths).enumerate() {
        if let Err(e) = tokio::fs::hard_link(&partial.0, dest_path).await {
            for linked in &dest_paths[..i] {
                let _ = std::fs::remove_file(linked);
            }
            return Err(crate::err!("backend.models.activate", error = e));
        }
    }

    let _ = app.emit(
        "model-download-progress",
        DownloadProgressEvent {
            filename: progress_name,
            downloaded_bytes: progress.done_bytes,
            total_bytes: progress.total_bytes.max(progress.done_bytes),
            percent: 100.0,
            speed_mbps: 0.0,
            eta_seconds: None,
            finished: true,
            error: None,
        },
    );

    let model_path = &dest_paths[0];
    info!("GGUF-Download abgeschlossen: {:?}", model_path);
    Ok(model_path.to_string_lossy().to_string())
}

/// Progress of a whole model download over all its parts.
pub(super) struct Progress {
    pub(super) name: String,
    /// Bytes of the parts already finished.
    pub(super) done_bytes: u64,
    pub(super) total_bytes: u64,
    pub(super) start: std::time::Instant,
    pub(super) last_emit: std::time::Instant,
}

impl Progress {
    /// Progress with `part_bytes` of the current part on disk, `fresh_bytes` of them loaded in
    /// this run (speed and remaining time leave out what an earlier run left behind).
    fn event(&self, part_bytes: u64, fresh_bytes: u64) -> DownloadProgressEvent {
        let all_bytes = self.done_bytes + part_bytes;
        let fresh = self.done_bytes + fresh_bytes;
        let elapsed_secs = self.start.elapsed().as_secs_f32().max(0.001);
        let percent = if self.total_bytes > 0 {
            (all_bytes as f32 / self.total_bytes as f32) * 100.0
        } else {
            0.0
        };
        let remaining = self.total_bytes.saturating_sub(all_bytes);
        DownloadProgressEvent {
            filename: self.name.clone(),
            downloaded_bytes: all_bytes,
            total_bytes: self.total_bytes,
            percent,
            speed_mbps: (fresh as f32 / (1024.0 * 1024.0)) / elapsed_secs,
            eta_seconds: estimate_eta(fresh, fresh + remaining, elapsed_secs),
            finished: false,
            error: None,
        }
    }
}

/// Downloads a large part over several connections into `<file>.part` (see
/// [`segmented_download`]). A dropped connection keeps the ranges for the next attempt, a cancel
/// removes them. `Ok(None)` when the server ignores ranges.
async fn download_part_segmented(
    emit: &(impl Fn(DownloadProgressEvent) + Sync),
    client: &reqwest::Client,
    part: &HfGgufPart,
    dest_path: &std::path::Path,
    progress: &mut Progress,
) -> Result<Option<PartialDownload>, String> {
    use crate::modules::segmented_download::{self, Outcome, SegmentError};
    let file_name = dest_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default()
        .to_string();
    let partial_path = dest_path.with_file_name(format!("{file_name}.part"));
    let earlier = segmented_download::partial_bytes(&partial_path).min(part.size_bytes);
    let outcome = {
        let progress = &*progress;
        segmented_download::download(
            client,
            &part.download_url,
            &partial_path,
            part.size_bytes,
            &|| CANCELLED_DOWNLOADS.lock().contains(&progress.name),
            &|bytes| emit(progress.event(bytes, bytes.saturating_sub(earlier))),
        )
        .await
    };
    let sha256 = match outcome {
        Ok(Outcome::Done { sha256 }) => sha256,
        Ok(Outcome::NoRanges) => return Ok(None),
        Err(SegmentError::Cancelled) => {
            CANCELLED_DOWNLOADS.lock().remove(&progress.name);
            segmented_download::remove_partial(&partial_path);
            return Err(crate::err!("backend.models.downloadCancelled"));
        }
        Err(SegmentError::Status(status)) => {
            return Err(crate::err!(
                "backend.common.downloadStatus",
                status = status
            ));
        }
        Err(SegmentError::Interrupted(error)) => {
            return Err(crate::err!(
                "backend.common.downloadInterrupted",
                error = error
            ));
        }
        Err(SegmentError::Io(error)) => {
            return Err(crate::err!("backend.common.fileWrite", error = error));
        }
    };
    // From here the guard removes the file if anything still goes wrong.
    let partial = PartialDownload(partial_path);
    verify_download(
        &file_name,
        part.size_bytes,
        part.size_bytes,
        part.sha256.as_deref(),
        &sha256,
    )?;
    progress.done_bytes += part.size_bytes;
    Ok(Some(partial))
}

/// Asks for the rest of `part` from byte `from` after a dropped connection, waiting a little
/// longer each time; gives up after [`MAX_RESUMES`] attempts in a row or on a cancel.
async fn resume_part(
    client: &reqwest::Client,
    part: &HfGgufPart,
    from: u64,
    resumes: &mut u32,
    name: &str,
    mut error: String,
) -> Result<reqwest::Response, String> {
    use crate::modules::model_files::{MAX_RESUMES, resume_delay};
    loop {
        *resumes += 1;
        if *resumes > MAX_RESUMES {
            return Err(crate::err!(
                "backend.common.downloadInterrupted",
                error = error
            ));
        }
        tracing::warn!(
            "Download von {name} unterbrochen ({error}), setze bei {from} Bytes fort (Versuch {resumes})"
        );
        tokio::time::sleep(resume_delay(*resumes)).await;
        if CANCELLED_DOWNLOADS.lock().remove(name) {
            return Err(crate::err!("backend.models.downloadCancelled"));
        }
        match client
            .get(&part.download_url)
            .header("User-Agent", "OtakuSoul-Desktop-Client")
            .header(reqwest::header::RANGE, format!("bytes={from}-"))
            .send()
            .await
        {
            Ok(response) if response.status() == reqwest::StatusCode::PARTIAL_CONTENT => {
                return Ok(response);
            }
            // Without range support a resume cannot work; trying again would not help.
            Ok(response) if response.status().is_success() => {
                return Err(crate::err!(
                    "backend.common.downloadInterrupted",
                    error = error
                ));
            }
            Ok(response) => error = format!("HTTP {}", response.status()),
            Err(e) => error = e.to_string(),
        }
    }
}

/// Downloads and verifies one file into a partial file next to `dest_path`; the returned guard
/// removes it again once the caller has linked it into place (or given up). A dropped
/// connection resumes where it stopped.
pub(super) async fn download_part(
    emit: &(impl Fn(DownloadProgressEvent) + Sync),
    client: &reqwest::Client,
    part: &HfGgufPart,
    dest_path: &std::path::Path,
    progress: &mut Progress,
) -> Result<PartialDownload, String> {
    // Hugging Face limits each connection; large parts come over several at once.
    if part.size_bytes >= crate::modules::segmented_download::min_size()
        && let Some(partial) =
            download_part_segmented(emit, client, part, dest_path, progress).await?
    {
        return Ok(partial);
    }
    let response = client
        .get(&part.download_url)
        .header("User-Agent", "OtakuSoul-Desktop-Client")
        .send()
        .await
        .map_err(|e| crate::err!("backend.common.downloadFailed", error = e))?;

    if !response.status().is_success() {
        return Err(crate::err!(
            "backend.common.downloadStatus",
            status = response.status()
        ));
    }

    let expected_size = part.size_bytes;
    let content_length = response.content_length().unwrap_or(0);
    if expected_size > 0 && content_length > 0 && expected_size != content_length {
        return Err(crate::err!(
            "backend.common.downloadInterrupted",
            error = format!("Erwartet: {expected_size} Bytes, Antwort: {content_length} Bytes")
        ));
    }
    let total_bytes = if expected_size > 0 {
        expected_size
    } else {
        content_length
    };
    if total_bytes == 0 && part.sha256.is_none() {
        return Err(crate::err!(
            "backend.common.downloadInterrupted",
            error = "Dateigröße und Prüfsumme fehlen"
        ));
    }
    if expected_size == 0 {
        progress.total_bytes += total_bytes;
    }

    let file_name = dest_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default();
    let partial_path =
        dest_path.with_file_name(format!("{file_name}.{}.part", rand::random::<u64>()));
    let mut file = tokio::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&partial_path)
        .await
        .map_err(|e| crate::err!("backend.common.fileCreate", error = e))?;
    let partial = PartialDownload(partial_path);

    let mut response = response;
    let mut hasher = Sha256::new();
    let mut downloaded_bytes = 0u64;
    let mut resumes = 0u32;
    let mut resumed_at = 0u64;

    loop {
        let mut stream = response.bytes_stream();
        let mut interrupted = None;
        while let Some(chunk_res) = stream.next().await {
            if CANCELLED_DOWNLOADS.lock().remove(&progress.name) {
                return Err(crate::err!("backend.models.downloadCancelled"));
            }
            let chunk = match chunk_res {
                Ok(chunk) => chunk,
                Err(e) => {
                    interrupted = Some(e.to_string());
                    break;
                }
            };
            file.write_all(&chunk)
                .await
                .map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;

            hasher.update(&chunk);
            downloaded_bytes += chunk.len() as u64;
            if total_bytes > 0 && downloaded_bytes > total_bytes {
                return Err(crate::err!(
                    "backend.common.downloadInterrupted",
                    error = format!("Datei ist größer als die erwarteten {total_bytes} Bytes")
                ));
            }

            if progress.last_emit.elapsed() >= std::time::Duration::from_millis(400) {
                emit(progress.event(downloaded_bytes, downloaded_bytes));
                progress.last_emit = std::time::Instant::now();
            }
        }
        // A connection that ends early counts as dropped, too.
        let error = match interrupted {
            Some(error) => error,
            None if total_bytes > 0 && downloaded_bytes < total_bytes => {
                format!("Verbindung nach {downloaded_bytes} von {total_bytes} Bytes beendet")
            }
            None => break,
        };
        // Progress since the last resume starts the count of attempts in a row again.
        if downloaded_bytes > resumed_at {
            resumes = 0;
        }
        resumed_at = downloaded_bytes;
        response = resume_part(
            client,
            part,
            downloaded_bytes,
            &mut resumes,
            &progress.name,
            error,
        )
        .await?;
    }

    file.flush()
        .await
        .map_err(|e| crate::err!("backend.models.finish", error = e))?;
    drop(file);
    let actual_sha256: String = hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    verify_download(
        file_name,
        downloaded_bytes,
        total_bytes,
        part.sha256.as_deref(),
        &actual_sha256,
    )?;
    progress.done_bytes += downloaded_bytes;
    Ok(partial)
}

pub(super) struct PartialDownload(pub(super) PathBuf);

impl Drop for PartialDownload {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}
