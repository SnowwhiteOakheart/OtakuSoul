//! Speech recognition on the GPU: the native whisper.cpp model served by the app's CrispASR
//! (`crispasr --server`, a second process next to the one that speaks), kept loaded between
//! utterances. In-process whisper.cpp only runs on the CPU, where a short sentence with
//! large-v3-turbo takes ~7 s; the server answers in well under a second, so a spoken
//! conversation does not wait for it. Without a GPU build of CrispASR, or when the server
//! fails, the caller falls back to the in-process path.

use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

use super::models::SttConfig;

/// Port of the recognition server (next to llama 48596, sd 48597, speech/music 48598).
const STT_PORT: u16 = 48599;
const READY_TIMEOUT: Duration = Duration::from_secs(60);
/// Unused this long, the server ends and gives its video memory back.
const IDLE_STOP: Duration = Duration::from_secs(10 * 60);

struct Server {
    child: Child,
    model: String,
    last_used: Instant,
}

static SERVER: OnceLock<Mutex<Option<Server>>> = OnceLock::new();

fn server() -> &'static Mutex<Option<Server>> {
    SERVER.get_or_init(|| Mutex::new(None))
}

/// The CrispASR build to use: installed and not CPU-only (there it brings nothing).
fn gpu_runtime() -> Option<crate::modules::runtimes::RuntimeInfo> {
    crate::modules::runtimes::installed(crate::modules::runtimes::RuntimeKind::Crisp)
        .filter(|r| !r.backend.is_empty() && !r.backend.starts_with("cpu"))
}

/// Whether recognition with `config` goes through the GPU server.
pub fn usable(config: &SttConfig) -> bool {
    !config.whisper_model_path.trim().is_empty()
        && std::path::Path::new(&config.whisper_model_path).is_file()
        && gpu_runtime().is_some()
}

/// Ends the server (app exit, a model that needs the video memory).
pub async fn stop() {
    let Some(mut running) = server().lock().await.take() else {
        return;
    };
    let _ = running.child.kill().await;
    tracing::info!("Spracherkennung (crispasr) gestoppt");
}

fn alive(slot: &mut Option<Server>) -> bool {
    slot.as_mut()
        .is_some_and(|s| matches!(s.child.try_wait(), Ok(None)))
}

/// Starts the server for `model_path` unless it already runs with it; waits until it answers.
async fn ensure(model_path: &str) -> Result<(), String> {
    {
        let mut slot = server().lock().await;
        if alive(&mut slot) && slot.as_ref().is_some_and(|s| s.model == model_path) {
            if let Some(s) = slot.as_mut() {
                s.last_used = Instant::now();
            }
            return Ok(());
        }
    }
    stop().await;
    let runtime = gpu_runtime().ok_or_else(|| crate::err!("backend.tts.noRuntime"))?;
    let binary = PathBuf::from(&runtime.server_path);
    let mut cmd = Command::new(&binary);
    let mut lib_dirs: Vec<PathBuf> = runtime.library_dirs.iter().map(PathBuf::from).collect();
    if let Some(parent) = binary.parent() {
        lib_dirs.push(parent.to_path_buf());
    }
    let var = if cfg!(windows) {
        "PATH"
    } else {
        "LD_LIBRARY_PATH"
    };
    let existing = std::env::var_os(var).unwrap_or_default();
    let joined = std::env::join_paths(lib_dirs.into_iter().chain(std::env::split_paths(&existing)))
        .map_err(|e| crate::err!("backend.tts.startFailed", error = e))?;
    cmd.env(var, joined)
        .arg("--server")
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(STT_PORT.to_string())
        .arg("-m")
        .arg(model_path)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    #[cfg(windows)]
    {
        // No console window for the server.
        cmd.creation_flags(0x0800_0000);
    }
    #[cfg(target_os = "linux")]
    // SAFETY: prctl only affects the child that is about to exec.
    unsafe {
        cmd.pre_exec(|| {
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM);
            Ok(())
        });
    }
    tracing::info!("Starte Spracherkennung (crispasr) mit {model_path}");
    let child = cmd
        .spawn()
        .map_err(|e| crate::err!("backend.tts.startFailed", error = e))?;
    *server().lock().await = Some(Server {
        child,
        model: model_path.to_string(),
        last_used: Instant::now(),
    });
    watch_idle();

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?;
    let started = Instant::now();
    while started.elapsed() < READY_TIMEOUT {
        tokio::time::sleep(Duration::from_millis(200)).await;
        if !alive(&mut *server().lock().await) {
            stop().await;
            return Err(crate::err!("backend.tts.crashed", logs = ""));
        }
        if client
            .get(format!("http://127.0.0.1:{STT_PORT}/health"))
            .send()
            .await
            .is_ok_and(|r| r.status().is_success())
        {
            tracing::info!(
                "Spracherkennung bereit nach {:.1}s",
                started.elapsed().as_secs_f32()
            );
            return Ok(());
        }
    }
    stop().await;
    Err(crate::err!("backend.tts.timeout"))
}

/// Ends the server once it has been unused for [`IDLE_STOP`] (one watcher per start).
fn watch_idle() {
    tauri::async_runtime::spawn(async {
        loop {
            tokio::time::sleep(Duration::from_secs(60)).await;
            let mut slot = server().lock().await;
            if !alive(&mut slot) {
                return;
            }
            if slot
                .as_ref()
                .is_some_and(|s| s.last_used.elapsed() >= IDLE_STOP)
            {
                drop(slot);
                stop().await;
                return;
            }
        }
    });
}

/// Loads the model ahead of the first utterance (a conversation starts); errors only logged.
pub async fn warm(config: &SttConfig) {
    if usable(config)
        && let Err(e) = ensure(&config.whisper_model_path).await
    {
        tracing::warn!("Spracherkennung auf der GPU nicht gestartet: {e}");
    }
}

/// Recognises `wav` (16 kHz mono) on the server; language and prompt per request.
pub async fn transcribe(wav: Vec<u8>, config: &SttConfig) -> Result<String, String> {
    ensure(&config.whisper_model_path).await?;
    let part = reqwest::multipart::Part::bytes(wav)
        .file_name("recording.wav")
        .mime_str("audio/wav")
        .map_err(|e| crate::err!("backend.voice.sttMime", error = e))?;
    let mut form = reqwest::multipart::Form::new()
        .part("file", part)
        .text("response_format", "json");
    let language = config.language.trim();
    form = form.text(
        "language",
        if language.is_empty() {
            "auto".to_string()
        } else {
            language.to_string()
        },
    );
    if !config.prompt.trim().is_empty() {
        form = form.text("prompt", config.prompt.clone());
    }
    let response = reqwest::Client::new()
        .post(format!("http://127.0.0.1:{STT_PORT}/inference"))
        .timeout(Duration::from_secs(60))
        .multipart(form)
        .send()
        .await
        .map_err(|e| crate::err!("backend.voice.sttRequest", error = e))?;
    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|e| crate::err!("backend.voice.sttResponse", error = e))?;
    if let Some(s) = server().lock().await.as_mut() {
        s.last_used = Instant::now();
    }
    if !status.is_success() {
        return Err(crate::err!(
            "backend.voice.sttStatus",
            status = status,
            error = body
        ));
    }
    let json: serde_json::Value = serde_json::from_str(&body)
        .map_err(|e| crate::err!("backend.voice.sttResponse", error = e))?;
    Ok(json["text"].as_str().unwrap_or_default().trim().to_string())
}
