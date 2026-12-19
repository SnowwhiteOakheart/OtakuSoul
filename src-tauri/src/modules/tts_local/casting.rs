//! Feelings for VoiceDesign voices by "casting" reference clips.
//!
//! A feeling added to a VoiceDesign description re-rolls the whole voice (GPU tests 16.12.2026,
//! `docs/ai/hardware-models-audio.md`). Instead, the voice is designed once and VoiceDesign speaks
//! a few candidate lines per feeling with the *unchanged* description – the feeling only in the
//! words. The cloning model (Qwen3-TTS 1.7B Base) clones each top candidate; the one whose clone
//! sounds closest to the card's voice becomes that feeling's reference. In conversation every
//! sentence of that voice then goes through the cloning model with the reference of its feeling
//! (~0.8 s per sentence, no matter how often the reference changes).
//!
//! References are synthetic (spoken by VoiceDesign from a text description), stored next to the
//! user's clones as `voices/cast-<key>-<feeling>.wav|.txt` but without a `.json`, so they stay
//! out of the voice lists. The casting itself is `<data>/voice_casts/<key>.json`; the key is a
//! hash of description, models and language, so an edited description needs a new casting.

use serde::{Deserialize, Serialize};
use sha2::Digest;
use std::path::PathBuf;
use ts_rs::TS;

use super::catalog::{TtsModel, catalog_model, data_dir, is_installed, voices_dir};
use super::cloning::{ClonedVoice, write_reference};
use super::engine::{VoiceChoice, engine};
use super::timbre::{mean_timbre, timbre, timbre_similarity, wav_mono};

/// The model that clones the references: switches references in ~0.8 s (Chatterbox needs 5–6 s
/// per switch, GPU test `clone_switch_speed`).
pub const CAST_CLONER: &str = "qwen3-tts-1.7b";

/// A clone closer than this to the card's voice counts as the same character (same voice, other
/// sentence: ~0.92; outliers that were heard as another voice: below 0.8).
const MIN_CLOSENESS: f32 = 0.8;

/// Candidates whose speaking time per character is this far off the median were garbled
/// (skipped words or babbling).
const MAX_PACE_DEVIATION: f32 = 0.4;

/// How many of the closest candidates per feeling are cloned for the final choice.
const FINALISTS: usize = 2;

/// Attestation sent with the synthetic references (no person's voice is cloned).
const SYNTHETIC_ATTESTATION: &str = "Synthetic reference spoken by an AI voice-design model from a text description in OtakuSoul; no real person's voice is cloned.";

/// Lines that set the card's voice (plain statements).
const ANCHOR_LINES: [&str; 3] = [
    "Today is a perfectly ordinary day, and I have nothing special planned yet.",
    "The train leaves at half past eight, so we should head out in good time.",
    "I finished reading the book last night.",
];

/// What every finalist's clone speaks for the comparison: a plain line and one that made a
/// clone drift with Shiori's voice (GPU test `voice_casting`, 0.72 with sadness and excitement).
/// A finalist counts with its worse line.
const JUDGE_LINES: [&str; 2] = [
    "I finished reading the book last night.",
    "So you really came, after all these years.",
];

/// The feelings with a reference of their own and the candidate lines VoiceDesign speaks for
/// them (English source, translated in `presets/locales/<lang>.json`).
pub const CAST_FEELINGS: [(&str, [&str; 3]); 7] = [
    (
        "neutral",
        [
            "This morning I rearranged the books on the shelf and found an old postcard.",
            "It's supposed to rain tomorrow, so I'd better take an umbrella when I go into town.",
            "The library closes at six today; after that we can still go for a cup of tea.",
        ],
    ),
    (
        "joy",
        [
            "Oh, how lovely! I'm so happy you're here. This is truly the best day in ages!",
            "We did it! I'm so happy I could hug the whole world!",
            "That's wonderful! Thank you, thank you, I never expected this, I'm so delighted!",
        ],
    ),
    (
        "sadness",
        [
            "I don't know… it just hurts so much. I missed her so terribly, and now she's gone.",
            "It's so quiet here without you. I often sit by the window and wait, but no one comes.",
            "I really tried… but it wasn't enough. Maybe I was never good enough.",
        ],
    ),
    (
        "anger",
        [
            "You can't be serious! I've told you a hundred times to stop that!",
            "That's it, I've had enough! I always have to do everything myself, and nobody helps me!",
            "How dare you lie to me like that? I'm really furious with you!",
        ],
    ),
    (
        "excitement",
        [
            "Wow, look over there! Quick, come on, you have to see this, it's incredible!",
            "It's about to start, it's about to start! I can barely sit still, I'm so excited!",
            "Guess what happened! I got the concert tickets, both of them!",
        ],
    ),
    (
        "fear",
        [
            "Did you hear that? Someone's there… please, let's get out of here, fast.",
            "The lights went out… I can't see anything. Are you still there? Please say something.",
            "Something's moving in the closet. I don't dare open the door.",
        ],
    ),
    (
        "amusement",
        [
            "Haha, no, really? You rode your bike into the pond? That's too funny!",
            "Hehe, you've still got foam on your nose! Wait, let me take a quick picture.",
            "Oh no, haha, the cat stole the whole cake off the table again!",
        ],
    ),
];

/// Which reference a GoEmotion (or a mood tag's emotion) is spoken with; `neutral` for anything
/// without a fitting one.
pub fn cast_feeling(emotion: &str) -> &'static str {
    match emotion {
        "joy" | "optimism" | "approval" | "gratitude" | "admiration" | "love" | "caring"
        | "pride" | "relief" | "desire" => "joy",
        "sadness" | "grief" | "disappointment" | "remorse" => "sadness",
        "anger" | "annoyance" | "disapproval" | "disgust" => "anger",
        "excitement" | "surprise" | "realization" => "excitement",
        "fear" | "nervousness" => "fear",
        "amusement" => "amusement",
        _ => "neutral",
    }
}

/// One feeling's chosen reference.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CastFeeling {
    pub feeling: String,
    /// File name (without `.wav`) in the voice folder.
    pub reference: String,
    pub ref_text: String,
    /// How close the clone from this reference sounds to the card's voice (0–1, worse judge line).
    pub closeness: f32,
    /// Length of the reference: longer references make every line slower to speak.
    #[serde(default)]
    pub ref_seconds: f32,
}

/// The casting of one voice description.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct VoiceCast {
    pub key: String,
    pub designer: String,
    pub cloner: String,
    pub language: String,
    pub description: String,
    pub created_at: String,
    /// Feelings without an entry are spoken with the neutral reference.
    pub feelings: Vec<CastFeeling>,
}

/// Progress of a casting run (event `voice-cast-progress`).
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct VoiceCastProgress {
    pub done: u32,
    pub total: u32,
}

pub(super) fn cast_key(designer: &str, description: &str, language: &str) -> String {
    let mut hash = sha2::Sha256::new();
    for part in [designer, CAST_CLONER, language, description.trim()] {
        hash.update(part.as_bytes());
        hash.update([0]);
    }
    hash.finalize()[..8]
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// The description a character's voice is designed from (`design:<id>` or its own) and the
/// language its lines are spoken in: what a casting belongs to.
pub fn cast_target(voice_id: &str, own_description: &str) -> (String, String) {
    let settings = super::models::load_settings();
    (
        super::models::design_description(voice_id, &settings.designed_voices, own_description),
        crate::modules::content_lang::language_code(
            &crate::modules::content_lang::ContentLang::reply_language_name(),
        ),
    )
}

fn casts_dir() -> PathBuf {
    data_dir().join("voice_casts")
}

fn load_cast(key: &str) -> Option<VoiceCast> {
    serde_json::from_str(&std::fs::read_to_string(casts_dir().join(format!("{key}.json"))).ok()?)
        .ok()
}

/// The casting for this description, if there is one.
pub fn voice_cast(designer: &str, description: &str, language: &str) -> Option<VoiceCast> {
    load_cast(&cast_key(designer, description, language))
}

/// The cloning model and the reference a line with `emotion` is spoken with, when the voice has
/// a casting whose files are all there and the cloning model is installed.
pub(super) fn cast_reference(
    designer: &TtsModel,
    description: &str,
    language: &str,
    emotion: &str,
) -> Option<(&'static TtsModel, ClonedVoice)> {
    let cast = voice_cast(designer.id, description, language)?;
    let cloner = catalog_model(&cast.cloner).ok()?;
    if !is_installed(cloner) {
        return None;
    }
    let wanted = cast_feeling(emotion);
    let chosen = cast
        .feelings
        .iter()
        .find(|f| f.feeling == wanted)
        .or_else(|| cast.feelings.iter().find(|f| f.feeling == "neutral"))?;
    if !voices_dir()
        .join(format!("{}.wav", chosen.reference))
        .is_file()
    {
        return None;
    }
    Some((
        cloner,
        synthetic_voice(&chosen.reference, &chosen.ref_text, &cast.language),
    ))
}

/// Every casting on disk, by its voice description.
pub(super) fn list_casts() -> Vec<VoiceCast> {
    let Ok(entries) = std::fs::read_dir(casts_dir()) else {
        return Vec::new();
    };
    let mut casts: Vec<VoiceCast> = entries
        .flatten()
        .filter_map(|e| load_cast(e.path().file_stem()?.to_str()?))
        .filter(|cast| cast_neutral(cast).is_some())
        .collect();
    casts.sort_by(|a, b| a.description.cmp(&b.description));
    casts
}

/// The neutral reference of a casting: a synthetic voice any cloning model can take.
fn cast_neutral(cast: &VoiceCast) -> Option<ClonedVoice> {
    let neutral = cast.feelings.iter().find(|f| f.feeling == "neutral")?;
    voices_dir()
        .join(format!("{}.wav", neutral.reference))
        .is_file()
        .then(|| synthetic_voice(&neutral.reference, &neutral.ref_text, &cast.language))
}

/// The voice `cast:<key>` names.
pub(super) fn cast_clone(key: &str) -> Option<ClonedVoice> {
    if !key.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    cast_neutral(&load_cast(key)?)
}

/// Whether the voice is synthetic (no person was cloned).
pub(super) fn is_synthetic(voice: &ClonedVoice) -> bool {
    voice.consent_statement == SYNTHETIC_ATTESTATION
}

fn synthetic_voice(id: &str, ref_text: &str, language: &str) -> ClonedVoice {
    ClonedVoice {
        id: id.to_string(),
        name: id.to_string(),
        language: language.to_string(),
        ref_text: ref_text.to_string(),
        consent_statement: SYNTHETIC_ATTESTATION.to_string(),
        duration_secs: 0.0,
        created_at: String::new(),
    }
}

fn remove_reference(id: &str) {
    for ext in ["wav", "txt"] {
        let _ = std::fs::remove_file(voices_dir().join(format!("{id}.{ext}")));
    }
}

/// Removes the casting of this description with its references.
pub fn delete_voice_cast(designer: &str, description: &str, language: &str) {
    let key = cast_key(designer, description, language);
    if let Some(cast) = load_cast(&key) {
        for f in &cast.feelings {
            remove_reference(&f.reference);
        }
    }
    let _ = std::fs::remove_file(casts_dir().join(format!("{key}.json")));
}

/// Speaking time per character: what the garble check compares.
fn pace(seconds: f32, text: &str) -> f32 {
    seconds / text.chars().filter(|c| !c.is_whitespace()).count().max(1) as f32
}

/// Indices of the candidates whose pace is within `MAX_PACE_DEVIATION` of the median.
fn steady_paces(paces: &[f32]) -> Vec<bool> {
    let mut sorted = paces.to_vec();
    sorted.sort_by(f32::total_cmp);
    let median = sorted.get(sorted.len() / 2).copied().unwrap_or(0.0);
    paces
        .iter()
        .map(|p| median > 0.0 && (p / median - 1.0).abs() <= MAX_PACE_DEVIATION)
        .collect()
}

struct Candidate {
    feeling: &'static str,
    text: String,
    samples: Vec<f32>,
    rate: u32,
    closeness: f32,
    pace: f32,
}

/// Casts the feeling references for a VoiceDesign description (about a minute on a fast GPU):
/// VoiceDesign speaks the anchor and candidate lines, the cloning model then clones the closest
/// candidates of each feeling; kept is the one whose clone sounds closest to the card's voice.
/// A feeling without a clone close enough falls back to neutral; without a steady neutral clone
/// there is no casting (the voice drifts too much to be cloned).
pub async fn cast_voice(
    designer_id: &str,
    description: &str,
    language: &str,
    progress: &(dyn Fn(VoiceCastProgress) + Send + Sync),
) -> Result<VoiceCast, String> {
    let designer = catalog_model(designer_id)?;
    if !designer.voice_design {
        return Err(crate::err!(
            "backend.tts.castNeedsDesign",
            model = designer.name
        ));
    }
    let description = description.trim();
    if description.is_empty() {
        return Err(crate::err!(
            "backend.tts.needsDescription",
            model = designer.name
        ));
    }
    let cloner = catalog_model(CAST_CLONER)?;
    if !is_installed(cloner) {
        return Err(crate::err!("backend.tts.notInstalled", model = cloner.name));
    }
    let key = cast_key(designer.id, description, language);
    let lang = crate::modules::content_lang::ContentLang::current();
    let line = |en: &str| lang.t(en).into_owned();

    let engine = engine();
    let _exclusive = engine.exclusive().await;
    let total = (ANCHOR_LINES.len()
        + CAST_FEELINGS.len() * 3
        + CAST_FEELINGS.len() * FINALISTS * JUDGE_LINES.len()) as u32;
    let mut done = 0u32;
    let mut step = || {
        done += 1;
        progress(VoiceCastProgress { done, total });
    };
    progress(VoiceCastProgress { done: 0, total });

    // 1. The card's voice: VoiceDesign's average colour over plain lines.
    let mut curves = Vec::new();
    for text in ANCHOR_LINES {
        let wav = engine
            .speak(
                designer,
                &VoiceChoice::Default,
                description,
                "",
                &line(text),
                language,
                1.0,
                None,
            )
            .await?;
        let (mono, rate) = wav_mono(&wav)?;
        curves.push(timbre(&mono, rate));
        step();
    }
    let card = mean_timbre(&curves);

    // 2. Candidates per feeling, the description unchanged (the feeling only in the words).
    let mut candidates = Vec::new();
    for (feeling, texts) in CAST_FEELINGS {
        for text in texts {
            let text = line(text);
            let wav = engine
                .speak(
                    designer,
                    &VoiceChoice::Default,
                    description,
                    "",
                    &text,
                    language,
                    1.0,
                    None,
                )
                .await?;
            let (samples, rate) = wav_mono(&wav)?;
            candidates.push(Candidate {
                feeling,
                closeness: timbre_similarity(&timbre(&samples, rate), &card),
                pace: pace(samples.len() as f32 / rate as f32, &text),
                text,
                samples,
                rate,
            });
            step();
        }
    }
    let steady = steady_paces(&candidates.iter().map(|c| c.pace).collect::<Vec<_>>());

    // 3. Clone the closest candidates and judge the clones (a close reference can still give a
    // drifting clone: Shiori's neutral one, GPU test `clone_casting`).
    let judge_lines: Vec<String> = JUDGE_LINES.iter().map(|l| line(l)).collect();
    let mut feelings = Vec::new();
    for (feeling, _) in CAST_FEELINGS {
        let mut finalists: Vec<&Candidate> = candidates
            .iter()
            .zip(&steady)
            .filter(|(c, ok)| c.feeling == feeling && **ok)
            .map(|(c, _)| c)
            .collect();
        finalists.sort_by(|a, b| b.closeness.total_cmp(&a.closeness));
        let mut best: Option<(f32, String, &Candidate)> = None;
        for (i, candidate) in finalists.iter().take(FINALISTS).enumerate() {
            let id = format!("cast-{key}-{feeling}-try{i}");
            write_reference(&id, &candidate.samples, candidate.rate, &candidate.text)?;
            let voice = VoiceChoice::Clone(synthetic_voice(&id, &candidate.text, language));
            let mut closeness = f32::MAX;
            for judge_line in &judge_lines {
                let take = engine
                    .speak(cloner, &voice, "", "", judge_line, language, 1.0, None)
                    .await;
                let wav = match take {
                    Ok(wav) => wav,
                    Err(e) => {
                        remove_reference(&id);
                        return Err(e);
                    }
                };
                let (mono, rate) = wav_mono(&wav)?;
                closeness = closeness.min(timbre_similarity(&timbre(&mono, rate), &card));
                step();
            }
            if best.as_ref().is_none_or(|(b, _, _)| closeness > *b) {
                if let Some((_, old, _)) = best.take() {
                    remove_reference(&old);
                }
                best = Some((closeness, id, candidate));
            } else {
                remove_reference(&id);
            }
        }
        // Finalists that were garbled are not cloned: keep the progress honest.
        for _ in 0..(FINALISTS - finalists.len().min(FINALISTS)) * JUDGE_LINES.len() {
            step();
        }
        match best {
            Some((closeness, id, candidate)) if closeness >= MIN_CLOSENESS => {
                let seconds = candidate.samples.len() as f32 / candidate.rate as f32;
                feelings.push((feeling, closeness, id, candidate.text.clone(), seconds));
            }
            Some((_, id, _)) => remove_reference(&id),
            None => {}
        }
        tracing::info!(
            "Casting {key} {feeling}: {}",
            feelings.last().filter(|f| f.0 == feeling).map_or(
                "Rückfall auf neutral".to_string(),
                |f| format!("{:.3}", f.1)
            )
        );
    }
    if !feelings.iter().any(|f| f.0 == "neutral") {
        for (_, _, id, _, _) in &feelings {
            remove_reference(id);
        }
        return Err(crate::err!("backend.tts.castUnsteady"));
    }

    // 4. Replace an earlier casting of the same voice and keep the chosen references.
    delete_voice_cast(designer.id, description, language);
    let mut kept = Vec::new();
    for (feeling, closeness, id, ref_text, ref_seconds) in feelings {
        let reference = format!("cast-{key}-{feeling}");
        for ext in ["wav", "txt"] {
            std::fs::rename(
                voices_dir().join(format!("{id}.{ext}")),
                voices_dir().join(format!("{reference}.{ext}")),
            )
            .map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;
        }
        kept.push(CastFeeling {
            feeling: feeling.to_string(),
            reference,
            ref_text,
            closeness,
            ref_seconds,
        });
    }
    let cast = VoiceCast {
        key: key.clone(),
        designer: designer.id.to_string(),
        cloner: cloner.id.to_string(),
        language: language.to_string(),
        description: description.to_string(),
        created_at: chrono::Utc::now().to_rfc3339(),
        feelings: kept,
    };
    std::fs::create_dir_all(casts_dir())
        .map_err(|e| crate::err!("backend.common.dirCreate", error = e))?;
    let json = serde_json::to_string_pretty(&cast)
        .map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;
    std::fs::write(casts_dir().join(format!("{key}.json")), json)
        .map_err(|e| crate::err!("backend.common.fileWrite", error = e))?;
    Ok(cast)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_feeling_maps_to_a_cast_reference() {
        let cast: Vec<&str> = CAST_FEELINGS.iter().map(|(f, _)| *f).collect();
        for emotion in crate::modules::emotions::GO_EMOTIONS {
            assert!(cast.contains(&cast_feeling(emotion)), "{emotion}");
        }
        assert_eq!(cast_feeling("grief"), "sadness");
        assert_eq!(cast_feeling("surprise"), "excitement");
        assert_eq!(cast_feeling("curiosity"), "neutral");
        assert_eq!(cast_feeling("unknown"), "neutral");
    }

    #[test]
    fn garbled_candidates_are_dropped_by_pace() {
        let paces = [0.07, 0.072, 0.069, 0.15, 0.03, 0.074];
        assert_eq!(
            steady_paces(&paces),
            vec![true, true, true, false, false, true]
        );
    }

    #[test]
    fn the_key_changes_with_the_description() {
        let a = cast_key("qwen3-tts-1.7b-voicedesign", "A soft voice.", "de");
        assert_eq!(
            a,
            cast_key("qwen3-tts-1.7b-voicedesign", " A soft voice. ", "de")
        );
        assert_ne!(
            a,
            cast_key("qwen3-tts-1.7b-voicedesign", "A soft voice!", "de")
        );
        assert_ne!(
            a,
            cast_key("qwen3-tts-1.7b-voicedesign", "A soft voice.", "en")
        );
        assert_eq!(a.len(), 16);
    }
}
