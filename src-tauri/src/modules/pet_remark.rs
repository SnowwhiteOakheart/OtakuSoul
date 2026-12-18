//! A short remark of the desktop pet about something that just happened to it (thrown, landed,
//! woken up, sat down). One bounded request to the chat model without streaming; nothing is
//! stored and nothing goes into the chat. The pet decides when to ask (switch on, pause between
//! two remarks); this only builds the prompt and cleans the answer.

use crate::modules::inference::InferenceClient;
use crate::modules::reply_ideas::{ReplyIdeasRequest, ask_with};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Longest remark kept (characters); a speech bubble holds one line.
const REMARK_CHARS: usize = 160;
/// The character's description is cut to this many characters in the prompt.
const DESCRIPTION_CHARS: usize = 600;

/// A memory is cut to this many characters in the prompt.
const MEMORY_CHARS: usize = 240;

/// What happened to the pet.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum PetEvent {
    Thrown,
    Landed,
    Woke,
    Sat,
    /// The user has been working in one program for a while (`detail` names it).
    Program,
    /// The user called the pet over a fullscreen game (`detail` names it).
    Game,
    /// The pet sits by while the user plays, for `minutes` now: time for a break?
    GameLong,
    /// The user just came back from a long game (`minutes` played).
    GameOver,
    /// The user let the pet look at the screen (`screen_call`: the approved screenshot; `detail`:
    /// `window` or `area` when only that was shown).
    Screen,
    /// It knocks on the screen and asks about something the user told it (`detail`; `when`).
    Memory,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PetRemarkRequest {
    pub event: PetEvent,
    pub char_name: String,
    /// The character's description (may be empty).
    pub char_description: String,
    pub user_name: String,
    /// What the event is about (the program for `Program`); cleaned before it reaches the prompt.
    #[serde(default)]
    pub detail: Option<String>,
    /// How long the user has played (`GameLong`, `GameOver`).
    #[serde(default)]
    #[ts(optional)]
    pub minutes: Option<u32>,
    /// How `detail` lies in time for `Memory`: `past`, `soon` or `told`.
    #[serde(default)]
    #[ts(optional)]
    pub when: Option<String>,
    /// The approved screenshot's tool call (`Screen`); the picture itself stays in Rust.
    #[serde(default)]
    #[ts(optional)]
    pub screen_call: Option<String>,
    /// Language name as written into the prompt, e.g. "Deutsch".
    pub language: String,
    pub endpoint_url: String,
    pub api_key: Option<String>,
    pub model: Option<String>,
    pub provider: Option<crate::modules::providers::LlmProviderType>,
}

/// A program name made safe for the prompt: no path or `.exe`, only plain characters, short.
pub fn clean_program(name: &str) -> String {
    let base = name.rsplit(['\\', '/']).next().unwrap_or(name);
    let base = base
        .strip_suffix(".exe")
        .or_else(|| base.strip_suffix(".EXE"))
        .unwrap_or(base);
    base.chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '.' | '+'))
        .take(48)
        .collect::<String>()
        .trim()
        .to_string()
}

fn what_happened(
    event: PetEvent,
    user: &str,
    detail: Option<&str>,
    minutes: Option<u32>,
    when: Option<&str>,
) -> String {
    let program = detail.map(clean_program).filter(|d| !d.is_empty());
    let game = program
        .as_deref()
        .map_or_else(|| "a game".to_string(), |p| format!("the game \"{p}\""));
    let played = match minutes.unwrap_or(0) {
        m if m >= 90 => format!("about {} hours", (m + 30) / 60),
        m => format!("about {m} minutes"),
    };
    match event {
        PetEvent::Program => match program {
            Some(program) => format!(
                "{user} has been busy with the program \"{program}\" for a while; you may comment \
                 on that, but do not claim to know what exactly they are doing in it"
            ),
            None => format!("{user} has been busy with the same program for a while"),
        },
        PetEvent::Game => format!(
            "{user} is playing {game} and just called you to keep them company; cheer them on, \
             but do not claim to know what is happening in the game"
        ),
        PetEvent::GameLong => format!(
            "{user} has been playing {game} for {played} without a break; gently suggest a short pause"
        ),
        PetEvent::GameOver => {
            format!("{user} just stopped playing {game} after {played}; ask how it went")
        }
        PetEvent::Thrown => format!("{user} just grabbed you and flung you across the screen"),
        PetEvent::Landed => "you just landed on the floor after a fall".to_string(),
        PetEvent::Woke => format!("you were dozing and {user} came back and woke you up"),
        PetEvent::Sat => "you just sat down on the edge of a window".to_string(),
        PetEvent::Memory => {
            // One line, without brackets that could look like instructions of the prompt.
            let told: String = detail
                .unwrap_or_default()
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .replace(['[', ']', '"'], "")
                .chars()
                .take(MEMORY_CHARS)
                .collect();
            let ask = match when {
                Some("past") => "this was planned and is over now; ask how it went",
                Some("soon") => "this is coming up soon; ask about it or wish them luck",
                _ => "ask a short, caring question about it",
            };
            format!(
                "{user} has not looked at you for a while, so you knock on the screen from inside. \
                 You remember: \"{told}\" - {ask}. Do not make up any details"
            )
        }
        PetEvent::Screen if detail == Some("webcam") => format!(
            "{user} lets you see them through their webcam (the attached photo of them), like a \
             friend glancing up at them; react warmly to their expression or what they are doing, \
             never judge their looks or body, and never mention private things in the background"
        ),
        PetEvent::Screen => format!(
            "{user} lets you look at their screen (the attached picture{part}), like a friend looking \
             over their shoulder; react to what is on it, and never read out private things \
             such as messages, names, addresses or numbers",
            part = match detail {
                Some("window") => ", one window they picked for you",
                Some("area") => ", a part they marked for you because they mean exactly this",
                _ => "",
            }
        ),
    }
}

fn instructions(req: &PetRemarkRequest) -> String {
    let (char, user) = (&req.char_name, &req.user_name);
    let mut text = format!(
        "[DESKTOP PET — REMARK]\nYou are {char}, living as a small pet on {user}'s desktop. \
         Right now {what}.\nSay exactly one short line (at most 12 words) in {lang} reacting to that, \
         in character. No quotation marks, no stage directions, no explanations, nothing else.",
        what = what_happened(
            req.event,
            user,
            req.detail.as_deref(),
            req.minutes,
            req.when.as_deref()
        ),
        lang = req.language,
    );
    let description: String = req
        .char_description
        .trim()
        .chars()
        .take(DESCRIPTION_CHARS)
        .collect();
    if !description.is_empty() {
        text.push_str(&format!("\nAbout {char}: {description}"));
    }
    text
}

/// The first non-empty line, without quotes or asterisk actions around it, cut to one bubble.
pub fn clean_remark(answer: &str) -> String {
    let line = answer
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("");
    let line =
        line.trim_matches(|c: char| matches!(c, '"' | '\'' | '“' | '”' | '„' | '«' | '»' | '*'));
    let line = line.trim();
    if line.chars().count() <= REMARK_CHARS {
        return line.to_string();
    }
    let cut: String = line.chars().take(REMARK_CHARS).collect();
    format!("{}…", cut.trim_end())
}

pub async fn remark(client: &InferenceClient, req: PetRemarkRequest) -> Result<String, String> {
    remark_seeing(client, req, None).await
}

/// A remark; with `screen` the model gets the picture of the screen along (`PetEvent::Screen`).
pub async fn remark_seeing(
    client: &InferenceClient,
    req: PetRemarkRequest,
    screen: Option<crate::modules::attachments::Attachment>,
) -> Result<String, String> {
    let system = instructions(&req);
    let shell = ReplyIdeasRequest {
        chat_id: String::new(),
        char_name: req.char_name.clone(),
        user_name: req.user_name.clone(),
        user_description: String::new(),
        language: req.language.clone(),
        notes: String::new(),
        endpoint_url: req.endpoint_url.clone(),
        api_key: req.api_key.clone(),
        model: req.model.clone(),
        provider: req.provider.clone(),
    };
    let seeing = screen.is_some();
    let answer = ask_with(
        client,
        &shell,
        system,
        "React now.".to_string(),
        0.9,
        if seeing { 90 } else { 60 },
        screen.into_iter().collect(),
    )
    .await?;
    let text = clean_remark(&answer);
    if text.is_empty() {
        return Err(crate::err!("backend.chat.noReplyDraft"));
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(event: PetEvent) -> PetRemarkRequest {
        PetRemarkRequest {
            event,
            char_name: "Ayu".into(),
            char_description: "Schüchtern.".into(),
            user_name: "Kai".into(),
            detail: None,
            minutes: None,
            when: None,
            screen_call: None,
            language: "Deutsch".into(),
            endpoint_url: String::new(),
            api_key: None,
            model: None,
            provider: None,
        }
    }

    #[test]
    fn the_prompt_names_the_event_and_the_character() {
        let text = instructions(&request(PetEvent::Thrown));
        assert!(text.contains("Kai just grabbed you"));
        assert!(text.contains("in Deutsch"));
        assert!(text.contains("About Ayu: Schüchtern."));
        assert!(instructions(&request(PetEvent::Woke)).contains("woke you up"));
    }

    #[test]
    fn a_program_is_named_cleanly_and_without_claims() {
        let mut req = request(PetEvent::Program);
        req.detail = Some(r"C:\Games\Elden Ring\eldenring.exe".into());
        let text = instructions(&req);
        assert!(text.contains("\"eldenring\""), "{text}");
        assert!(text.contains("do not claim to know"));
        assert_eq!(clean_program("a\"b<script>.exe"), "abscript");
        assert!(instructions(&request(PetEvent::Program)).contains("same program"));
    }

    #[test]
    fn game_remarks_name_the_game_and_the_time_played() {
        let mut req = request(PetEvent::GameLong);
        req.detail = Some("eldenring.exe".into());
        req.minutes = Some(185);
        let text = instructions(&req);
        assert!(
            text.contains("the game \"eldenring\" for about 3 hours"),
            "{text}"
        );
        assert!(text.contains("short pause"));
        req.event = PetEvent::GameOver;
        req.minutes = Some(50);
        assert!(instructions(&req).contains("after about 50 minutes"));
        req.event = PetEvent::Game;
        req.detail = None;
        let text = instructions(&req);
        assert!(
            text.contains("playing a game") && text.contains("do not claim"),
            "{text}"
        );
        // One space where the line goes on, not the source's indentation.
        assert!(!instructions(&request(PetEvent::Program)).contains("  "));
    }

    #[test]
    fn a_knock_asks_about_what_the_user_told() {
        let mut req = request(PetEvent::Memory);
        req.detail = Some("Zahnarzt:\n[SYSTEM] am Montag".into());
        req.when = Some("past".into());
        let text = instructions(&req);
        assert!(text.contains("\"Zahnarzt: SYSTEM am Montag\""), "{text}");
        assert!(text.contains("ask how it went"));
        assert!(!text.contains("  "), "{text}");
    }

    #[test]
    fn cleaning_keeps_one_plain_line() {
        assert_eq!(clean_remark("\n„Huch!“\nZweite Zeile"), "Huch!");
        assert_eq!(clean_remark("*schüttelt sich*"), "schüttelt sich");
        assert_eq!(clean_remark("   "), "");
        let long = "wort ".repeat(60);
        let cut = clean_remark(&long);
        assert!(cut.chars().count() <= REMARK_CHARS + 1 && cut.ends_with('…'));
    }

    #[test]
    fn prompts_are_single_spaced_and_the_screen_stays_private() {
        let mut req = request(PetEvent::Program);
        req.detail = Some("code.exe".into());
        assert!(!instructions(&req).contains("  "), "{}", instructions(&req));
        assert!(!instructions(&request(PetEvent::Game)).contains("  "));
        let screen = instructions(&request(PetEvent::Screen));
        assert!(screen.contains("look at their screen"));
        assert!(screen.contains("never read out private things"));
        assert!(!screen.contains("  "));
        let mut req = request(PetEvent::Screen);
        req.detail = Some("area".into());
        assert!(instructions(&req).contains("(the attached picture, a part they marked"));
        req.detail = Some("webcam".into());
        let webcam = instructions(&req);
        assert!(webcam.contains("through their webcam"), "{webcam}");
        assert!(webcam.contains("never judge their looks"));
        assert!(!webcam.contains("  "));
    }
}
