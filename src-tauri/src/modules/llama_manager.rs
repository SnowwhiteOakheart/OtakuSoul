use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{Mutex, RwLock};
use tracing::{error, info, warn};
use ts_rs::TS;

/// Video memory a start with every layer on the GPU needs (model, KV cache, runtime buffers
/// and a vision projector); `None` when only part of the model goes to the GPU.
fn vram_need(config: &LlamaServerConfig) -> Option<u64> {
    // `--cpu-moe` keeps the experts (most of an MoE model) in RAM: the full-model estimate
    // would turn away a start that fits. A real shortage still shows when the server fails.
    if config.cpu_moe {
        return None;
    }
    let layers = crate::modules::gguf::block_count(Path::new(&config.model_path))?;
    if config.gpu_layers < layers {
        return None;
    }
    let projector = config
        .mmproj_path
        .as_deref()
        .and_then(|p| std::fs::metadata(p).ok())
        .map_or(0, |m| m.len() / (1024 * 1024));
    let adapter = config
        .lora_path
        .as_deref()
        .and_then(|p| std::fs::metadata(p).ok())
        .map_or(0, |m| m.len() / (1024 * 1024));
    Some(
        crate::modules::hardware::estimate_llm_vram_mb(
            &config.model_path,
            layers,
            config.context_size,
            config.cache_type_k.as_deref(),
            config.cache_type_v.as_deref(),
        ) + projector
            + adapter,
    )
}

fn gb(mb: u64) -> String {
    format!("{:.1}", mb as f64 / 1024.0)
}

/// The translatable message about too little free video memory, with the programs using it.
/// `None` without a dedicated GPU to report on.
fn vram_report(
    need: Option<u64>,
    hardware: &crate::modules::hardware::HardwareInfo,
) -> Option<String> {
    let gpu = hardware.primary_gpu().filter(|g| !g.integrated)?;
    let users = crate::modules::hardware::gpu_memory_users()
        .into_iter()
        .filter(|(name, _)| !name.starts_with("llama-server"))
        .take(4)
        .map(|(name, mb)| format!("{name} ({} GB)", gb(mb)))
        .collect::<Vec<_>>();
    Some(crate::err!(
        "backend.server.notEnoughVram",
        needed = need.map_or_else(|| "?".to_string(), gb),
        free = gb(gpu.free_vram_mb),
        total = gb(gpu.total_vram_mb),
        users = if users.is_empty() {
            "–".to_string()
        } else {
            users.join(", ")
        },
    ))
}

/// Before a start: the model needs more video memory than is free right now.
fn vram_shortage(config: &LlamaServerConfig) -> Option<String> {
    let need = vram_need(config)?;
    let hardware = crate::modules::hardware::probe_hardware();
    let gpu = hardware
        .primary_gpu()
        .filter(|g| !g.integrated && g.free_vram_mb > 0)?;
    (need > gpu.free_vram_mb)
        .then(|| vram_report(Some(need), &hardware))
        .flatten()
}

/// Free VRAM of the dedicated GPU in MB; `None` without one or when the driver doesn't say.
fn free_vram_mb() -> Option<u64> {
    crate::modules::hardware::probe_hardware()
        .primary_gpu()
        .filter(|g| !g.integrated && g.free_vram_mb > 0)
        .map(|g| g.free_vram_mb)
}

/// Head room kept free beside the chat and the local speech model.
const SPEECH_MARGIN_MB: u64 = 512;

/// How a chat model start makes room for the local speech model (`crispasr`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct SpeechFit {
    /// Start with a q8_0 KV cache so both models stay loaded side by side.
    quantize_cache: bool,
    /// Stop `crispasr` first; it starts again by itself for the next line it has to speak.
    stop_speech: bool,
}

/// `need`/`need_q8`: VRAM of the chat model with the configured and with a q8_0 KV cache
/// (`None` when it can't be quantized); `free`: measured now, a running `crispasr` included;
/// `speech_loaded`: VRAM of that `crispasr`; `speech_reserve`: of the speech model in use.
fn fit_beside_speech(
    need: u64,
    need_q8: Option<u64>,
    free: u64,
    speech_loaded: u64,
    speech_reserve: u64,
) -> SpeechFit {
    let room = free + speech_loaded;
    let fits_with_speech = |n: u64| n + speech_reserve + SPEECH_MARGIN_MB <= room;
    let quantize_cache =
        speech_reserve > 0 && !fits_with_speech(need) && need_q8.is_some_and(fits_with_speech);
    let need = if quantize_cache {
        need_q8.unwrap_or(need)
    } else {
        need
    };
    SpeechFit {
        quantize_cache,
        stop_speech: speech_loaded > 0 && need > free && need <= room,
    }
}

/// The config with a q8_0 KV cache instead of f16; `None` when it is quantized already or
/// flash attention is off (llama.cpp needs it for a quantized V cache).
fn quantized_cache(config: &LlamaServerConfig) -> Option<LlamaServerConfig> {
    let f16 = |cache: &Option<String>| cache.as_deref().is_none_or(|t| t == "f16");
    (config.flash_attn && f16(&config.cache_type_k) && f16(&config.cache_type_v)).then(|| {
        LlamaServerConfig {
            cache_type_k: Some("q8_0".to_string()),
            cache_type_v: Some("q8_0".to_string()),
            ..config.clone()
        }
    })
}

/// The config llama.cpp can start: a quantized V cache needs flash attention, so without it
/// the V cache stays f16 (a quantized K cache works either way).
fn supported_cache(mut config: LlamaServerConfig) -> LlamaServerConfig {
    let quantized = |cache: &Option<String>| {
        cache
            .as_deref()
            .is_some_and(|t| !t.is_empty() && !t.starts_with('f') && !t.starts_with("bf"))
    };
    if !config.flash_attn && quantized(&config.cache_type_v) {
        info!(
            "Flash Attention aus: V-Cache läuft mit f16 statt {:?}",
            config.cache_type_v
        );
        config.cache_type_v = Some("f16".to_string());
    }
    config
}

static SHARED: std::sync::OnceLock<Arc<LlamaServerManager>> = std::sync::OnceLock::new();

/// Makes the app's chat server reachable for [`make_room_for_speech`].
pub fn register_shared(manager: &Arc<LlamaServerManager>) {
    let _ = SHARED.set(manager.clone());
}

/// Before `crispasr` starts: when it doesn't fit beside the running chat model but would with
/// a q8_0 KV cache, restart the chat model that way once its current reply is finished.
pub async fn make_room_for_speech(speech_mb: u64) {
    let Some(llama) = SHARED.get() else { return };
    let Some(config) = llama.running_config().await else {
        return;
    };
    let Some(quantized) = quantized_cache(&config) else {
        return;
    };
    let check = config.clone();
    let worth_it = tokio::task::spawn_blocking(move || {
        let need = vram_need(&check)?;
        let need_q8 = vram_need(&quantized)?;
        // The chat model's share counts as free: it is what a restart hands back first.
        let fit = fit_beside_speech(need, Some(need_q8), free_vram_mb()? + need, 0, speech_mb);
        Some(fit.quantize_cache)
    })
    .await
    .ok()
    .flatten()
    .unwrap_or(false);
    if !worth_it {
        return;
    }
    if !llama.wait_until_idle(config.port).await {
        warn!("Chat-Modell bleibt beschäftigt; Sprachausgabe startet ohne Platz zu schaffen");
        return;
    }
    info!("Starte Chat-Modell mit q8_0-KV-Cache neu, damit die Sprachausgabe daneben passt");
    // `start` sees the speech model in use and picks the quantized cache itself.
    if let Err(e) = llama.start(config).await {
        warn!("Chat-Modell konnte für die Sprachausgabe nicht neu starten: {e}");
    }
}

/// llama.cpp aborted because the GPU ran out of memory (CUDA, Vulkan, ROCm).
fn is_vram_failure(logs: &str) -> bool {
    const SIGNS: [&str; 5] = [
        "unable to allocate CUDA",
        "cudaMalloc failed",
        "ErrorOutOfDeviceMemory",
        "out of memory",
        "failed to allocate ROCm",
    ];
    SIGNS.iter().any(|sign| logs.contains(sign))
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LlamaServerConfig {
    pub binary_path: Option<String>,
    pub model_path: String,
    pub port: u16,
    pub context_size: u32,
    pub gpu_layers: u32,
    pub threads: Option<u32>,
    pub flash_attn: bool,
    #[serde(default)]
    pub reasoning_mode: bool,
    #[serde(default)]
    pub thinking_budget: Option<i32>,
    #[serde(default)]
    pub batch_size: Option<u32>,
    #[serde(default)]
    pub ubatch_size: Option<u32>,
    #[serde(default)]
    pub cache_type_k: Option<String>,
    #[serde(default)]
    pub cache_type_v: Option<String>,
    #[serde(default)]
    pub mlock: bool,
    #[serde(default)]
    pub no_mmap: bool,
    #[serde(default)]
    pub cpu_moe: bool,
    /// Vision projector (`mmproj-*.gguf`) that lets the model see attached images.
    #[serde(default)]
    pub mmproj_path: Option<String>,
    /// LoRA adapter applied on top of the model (`--lora`), e.g. one that lifts refusals.
    #[serde(default)]
    pub lora_path: Option<String>,
    /// Strength of the adapter, 0–2 (1 = as it was made).
    #[serde(default = "default_lora_scale")]
    pub lora_scale: f32,
}

fn default_lora_scale() -> f32 {
    1.0
}

/// The adapter to load and its strength: the file must exist, and an adapter for adults
/// (`adult_only`) is left out while adult content is off.
fn lora_choice(
    config: &LlamaServerConfig,
    exists: impl Fn(&str) -> bool,
    adult_only: impl Fn(&str) -> bool,
    adult_allowed: bool,
) -> Option<(String, f32)> {
    let path = config
        .lora_path
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())?;
    if !exists(path) {
        warn!("LoRA-Adapter fehlt, Start ohne: {path}");
        return None;
    }
    if adult_only(path) && !adult_allowed {
        warn!("LoRA-Adapter für Erwachsene bleibt aus, solange 18+ aus ist");
        return None;
    }
    let scale = if config.lora_scale.is_finite() {
        config.lora_scale.clamp(0.0, 2.0)
    } else {
        1.0
    };
    Some((path.to_string(), scale))
}

/// `--lora` takes comma-separated paths; a path with a comma or quote goes in quotes.
fn lora_arg(path: &str) -> String {
    if path.contains([',', '"']) {
        format!("\"{}\"", path.replace('"', "\"\""))
    } else {
        path.to_string()
    }
}

impl Default for LlamaServerConfig {
    fn default() -> Self {
        Self {
            binary_path: None,
            model_path: String::new(),
            port: 48596,
            context_size: 4096,
            gpu_layers: 99,
            threads: None,
            flash_attn: true,
            reasoning_mode: false,
            thinking_budget: Some(0),
            batch_size: Some(2048),
            ubatch_size: Some(512),
            // q8_0 halves the KV cache next to f16 with hardly any loss: about twice the context
            // in the same video memory.
            cache_type_k: Some("q8_0".to_string()),
            cache_type_v: Some("q8_0".to_string()),
            mlock: false,
            no_mmap: false,
            cpu_moe: false,
            mmproj_path: None,
            lora_path: None,
            lora_scale: 1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum ServerState {
    Stopped,
    Starting,
    Running,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ServerStatus {
    pub state: ServerState,
    pub port: u16,
    pub pid: Option<u32>,
    pub model_name: Option<String>,
    pub error_message: Option<String>,
    /// Translatable note on a setting the start changed by itself (e.g. the KV cache).
    #[serde(default)]
    pub notice: Option<String>,
    pub recent_logs: Vec<String>,
}

pub struct LlamaServerManager {
    operation: Mutex<()>,
    child: Arc<Mutex<Option<Child>>>,
    status: Arc<RwLock<ServerStatus>>,
    logs: Arc<Mutex<VecDeque<String>>>,
    /// Settings of the last successful start, so the server can be restarted as it was.
    last_config: Arc<Mutex<Option<LlamaServerConfig>>>,
}

impl Default for LlamaServerManager {
    fn default() -> Self {
        Self::new()
    }
}

impl LlamaServerManager {
    pub fn new() -> Self {
        let default_status = ServerStatus {
            state: ServerState::Stopped,
            port: 48596,
            pid: None,
            model_name: None,
            error_message: None,
            notice: None,
            recent_logs: Vec::new(),
        };

        Self {
            operation: Mutex::new(()),
            child: Arc::new(Mutex::new(None)),
            status: Arc::new(RwLock::new(default_status)),
            logs: Arc::new(Mutex::new(VecDeque::with_capacity(100))),
            last_config: Arc::new(Mutex::new(None)),
        }
    }

    /// Settings of the running server, or `None` when it is not running.
    pub async fn running_config(&self) -> Option<LlamaServerConfig> {
        if self.get_status().await.state != ServerState::Running {
            return None;
        }
        self.last_config.lock().await.clone()
    }

    /// Waits until no slot of the server on `port` is generating (at most three minutes);
    /// `false` when it stays busy or `/slots` can't be read.
    pub async fn wait_until_idle(&self, port: u16) -> bool {
        let Ok(client) = reqwest::Client::builder()
            .timeout(Duration::from_secs(2))
            .build()
        else {
            return false;
        };
        let deadline = std::time::Instant::now() + Duration::from_secs(180);
        while std::time::Instant::now() < deadline {
            let slots = match client
                .get(format!("http://127.0.0.1:{port}/slots"))
                .send()
                .await
            {
                Ok(response) => response.json::<Vec<serde_json::Value>>().await,
                Err(_) => return false,
            };
            let Ok(slots) = slots else { return false };
            if !slots
                .iter()
                .any(|s| s["is_processing"].as_bool().unwrap_or(false))
            {
                return true;
            }
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
        false
    }

    fn requires_prism_runtime(model_path: &str) -> bool {
        let name = Path::new(model_path)
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or(model_path)
            .to_ascii_lowercase();
        name.contains("pq2_0") || name.contains("ptq1_0")
    }

    fn is_deprecated_bonsai_pack(model_path: &str) -> bool {
        Path::new(model_path)
            .file_name()
            .and_then(|name| name.to_str())
            .map(|name| name.eq_ignore_ascii_case("Ternary-Bonsai-27B-Q2_0.gguf"))
            .unwrap_or(false)
    }

    /// Resolve the correct llama-server binary for the selected model. Prism's PQ2_0
    /// format intentionally lives beside the ordinary runtime so existing GGUFs keep
    /// using upstream llama.cpp.
    pub fn resolve_binary_for_model(
        &self,
        custom_path: Option<&str>,
        model_path: &str,
    ) -> Result<PathBuf, String> {
        if let Some(path_str) = custom_path {
            let path = PathBuf::from(path_str);
            if path.exists() {
                return Ok(path);
            }
        }

        let app_paths = crate::modules::paths::resolve_app_paths();
        let bin_dir = PathBuf::from(&app_paths.bundled_bin_dir);

        if Self::is_deprecated_bonsai_pack(model_path) {
            return Err(crate::err!("backend.server.bonsaiLegacy"));
        }

        if Self::requires_prism_runtime(model_path) {
            if let Some(runtime) =
                crate::modules::runtimes::installed(crate::modules::runtimes::RuntimeKind::Prism)
            {
                return Ok(PathBuf::from(runtime.server_path));
            }
            let bin_root = if bin_dir.file_name().and_then(|n| n.to_str()) == Some("cuda") {
                bin_dir.parent().unwrap_or(&bin_dir).to_path_buf()
            } else {
                bin_dir.clone()
            };
            let prism_candidates = [
                bin_root.join("prism-cuda").join("llama-server"),
                bin_root.join("prism").join("llama-server"),
                PathBuf::from("./bin/prism-cuda/llama-server"),
                PathBuf::from("../bin/prism-cuda/llama-server"),
            ];
            if let Some(binary) = prism_candidates.into_iter().find(|path| path.is_file()) {
                return Ok(binary);
            }
            return Err(crate::err!("backend.server.prismRequired"));
        }

        // The runtime downloaded in the app beats the developer bin/ folders and PATH.
        if let Some(runtime) =
            crate::modules::runtimes::installed(crate::modules::runtimes::RuntimeKind::Llama)
        {
            return Ok(PathBuf::from(runtime.server_path));
        }

        #[allow(unused_mut)]
        let mut candidates = vec![
            bin_dir.join("llama-server"),
            bin_dir.join("cuda").join("llama-server"),
            PathBuf::from("./bin/cuda/llama-server"),
            PathBuf::from("../bin/cuda/llama-server"),
            PathBuf::from("./bin/llama-server"),
            PathBuf::from("../bin/llama-server"),
        ];

        #[cfg(windows)]
        {
            candidates.push(bin_dir.join("llama-server.exe"));
            candidates.push(bin_dir.join("cuda").join("llama-server.exe"));
            candidates.push(PathBuf::from("./bin/cuda/llama-server.exe"));
            candidates.push(PathBuf::from("./bin/llama-server.exe"));
        }

        for candidate in candidates {
            if candidate.exists() {
                return Ok(candidate);
            }
        }

        // 3. Check system PATH
        if let Some(path_var) = std::env::var_os("PATH") {
            for p in std::env::split_paths(&path_var) {
                let candidate = p.join("llama-server");
                if candidate.is_file() {
                    return Ok(candidate);
                }
                #[cfg(windows)]
                {
                    let candidate_exe = p.join("llama-server.exe");
                    if candidate_exe.is_file() {
                        return Ok(candidate_exe);
                    }
                }
            }
        }

        Err(crate::err!("backend.server.binaryMissing"))
    }

    /// The device of the GPU models are planned for when the server sees more than one, e.g. `Vulkan0`.
    async fn dedicated_device(
        binary: &Path,
        library_env: Option<&(&str, std::ffi::OsString)>,
    ) -> Option<String> {
        let mut cmd = Command::new(binary);
        cmd.arg("--list-devices");
        if let Some((var, value)) = library_env {
            cmd.env(var, value);
        }
        let output = tokio::time::timeout(Duration::from_secs(20), cmd.output())
            .await
            .ok()?
            .ok()?;
        let listing = String::from_utf8_lossy(&output.stdout).to_string()
            + &String::from_utf8_lossy(&output.stderr);
        let gpu = tokio::task::spawn_blocking(|| {
            crate::modules::hardware::probe_hardware()
                .primary_gpu()
                .map(|g| g.name.clone())
        })
        .await
        .ok()
        .flatten()?;
        pick_device(&listing, &gpu)
    }

    pub async fn get_status(&self) -> ServerStatus {
        let exit = {
            let mut guard = self.child.lock().await;
            if let Some(child) = guard.as_mut() {
                match child.try_wait() {
                    Ok(Some(exit)) => {
                        *guard = None;
                        Some(format!("llama-server wurde unerwartet beendet: {exit}"))
                    }
                    Ok(None) => None,
                    Err(error) => Some(format!(
                        "llama-server-Status konnte nicht gelesen werden: {error}"
                    )),
                }
            } else {
                None
            }
        };
        if let Some(message) = exit {
            let mut status = self.status.write().await;
            status.state = ServerState::Failed;
            status.pid = None;
            status.error_message = Some(message);
        }
        let mut status = self.status.read().await.clone();
        let logs_guard = self.logs.lock().await;
        status.recent_logs = logs_guard.iter().cloned().collect();
        status
    }

    pub async fn start(&self, config: LlamaServerConfig) -> Result<(), String> {
        let _operation = self.operation.lock().await;
        // If already running or starting, stop first
        self.stop_process().await?;
        let mut config = supported_cache(config);

        let binary_path = match self
            .resolve_binary_for_model(config.binary_path.as_deref(), &config.model_path)
        {
            Ok(path) => path,
            Err(message) => {
                let mut status = self.status.write().await;
                status.state = ServerState::Failed;
                status.error_message = Some(message.clone());
                return Err(message);
            }
        };
        let model_path = PathBuf::from(&config.model_path);
        if !model_path.exists() {
            let message = format!("Modelldatei nicht gefunden: {}", config.model_path);
            let mut status = self.status.write().await;
            status.state = ServerState::Failed;
            status.error_message = Some(message.clone());
            return Err(message);
        }
        // Leave room for the local speech model in use, or make it yield, before checking.
        let speech = crate::modules::tts_local::engine();
        let speech_loaded = speech.loaded_vram_mb().await;
        let speech_reserve = speech.reserved_vram_mb().max(speech_loaded);
        let check = config.clone();
        let fit = tokio::task::spawn_blocking(move || {
            let need = vram_need(&check)?;
            let need_q8 = quantized_cache(&check).and_then(|q| vram_need(&q));
            Some(fit_beside_speech(
                need,
                need_q8,
                free_vram_mb()?,
                speech_loaded,
                speech_reserve,
            ))
        })
        .await
        .ok()
        .flatten();
        let mut notice = None;
        if let Some(fit) = fit {
            if fit.quantize_cache
                && let Some(quantized) = quantized_cache(&config)
            {
                info!("KV-Cache auf q8_0, damit die Sprachausgabe daneben in den VRAM passt");
                config = quantized;
                notice = Some(crate::err!("backend.server.kvCacheForSpeech"));
            }
            if fit.stop_speech {
                info!("Entlade crispasr, damit das Chat-Modell in den VRAM passt");
                speech.stop().await;
                crate::modules::voice::stt_server::stop().await;
            }
        }

        // Too little free video memory (another program, a game): say so instead of letting
        // llama.cpp abort with a CUDA allocation error.
        let check = config.clone();
        if let Ok(Some(message)) = tokio::task::spawn_blocking(move || vram_shortage(&check)).await
        {
            warn!("llama-server not started: too little free VRAM");
            let mut status = self.status.write().await;
            status.state = ServerState::Failed;
            status.error_message = Some(message.clone());
            return Err(message);
        }

        let model_name = model_path
            .file_name()
            .map(|f| f.to_string_lossy().to_string())
            .unwrap_or_else(|| "GGUF Model".to_string());

        // Update status to Starting
        {
            let mut s = self.status.write().await;
            s.state = ServerState::Starting;
            s.port = config.port;
            s.model_name = Some(model_name.clone());
            s.error_message = None;
            s.notice = notice;
        }
        {
            let mut l = self.logs.lock().await;
            l.clear();
            l.push_back(format!("Starte llama-server: {:?}", binary_path));
        }

        info!(
            "Spawning llama-server {:?} on port {} with model {:?}",
            binary_path, config.port, model_path
        );

        // A server of an earlier app session that was killed or crashed still holds the port:
        // end it (only an orphan of this app, see `stale_servers`).
        let runtimes_dir =
            PathBuf::from(crate::modules::paths::resolve_app_paths().data_dir).join("runtimes");
        let reaped = crate::modules::stale_servers::reap(
            config.port,
            Path::new(&binary_path),
            Some(runtimes_dir),
        )
        .await;
        if !reaped.is_empty() {
            self.logs.lock().await.push_back(format!(
                "Verwaisten llama-server einer früheren Sitzung beendet (PID {})",
                reaped
                    .iter()
                    .map(u32::to_string)
                    .collect::<Vec<_>>()
                    .join(", ")
            ));
        }

        // Report a port conflict without terminating a process owned by another app.
        let port_probe = tokio::net::TcpListener::bind(("127.0.0.1", config.port))
            .await
            .map_err(|error| format!("Port {} ist nicht verfügbar: {error}", config.port));
        match port_probe {
            Ok(listener) if config.port != 0 => drop(listener),
            Ok(_) => {
                let message = "Port 0 ist für den lokalen Server nicht zulässig".to_string();
                let mut status = self.status.write().await;
                status.state = ServerState::Failed;
                status.error_message = Some(message.clone());
                return Err(message);
            }
            Err(message) => {
                let mut status = self.status.write().await;
                status.state = ServerState::Failed;
                status.error_message = Some(message.clone());
                return Err(message);
            }
        }

        let mut cmd = Command::new(&binary_path);
        let mut library_env = None;

        if let Some(parent) = binary_path.parent() {
            // The server's folder plus any library folders of an app-installed runtime
            // (e.g. the CUDA runtime unpacked next to it).
            let mut dirs: Vec<PathBuf> = vec![parent.to_path_buf()];
            dirs.extend(crate::modules::runtimes::library_dirs_for(&binary_path));
            let var = if cfg!(windows) {
                "PATH"
            } else {
                "LD_LIBRARY_PATH"
            };
            if let Some(existing) = std::env::var_os(var) {
                dirs.extend(std::env::split_paths(&existing));
            }
            if let Ok(joined) = std::env::join_paths(dirs) {
                cmd.env(var, &joined);
                library_env = Some((var, joined));
            }
        }

        // With several GPUs llama.cpp splits the layers by free memory, and an integrated GPU
        // that shares system RAM reports the most (Radeon 890M: 52 GB next to a 16 GB RTX
        // card). Keep the model on the GPU the app plans with.
        if let Some(device) = Self::dedicated_device(&binary_path, library_env.as_ref()).await {
            info!("llama-server: --device {device}");
            cmd.arg("--device").arg(device);
        }
        // Never more context than the model was trained for: beyond it replies fall apart.
        let context = match crate::modules::gguf::model_shape(&model_path)
            .and_then(|shape| shape.trained_context)
        {
            Some(trained) if config.context_size > trained => {
                warn!(
                    "llama-server: context {} > trained {trained}, using {trained}",
                    config.context_size
                );
                trained
            }
            _ => config.context_size,
        };
        cmd.arg("-m")
            .arg(&config.model_path)
            .arg("-c")
            .arg(context.to_string())
            // One slot: background requests (summaries, memory, Stage routing) wait for the
            // chat instead of sharing its KV cache and failing when it is full.
            .arg("--parallel")
            .arg("1")
            .arg("-ngl")
            .arg(config.gpu_layers.to_string())
            .arg("--port")
            .arg(config.port.to_string())
            .arg("--host")
            .arg("127.0.0.1");

        // Without `-fa` llama.cpp decides by itself (`auto`), so switching it off must say so.
        cmd.arg("-fa")
            .arg(if config.flash_attn { "auto" } else { "off" });

        if !config.reasoning_mode {
            cmd.arg("--reasoning")
                .arg("off")
                .arg("--reasoning-budget")
                .arg("0");
        } else if let Some(budget) = config.thinking_budget {
            cmd.arg("--reasoning-budget").arg(budget.to_string());
        }

        if let Some(b) = config.batch_size {
            cmd.arg("-b").arg(b.to_string());
        }
        if let Some(ub) = config.ubatch_size {
            cmd.arg("-ub").arg(ub.to_string());
        }
        if let Some(ref k) = config.cache_type_k
            && !k.is_empty()
        {
            cmd.arg("--cache-type-k").arg(k);
        }
        if let Some(ref v) = config.cache_type_v
            && !v.is_empty()
        {
            cmd.arg("--cache-type-v").arg(v);
        }
        if config.mlock {
            cmd.arg("--mlock");
        }
        if config.no_mmap {
            cmd.arg("--no-mmap");
        }
        if config.cpu_moe {
            cmd.arg("--cpu-moe");
        }
        if let Some(mmproj) = config
            .mmproj_path
            .as_deref()
            .filter(|p| !p.trim().is_empty())
        {
            cmd.arg("--mmproj").arg(mmproj);
        }
        // `--lora-scaled` splits at `:` and breaks Windows paths, so the strength is set after
        // the start (POST /lora-adapters).
        let lora = lora_choice(
            &config,
            |p| Path::new(p).is_file(),
            |p| crate::modules::models_hub::is_adult_lora(Path::new(p)),
            crate::modules::nsfw::allowed(),
        );
        if let Some((path, scale)) = &lora {
            info!("llama-server: LoRA {path} (Stärke {scale})");
            cmd.arg("--lora").arg(lora_arg(path));
        }

        if let Some(t) = config.threads {
            cmd.arg("-t").arg(t.to_string());
        }

        cmd.stdout(std::process::Stdio::piped());
        cmd.stderr(std::process::Stdio::piped());
        cmd.kill_on_drop(true);

        // Linux: the child dies with OtakuSoul (prctl does not exist on macOS)
        #[cfg(target_os = "linux")]
        unsafe {
            cmd.pre_exec(|| {
                libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM);
                Ok(())
            });
        }

        let mut child = match cmd.spawn() {
            Ok(child) => child,
            Err(error) => {
                let message = format!("Fehler beim Starten von llama-server: {error}");
                error!("{}", message);
                let mut status = self.status.write().await;
                status.state = ServerState::Failed;
                status.error_message = Some(message.clone());
                return Err(message);
            }
        };

        let pid = child.id().unwrap_or(0);
        {
            let mut s = self.status.write().await;
            s.pid = Some(pid);
        }

        // Pipe stderr/stdout to ring buffer for live log monitoring in UI
        if let Some(stderr) = child.stderr.take() {
            Self::capture_output(stderr, self.logs.clone());
        }
        if let Some(stdout) = child.stdout.take() {
            Self::capture_output(stdout, self.logs.clone());
        }

        *self.child.lock().await = Some(child);

        // Health-check loop: wait until /health responds with 200 OK
        let health_url = format!("http://127.0.0.1:{}/health", config.port);
        let client = reqwest::Client::builder()
            .timeout(Duration::from_millis(800))
            .build()
            .map_err(|e| e.to_string())?;

        let mut healthy = false;
        let start_time = std::time::Instant::now();
        let timeout_duration = Duration::from_secs(45);

        while start_time.elapsed() < timeout_duration {
            tokio::time::sleep(Duration::from_millis(500)).await;

            // Check if process crashed early
            {
                let mut guard = self.child.lock().await;
                if let Some(child_proc) = guard.as_mut() {
                    match child_proc.try_wait() {
                        Ok(Some(status)) => {
                            *guard = None;
                            let last_logs = self
                                .logs
                                .lock()
                                .await
                                .iter()
                                .cloned()
                                .collect::<Vec<_>>()
                                .join("\n");
                            let err_msg = if is_vram_failure(&last_logs) {
                                let check = config.clone();
                                tokio::task::spawn_blocking(move || {
                                    vram_report(
                                        vram_need(&check),
                                        &crate::modules::hardware::probe_hardware(),
                                    )
                                })
                                .await
                                .ok()
                                .flatten()
                                .unwrap_or_else(|| crate::err!("backend.server.vramCrash"))
                            } else {
                                format!(
                                    "llama-server Prozess unerwartet beendet mit Status {}.\nLogs:\n{}",
                                    status, last_logs
                                )
                            };
                            let mut s = self.status.write().await;
                            s.state = ServerState::Failed;
                            s.pid = None;
                            s.error_message = Some(err_msg.clone());
                            return Err(err_msg);
                        }
                        Ok(None) => {}
                        Err(e) => {
                            warn!("Fehler beim Überprüfen des Child-Status: {}", e);
                        }
                    }
                } else {
                    let message =
                        "llama-server wurde vor dem Bereitschaftstest beendet".to_string();
                    let mut status = self.status.write().await;
                    status.state = ServerState::Failed;
                    status.pid = None;
                    status.error_message = Some(message.clone());
                    return Err(message);
                }
            }

            if let Ok(resp) = client.get(&health_url).send().await
                && resp.status().is_success()
            {
                healthy = true;
                break;
            }
        }

        if healthy
            && let Some((_, scale)) = lora
            && (scale - 1.0).abs() > f32::EPSILON
        {
            let url = format!("http://127.0.0.1:{}/lora-adapters", config.port);
            let body = serde_json::json!([{ "id": 0, "scale": scale }]);
            let set = reqwest::Client::new().post(&url).json(&body).send().await;
            if let Err(e) = set.and_then(reqwest::Response::error_for_status) {
                warn!("LoRA-Stärke nicht gesetzt: {e}");
            }
        }

        if healthy {
            info!("llama-server ist bereit auf Port {}", config.port);
            *self.last_config.lock().await = Some(config.clone());
            let mut s = self.status.write().await;
            s.state = ServerState::Running;
            Ok(())
        } else {
            let last_logs = self
                .logs
                .lock()
                .await
                .iter()
                .cloned()
                .collect::<Vec<_>>()
                .join("\n");
            let err_msg = format!(
                "Timeout: llama-server hat nach 45s nicht geantwortet.\nLetzte Logs:\n{}",
                last_logs
            );
            self.stop_process().await.ok();
            let mut s = self.status.write().await;
            s.state = ServerState::Failed;
            s.error_message = Some(err_msg.clone());
            Err(err_msg)
        }
    }

    pub async fn stop(&self) -> Result<(), String> {
        let _operation = self.operation.lock().await;
        self.stop_process().await
    }

    fn capture_output<R>(output: R, logs: Arc<Mutex<VecDeque<String>>>)
    where
        R: tokio::io::AsyncRead + Unpin + Send + 'static,
    {
        tokio::spawn(async move {
            let mut reader = BufReader::new(output).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                let mut guard = logs.lock().await;
                if guard.len() >= 100 {
                    guard.pop_front();
                }
                guard.push_back(line);
            }
        });
    }

    async fn stop_process(&self) -> Result<(), String> {
        let mut guard = self.child.lock().await;
        if let Some(mut child) = guard.take() {
            info!("Stoppe llama-server...");
            // Graceful shutdown attempt, waiting up to 3s before killing it.
            #[cfg(unix)]
            {
                if let Some(pid) = child.id() {
                    unsafe {
                        libc::kill(pid as i32, libc::SIGTERM);
                    }
                }
                tokio::select! {
                    _ = child.wait() => {
                        info!("llama-server sauber beendet");
                    }
                    _ = tokio::time::sleep(Duration::from_secs(3)) => {
                        warn!("llama-server reagiert nicht auf SIGTERM, erzwinge SIGKILL...");
                        child.kill().await.ok();
                    }
                }
            }
            // Windows has no signal to ask for it: waiting would only cost 3s on every switch,
            // and the server keeps nothing it would have to save.
            #[cfg(not(unix))]
            child.kill().await.ok();
        }

        let mut s = self.status.write().await;
        s.state = ServerState::Stopped;
        s.pid = None;
        s.model_name = None;
        s.error_message = None;
        Ok(())
    }
}

/// Picks the device for `gpu` from `llama-server --list-devices` output
/// (`  Vulkan0: NVIDIA GeForce RTX 4070 Ti SUPER (16376 MiB, …)`), only when there is a choice.
fn pick_device(listing: &str, gpu: &str) -> Option<String> {
    let devices: Vec<(&str, &str)> = listing
        .lines()
        .filter_map(|line| {
            let (name, rest) = line.trim().split_once(": ")?;
            (!name.is_empty() && !name.contains(' ')).then_some((name, rest))
        })
        .collect();
    if devices.len() < 2 {
        return None;
    }
    devices
        .iter()
        .find(|(_, description)| crate::modules::hardware::same_gpu(description, gpu))
        .map(|(name, _)| name.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lora_needs_the_file_and_adult_adapters_need_18_plus() {
        let config = |path: Option<&str>, scale: f32| LlamaServerConfig {
            lora_path: path.map(str::to_string),
            lora_scale: scale,
            ..Default::default()
        };
        let adult = |p: &str| p.ends_with("heretic.gguf");
        let yes = |_: &str| true;
        assert_eq!(lora_choice(&config(None, 1.0), yes, adult, true), None);
        assert_eq!(
            lora_choice(&config(Some("  "), 1.0), yes, adult, true),
            None
        );
        assert_eq!(
            lora_choice(&config(Some("/l/style.gguf"), 0.5), |_| false, adult, true),
            None,
            "fehlende Datei"
        );
        assert_eq!(
            lora_choice(&config(Some("/l/style.gguf"), 0.5), yes, adult, false),
            Some(("/l/style.gguf".into(), 0.5))
        );
        assert_eq!(
            lora_choice(&config(Some("/l/x-heretic.gguf"), 1.0), yes, adult, false),
            None
        );
        assert_eq!(
            lora_choice(&config(Some("/l/x-heretic.gguf"), 9.0), yes, adult, true),
            Some(("/l/x-heretic.gguf".into(), 2.0)),
            "Stärke begrenzt"
        );
        assert_eq!(
            lora_choice(&config(Some("/l/s.gguf"), f32::NAN), yes, adult, true),
            Some(("/l/s.gguf".into(), 1.0))
        );
        // Old settings without the fields load with no adapter at full strength.
        let old: LlamaServerConfig = serde_json::from_value(serde_json::json!({
            "binary_path": null, "model_path": "m.gguf", "port": 1, "context_size": 4096,
            "gpu_layers": 99, "threads": null, "flash_attn": true
        }))
        .unwrap();
        assert_eq!((old.lora_path, old.lora_scale), (None, 1.0));
    }

    #[test]
    fn lora_paths_with_commas_are_quoted() {
        assert_eq!(lora_arg("C:\\m\\a.gguf"), "C:\\m\\a.gguf");
        assert_eq!(lora_arg("/m/a,b.gguf"), "\"/m/a,b.gguf\"");
        assert_eq!(lora_arg("/m/a\"b,c.gguf"), "\"/m/a\"\"b,c.gguf\"");
    }

    fn fit(quantize_cache: bool, stop_speech: bool) -> SpeechFit {
        SpeechFit {
            quantize_cache,
            stop_speech,
        }
    }

    #[test]
    fn chat_model_leaves_room_for_the_speech_model() {
        // Measured on 16 GB: Bonsai 27B with 64k context (f16 ≈ 11.9 GB, q8_0 ≈ 9.6 GB)
        // beside Qwen3-TTS 1.7B (≈ 3.6 GB), with the speech model loaded first.
        assert_eq!(
            fit_beside_speech(12_200, Some(9_800), 11_400, 3_600, 3_600),
            fit(true, false)
        );
        // Speech model not loaded right now, but used in this session.
        assert_eq!(
            fit_beside_speech(12_200, Some(9_800), 15_000, 0, 3_600),
            fit(true, false)
        );
        // Everything fits as configured: nothing changes.
        assert_eq!(
            fit_beside_speech(8_000, Some(6_000), 11_400, 3_600, 3_600),
            fit(false, false)
        );
        // No speech model in use: the chat model keeps its f16 cache.
        assert_eq!(
            fit_beside_speech(12_200, Some(9_800), 15_000, 0, 0),
            fit(false, false)
        );
    }

    #[test]
    fn speech_model_yields_when_quantizing_is_not_enough() {
        // Even q8_0 doesn't fit beside it, but alone the chat model does: stop crispasr.
        assert_eq!(
            fit_beside_speech(13_000, Some(12_000), 11_400, 3_600, 3_600),
            fit(false, true)
        );
        // Cache already quantized.
        assert_eq!(
            fit_beside_speech(13_000, None, 11_400, 3_600, 3_600),
            fit(false, true)
        );
        // Doesn't fit even without crispasr: leave it, the start reports the shortage.
        assert_eq!(
            fit_beside_speech(16_000, Some(15_500), 11_400, 3_600, 3_600),
            fit(false, false)
        );
    }

    #[test]
    fn only_an_f16_cache_with_flash_attention_is_quantized() {
        let config = LlamaServerConfig {
            flash_attn: true,
            cache_type_k: Some("f16".to_string()),
            cache_type_v: Some("f16".to_string()),
            ..LlamaServerConfig::default()
        };
        let quantized = quantized_cache(&config).unwrap();
        assert_eq!(quantized.cache_type_k.as_deref(), Some("q8_0"));
        assert_eq!(quantized.cache_type_v.as_deref(), Some("q8_0"));
        assert!(quantized_cache(&quantized).is_none());
        assert!(
            quantized_cache(&LlamaServerConfig {
                flash_attn: false,
                ..config
            })
            .is_none()
        );
    }

    #[test]
    fn the_default_kv_cache_is_q8_0() {
        let config = LlamaServerConfig::default();
        assert_eq!(config.cache_type_k.as_deref(), Some("q8_0"));
        assert_eq!(config.cache_type_v.as_deref(), Some("q8_0"));
    }

    #[test]
    fn without_flash_attention_the_v_cache_stays_f16() {
        let off = supported_cache(LlamaServerConfig {
            flash_attn: false,
            ..LlamaServerConfig::default()
        });
        assert_eq!(off.cache_type_k.as_deref(), Some("q8_0"));
        assert_eq!(off.cache_type_v.as_deref(), Some("f16"));
        let on = supported_cache(LlamaServerConfig::default());
        assert_eq!(on.cache_type_v.as_deref(), Some("q8_0"));
        for kept in ["f16", "bf16", "f32"] {
            let config = supported_cache(LlamaServerConfig {
                flash_attn: false,
                cache_type_v: Some(kept.to_string()),
                ..LlamaServerConfig::default()
            });
            assert_eq!(config.cache_type_v.as_deref(), Some(kept));
        }
    }

    #[test]
    fn running_out_of_video_memory_is_recognised() {
        assert!(is_vram_failure(
            "0.01 E alloc_tensor_range: failed to allocate CUDA0 buffer\nllama_model_load: error loading model: unable to allocate CUDA0 buffer"
        ));
        assert!(is_vram_failure(
            "vk::Device::allocateMemory: ErrorOutOfDeviceMemory"
        ));
        assert!(!is_vram_failure("error loading model: invalid magic"));
    }

    use super::{LlamaServerConfig, LlamaServerManager, ServerState};

    #[test]
    fn keeps_the_model_on_the_dedicated_gpu() {
        let listing = "0.00.000.202 I srv  llama_server: initializing\n\
Available devices:\n  Vulkan0: NVIDIA GeForce RTX 4070 Ti SUPER (16376 MiB, 14828 MiB free)\n  \
Vulkan1: AMD Radeon 890M Graphics (RADV STRIX1) (52254 MiB, 52096 MiB free)\n";
        assert_eq!(
            super::pick_device(listing, "NVIDIA GeForce RTX 4070 Ti SUPER").as_deref(),
            Some("Vulkan0")
        );
        // One device: nothing to choose.
        let single = "Available devices:\n  CUDA0: NVIDIA GeForce RTX 4070 Ti SUPER (16376 MiB, 14828 MiB free)\n";
        assert_eq!(
            super::pick_device(single, "NVIDIA GeForce RTX 4070 Ti SUPER"),
            None
        );
        assert_eq!(super::pick_device(listing, "Some other GPU"), None);
    }

    #[test]
    fn routes_prism_formats_without_affecting_normal_ggufs() {
        assert!(LlamaServerManager::requires_prism_runtime(
            "/models/Ternary-Bonsai-27B-PQ2_0.gguf"
        ));
        assert!(LlamaServerManager::requires_prism_runtime(
            "/models/Ternary-Bonsai-2-27B-PTQ1_0.gguf"
        ));
        assert!(!LlamaServerManager::requires_prism_runtime(
            "/models/Qwen3-8B-Q4_K_M.gguf"
        ));
        assert!(!LlamaServerManager::requires_prism_runtime(
            "/models/Ternary-Bonsai-27B-Q2_g64.gguf"
        ));
    }

    #[test]
    fn rejects_the_old_27b_transition_pack() {
        assert!(LlamaServerManager::is_deprecated_bonsai_pack(
            "/models/Ternary-Bonsai-27B-Q2_0.gguf"
        ));
        assert!(!LlamaServerManager::is_deprecated_bonsai_pack(
            "/models/Ternary-Bonsai-27B-PQ2_0.gguf"
        ));
    }

    #[tokio::test]
    async fn occupied_port_does_not_kill_its_owner() {
        let listener = match tokio::net::TcpListener::bind("127.0.0.1:0").await {
            Ok(listener) => listener,
            Err(error) if error.kind() == std::io::ErrorKind::PermissionDenied => return,
            Err(error) => panic!("cannot bind test port: {error}"),
        };
        let port = listener.local_addr().unwrap().port();
        let model = std::env::temp_dir().join(format!(
            "otakusoul-port-test-{}-{}.gguf",
            std::process::id(),
            rand::random::<u64>()
        ));
        std::fs::write(&model, b"test").unwrap();
        let manager = LlamaServerManager::new();
        let config = LlamaServerConfig {
            binary_path: Some(
                std::env::current_exe()
                    .unwrap()
                    .to_string_lossy()
                    .into_owned(),
            ),
            model_path: model.to_string_lossy().into_owned(),
            port,
            ..Default::default()
        };

        let result = manager.start(config).await;
        assert!(result.is_err());
        assert_eq!(manager.get_status().await.state, ServerState::Failed);
        assert!(listener.local_addr().is_ok());
        assert!(
            tokio::net::TcpListener::bind(("127.0.0.1", port))
                .await
                .is_err()
        );
        std::fs::remove_file(model).unwrap();
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn status_detects_a_server_that_exits_after_startup() {
        let manager = LlamaServerManager::new();
        let child = tokio::process::Command::new("sh")
            .args(["-c", "exit 7"])
            .spawn()
            .unwrap();
        *manager.child.lock().await = Some(child);
        manager.status.write().await.state = ServerState::Running;

        let status = tokio::time::timeout(std::time::Duration::from_secs(2), async {
            loop {
                let status = manager.get_status().await;
                if status.state == ServerState::Failed {
                    break status;
                }
                tokio::time::sleep(std::time::Duration::from_millis(10)).await;
            }
        })
        .await
        .unwrap();
        assert!(status.error_message.unwrap().contains("7"));
        assert!(status.pid.is_none());
    }
}
