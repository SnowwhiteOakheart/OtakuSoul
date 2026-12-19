//! Text-to-speech, speech recognition and per-character voice settings.

#[tauri::command]
pub async fn list_available_voices(
    engine: String,
    elevenlabs_api_key: String,
    kokoro_voices_path: String,
) -> Result<Vec<crate::modules::voice::ScannedVoice>, String> {
    crate::modules::voice::list_available_voices(&engine, &elevenlabs_api_key, &kokoro_voices_path)
        .await
}

#[tauri::command]
pub fn get_kokoro_installation() -> Option<crate::modules::kokoro::KokoroInstallResult> {
    crate::modules::kokoro::detect_installation()
}

#[tauri::command]
pub async fn install_kokoro_model(
    app: tauri::AppHandle,
) -> Result<crate::modules::kokoro::KokoroInstallResult, String> {
    crate::modules::kokoro::install(&app).await
}

#[tauri::command]
pub async fn synthesize_speech(
    text: String,
    config: crate::modules::voice::VoiceConfig,
    reply: Option<String>,
) -> Result<String, String> {
    crate::modules::voice::synthesize_speech_in(&text, &config, reply.as_deref()).await
}

/// A fixed line of the desktop pet as audio, synthesised once per voice and then read from disk.
#[tauri::command]
pub async fn pet_line_audio(
    text: String,
    config: crate::modules::voice::VoiceConfig,
) -> Result<String, String> {
    crate::modules::pet_lines::audio(&text, &config).await
}

/// Speaks such a line ahead of time where that costs nothing; false when it was not possible.
#[tauri::command]
pub async fn prepare_pet_line(text: String, config: crate::modules::voice::VoiceConfig) -> bool {
    crate::modules::pet_lines::prepare(&text, &config).await
}

/// The feeling casting of a VoiceDesign voice (`voice_id` + own description), if there is one.
#[tauri::command(async)]
pub fn get_voice_cast(
    model_id: String,
    voice_id: String,
    description: String,
) -> Option<crate::modules::tts_local::VoiceCast> {
    let (description, language) = crate::modules::tts_local::cast_target(&voice_id, &description);
    crate::modules::tts_local::voice_cast(&model_id, &description, &language)
}

/// Casts the feeling references of a VoiceDesign voice; progress goes to `voice-cast-progress`.
#[tauri::command]
pub async fn cast_voice_feelings(
    app: tauri::AppHandle,
    model_id: String,
    voice_id: String,
    description: String,
) -> Result<crate::modules::tts_local::VoiceCast, String> {
    use tauri::Emitter;
    let (description, language) = crate::modules::tts_local::cast_target(&voice_id, &description);
    crate::modules::pet_lines::clear();
    crate::modules::tts_local::cast_voice(&model_id, &description, &language, &move |p| {
        let _ = app.emit("voice-cast-progress", p);
    })
    .await
}

#[tauri::command(async)]
pub fn delete_voice_cast(model_id: String, voice_id: String, description: String) {
    let (description, language) = crate::modules::tts_local::cast_target(&voice_id, &description);
    crate::modules::tts_local::delete_voice_cast(&model_id, &description, &language);
    crate::modules::pet_lines::clear();
}

#[tauri::command(async)]
pub fn list_tts_models() -> Vec<crate::modules::tts_local::TtsModelInfo> {
    crate::modules::tts_local::list_models()
}

/// The OmniVoice terms a free voice description becomes (live preview in the voice dialog).
#[tauri::command]
pub fn omnivoice_voice_terms(description: String) -> String {
    crate::modules::tts_local::omnivoice_instruct(&description)
}

#[tauri::command]
pub async fn download_tts_model(app: tauri::AppHandle, model_id: String) -> Result<(), String> {
    crate::modules::tts_local::download_model(&app, &model_id).await
}

/// The whisper.cpp models the app can download (with the path of those already there).
#[tauri::command]
pub fn list_whisper_models() -> Vec<crate::modules::voice::WhisperModelInfo> {
    crate::modules::voice::list_whisper_models()
}

/// Downloads a whisper.cpp model; progress goes to `whisper-model-progress`. Returns its path.
#[tauri::command]
pub async fn download_whisper_model(
    app: tauri::AppHandle,
    model_id: String,
) -> Result<String, String> {
    crate::modules::voice::download_whisper_model(&app, &model_id).await
}

#[tauri::command]
pub fn cancel_whisper_download() {
    crate::modules::voice::cancel_whisper_download();
}

#[tauri::command]
pub fn cancel_tts_model_download() {
    crate::modules::tts_local::cancel_download();
}

#[tauri::command]
pub async fn delete_tts_model(model_id: String) -> Result<(), String> {
    crate::modules::tts_local::delete_model(&model_id).await
}

#[tauri::command]
pub fn get_tts_local_settings() -> crate::modules::tts_local::TtsLocalSettings {
    crate::modules::tts_local::load_settings()
}

#[tauri::command]
pub async fn save_tts_local_settings(
    settings: crate::modules::tts_local::TtsLocalSettings,
) -> Result<(), String> {
    crate::modules::tts_local::save_settings(&settings)?;
    // The spoken disclaimer is a server flag; the next synthesis restarts it as needed.
    Ok(())
}

#[tauri::command(async)]
pub fn list_cloned_voices() -> Vec<crate::modules::tts_local::ClonedVoice> {
    crate::modules::tts_local::list_cloned_voices()
}

/// Stores a cloned voice from base64-encoded little-endian f32 mono samples.
#[tauri::command(async)]
pub fn create_cloned_voice(
    name: String,
    samples_base64: String,
    sample_rate: u32,
    ref_text: String,
    language: String,
    consent: bool,
) -> Result<crate::modules::tts_local::ClonedVoice, String> {
    let bytes = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, samples_base64)
        .map_err(|e| crate::err!("backend.voice.pcmDecode", error = e))?;
    if bytes.len() % 4 != 0 {
        return Err(crate::err!("backend.voice.pcmFormat"));
    }
    let samples: Vec<f32> = bytes
        .as_chunks::<4>()
        .0
        .iter()
        .map(|c| f32::from_le_bytes(*c))
        .collect();
    crate::modules::pet_lines::clear();
    crate::modules::tts_local::create_cloned_voice(
        &name,
        &samples,
        sample_rate,
        &ref_text,
        &language,
        consent,
    )
}

#[tauri::command]
pub fn delete_cloned_voice(voice_id: String) -> Result<(), String> {
    crate::modules::pet_lines::clear();
    crate::modules::tts_local::delete_cloned_voice(&voice_id)
}

/// Loads the speech recognition model ahead of the first utterance (a spoken conversation
/// starts), on the GPU when CrispASR can; nothing to do otherwise.
#[tauri::command]
pub async fn warm_speech_recognition(config: crate::modules::voice::SttConfig) {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    if config.engine == crate::modules::voice::SttEngine::NativeWhisper {
        crate::modules::voice::stt_server::warm(&config).await;
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    let _ = config;
}

#[tauri::command]
pub async fn transcribe_speech(
    audio_base64: String,
    config: crate::modules::voice::SttConfig,
) -> Result<String, String> {
    crate::modules::voice::transcribe_speech(&audio_base64, &config).await
}

#[tauri::command]
pub fn get_character_voice_config(char_id: String) -> crate::modules::voice::VoiceConfig {
    crate::modules::voice::load_character_voice_config(&char_id)
}

#[tauri::command]
pub fn save_character_voice_config(
    char_id: String,
    config: crate::modules::voice::VoiceConfig,
) -> Result<(), String> {
    crate::modules::voice::save_character_voice_config(&char_id, &config)
}

/// Starts speech detection (Silero VAD) for a recording; loads the small model on first use.
/// An error means: no model (offline) – the recording then judges by level alone.
#[tauri::command]
pub async fn vad_open(stream: String) -> Result<(), String> {
    crate::modules::vad::open(&stream).await
}

/// Speech probability (0–1) of the new 16 kHz samples; `None` while a block is incomplete.
#[tauri::command(async)]
pub fn vad_process(stream: String, samples: Vec<f32>) -> Result<Option<f32>, String> {
    crate::modules::vad::process(&stream, &samples)
}

#[tauri::command(async)]
pub fn vad_close(stream: String) {
    crate::modules::vad::close(&stream);
}
