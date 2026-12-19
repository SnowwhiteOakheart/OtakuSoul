//! Spoken audio of the desktop pet's fixed lines (stroked, poked, the timer is over), kept on disk
//! per voice so a touch is answered without waiting for the synthesis.

use std::path::{Path, PathBuf};

use crate::modules::accessories::sha256_hex;
use crate::modules::tts_local;
use crate::modules::voice::{TtsEngine, TtsFilterMode, VoiceConfig, synthesize_speech};

/// At most this many clips are kept (the oldest go first): some dozen voices and languages.
const MAX_CLIPS: usize = 200;
/// Config fields that do not change the synthesised audio: secrets, recognition and what is
/// applied when it is played.
const NOT_AUDIBLE: &[&str] = &[
    "elevenlabs_api_key",
    "openai_api_key",
    "stt",
    "output_device_id",
    "effects",
    "inherited",
    "narrator_for_actions",
    "filter_mode",
];

fn dir() -> PathBuf {
    crate::modules::paths::base_dirs()
        .1
        .join("cache")
        .join("pet_lines")
}

/// File name of `text` in this voice. `local`: the app-wide settings of the local speech engine.
fn clip_name(text: &str, config: &VoiceConfig, local: &str) -> String {
    let mut voice = serde_json::to_value(config).unwrap_or_default();
    if let Some(fields) = voice.as_object_mut() {
        for field in NOT_AUDIBLE {
            fields.remove(*field);
        }
        if let Some(rvc) = fields.get_mut("rvc").and_then(|v| v.as_object_mut()) {
            rvc.remove("api_key");
        }
    }
    let key = serde_json::json!([text, voice, local]).to_string();
    format!("{}.txt", sha256_hex(key.as_bytes()))
}

fn clip_path(text: &str, config: &VoiceConfig) -> PathBuf {
    let local = if config.engine == TtsEngine::Local {
        serde_json::to_string(&tts_local::load_settings()).unwrap_or_default()
    } else {
        String::new()
    };
    dir().join(clip_name(text, config, &local))
}

fn store(path: &Path, audio: &str) -> std::io::Result<()> {
    let Some(dir) = path.parent() else {
        return Ok(());
    };
    std::fs::create_dir_all(dir)?;
    // Written aside first: a crash never leaves half a clip under the real name.
    let part = path.with_extension("part");
    std::fs::write(&part, audio)?;
    std::fs::rename(&part, path)?;
    prune(dir, MAX_CLIPS)
}

fn prune(dir: &Path, keep: usize) -> std::io::Result<()> {
    let mut clips: Vec<_> = std::fs::read_dir(dir)?
        .flatten()
        .filter_map(|entry| Some((entry.metadata().ok()?.modified().ok()?, entry.path())))
        .collect();
    clips.sort();
    for (_, path) in clips.iter().take(clips.len().saturating_sub(keep)) {
        let _ = std::fs::remove_file(path);
    }
    Ok(())
}

/// The line as audio (data URL), from disk where it was spoken before. Its actions
/// (`*yawns*`) become sounds or are left out, whatever the voice does with them in the chat.
pub async fn audio(text: &str, config: &VoiceConfig) -> Result<String, String> {
    let path = clip_path(text, config);
    if let Ok(audio) = std::fs::read_to_string(&path) {
        return Ok(audio);
    }
    let mut voice = config.clone();
    voice.filter_mode = TtsFilterMode::StripActions;
    let audio = synthesize_speech(text, &voice).await?;
    if let Err(e) = store(&path, &audio) {
        tracing::warn!("Spruch des Pets nicht gespeichert: {e}");
    }
    Ok(audio)
}

/// Whether a line may be spoken ahead of time, without being asked for: never at a cost (paid
/// or the user's own servers) and never by loading a speech model into graphics memory.
async fn free_to_prepare(config: &VoiceConfig) -> bool {
    if config.rvc.enabled {
        return false;
    }
    match config.engine {
        TtsEngine::Edge | TtsEngine::Kokoro => true,
        TtsEngine::Local => {
            config.local_model_id.is_some()
                && tts_local::engine().loaded_model().await == config.local_model_id
        }
        _ => false,
    }
}

/// Speaks the line ahead of time where that is free; false when it is not there afterwards.
pub async fn prepare(text: &str, config: &VoiceConfig) -> bool {
    clip_path(text, config).exists()
        || (free_to_prepare(config).await && audio(text, config).await.is_ok())
}

/// Forgets all clips: a cloned voice or a feeling casting changed or was deleted.
pub fn clear() {
    let _ = std::fs::remove_dir_all(dir());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn voice(extra: serde_json::Value) -> VoiceConfig {
        let mut json = serde_json::json!({ "engine": "elevenlabs", "voice_id": "a" });
        for (key, value) in extra.as_object().unwrap() {
            json[key] = value.clone();
        }
        serde_json::from_value(json).unwrap()
    }

    #[test]
    fn a_clip_belongs_to_text_and_sound_of_the_voice() {
        let plain = clip_name("Hey!", &voice(serde_json::json!({})), "");
        // Neither keys nor what happens at playback ask for another synthesis.
        let same = voice(serde_json::json!({
            "elevenlabs_api_key": "geheim", "openai_api_key": "geheim",
            "output_device_id": "x", "narrator_for_actions": true, "filter_mode": "all",
        }));
        assert_eq!(clip_name("Hey!", &same, ""), plain);
        let other = voice(serde_json::json!({ "voice_id": "b" }));
        assert_ne!(clip_name("Hey!", &other, ""), plain);
        let faster = voice(serde_json::json!({ "rate": "+20%" }));
        assert_ne!(clip_name("Hey!", &faster, ""), plain);
        assert_ne!(clip_name("Huch!", &voice(serde_json::json!({})), ""), plain);
        assert_ne!(clip_name("Hey!", &voice(serde_json::json!({})), "x"), plain);
    }

    #[test]
    fn keeps_only_the_newest_clips() {
        let dir = std::env::temp_dir().join(format!("otakusoul-pet-lines-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        for i in 0..4u64 {
            let path = dir.join(format!("{i}.txt"));
            std::fs::write(&path, "x").unwrap();
            let at = std::time::UNIX_EPOCH + std::time::Duration::from_secs(1000 + i);
            std::fs::File::options()
                .write(true)
                .open(&path)
                .unwrap()
                .set_modified(at)
                .unwrap();
        }
        prune(&dir, 2).unwrap();
        assert!(!dir.join("1.txt").exists());
        assert!(dir.join("2.txt").exists() && dir.join("3.txt").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn nothing_paid_or_unloaded_is_prepared() {
        for engine in ["elevenlabs", "openai", "local", "disabled"] {
            let config = voice(serde_json::json!({ "engine": engine }));
            assert!(!free_to_prepare(&config).await, "{engine}");
        }
        assert!(free_to_prepare(&voice(serde_json::json!({ "engine": "edge" }))).await);
    }
}
