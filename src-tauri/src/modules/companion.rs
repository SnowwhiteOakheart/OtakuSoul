use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use ts_rs::TS;

use super::companion_tools::CompanionTools;
use super::mcp_client::McpManager;
use super::paths;

fn current_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Only explicitly reviewed internal tools may skip confirmation. External MCP tools,
/// unknown tools and access to sensitive desktop contents require user approval.
/// The pet's look through the webcam: the photo is taken in the pet window on the user's click
/// and only goes on after an explicit yes (`request_webcam`).
pub const WEBCAM_TOOL: &str = "webcam_photo";
/// A webcam photo is a downscaled JPEG; anything much bigger is not one of ours.
const WEBCAM_MAX_CHARS: usize = 3 * 1024 * 1024;

fn webcam_photo_ok(photo: &str) -> bool {
    photo.len() <= WEBCAM_MAX_CHARS
        && ["data:image/jpeg;base64,", "data:image/png;base64,"]
            .iter()
            .any(|head| photo.starts_with(head) && photo.len() > head.len())
}

fn tool_allows_auto_approval(tool_name: &str) -> bool {
    matches!(
        tool_name,
        "system_health_report"
            | "get_system_info"
            | "get_hardware_specs"
            | "get_environment_snapshot"
            | "set_timer"
            | "web_search"
            | "browse_web"
            | "media_control"
            | "plan_and_execute"
    )
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Neurohormones {
    pub dopamine: f32, // 0..100 (Motivation, Neugier, Freude)
    pub cortisol: f32, // 0..100 (Stress, Alarmbereitschaft)
    pub oxytocin: f32, // 0..100 (Zuneigung, Bindung, Vertrauen)
    pub fatigue: f32,  // 0..100 (Erschöpfung, Schlafdruck)
    pub mood_label: String,
    pub energy_level: u32, // 100 - fatigue
}

impl Default for Neurohormones {
    fn default() -> Self {
        Self {
            dopamine: 65.0,
            cortisol: 20.0,
            oxytocin: 75.0,
            fatigue: 15.0,
            mood_label: "inspired".to_string(),
            energy_level: 85,
        }
    }
}

impl Neurohormones {
    pub fn is_sleeping(&self) -> bool {
        self.fatigue >= 95.0
    }

    pub fn is_lonely(&self) -> bool {
        self.oxytocin <= 25.0
    }

    pub fn tick(&mut self, user_active: bool, elapsed_mins: f32) {
        let mins = elapsed_mins.clamp(0.1, 60.0);
        if user_active {
            self.oxytocin = (self.oxytocin + 0.3 * mins).clamp(0.0, 100.0);
        } else {
            self.oxytocin = (self.oxytocin - 0.8 * mins).clamp(0.0, 100.0);
        }
        self.dopamine = (self.dopamine - 0.4 * mins).clamp(0.0, 100.0);
        self.cortisol = (self.cortisol - 1.0 * mins).clamp(0.0, 100.0);
        self.fatigue = (self.fatigue - 2.5 * mins).clamp(5.0, 100.0);

        self.compute_mood_label();
    }

    pub fn apply_delta(&mut self, delta: &HashMap<String, f32>) {
        if let Some(d) = delta.get("dopamine") {
            self.dopamine = (self.dopamine + d.clamp(-35.0, 35.0)).clamp(0.0, 100.0);
        }
        if let Some(c) = delta.get("cortisol") {
            self.cortisol = (self.cortisol + c.clamp(-35.0, 35.0)).clamp(0.0, 100.0);
        }
        if let Some(o) = delta.get("oxytocin") {
            self.oxytocin = (self.oxytocin + o.clamp(-35.0, 35.0)).clamp(0.0, 100.0);
        }
        if let Some(f) = delta.get("fatigue") {
            self.fatigue = (self.fatigue + f.clamp(-35.0, 35.0)).clamp(0.0, 100.0);
        }
        self.compute_mood_label();
    }

    /// Sets `mood_label` to a mood code ("tender", "exhausted", …) that the frontend translates.
    pub fn compute_mood_label(&mut self) {
        self.energy_level = (100.0 - self.fatigue).clamp(0.0, 100.0) as u32;

        self.mood_label = if self.is_sleeping() {
            "sleeping".to_string()
        } else if self.fatigue > 75.0 {
            "exhausted".to_string()
        } else if self.cortisol > 70.0 {
            "stressed".to_string()
        } else if self.is_lonely() {
            "lonely".to_string()
        } else if self.oxytocin > 80.0 && self.dopamine > 60.0 {
            "euphoric".to_string()
        } else if self.oxytocin > 70.0 {
            "tender".to_string()
        } else if self.dopamine > 75.0 {
            "curious".to_string()
        } else if self.dopamine < 30.0 {
            "lethargic".to_string()
        } else {
            "balanced".to_string()
        };
    }

    pub fn apply_interaction(&mut self, interaction_type: &str) {
        match interaction_type {
            "compliment" | "affection" => {
                self.oxytocin = (self.oxytocin + 8.0).clamp(0.0, 100.0);
                self.dopamine = (self.dopamine + 5.0).clamp(0.0, 100.0);
                self.cortisol = (self.cortisol - 6.0).clamp(0.0, 100.0);
                self.fatigue = (self.fatigue + 1.0).clamp(0.0, 100.0);
            }
            // Desktop pet: stroked on the head – closeness and calm.
            "headpat" => {
                self.oxytocin = (self.oxytocin + 12.0).clamp(0.0, 100.0);
                self.cortisol = (self.cortisol - 8.0).clamp(0.0, 100.0);
                self.dopamine = (self.dopamine + 3.0).clamp(0.0, 100.0);
            }
            // Desktop pet: poked in the side – playful, a little startled.
            "poke" => {
                self.dopamine = (self.dopamine + 6.0).clamp(0.0, 100.0);
                self.cortisol = (self.cortisol + 2.0).clamp(0.0, 100.0);
                self.oxytocin = (self.oxytocin + 2.0).clamp(0.0, 100.0);
            }
            // Desktop pet: a hand held – the closest touch, very calming.
            "hold_hand" => {
                self.oxytocin = (self.oxytocin + 15.0).clamp(0.0, 100.0);
                self.cortisol = (self.cortisol - 10.0).clamp(0.0, 100.0);
                self.dopamine = (self.dopamine + 2.0).clamp(0.0, 100.0);
            }
            // Desktop pet: a high five – joy, a little closeness.
            "high_five" => {
                self.dopamine = (self.dopamine + 8.0).clamp(0.0, 100.0);
                self.oxytocin = (self.oxytocin + 4.0).clamp(0.0, 100.0);
                self.cortisol = (self.cortisol - 2.0).clamp(0.0, 100.0);
            }
            // Desktop pet: fed something it likes – content and a little more energy.
            "feed" => {
                self.dopamine = (self.dopamine + 6.0).clamp(0.0, 100.0);
                self.oxytocin = (self.oxytocin + 4.0).clamp(0.0, 100.0);
                self.cortisol = (self.cortisol - 3.0).clamp(0.0, 100.0);
                self.fatigue = (self.fatigue - 3.0).clamp(0.0, 100.0);
            }
            "challenge" | "quest" => {
                self.dopamine = (self.dopamine + 10.0).clamp(0.0, 100.0);
                self.cortisol = (self.cortisol + 5.0).clamp(0.0, 100.0);
                self.fatigue = (self.fatigue + 4.0).clamp(0.0, 100.0);
            }
            "conflict" | "stress" => {
                self.cortisol = (self.cortisol + 15.0).clamp(0.0, 100.0);
                self.oxytocin = (self.oxytocin - 8.0).clamp(0.0, 100.0);
                self.dopamine = (self.dopamine - 5.0).clamp(0.0, 100.0);
            }
            "chat_turn" => {
                self.dopamine = (self.dopamine + 2.0).clamp(0.0, 100.0);
                self.oxytocin = (self.oxytocin + 2.0).clamp(0.0, 100.0);
                self.fatigue = (self.fatigue + 1.5).clamp(0.0, 100.0);
            }
            "rest" | "sleep" => {
                self.fatigue = 5.0;
                self.cortisol = (self.cortisol * 0.5).clamp(5.0, 100.0);
                self.dopamine = 65.0;
            }
            _ => {}
        }
        self.compute_mood_label();
    }
}

/// 10 distinct affective states mapped via Exponential Moving Average (EMA)
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct EmotionState {
    pub current: String,
    pub last_updated: u64,
    pub ema_scores: HashMap<String, f32>,
    pub history: Vec<(String, u64)>,
}

impl Default for EmotionState {
    fn default() -> Self {
        let mut ema_scores = HashMap::new();
        ema_scores.insert("neutral".to_string(), 0.35);
        ema_scores.insert("curious".to_string(), 0.15);
        ema_scores.insert("warm".to_string(), 0.20);
        ema_scores.insert("amused".to_string(), 0.10);
        ema_scores.insert("concerned".to_string(), 0.05);
        ema_scores.insert("playful".to_string(), 0.10);
        ema_scores.insert("relaxed".to_string(), 0.15);
        ema_scores.insert("sleepy".to_string(), 0.0);
        ema_scores.insert("melancholy".to_string(), 0.0);
        ema_scores.insert("excited".to_string(), 0.10);

        Self {
            current: "warm".to_string(),
            last_updated: current_timestamp(),
            ema_scores,
            history: Vec::new(),
        }
    }
}

impl EmotionState {
    pub fn set(&mut self, emotion: &str) {
        let valid = [
            "neutral",
            "curious",
            "warm",
            "amused",
            "concerned",
            "playful",
            "relaxed",
            "sleepy",
            "melancholy",
            "excited",
        ];
        let chosen = if valid.contains(&emotion) {
            emotion
        } else {
            "neutral"
        };
        if chosen != self.current {
            self.history.push((self.current.clone(), self.last_updated));
            if self.history.len() > 25 {
                self.history.remove(0);
            }
            self.current = chosen.to_string();
            self.last_updated = current_timestamp();
        }
    }

    pub fn from_hormones(&mut self, h: &Neurohormones) -> String {
        if h.is_sleeping() {
            self.set("sleepy");
            return "sleepy".to_string();
        }

        let raw_scores: [(&str, f32); 10] = [
            (
                "melancholy",
                if h.is_lonely() {
                    (100.0 - h.oxytocin) * 0.016
                } else {
                    0.0
                },
            ),
            ("concerned", h.cortisol * 0.014),
            ("curious", h.dopamine * 0.011),
            (
                "warm",
                if !h.is_lonely() {
                    h.oxytocin * 0.009
                } else {
                    0.0
                },
            ),
            (
                "excited",
                if h.dopamine > 50.0 && h.oxytocin > 50.0 {
                    (h.dopamine + h.oxytocin) * 0.007
                } else {
                    0.0
                },
            ),
            (
                "relaxed",
                if h.dopamine < 30.0 {
                    (100.0 - h.dopamine) * 0.008
                } else {
                    0.0
                },
            ),
            (
                "playful",
                if h.dopamine > 50.0 {
                    h.dopamine * 0.006 + (100.0 - h.cortisol) * 0.004
                } else {
                    0.0
                },
            ),
            (
                "sleepy",
                if h.fatigue > 80.0 {
                    (h.fatigue - 70.0) * 0.03
                } else {
                    0.0
                },
            ),
            (
                "amused",
                if h.dopamine > 60.0 && h.cortisol < 30.0 {
                    0.25
                } else {
                    0.0
                },
            ),
            ("neutral", 0.25),
        ];

        let alpha = 0.30f32;
        let mut highest_emo = "neutral";
        let mut highest_score = -1.0f32;

        for (emo, raw_val) in raw_scores {
            let prev = self.ema_scores.get(emo).copied().unwrap_or(0.0);
            let updated = (1.0 - alpha) * prev + alpha * raw_val;
            self.ema_scores.insert(emo.to_string(), updated);
            if updated > highest_score {
                highest_score = updated;
                highest_emo = emo;
            }
        }

        self.set(highest_emo);
        highest_emo.to_string()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ToolCallRequest {
    pub id: String,
    pub tool_name: String,
    pub arguments: serde_json::Value,
    pub requires_confirmation: bool,
    pub status: String, // "pending" | "approved" | "rejected" | "executed"
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ToolExecutionResult {
    pub call_id: String,
    pub tool_name: String,
    pub success: bool,
    pub output: String,
    pub executed_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CompanionSettings {
    pub auto_approve_safe_tools: bool,
    pub countdown_seconds: u32,
    pub enable_neurohormones: bool,
}

impl Default for CompanionSettings {
    fn default() -> Self {
        Self {
            auto_approve_safe_tools: true,
            countdown_seconds: 25,
            enable_neurohormones: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, TS)]
#[ts(export)]
pub struct CompanionState {
    pub hormones: Neurohormones,
    pub emotion: EmotionState,
    pub pending_tool_calls: Vec<ToolCallRequest>,
    pub tool_history: Vec<ToolExecutionResult>,
    pub settings: CompanionSettings,
    pub active_window_title: String,
    pub is_afk: bool,
    pub overlay_active: bool,
}

/// What the settings say about looking at the screen (`settings::screen_trust`).
#[derive(Debug, Clone, Copy, Default)]
pub struct ScreenTrust {
    /// A local model is in use (the picture stays on the computer).
    pub local: bool,
    /// The user lets it look without asking (with a local model).
    pub always: bool,
}

pub struct CompanionEngine {
    state: RwLock<CompanionState>,
    mcp_manager: McpManager,
    /// The user let the companion look at the screen for this session (local model only).
    screen_granted: std::sync::atomic::AtomicBool,
    /// The last approved screenshot (tool call id, PNG `data:` URL) until the pet's remark takes
    /// it (`take_screen`); only in memory, the newest replaces an older one.
    last_screen: parking_lot::Mutex<Option<(String, String)>>,
    /// The webcam photo waiting for the user's answer: its call and the JPEG `data:` URL. Only
    /// in memory; a newer photo replaces it, a refusal drops it.
    pending_webcam: parking_lot::Mutex<Option<(String, String)>>,
}

impl Default for CompanionEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl CompanionEngine {
    pub fn new() -> Self {
        let app_paths = paths::resolve_app_paths();
        let data_dir = PathBuf::from(&app_paths.data_dir);
        let companion_dir = data_dir.join("companion");
        let _ = std::fs::create_dir_all(&companion_dir);

        let mcp_manager = McpManager::new(&data_dir);

        let mut hormones = Neurohormones::default();
        hormones.compute_mood_label();

        let mut emotion = EmotionState::default();
        emotion.from_hormones(&hormones);

        Self {
            state: RwLock::new(CompanionState {
                hormones,
                emotion,
                pending_tool_calls: Vec::new(),
                tool_history: Vec::new(),
                settings: CompanionSettings::default(),
                active_window_title: String::new(),
                is_afk: false,
                overlay_active: false,
            }),
            mcp_manager,
            screen_granted: std::sync::atomic::AtomicBool::new(false),
            last_screen: parking_lot::Mutex::new(None),
            pending_webcam: parking_lot::Mutex::new(None),
        }
    }

    pub fn get_state(&self) -> CompanionState {
        self.state.read().clone()
    }

    pub fn update_settings(&self, settings: CompanionSettings) {
        let mut st = self.state.write();
        st.settings = settings;
    }

    pub fn set_overlay_active(&self, active: bool) {
        let mut st = self.state.write();
        st.overlay_active = active;
    }

    pub fn set_active_window(&self, title: &str) {
        let mut st = self.state.write();
        st.active_window_title = title.to_string();
    }

    pub fn set_afk(&self, afk: bool) {
        let mut st = self.state.write();
        st.is_afk = afk;
    }

    pub fn apply_hormone_interaction(&self, interaction_type: &str) -> Neurohormones {
        let mut st = self.state.write();
        st.hormones.apply_interaction(interaction_type);
        let h = st.hormones.clone();
        st.emotion.from_hormones(&h);
        st.hormones.clone()
    }

    /// Request a tool call; only reviewed internal tools can bypass confirmation.
    pub fn request_tool_call(
        &self,
        tool_name: &str,
        arguments: serde_json::Value,
    ) -> Result<ToolCallRequest, String> {
        self.request_tool_call_with(tool_name, arguments, ScreenTrust::default())
    }

    /// Like `request_tool_call`; with a local model a look at the screen may go without asking,
    /// once the user allowed it for the session or in the settings (`ScreenTrust`).
    pub fn request_tool_call_with(
        &self,
        tool_name: &str,
        arguments: serde_json::Value,
        trust: ScreenTrust,
    ) -> Result<ToolCallRequest, String> {
        let auto_approve = {
            let st = self.state.read();
            (st.settings.auto_approve_safe_tools && tool_allows_auto_approval(tool_name))
                || (tool_name == "take_screenshot" && self.screen_trusted(trust))
        };

        let call_id = format!("call_{}_{}", current_timestamp(), rand::random::<u16>());
        let request = ToolCallRequest {
            id: call_id.clone(),
            tool_name: tool_name.to_string(),
            arguments,
            requires_confirmation: !auto_approve,
            status: if auto_approve {
                "approved".to_string()
            } else {
                "pending".to_string()
            },
            created_at: current_timestamp(),
        };

        if auto_approve {
            // Execute immediately
            let exec_result =
                self.execute_internal_sync(&request.id, &request.tool_name, &request.arguments);
            let mut st = self.state.write();
            st.tool_history.insert(0, exec_result);
        } else {
            let mut st = self.state.write();
            st.pending_tool_calls.push(request.clone());
        }

        Ok(request)
    }

    /// The screen may be looked at without asking: only with a local model, allowed for this
    /// session or in the settings.
    fn screen_trusted(&self, trust: ScreenTrust) -> bool {
        trust.local
            && (trust.always
                || self
                    .screen_granted
                    .load(std::sync::atomic::Ordering::SeqCst))
    }

    /// The pet took one webcam photo on the user's click: it waits for an explicit yes (never
    /// approved on its own, not even "for this session"). The photo is checked to be a small
    /// JPEG or PNG `data:` URL.
    pub fn request_webcam(&self, photo: String) -> Result<ToolCallRequest, String> {
        if !webcam_photo_ok(&photo) {
            return Err(crate::err!("backend.pet.noWebcam"));
        }
        let call_id = format!("call_{}_{}", current_timestamp(), rand::random::<u16>());
        let request = ToolCallRequest {
            id: call_id.clone(),
            tool_name: WEBCAM_TOOL.to_string(),
            arguments: serde_json::json!({}),
            requires_confirmation: true,
            status: "pending".to_string(),
            created_at: current_timestamp(),
        };
        let replaced = self.pending_webcam.lock().replace((call_id, photo));
        let mut st = self.state.write();
        // Only one photo waits: an older request goes with its picture.
        if let Some((old, _)) = replaced {
            st.pending_tool_calls.retain(|c| c.id != old);
        }
        st.pending_tool_calls.push(request.clone());
        Ok(request)
    }

    /// The waiting webcam photo of this call, to show it in the approval (stays waiting).
    pub fn peek_webcam(&self, call_id: &str) -> Option<String> {
        self.pending_webcam
            .lock()
            .as_ref()
            .filter(|(id, _)| id == call_id)
            .map(|(_, url)| url.clone())
    }

    fn drop_webcam(&self, call_id: &str) {
        let mut pending = self.pending_webcam.lock();
        if pending.as_ref().is_some_and(|(id, _)| id == call_id) {
            *pending = None;
        }
    }

    /// The screenshot of this approved tool call, once (it is forgotten when taken).
    pub fn take_screen(&self, call_id: &str) -> Option<String> {
        let mut last = self.last_screen.lock();
        if last.as_ref().is_some_and(|(id, _)| id == call_id) {
            last.take().map(|(_, url)| url)
        } else {
            None
        }
    }

    #[cfg(test)]
    pub(crate) fn keep_screen(&self, call_id: &str, url: &str) {
        *self.last_screen.lock() = Some((call_id.to_string(), url.to_string()));
    }

    /// Approved with "for this session" (local model only): further looks at the screen go
    /// without asking until the app ends.
    pub fn grant_screen_for_session(&self, trust: ScreenTrust) {
        if trust.local {
            self.screen_granted
                .store(true, std::sync::atomic::Ordering::SeqCst);
        }
    }

    /// Resolve a tool call (approved by user or rejected/timed out)
    pub fn resolve_tool_call(
        &self,
        call_id: &str,
        approved: bool,
    ) -> Result<ToolExecutionResult, String> {
        let req_opt = {
            let mut st = self.state.write();
            st.pending_tool_calls
                .iter()
                .position(|c| c.id == call_id)
                .map(|pos| st.pending_tool_calls.remove(pos))
        };

        let req =
            req_opt.ok_or_else(|| crate::err!("backend.companion.noPendingCall", id = call_id))?;

        if !approved {
            self.drop_webcam(call_id);
            let result = ToolExecutionResult {
                call_id: call_id.to_string(),
                tool_name: req.tool_name,
                success: false,
                output: "Vom Benutzer abgelehnt oder 25s Countdown abgelaufen.".to_string(),
                executed_at: current_timestamp(),
            };
            let mut st = self.state.write();
            st.tool_history.insert(0, result.clone());
            return Ok(result);
        }

        // Execute approved tool
        let result = self.execute_internal_sync(call_id, &req.tool_name, &req.arguments);
        let mut st = self.state.write();
        st.tool_history.insert(0, result.clone());
        Ok(result)
    }

    /// Helper to execute async operations reliably whether inside a Tokio worker thread or test
    fn run_async<F: std::future::Future>(fut: F) -> F::Output {
        if let Ok(handle) = tokio::runtime::Handle::try_current() {
            tokio::task::block_in_place(|| handle.block_on(fut))
        } else {
            tokio::runtime::Runtime::new()
                .expect("Tokio runtime could not be started")
                .block_on(fut)
        }
    }

    /// Synchronous wrapper for executing internal tools
    fn execute_internal_sync(
        &self,
        call_id: &str,
        tool_name: &str,
        arguments: &serde_json::Value,
    ) -> ToolExecutionResult {
        let now = current_timestamp();

        // Handle tools that run synchronously or dispatch to tokio
        match tool_name {
            "system_health_report" | "get_system_info" | "get_hardware_specs" => {
                let res = CompanionTools::get_system_info();
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: res.is_ok(),
                    output: res.unwrap_or_else(|e| e),
                    executed_at: now,
                }
            }
            "get_environment_snapshot" => {
                let snap = CompanionTools::get_environment_snapshot();
                let output = serde_json::to_string_pretty(&snap).unwrap_or_default();
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: true,
                    output,
                    executed_at: now,
                }
            }
            "read_clipboard" => {
                let res = CompanionTools::read_clipboard();
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: res.is_ok(),
                    output: res.unwrap_or_else(|e| e),
                    executed_at: now,
                }
            }
            "set_timer" => {
                let seconds = arguments
                    .get("seconds")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(60);
                let label = arguments
                    .get("label")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Erinnerung");
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: true,
                    output: format!("Timer '{}' set for {} seconds.", label, seconds),
                    executed_at: now,
                }
            }
            "open_external_url" => {
                let url = arguments
                    .get("url")
                    .and_then(|v| v.as_str())
                    .unwrap_or("https://github.com");
                let res = Self::run_async(CompanionTools::open_external_url(url));
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: res.is_ok(),
                    output: res.unwrap_or_else(|e| e),
                    executed_at: now,
                }
            }
            "web_search" => {
                let query = arguments
                    .get("query")
                    .and_then(|v| v.as_str())
                    .unwrap_or("OtakuSoul");
                let res = Self::run_async(CompanionTools::web_search(query));
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: res.is_ok(),
                    output: res.unwrap_or_else(|e| e),
                    executed_at: now,
                }
            }
            "take_screenshot" => {
                let res =
                    Self::run_async(crate::modules::screen_capture::screenshot(Some(arguments)));
                // Kept for the pet's look at the screen (`take_screen`), never stored on disk.
                if let Ok(url) = &res {
                    *self.last_screen.lock() = Some((call_id.to_string(), url.clone()));
                }
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: res.is_ok(),
                    output: res
                        .map(|b64| {
                            format!(
                                "[Screenshot captured, data length: {} characters]",
                                b64.len()
                            )
                        })
                        .unwrap_or_else(|e| e),
                    executed_at: now,
                }
            }
            WEBCAM_TOOL => {
                // Approved: the photo the user saw goes where the pet's look picks it up.
                let photo = {
                    let mut pending = self.pending_webcam.lock();
                    if pending.as_ref().is_some_and(|(id, _)| id == call_id) {
                        pending.take().map(|(_, url)| url)
                    } else {
                        None
                    }
                };
                let success = photo.is_some();
                if let Some(url) = photo {
                    *self.last_screen.lock() = Some((call_id.to_string(), url));
                }
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success,
                    output: if success {
                        "[Webcam photo approved]".to_string()
                    } else {
                        "Kein Webcam-Foto zu dieser Anfrage.".to_string()
                    },
                    executed_at: now,
                }
            }
            "media_control" => {
                let action = arguments
                    .get("action")
                    .and_then(|v| v.as_str())
                    .unwrap_or("play-pause");
                let res = Self::run_async(CompanionTools::media_control(action));
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: res.is_ok(),
                    output: res.unwrap_or_else(|e| e),
                    executed_at: now,
                }
            }
            "app_control" => {
                let action = arguments
                    .get("action")
                    .and_then(|v| v.as_str())
                    .unwrap_or("list");
                let target = arguments
                    .get("target")
                    .or_else(|| arguments.get("app"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let res = Self::run_async(CompanionTools::app_control(action, target));
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: res.is_ok(),
                    output: res.unwrap_or_else(|e| e),
                    executed_at: now,
                }
            }
            "gui_action" => {
                let res = Self::run_async(CompanionTools::gui_action(arguments));
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: res.is_ok(),
                    output: res.unwrap_or_else(|e| e),
                    executed_at: now,
                }
            }
            "browse_web" => {
                let url = arguments.get("url").and_then(|v| v.as_str()).unwrap_or("");
                let res = Self::run_async(CompanionTools::browse_web_read(url));
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: res.is_ok(),
                    output: res.unwrap_or_else(|e| e),
                    executed_at: now,
                }
            }
            "plan_and_execute" => {
                let goal = arguments.get("goal").and_then(|v| v.as_str()).unwrap_or("");
                ToolExecutionResult {
                    call_id: call_id.to_string(),
                    tool_name: tool_name.to_string(),
                    success: true,
                    output: format!("Task plan for '{}' prepared and split into steps.", goal),
                    executed_at: now,
                }
            }
            _ => {
                // Check if it's an MCP tool or plugin
                if let Some(pos) = tool_name.find("__") {
                    let server_id = &tool_name[..pos];
                    let raw_tool = &tool_name[pos + 2..];
                    let mcp_res = Self::run_async(self.mcp_manager.call_mcp_tool(
                        server_id,
                        raw_tool,
                        arguments.clone(),
                    ));
                    ToolExecutionResult {
                        call_id: call_id.to_string(),
                        tool_name: tool_name.to_string(),
                        success: mcp_res.is_ok(),
                        output: mcp_res.unwrap_or_else(|e| e),
                        executed_at: now,
                    }
                } else {
                    ToolExecutionResult {
                        call_id: call_id.to_string(),
                        tool_name: tool_name.to_string(),
                        success: false,
                        output: format!(
                            "Unbekanntes oder nicht implementiertes Tool: '{}'",
                            tool_name
                        ),
                        executed_at: now,
                    }
                }
            }
        }
    }

    /// Access the McpManager
    pub fn mcp(&self) -> &McpManager {
        &self.mcp_manager
    }

    /// Detect active OS window with privacy filter
    pub fn detect_active_window(&self) -> String {
        // Only filled on Linux/BSD.
        #[cfg_attr(any(target_os = "windows", target_os = "macos"), allow(unused_mut))]
        let mut title = String::new();

        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        {
            if let Ok(out) = std::process::Command::new("xdotool")
                .args(["getactivewindow", "getwindowname"])
                .output()
                && out.status.success()
            {
                title = String::from_utf8_lossy(&out.stdout).trim().to_string();
            }
            if title.is_empty()
                && let Ok(out) = std::process::Command::new("kdotool")
                    .args(["getactivewindow", "getwindowname"])
                    .output()
                && out.status.success()
            {
                title = String::from_utf8_lossy(&out.stdout).trim().to_string();
            }
        }

        // Privacy filter
        let privacy_keywords = [
            "password",
            "passwort",
            "banking",
            "incognito",
            "privat",
            "login",
            "signin",
            "auth",
            "secret",
            "credit card",
        ];

        let lower = title.to_lowercase();
        if privacy_keywords.iter().any(|k| lower.contains(k)) {
            return "(Vertrauliches Fenster verborgen)".to_string();
        }

        if title.is_empty() {
            "Desktop".to_string()
        } else {
            title
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_tool_auto_approval_policy() {
        for tool in [
            "filesystem__delete_file",
            "filesystem__read_file",
            "plugin__execute",
            "unknown_tool",
            "open_external_url",
            "app_control",
            "gui_action",
            "read_clipboard",
            "take_screenshot",
        ] {
            assert!(!tool_allows_auto_approval(tool), "{tool}");
        }

        assert!(tool_allows_auto_approval("set_timer"));
    }

    #[test]
    fn a_webcam_photo_always_asks_and_goes_on_only_when_approved() {
        let engine = CompanionEngine::new();
        assert!(
            engine
                .request_webcam("data:text/html;base64,AA".into())
                .is_err()
        );
        assert!(
            engine
                .request_webcam("data:image/jpeg;base64,".into())
                .is_err()
        );
        let photo = "data:image/jpeg;base64,/9j/AA".to_string();
        // Even with safe tools approved on their own it waits for the user.
        let mut settings = engine.get_state().settings;
        settings.auto_approve_safe_tools = true;
        engine.update_settings(settings);
        let first = engine.request_webcam(photo.clone()).unwrap();
        assert!(first.requires_confirmation);
        assert!(!tool_allows_auto_approval(WEBCAM_TOOL));
        assert_eq!(
            engine.peek_webcam(&first.id).as_deref(),
            Some(photo.as_str())
        );
        // A newer photo replaces the older one and its request.
        let second = engine.request_webcam(photo.clone()).unwrap();
        assert_eq!(engine.peek_webcam(&first.id), None);
        let pending = engine.get_state().pending_tool_calls;
        assert!(pending.iter().all(|c| c.id != first.id));
        // Refused: the photo is gone.
        engine.resolve_tool_call(&second.id, false).unwrap();
        assert_eq!(engine.peek_webcam(&second.id), None);
        assert_eq!(engine.take_screen(&second.id), None);
        // Approved: handed to the pet's look once.
        let third = engine.request_webcam(photo.clone()).unwrap();
        assert!(engine.resolve_tool_call(&third.id, true).unwrap().success);
        assert_eq!(engine.peek_webcam(&third.id), None);
        assert_eq!(
            engine.take_screen(&third.id).as_deref(),
            Some(photo.as_str())
        );
        // The plain tool call without a photo of its own finds nothing.
        let bare = engine
            .request_tool_call(WEBCAM_TOOL, serde_json::json!({}))
            .unwrap();
        assert!(bare.requires_confirmation);
        assert!(!engine.resolve_tool_call(&bare.id, true).unwrap().success);
    }

    #[test]
    fn a_screenshot_is_handed_out_once_and_only_for_its_call() {
        let engine = CompanionEngine::new();
        engine.keep_screen("call_1", "data:image/png;base64,AA");
        assert_eq!(engine.take_screen("call_2"), None);
        assert_eq!(
            engine.take_screen("call_1").as_deref(),
            Some("data:image/png;base64,AA")
        );
        assert_eq!(engine.take_screen("call_1"), None);
    }

    #[test]
    fn a_look_at_the_screen_asks_once_per_session_only_with_a_local_model() {
        let engine = CompanionEngine::new();
        let cloud = ScreenTrust {
            local: false,
            always: true,
        };
        let local = ScreenTrust {
            local: true,
            always: false,
        };
        let shot = |trust| {
            engine
                .request_tool_call_with("take_screenshot", serde_json::json!({}), trust)
                .unwrap()
                .requires_confirmation
        };
        // A cloud model always asks, even with the setting on; a local one asks the first time.
        assert!(shot(cloud));
        assert!(shot(local));
        // Allowed for the session from the cloud: nothing changes.
        engine.grant_screen_for_session(cloud);
        assert!(shot(local));
        engine.grant_screen_for_session(local);
        assert!(!shot(local));
        assert!(shot(cloud));
        // Other sensitive tools keep asking.
        let clip = engine
            .request_tool_call_with("read_clipboard", serde_json::json!({}), local)
            .unwrap();
        assert!(clip.requires_confirmation);
        // The setting alone is enough with a local model.
        let fresh = CompanionEngine::new();
        let always = ScreenTrust {
            local: true,
            always: true,
        };
        assert!(
            !fresh
                .request_tool_call_with("take_screenshot", serde_json::json!({}), always)
                .unwrap()
                .requires_confirmation
        );
    }

    #[test]
    fn test_external_and_sensitive_tools_wait_without_execution() {
        let engine = CompanionEngine::new();
        for (tool, arguments) in [
            (
                "filesystem__delete_file",
                serde_json::json!({"path": "must-not-be-deleted"}),
            ),
            ("unknown_tool", serde_json::json!({})),
            ("read_clipboard", serde_json::json!({})),
            ("take_screenshot", serde_json::json!({})),
            ("app_control", serde_json::json!({"action": "close"})),
        ] {
            let request = engine.request_tool_call(tool, arguments).unwrap();
            assert!(request.requires_confirmation, "{tool}");
            assert_eq!(request.status, "pending");
            assert!(engine.get_state().tool_history.is_empty());
        }
        let pending = engine.get_state().pending_tool_calls;
        assert_eq!(pending.len(), 5);
        for request in pending {
            let rejected = engine.resolve_tool_call(&request.id, false).unwrap();
            assert!(!rejected.success);
        }
        assert!(engine.get_state().pending_tool_calls.is_empty());
        assert_eq!(engine.get_state().tool_history.len(), 5);
    }

    #[test]
    fn test_safe_tool_auto_approval_respects_settings() {
        let engine = CompanionEngine::new();
        let approved = engine
            .request_tool_call("set_timer", serde_json::json!({"seconds": 10}))
            .unwrap();
        assert!(!approved.requires_confirmation);
        assert_eq!(approved.status, "approved");
        assert_eq!(engine.get_state().tool_history.len(), 1);

        engine.update_settings(CompanionSettings {
            auto_approve_safe_tools: false,
            ..CompanionSettings::default()
        });
        let pending = engine
            .request_tool_call("set_timer", serde_json::json!({"seconds": 10}))
            .unwrap();
        assert!(pending.requires_confirmation);
        assert_eq!(pending.status, "pending");
        assert_eq!(engine.get_state().tool_history.len(), 1);
        assert_eq!(engine.get_state().pending_tool_calls.len(), 1);
    }

    #[test]
    fn test_neurohormones_computation() {
        let mut hormones = Neurohormones::default();
        hormones.apply_interaction("compliment");
        assert!(hormones.oxytocin > 75.0);
        assert!(hormones.cortisol < 20.0);

        hormones.apply_interaction("rest");
        assert_eq!(hormones.fatigue, 5.0);
        assert_eq!(hormones.energy_level, 95);
    }

    #[test]
    fn a_headpat_calms_more_than_a_poke() {
        let mut patted = Neurohormones::default();
        let mut poked = Neurohormones::default();
        patted.apply_interaction("headpat");
        poked.apply_interaction("poke");
        assert!(patted.oxytocin > poked.oxytocin);
        assert!(patted.cortisol < poked.cortisol);
        assert!(poked.dopamine > patted.dopamine);
    }

    #[test]
    fn holding_hands_is_the_closest_touch_and_a_high_five_the_most_joyful() {
        let mut held = Neurohormones::default();
        let mut patted = Neurohormones::default();
        let mut high_five = Neurohormones::default();
        held.apply_interaction("hold_hand");
        patted.apply_interaction("headpat");
        high_five.apply_interaction("high_five");
        assert!(held.oxytocin > patted.oxytocin);
        assert!(held.cortisol < patted.cortisol);
        assert!(high_five.dopamine > held.dopamine);
    }

    #[test]
    fn feeding_cheers_up_and_gives_energy() {
        let mut fed = Neurohormones::default();
        let before = fed.clone();
        fed.apply_interaction("feed");
        assert!(fed.dopamine > before.dopamine);
        assert!(fed.fatigue < before.fatigue);
    }

    #[test]
    #[ignore = "öffnet example.com im Standardbrowser; nur von Hand: cargo test --lib test_companion_tool_safety_countdown -- --ignored"]
    fn test_companion_tool_safety_countdown() {
        let engine = CompanionEngine::new();
        let req = engine
            .request_tool_call(
                "open_external_url",
                serde_json::json!({ "url": "https://example.com" }),
            )
            .unwrap();

        assert!(req.requires_confirmation);
        assert_eq!(req.status, "pending");

        let state = engine.get_state();
        assert_eq!(state.pending_tool_calls.len(), 1);

        let exec = engine.resolve_tool_call(&req.id, true).unwrap();
        assert!(exec.success);
        assert!(exec.output.contains("https://example.com"));

        let after = engine.get_state();
        assert_eq!(after.pending_tool_calls.len(), 0);
        assert_eq!(after.tool_history.len(), 1);
    }

    #[test]
    fn test_companion_tool_rejection() {
        let engine = CompanionEngine::new();
        let req = engine
            .request_tool_call(
                "open_external_url",
                serde_json::json!({ "url": "https://untrusted.com" }),
            )
            .unwrap();

        let exec = engine.resolve_tool_call(&req.id, false).unwrap();
        assert!(!exec.success);
        assert!(exec.output.contains("abgelehnt"));
    }

    #[test]
    fn test_emotion_state_mapping() {
        let mut hormones = Neurohormones::default();
        let mut emotion = EmotionState::default();

        hormones.apply_interaction("compliment");
        let emo = emotion.from_hormones(&hormones);
        assert!(emo == "warm" || emo == "curious" || emo == "excited");

        hormones.apply_interaction("rest");
        assert!(!hormones.is_sleeping());

        hormones.fatigue = 98.0;
        assert!(hormones.is_sleeping());
        let sleep_emo = emotion.from_hormones(&hormones);
        assert_eq!(sleep_emo, "sleepy");
    }
}
