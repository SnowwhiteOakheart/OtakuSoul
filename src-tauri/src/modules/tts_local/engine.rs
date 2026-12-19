use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

use super::catalog::{
    PresetVoice, Role, TtsModel, catalog_model, is_installed, models_dir, voices_dir,
};
use super::cloning::{ClonedVoice, clone_voice_name, list_cloned_voices};
use super::downloads::ensure_allowed;
use super::higgs;
use super::models::{VoicePrompt, design_description, load_settings};

const TTS_PORT: u16 = 48598;
/// Tries per sentence when Higgs misses the end of it.
const HIGGS_ATTEMPTS: u32 = 4;
const READY_TIMEOUT: Duration = Duration::from_secs(300);

struct SpeechProcess {
    child: Child,
    model_id: String,
    spoken_disclaimer: bool,
}

pub struct LocalTtsEngine {
    process: Mutex<Option<SpeechProcess>>,
    logs: Arc<Mutex<std::collections::VecDeque<String>>>,
    busy: Mutex<()>,
    /// Held shared by every synthesis and exclusively by a casting run, so a chat reply cannot
    /// swap the speech model in between (each swap restarts the server).
    session: tokio::sync::RwLock<()>,
    /// VRAM of the speech model used last in this session, kept after it is unloaded so the
    /// chat model leaves room for it.
    reserved_vram_mb: AtomicU64,
}

/// The one speech engine of the app (synthesis is called from chat and the web server).
pub fn engine() -> &'static LocalTtsEngine {
    static ENGINE: OnceLock<LocalTtsEngine> = OnceLock::new();
    ENGINE.get_or_init(|| LocalTtsEngine {
        process: Mutex::new(None),
        logs: Arc::new(Mutex::new(std::collections::VecDeque::with_capacity(60))),
        busy: Mutex::new(()),
        session: tokio::sync::RwLock::new(()),
        reserved_vram_mb: AtomicU64::new(0),
    })
}

/// How a character's `voice_id` is sent to the server.
#[derive(Debug, PartialEq)]
pub(super) enum VoiceChoice {
    /// The model's built-in voice.
    Default,
    /// A voice name the server resolves itself: a built-in speaker (`vivian`) or a voice pack
    /// file in the voice folder (`kokoro-voice-df_eva.gguf`).
    Preset(String),
    Clone(ClonedVoice),
}

pub(super) fn resolve_voice(model: &TtsModel, voice_id: &str) -> Result<VoiceChoice, String> {
    if let Some(id) = voice_id.strip_prefix("clone:") {
        if !model.cloning {
            return Err(crate::err!("backend.tts.noCloning", model = model.name));
        }
        return list_cloned_voices()
            .into_iter()
            .find(|v| v.id == id)
            .map(VoiceChoice::Clone)
            .ok_or_else(|| crate::err!("backend.tts.unknownVoice", voice = id));
    }
    if let Some(key) = voice_id.strip_prefix("cast:") {
        return super::casting::cast_clone(key)
            .filter(|_| model.cloning)
            .map(VoiceChoice::Clone)
            .ok_or_else(|| crate::err!("backend.tts.unknownVoice", voice = key));
    }
    let preset = voice_id.strip_prefix("preset:").unwrap_or(voice_id);
    if model.needs_clone {
        return Err(crate::err!("backend.tts.needsClone", model = model.name));
    }
    match model
        .voices
        .iter()
        .find(|v| v.id == preset)
        .or(model.voices.first())
    {
        Some(PresetVoice {
            file: Some(file), ..
        }) => Ok(VoiceChoice::Preset(file.to_string())),
        Some(PresetVoice { id, file: None, .. }) if *id != "default" => {
            Ok(VoiceChoice::Preset(id.to_string()))
        }
        _ => Ok(VoiceChoice::Default),
    }
}

/// Environment and arguments of `crispasr --server` for `model`.
fn crispasr_args(cmd: &mut Command, backend: &str, model: &TtsModel, spoken_disclaimer: bool) {
    // F5's text embedding runs on the CPU by default and makes it very slow; on CUDA the
    // GPU path is several times faster (CrispASR issue #294, opt-in since 0.8.x).
    if model.backend == "f5-tts" && backend.starts_with("cuda") {
        cmd.env("CRISPASR_F5_EMBED_GPU", "1");
    }
    // TADA clones a reference WAV on the fly only with this opt-in (CrispASR #201).
    if model.backend.starts_with("tada") {
        cmd.env("CRISPASR_TADA_WAV_CLONE", "1");
        // One noise draw per token can rush or drop whole phrases (GPU test: a German clone
        // lost its first sentence); best-of-4 is far steadier and costs little.
        cmd.env("CRISPASR_TADA_NUM_CANDIDATES", "4");
    }

    // Kokoro resolves voice packs relative to the working directory instead of
    // `--voice-dir`, so the server runs inside the voice folder.
    let dir = models_dir();
    cmd.current_dir(voices_dir());
    cmd.arg("--server")
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(TTS_PORT.to_string())
        .arg("--backend")
        .arg(model.backend)
        .arg("--voice-dir")
        .arg(voices_dir());
    for file in model.files {
        match file.role {
            Role::Main => {
                cmd.arg("-m").arg(file.file.path_in(&dir));
            }
            Role::Codec => {
                cmd.arg("--codec-model").arg(file.file.path_in(&dir));
            }
            Role::Extra => {}
        }
    }
    if let Some(lang) = model.start_language {
        cmd.arg("-l").arg(lang);
    }
    if !spoken_disclaimer {
        // Turning the spoken label off means the user takes over the marking duty.
        cmd.arg("--no-spoken-disclaimer")
            .arg("--accept-marking-responsibility");
    }
}

/// Arguments of `audiocpp_server` for `model`; the model itself is named in a config file.
async fn audiocpp_args(
    cmd: &mut Command,
    binary: &Path,
    backend: &str,
    model: &TtsModel,
) -> Result<(), String> {
    let dir = models_dir();
    let main = model
        .files
        .iter()
        .find(|f| f.role == Role::Main)
        .ok_or_else(|| crate::err!("backend.tts.notInstalled", model = model.name))?;
    let backend = backend.split('-').next().unwrap_or("cpu");
    let config = serde_json::json!({
        "backend": backend,
        "lazy_load": false,
        "models": [{
            "id": model.id,
            "family": model.backend,
            "path": main.file.path_in(&dir),
            "task": "clon",
            "mode": "offline",
        }],
    });
    let path = dir.join("audiocpp-server.json");
    std::fs::write(&path, config.to_string())
        .map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;
    cmd.arg("--config")
        .arg(path)
        .arg("--no-ui")
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(TTS_PORT.to_string())
        .arg("--backend")
        .arg(backend);
    // Vulkan lists an integrated GPU first on many laptops, and the server takes the first one.
    if backend == "vulkan" {
        let listed = Command::new(binary)
            .args(["--backend", backend, "--list-devices", "--json"])
            .kill_on_drop(true)
            .output();
        if let Ok(Ok(output)) = tokio::time::timeout(Duration::from_secs(20), listed).await
            && let Some(device) = fastest_device(&String::from_utf8_lossy(&output.stdout), backend)
        {
            cmd.arg("--device").arg(device.to_string());
        }
    }
    Ok(())
}

/// Index of the dedicated GPU with the most memory in `--list-devices --json`, otherwise `None`
/// (the server's own choice).
pub(super) fn fastest_device(listing: &str, backend: &str) -> Option<u64> {
    let json: serde_json::Value = serde_json::from_str(&listing[listing.find('{')?..]).ok()?;
    json["devices"]
        .as_array()?
        .iter()
        .filter(|d| d["backend"] == backend && d["type"] == "gpu")
        .max_by_key(|d| d["memory"]["total_bytes"].as_u64().unwrap_or(0))?["index"]
        .as_u64()
}

impl LocalTtsEngine {
    pub async fn loaded_model(&self) -> Option<String> {
        let mut guard = self.process.lock().await;
        let running = guard
            .as_mut()
            .is_some_and(|p| matches!(p.child.try_wait(), Ok(None)));
        if !running {
            *guard = None;
        }
        guard.as_ref().map(|p| p.model_id.clone())
    }

    /// Estimated VRAM of the loaded speech model, 0 when none is running.
    pub async fn loaded_vram_mb(&self) -> u64 {
        self.loaded_model()
            .await
            .and_then(|id| catalog_model(&id).ok())
            .map_or(0, |m| m.vram_mb)
    }

    /// VRAM to keep free for the speech model in use, 0 before the first line was spoken.
    pub fn reserved_vram_mb(&self) -> u64 {
        self.reserved_vram_mb.load(Ordering::Relaxed)
    }

    pub async fn stop(&self) {
        if let Some(mut process) = self.process.lock().await.take() {
            #[cfg(unix)]
            if let Some(pid) = process.child.id() {
                // SAFETY: plain signal to our own child process.
                unsafe {
                    libc::kill(pid as i32, libc::SIGTERM);
                }
            }
            tokio::select! {
                _ = process.child.wait() => {}
                _ = tokio::time::sleep(Duration::from_secs(5)) => {
                    let _ = process.child.kill().await;
                }
            }
            tracing::info!("Sprachserver gestoppt ({})", process.model_id);
        }
    }

    async fn ensure_server(&self, model: &TtsModel, spoken_disclaimer: bool) -> Result<(), String> {
        {
            let guard = self.process.lock().await;
            if let Some(p) = guard.as_ref()
                && p.model_id == model.id
                && p.spoken_disclaimer == spoken_disclaimer
            {
                drop(guard);
                if self.loaded_model().await.is_some() {
                    return Ok(());
                }
            }
        }
        self.stop().await;

        let higgs = model.is_higgs();
        let runtime = crate::modules::runtimes::installed(model.runtime()).ok_or_else(|| {
            if higgs {
                crate::err!("backend.tts.noAudiocpp", model = model.name)
            } else {
                crate::err!("backend.tts.noRuntime")
            }
        })?;
        if !is_installed(model) {
            return Err(crate::err!("backend.tts.notInstalled", model = model.name));
        }
        let dir = models_dir();
        std::fs::create_dir_all(voices_dir())
            .map_err(|e| crate::err!("backend.common.dirCreate", error = e))?;
        // Voice packs have to sit in the voice folder to be addressable by name.
        for voice in model.voices {
            if let Some(file) = voice.file {
                let target = voices_dir().join(file);
                if !target.is_file() {
                    std::fs::copy(dir.join(file), &target)
                        .map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;
                }
            }
        }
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
        let joined =
            std::env::join_paths(lib_dirs.into_iter().chain(std::env::split_paths(&existing)))
                .map_err(|e| crate::err!("backend.tts.startFailed", error = e))?;
        cmd.env(var, joined);

        if higgs {
            audiocpp_args(&mut cmd, &binary, &runtime.backend, model).await?;
        } else {
            crispasr_args(&mut cmd, &runtime.backend, model, spoken_disclaimer);
        }
        cmd.stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .kill_on_drop(true);
        #[cfg(target_os = "linux")]
        // SAFETY: prctl only affects the child that is about to exec.
        unsafe {
            cmd.pre_exec(|| {
                libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM);
                Ok(())
            });
        }

        // The chat model may hold the VRAM the speech model needs; it can make room.
        self.reserved_vram_mb
            .store(model.vram_mb, Ordering::Relaxed);
        crate::modules::llama_manager::make_room_for_speech(model.vram_mb).await;

        // A speech server left over from a crashed session would answer in place of this one,
        // maybe with the other engine.
        crate::modules::stale_servers::reap(
            TTS_PORT,
            &binary,
            Some(super::catalog::data_dir().join("runtimes")),
        )
        .await;

        tracing::info!("Starte Sprachserver mit {}", model.id);
        self.logs.lock().await.clear();
        let mut child = cmd
            .spawn()
            .map_err(|e| crate::err!("backend.tts.startFailed", error = e))?;
        for stream in [
            child
                .stdout
                .take()
                .map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Unpin + Send>),
            child
                .stderr
                .take()
                .map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Unpin + Send>),
        ]
        .into_iter()
        .flatten()
        {
            let logs = self.logs.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(stream).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    tracing::debug!(target: "speech_server", "{line}");
                    let mut guard = logs.lock().await;
                    if guard.len() >= 60 {
                        guard.pop_front();
                    }
                    guard.push_back(line);
                }
            });
        }
        *self.process.lock().await = Some(SpeechProcess {
            child,
            model_id: model.id.to_string(),
            spoken_disclaimer,
        });

        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(2))
            .build()
            .map_err(|e| crate::err!("backend.common.httpClient", error = e))?;
        let started = std::time::Instant::now();
        while started.elapsed() < READY_TIMEOUT {
            tokio::time::sleep(Duration::from_millis(400)).await;
            if self.loaded_model().await.is_none() {
                let logs = self.logs.lock().await.iter().cloned().collect::<Vec<_>>();
                let tail = logs[logs.len().saturating_sub(12)..].join("\n");
                return Err(crate::err!("backend.tts.crashed", logs = tail));
            }
            if client
                .get(format!("http://127.0.0.1:{TTS_PORT}/health"))
                .send()
                .await
                .is_ok_and(|r| r.status().is_success())
            {
                tracing::info!(
                    "Sprachserver bereit nach {:.1}s",
                    started.elapsed().as_secs_f32()
                );
                return Ok(());
            }
        }
        self.stop().await;
        Err(crate::err!("backend.tts.timeout"))
    }

    /// Synthesises `text` with `model_id` and the character's `voice_id`; returns WAV bytes.
    pub async fn synthesize(
        &self,
        model_id: &str,
        voice_id: &str,
        text: &str,
        language: &str,
        speed: f32,
    ) -> Result<Vec<u8>, String> {
        self.synthesize_with(
            model_id,
            voice_id,
            text,
            language,
            speed,
            VoicePrompt::default(),
        )
        .await
    }

    /// `synthesize` with a voice description for VoiceDesign models and a speaking style for
    /// models with style control. With a feeling and a casting for the description, a VoiceDesign
    /// voice speaks through the cloning model with the reference for that feeling (`casting.rs`).
    pub async fn synthesize_with(
        &self,
        model_id: &str,
        voice_id: &str,
        text: &str,
        language: &str,
        speed: f32,
        prompt: VoicePrompt<'_>,
    ) -> Result<Vec<u8>, String> {
        let VoicePrompt {
            description,
            style,
            feeling,
        } = prompt;
        let _session = self.session.read().await;
        let model = catalog_model(model_id)?;
        let settings = load_settings();
        let description = design_description(voice_id, &settings.designed_voices, description);
        if model.voice_design && description.is_empty() {
            return Err(crate::err!(
                "backend.tts.needsDescription",
                model = model.name
            ));
        }
        if model.voice_design
            && let Some(feeling) = feeling
            && let Some((cloner, reference)) =
                super::casting::cast_reference(model, &description, language, feeling)
        {
            return self
                .speak(
                    cloner,
                    &VoiceChoice::Clone(reference),
                    "",
                    "",
                    text,
                    language,
                    speed,
                    None,
                )
                .await;
        }
        let voice = resolve_voice(model, voice_id)?;
        self.speak(
            model,
            &voice,
            &description,
            style,
            text,
            language,
            speed,
            feeling,
        )
        .await
    }

    /// Holds the engine for a whole casting run (no other synthesis swaps the model meanwhile).
    pub(super) async fn exclusive(&self) -> tokio::sync::RwLockWriteGuard<'_, ()> {
        self.session.write().await
    }

    /// One request to the server for `model` (started as needed) with an already resolved voice.
    #[allow(clippy::too_many_arguments)]
    pub(super) async fn speak(
        &self,
        model: &TtsModel,
        voice: &VoiceChoice,
        description: &str,
        style: &str,
        text: &str,
        language: &str,
        speed: f32,
        feeling: Option<&str>,
    ) -> Result<Vec<u8>, String> {
        let _busy = self.busy.lock().await;
        ensure_allowed(model)?;
        let settings = load_settings();
        // Only CrispASR is started differently with the spoken label.
        self.ensure_server(model, settings.spoken_disclaimer || model.is_higgs())
            .await?;
        if model.is_higgs() {
            return self
                .speak_higgs(model, voice, text, language, speed, feeling, &settings)
                .await;
        }

        let mut body = serde_json::json!({
            "input": text,
            "language": language,
            "response_format": "wav",
            "speed": speed.clamp(0.5, 2.0),
        });
        if !settings.spoken_disclaimer {
            // The server only honours the opt-out with an attestation (CrispASR >= 0.8.22).
            body["spoken_disclaimer"] = false.into();
            body["marking_attestation"] =
                "The OtakuSoul user turned the spoken AI label off and discloses AI-generated audio themselves."
                    .into();
        }
        if model.voice_design && model.backend == "omnivoice" {
            // OmniVoice only knows a closed list of terms and rejects free text.
            body["instructions"] = super::voice_terms::omnivoice_instruct(description).into();
        } else if model.voice_design {
            body["instructions"] = description.into();
        } else if model.style_control && !style.trim().is_empty() {
            body["instructions"] = style.trim().into();
        }
        match voice {
            VoiceChoice::Default => {}
            // The server only accepts bare names, resolved against `--voice-dir`.
            VoiceChoice::Preset(name) => {
                body["voice"] = name.clone().into();
            }
            VoiceChoice::Clone(clone) => {
                body["voice"] = clone_voice_name(model, &clone.id).into();
                body["ref_text"] = clone.ref_text.clone().into();
                body["source_lang"] = clone.language.clone().into();
                body["consent_attestation"] = clone.consent_statement.clone().into();
            }
        }

        request_speech(&body).await
    }

    /// Higgs speaks sentence by sentence, see `higgs.rs`.
    #[allow(clippy::too_many_arguments)]
    async fn speak_higgs(
        &self,
        model: &TtsModel,
        voice: &VoiceChoice,
        text: &str,
        language: &str,
        speed: f32,
        feeling: Option<&str>,
        settings: &super::models::TtsLocalSettings,
    ) -> Result<Vec<u8>, String> {
        let VoiceChoice::Clone(clone) = voice else {
            return Err(crate::err!("backend.tts.needsClone", model = model.name));
        };
        let mut segments = higgs::segments(text, feeling, language, speed);
        if segments.is_empty() {
            return Err(crate::err!("backend.voice.nothingLeft"));
        }
        if settings.spoken_disclaimer && !super::casting::is_synthetic(clone) {
            segments.insert(0, higgs::spoken_label(language).to_string());
        }
        let reference = voices_dir().join(format!("{}.wav", clone.id));
        let mut parts = Vec::with_capacity(segments.len());
        for segment in &segments {
            let mut attempt = 1;
            let wav = loop {
                let body = serde_json::json!({
                    "model": model.id,
                    "input": segment,
                    "response_format": "wav",
                    "voice_ref": { "type": "path", "path": reference },
                    "reference_text": clone.ref_text,
                    "options": { "seed": attempt, "max_tokens": higgs::token_limit(segment) },
                });
                match request_speech(&body).await {
                    // The model missed the end of the sentence: another seed finds it.
                    Err(e) if attempt < HIGGS_ATTEMPTS && e.contains("max_tokens") => {
                        tracing::warn!("Higgs fand kein Satzende, Versuch {}", attempt + 1);
                        attempt += 1;
                    }
                    result => break result?,
                }
            };
            parts.push(wav);
        }
        higgs::join_wavs(&parts)
    }
}

/// One `POST /v1/audio/speech` to the running server; returns WAV bytes.
async fn request_speech(body: &serde_json::Value) -> Result<Vec<u8>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?;
    let response = client
        .post(format!("http://127.0.0.1:{TTS_PORT}/v1/audio/speech"))
        .json(body)
        .send()
        .await
        .map_err(|e| crate::err!("backend.tts.synthFailed", error = e))?;
    if !response.status().is_success() {
        let text = response.text().await.unwrap_or_default();
        return Err(crate::err!("backend.tts.synthFailed", error = text));
    }
    response
        .bytes()
        .await
        .map(|b| b.to_vec())
        .map_err(|e| crate::err!("backend.tts.synthFailed", error = e))
}

/// Synthesises for the voice settings of a character and returns a WAV data URL.
pub async fn synthesize_data_url(
    model_id: Option<&str>,
    voice_id: &str,
    text: &str,
    rate: &str,
    description: &str,
    style: &str,
    feeling: Option<&str>,
) -> Result<String, String> {
    let model_id = model_id
        .filter(|id| !id.trim().is_empty())
        .ok_or_else(|| crate::err!("backend.tts.noModel"))?;
    let language = crate::modules::content_lang::language_code(
        &crate::modules::content_lang::ContentLang::reply_language_name(),
    );
    let wav = engine()
        .synthesize_with(
            model_id,
            voice_id,
            text,
            &language,
            crate::modules::kokoro::rate_to_speed(rate),
            VoicePrompt {
                description,
                style,
                feeling,
            },
        )
        .await?;
    let b64 = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, wav);
    Ok(format!("data:audio/wav;base64,{b64}"))
}
