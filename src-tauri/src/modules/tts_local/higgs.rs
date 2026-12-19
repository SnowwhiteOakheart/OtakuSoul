//! Text preparation for Higgs Audio v3 (`audiocpp_server`).
//!
//! Higgs takes feelings, manner and sounds as tags in the text (`<|emotion:sadness|>`,
//! `<|sfx:laughter|>Haha, …`). Every sentence goes out as a request of its own: with several
//! sentences at once the model missed the end of the text in 5–10 % of the requests and babbled on
//! until the token limit (original weights as well as Q8, 19.12.2026), with single sentences in
//! none of 51. A limit that fits the sentence and a retry with another seed catch the rest.

use std::sync::LazyLock;

/// Audio tokens per second of speech.
const TOKENS_PER_SECOND: f32 = 25.0;
/// Longer sentences are cut at a comma.
const MAX_SEGMENT_CHARS: usize = 240;
/// Pause between two sentences of one line.
const PAUSE_SECONDS: f32 = 0.18;

static CONTROL_RE: LazyLock<regex::Regex> =
    LazyLock::new(|| regex::Regex::new(r"<\|[^|>]*\|>").expect("static regex is valid"));
static SOUND_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
    regex::Regex::new(r"\s*\[([a-z][a-z ]*)\]\s*").expect("static regex is valid")
});

/// The Higgs emotion for a GoEmotion (`emotions::classify_emotion`); `None` for neutral.
pub(super) fn emotion_tag(emotion: &str) -> Option<&'static str> {
    Some(match emotion {
        "anger" | "annoyance" => "anger",
        "disapproval" => "bitterness",
        "disgust" => "disgust",
        "sadness" | "grief" => "sadness",
        "disappointment" => "helplessness",
        "remorse" | "embarrassment" => "shame",
        "fear" | "nervousness" => "fear",
        "joy" | "excitement" => "elation",
        "optimism" => "enthusiasm",
        "approval" => "contentment",
        "amusement" => "amusement",
        "gratitude" | "love" | "caring" => "affection",
        "admiration" => "awe",
        "pride" => "pride",
        "desire" => "longing",
        "surprise" | "realization" => "surprise",
        "curiosity" => "contemplation",
        "confusion" => "confusion",
        "relief" => "relief",
        _ => return None,
    })
}

/// The speaking rate as a tag; the server accepts `speed` but the model ignores it.
fn speed_tag(speed: f32) -> &'static str {
    match speed {
        s if s < 0.75 => "<|prosody:speed_very_slow|>",
        s if s < 0.92 => "<|prosody:speed_slow|>",
        s if s > 1.3 => "<|prosody:speed_very_fast|>",
        s if s > 1.1 => "<|prosody:speed_fast|>",
        _ => "",
    }
}

/// A sound tag of `voice::actions_to_higgs_sounds` as Higgs writes it: the tag directly followed by
/// the sound in letters. Sounds Higgs has no tag for are spelled out or dropped.
fn sound(tag: &str, language: &str) -> &'static str {
    let spelled = |other, ru, ja| match language {
        "ru" => ru,
        "ja" => ja,
        _ => other,
    };
    match tag {
        "laugh" => spelled(
            "<|sfx:laughter|>Haha, ",
            "<|sfx:laughter|>Ха-ха, ",
            "<|sfx:laughter|>ははは、",
        ),
        "chuckle" => spelled(
            "<|sfx:laughter|>Hehe, ",
            "<|sfx:laughter|>Хе-хе, ",
            "<|sfx:laughter|>ふふ、",
        ),
        "sigh" | "groan" => spelled(
            "<|sfx:sigh|>Haah, ",
            "<|sfx:sigh|>Эх, ",
            "<|sfx:sigh|>はあ、",
        ),
        "cough" | "clear throat" => spelled(
            "<|sfx:cough|>Ahem, ",
            "<|sfx:cough|>Кхм, ",
            "<|sfx:cough|>ごほん、",
        ),
        "sniff" => spelled(
            "<|sfx:sniff|>Snff, ",
            "<|sfx:sniff|>Шмыг, ",
            "<|sfx:sniff|>ぐすん、",
        ),
        "cry" => spelled(
            "<|sfx:crying|>Huhu, ",
            "<|sfx:crying|>У-у, ",
            "<|sfx:crying|>うう、",
        ),
        "scream" => spelled(
            "<|sfx:screaming|>Aaah! ",
            "<|sfx:screaming|>А-а-а! ",
            "<|sfx:screaming|>きゃあ！",
        ),
        "hum" => spelled(
            "<|sfx:humming|>Hmm hmm hmm, ",
            "<|sfx:humming|>М-м-м, ",
            "<|sfx:humming|>ふんふん、",
        ),
        "sneeze" => spelled(
            "<|sfx:sneeze|>Hatschi! ",
            "<|sfx:sneeze|>Апчхи! ",
            "<|sfx:sneeze|>はくしょん！",
        ),
        "shush" => spelled("Psst, ", "Тсс, ", "しーっ、"),
        _ => "",
    }
}

/// Splits `text` after sentence ends. Short words before a full stop (`Dr.`, `z. B.`, `3.`) do not
/// end a sentence, and neither does a stop followed by a lower-case word.
fn sentences(text: &str) -> Vec<String> {
    let chars: Vec<char> = text.chars().collect();
    let mut out = Vec::new();
    let mut start = 0;
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        i += 1;
        let wide = matches!(c, '。' | '！' | '？');
        if !wide && !matches!(c, '.' | '!' | '?' | '…') {
            continue;
        }
        while i < chars.len() && matches!(chars[i], '.' | '!' | '?' | '…' | '。' | '！' | '？')
        {
            i += 1;
        }
        let stop = i;
        while i < chars.len() && matches!(chars[i], '"' | '“' | '”' | '»' | '«' | '」' | ')' | '\'')
        {
            i += 1;
        }
        let spaced = chars.get(i).is_none_or(|c| c.is_whitespace());
        let next = chars[i..].iter().find(|c| !c.is_whitespace());
        if !(wide || spaced) || next.is_some_and(|c| c.is_lowercase()) {
            continue;
        }
        if c == '.' {
            let word = chars[start..stop - 1]
                .iter()
                .rev()
                .take_while(|c| c.is_alphanumeric())
                .count();
            if (1..=2).contains(&word) && next.is_some() {
                continue;
            }
        }
        out.push(chars[start..i].iter().collect::<String>());
        start = i;
    }
    out.push(chars[start..].iter().collect());
    out.iter()
        .flat_map(|s| cut_long(s.trim()))
        .filter(|s| s.chars().any(char::is_alphanumeric))
        .collect()
}

/// Cuts a sentence over [`MAX_SEGMENT_CHARS`] at its last comma (or space) before the limit.
fn cut_long(sentence: &str) -> Vec<String> {
    let mut rest = sentence;
    let mut out = Vec::new();
    while let Some((limit, _)) = rest.char_indices().nth(MAX_SEGMENT_CHARS) {
        let head = &rest[..limit];
        let Some(cut) = [", ", "; ", "、", " "]
            .iter()
            .find_map(|mark| head.rfind(mark).map(|at| at + mark.len()))
            .filter(|&at| at > 0)
        else {
            break;
        };
        out.push(rest[..cut].trim().to_string());
        rest = &rest[cut..];
    }
    out.push(rest.trim().to_string());
    out
}

/// The requests for one line: each sentence with the line's feeling, its sounds and the speed.
pub(super) fn segments(
    text: &str,
    feeling: Option<&str>,
    language: &str,
    speed: f32,
) -> Vec<String> {
    // Tags only come from here: an unknown one makes the model babble.
    let text = CONTROL_RE.replace_all(text, " ");
    let emotion = feeling
        .and_then(emotion_tag)
        .map(|tag| format!("<|emotion:{tag}|>"))
        .unwrap_or_default();
    sentences(&text)
        .into_iter()
        .filter_map(|sentence| {
            let manner = if sentence.contains("[whispering]") {
                "<|style:whispering|>"
            } else if sentence.contains("[shouting]") {
                "<|style:shouting|>"
            } else {
                ""
            };
            let spoken = SOUND_RE.replace_all(&sentence, |caps: &regex::Captures| {
                format!(" {}", sound(&caps[1], language))
            });
            let spoken = spoken.trim().trim_end_matches([',', '、']);
            // Only a sound without a Higgs tag was left.
            spoken
                .chars()
                .any(char::is_alphanumeric)
                .then(|| format!("{emotion}{manner}{}{spoken}", speed_tag(speed)))
        })
        .collect()
}

/// Token limit for one segment: well above its speaking time, so only a runaway reaches it.
pub(super) fn token_limit(segment: &str) -> u32 {
    let text = CONTROL_RE.replace_all(segment, "");
    let seconds: f32 = text
        .chars()
        // Kana and Chinese characters take about as long as a syllable.
        .map(|c| if c as u32 >= 0x3000 { 0.4 } else { 0.14 })
        .sum();
    ((4.0 + seconds) * TOKENS_PER_SECOND) as u32
}

/// The spoken AI label in front of a cloned voice (CrispASR adds its own).
pub(super) fn spoken_label(language: &str) -> &'static str {
    match language {
        "de" => "Diese Stimme ist KI-generiert.",
        "ru" => "Этот голос создан искусственным интеллектом.",
        "ja" => "この音声はAIで生成されています。",
        _ => "This voice is AI-generated.",
    }
}

/// Joins the WAV answers of several segments with a short pause.
pub(super) fn join_wavs(parts: &[Vec<u8>]) -> Result<Vec<u8>, String> {
    if let [only] = parts {
        return Ok(only.clone());
    }
    let fail = |e: hound::Error| crate::err!("backend.tts.synthFailed", error = e);
    let mut samples: Vec<i16> = Vec::new();
    let mut spec = None;
    for part in parts {
        let mut reader = hound::WavReader::new(part.as_slice()).map_err(fail)?;
        let format = *spec.get_or_insert(reader.spec());
        if !samples.is_empty() {
            let pause = (format.sample_rate as f32 * PAUSE_SECONDS) as usize;
            samples.resize(samples.len() + pause * usize::from(format.channels), 0);
        }
        for sample in reader.samples::<i16>() {
            samples.push(sample.map_err(fail)?);
        }
    }
    let spec = spec.ok_or_else(|| crate::err!("backend.voice.nothingLeft"))?;
    let mut out = std::io::Cursor::new(Vec::new());
    let mut writer = hound::WavWriter::new(&mut out, spec).map_err(fail)?;
    for sample in samples {
        writer.write_sample(sample).map_err(fail)?;
    }
    writer.finalize().map_err(fail)?;
    Ok(out.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_sentence_is_a_request_with_its_feeling() {
        assert_eq!(
            segments(
                "Da bist du ja endlich! Ich war um 3. Mai bei Dr. Weber, z. B. heute.",
                Some("love"),
                "de",
                1.0
            ),
            [
                "<|emotion:affection|>Da bist du ja endlich!",
                "<|emotion:affection|>Ich war um 3. Mai bei Dr. Weber, z. B. heute."
            ]
        );
        assert_eq!(
            segments("寒いね。お茶をどうぞ！", None, "ja", 1.0),
            ["寒いね。", "お茶をどうぞ！"]
        );
        assert_eq!(
            segments("Moment... ich komme.", Some("neutral"), "de", 1.2),
            ["<|prosody:speed_fast|>Moment... ich komme."]
        );
        assert!(segments(" … ", None, "de", 1.0).is_empty());
    }

    #[test]
    fn sounds_become_higgs_tags_and_foreign_tags_go() {
        assert_eq!(
            segments(
                "[laugh] Das ist lustig. [gasp]",
                Some("amusement"),
                "de",
                1.0
            ),
            ["<|emotion:amusement|><|sfx:laughter|>Haha, Das ist lustig."]
        );
        assert_eq!(
            segments("[whispering] Komm näher.", None, "de", 1.0),
            ["<|style:whispering|>Komm näher."]
        );
        assert_eq!(
            segments("[shouting] Pass auf!", Some("fear"), "de", 1.0),
            ["<|emotion:fear|><|style:shouting|>Pass auf!"]
        );
        assert_eq!(
            segments("<|emotion:quatsch|>Hallo.", None, "de", 1.0),
            ["Hallo."]
        );
        assert_eq!(
            segments("Na ja. [sigh]", None, "de", 1.0),
            ["Na ja. <|sfx:sigh|>Haah"]
        );
    }

    #[test]
    fn long_sentences_are_cut_and_limits_follow_the_length() {
        let long = "Und dann, so sagte er, ging es weiter, ".repeat(20);
        let parts = segments(&long, None, "de", 1.0);
        assert!(parts.len() > 2);
        assert!(parts.iter().all(|p| p.chars().count() <= MAX_SEGMENT_CHARS));
        // 44 characters take about 2.6 s (65 tokens).
        let limit = token_limit("<|emotion:anger|>Ich habe den ganzen Abend auf dich gewartet.");
        assert!((150..300).contains(&limit), "{limit}");
        assert!(token_limit("お茶をどうぞ") > token_limit("Guten"));
    }

    #[test]
    fn joins_answers_with_a_pause() {
        let wav = |n: usize| {
            let spec = hound::WavSpec {
                channels: 1,
                sample_rate: 24_000,
                bits_per_sample: 16,
                sample_format: hound::SampleFormat::Int,
            };
            let mut out = std::io::Cursor::new(Vec::new());
            let mut writer = hound::WavWriter::new(&mut out, spec).unwrap();
            for _ in 0..n {
                writer.write_sample(5i16).unwrap();
            }
            writer.finalize().unwrap();
            out.into_inner()
        };
        let joined = join_wavs(&[wav(100), wav(200)]).unwrap();
        let reader = hound::WavReader::new(joined.as_slice()).unwrap();
        assert_eq!(reader.len(), 300 + 4_320);
        assert_eq!(join_wavs(&[wav(7)]).unwrap(), wav(7));
    }
}
