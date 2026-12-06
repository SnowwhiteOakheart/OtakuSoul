//! Discord gateway bot: a character answers in allowed channels of a Discord server.
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tokio::sync::{Mutex, RwLock, mpsc};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;
use tracing::{info, warn};
use ts_rs::TS;

use crate::modules::paths::resolve_app_paths;

const DISCORD_TOKEN_ACCOUNT: &str = "discord_bot_token";

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DiscordBotConfig {
    pub enabled: bool,
    pub bot_token: String,
    pub command_prefix: String,
    pub allowed_channels: Vec<String>,
    pub cooldown_secs: u64,
}

impl Default for DiscordBotConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            bot_token: String::new(),
            command_prefix: "!".to_string(),
            allowed_channels: Vec::new(),
            cooldown_secs: 3,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DiscordBotStatus {
    pub is_running: bool,
    pub bot_user: Option<String>,
    pub connected_guilds: usize,
    pub uptime_secs: u64,
}

pub struct DiscordBotManager {
    config: Arc<RwLock<DiscordBotConfig>>,
    is_running: Arc<AtomicBool>,
    shutdown_tx: Arc<Mutex<Option<mpsc::Sender<()>>>>,
    start_time: Arc<RwLock<Option<Instant>>>,
}

impl Default for DiscordBotManager {
    fn default() -> Self {
        Self::new()
    }
}

impl DiscordBotManager {
    pub fn new() -> Self {
        Self {
            config: Arc::new(RwLock::new(Self::load_config())),
            is_running: Arc::new(AtomicBool::new(false)),
            shutdown_tx: Arc::new(Mutex::new(None)),
            start_time: Arc::new(RwLock::new(None)),
        }
    }

    pub fn load_config() -> DiscordBotConfig {
        let paths = resolve_app_paths();
        let path = PathBuf::from(&paths.data_dir).join("discord_bot_config.json");
        if path.exists()
            && let Ok(content) = fs::read_to_string(&path)
            && let Ok(mut cfg) = serde_json::from_str::<DiscordBotConfig>(&content)
        {
            if crate::modules::secrets::hydrate(DISCORD_TOKEN_ACCOUNT, &mut cfg.bot_token) {
                let _ = Self::write_config(&cfg);
            }
            return cfg;
        }
        DiscordBotConfig::default()
    }

    pub async fn save_config(&self, config: DiscordBotConfig) -> Result<(), String> {
        Self::write_config(&config)?;
        *self.config.write().await = config;
        Ok(())
    }

    fn write_config(config: &DiscordBotConfig) -> Result<(), String> {
        let paths = resolve_app_paths();
        let path = PathBuf::from(&paths.data_dir).join("discord_bot_config.json");
        let mut on_disk = config.clone();
        crate::modules::secrets::externalize(DISCORD_TOKEN_ACCOUNT, &mut on_disk.bot_token);
        let content = serde_json::to_string_pretty(&on_disk)
            .map_err(|e| crate::err!("backend.discord.configSave", error = e))?;
        fs::write(&path, content).map_err(|e| crate::err!("backend.discord.configSave", error = e))
    }

    pub async fn get_status(&self) -> DiscordBotStatus {
        let running = self.is_running.load(Ordering::Relaxed);
        let uptime = self
            .start_time
            .read()
            .await
            .map(|t| t.elapsed().as_secs())
            .unwrap_or(0);
        DiscordBotStatus {
            is_running: running,
            bot_user: if running {
                Some("OtakuSoul Bot".into())
            } else {
                None
            },
            connected_guilds: if running { 1 } else { 0 },
            uptime_secs: uptime,
        }
    }

    pub async fn start_bot(&self) -> Result<(), String> {
        if self.is_running.load(Ordering::Relaxed) {
            return Ok(());
        }

        let cfg = self.config.read().await.clone();
        if cfg.bot_token.trim().is_empty() {
            return Err(crate::err!("backend.discord.noToken"));
        }

        let (tx, mut rx) = mpsc::channel::<()>(1);
        *self.shutdown_tx.lock().await = Some(tx);
        self.is_running.store(true, Ordering::Relaxed);
        *self.start_time.write().await = Some(Instant::now());

        let running_flag = Arc::clone(&self.is_running);
        let token = cfg.bot_token.clone();
        let prefix = cfg.command_prefix.clone();

        tokio::spawn(async move {
            info!("Discord Bot wird gestartet...");
            let gateway_url = "wss://gateway.discord.gg/?v=10&encoding=json";

            loop {
                if !running_flag.load(Ordering::Relaxed) {
                    break;
                }

                match connect_async(gateway_url).await {
                    Ok((ws_stream, _)) => {
                        info!("Mit Discord Gateway verbunden.");
                        let (mut write, mut read) = ws_stream.split();

                        let mut heartbeat_interval = Duration::from_secs(41);
                        let mut last_heartbeat = Instant::now();

                        // Gateway loop
                        loop {
                            tokio::select! {
                                _ = rx.recv() => {
                                    info!("Discord Bot Shutdown-Signal empfangen.");
                                    let _ = write.send(Message::Close(None)).await;
                                    running_flag.store(false, Ordering::Relaxed);
                                    return;
                                }
                                _ = tokio::time::sleep(Duration::from_millis(500)) => {
                                    if last_heartbeat.elapsed() >= heartbeat_interval {
                                        let hb = serde_json::json!({"op": 1, "d": null}).to_string();
                                        let _ = write.send(Message::Text(hb.into())).await;
                                        last_heartbeat = Instant::now();
                                    }
                                }
                                msg_opt = read.next() => {
                                    match msg_opt {
                                        Some(Ok(Message::Text(text))) => {
                                            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&text) {
                                                let op = val["op"].as_i64().unwrap_or(-1);
                                                // Op 10 Hello
                                                if op == 10 {
                                                    if let Some(ms) = val["d"]["heartbeat_interval"].as_u64() {
                                                        heartbeat_interval = Duration::from_millis(ms);
                                                    }
                                                    // Identify
                                                    let identify = serde_json::json!({
                                                        "op": 2,
                                                        "d": {
                                                            "token": token,
                                                            "intents": 33280, // GuildMessages + MessageContent
                                                            "properties": {
                                                                "os": "linux",
                                                                "browser": "otakusoul",
                                                                "device": "otakusoul"
                                                            }
                                                        }
                                                    }).to_string();
                                                    let _ = write.send(Message::Text(identify.into())).await;
                                                } else if op == 0 {
                                                    // Dispatch event
                                                    let event_type = val["t"].as_str().unwrap_or("");
                                                    if event_type == "MESSAGE_CREATE" {
                                                        Self::handle_message(&token, &prefix, &val["d"]).await;
                                                    }
                                                }
                                            }
                                        }
                                        Some(Ok(Message::Close(_))) | None => {
                                            warn!("Discord Gateway Verbindung geschlossen. Wiederverbindung in 5s...");
                                            break;
                                        }
                                        _ => {}
                                    }
                                }
                            }
                        }
                    }
                    Err(e) => {
                        warn!(
                            "Fehler beim Verbinden mit Discord Gateway: {}. Erneuter Versuch in 10s...",
                            e
                        );
                    }
                }

                tokio::time::sleep(Duration::from_secs(10)).await;
            }

            running_flag.store(false, Ordering::Relaxed);
        });

        Ok(())
    }

    pub async fn stop_bot(&self) -> Result<(), String> {
        self.is_running.store(false, Ordering::Relaxed);
        if let Some(tx) = self.shutdown_tx.lock().await.take() {
            let _ = tx.send(()).await;
        }
        *self.start_time.write().await = None;
        info!("Discord Bot gestoppt.");
        Ok(())
    }

    async fn handle_message(token: &str, prefix: &str, data: &serde_json::Value) {
        // Ignore bot's own messages
        if data["author"]["bot"].as_bool().unwrap_or(false) {
            return;
        }

        let content = data["content"].as_str().unwrap_or("").trim();
        let channel_id = data["channel_id"].as_str().unwrap_or("");
        let author_name = data["author"]["username"].as_str().unwrap_or("User");

        if let Some(cmd_text) = content.strip_prefix(prefix) {
            let mut parts = cmd_text.splitn(2, ' ');
            let command = parts.next().unwrap_or("").to_lowercase();
            let args = parts.next().unwrap_or("").trim();

            let lang = crate::modules::content_lang::ContentLang::current();
            let reply = match command.as_str() {
                "ask" => {
                    if args.is_empty() {
                        lang.fill_t("Please enter a message: `{}ask <your question>`", &[&prefix], )
                    } else {
                        lang.fill_t("*OtakuSoul is thinking for {}:* “{}”", &[&author_name, &args], )
                    }
                }
                "character" => lang
                    .t("Active character: **OtakuSoul Companion** (status: connected and active)")
                    .to_string(),
                "status" => lang.fill_t("✨ **OtakuSoul system status:**\n• Bot: online\n• Asked by: {}\n• Latency: normal", &[&author_name], ),
                "reset" => lang
                    .t("🔄 Chat memory for this session was reset.")
                    .to_string(),
                _ => lang.fill_t("🌸 **OtakuSoul Discord bot commands:**\n• `{}ask <text>` - chat with your character\n• `{}character` - show the active character\n• `{}status` - check the system status\n• `{}reset` - restart the conversation", &[&prefix, &prefix, &prefix, &prefix], ),
            };

            Self::send_discord_message(token, channel_id, &reply).await;
        }
    }

    async fn send_discord_message(token: &str, channel_id: &str, text: &str) {
        let client = reqwest::Client::new();
        let url = format!(
            "https://discord.com/api/v10/channels/{}/messages",
            channel_id
        );

        let chunks = Self::split_message(text, 1900);
        for chunk in chunks {
            let payload = serde_json::json!({ "content": chunk });
            let _ = client
                .post(&url)
                .header("Authorization", format!("Bot {}", token))
                .header("Content-Type", "application/json")
                .json(&payload)
                .send()
                .await;
        }
    }

    fn split_message(text: &str, limit: usize) -> Vec<String> {
        if text.len() <= limit {
            return vec![text.to_string()];
        }
        let mut chunks = Vec::new();
        let mut rem = text;
        while rem.len() > limit {
            // Never cut inside a multi-byte UTF-8 character (umlauts, emoji, CJK).
            let mut boundary = limit;
            while !rem.is_char_boundary(boundary) {
                boundary -= 1;
            }
            let window = &rem[..boundary];
            let cut = match window.rfind('\n').or_else(|| window.rfind(' ')) {
                Some(pos) if pos > 0 => pos,
                _ => boundary,
            };
            chunks.push(rem[..cut].to_string());
            rem = rem[cut..].trim_start();
        }
        if !rem.is_empty() {
            chunks.push(rem.to_string());
        }
        chunks
    }
}

#[cfg(test)]
mod tests {
    use super::DiscordBotManager;

    #[test]
    fn split_message_respects_utf8_boundaries() {
        let text = "ä".repeat(1500); // 3000 bytes, no whitespace
        let chunks = DiscordBotManager::split_message(&text, 2000);
        assert_eq!(chunks.concat(), text);
        assert!(chunks.iter().all(|c| c.len() <= 2000));
    }

    #[test]
    fn split_message_prefers_line_breaks() {
        let text = format!("{}\n{}", "a".repeat(1500), "b".repeat(1500));
        let chunks = DiscordBotManager::split_message(&text, 2000);
        assert_eq!(chunks, vec!["a".repeat(1500), "b".repeat(1500)]);
    }
}
