//! The guest pet's own short conversation: the user says something to the second figure on the
//! desktop and it answers in a line or two. One bounded request to the chat model without
//! streaming (no tokens reach the chat view); nothing is stored and nothing goes into a chat. The
//! few lines said so far come along from the main window, which keeps them while the guest is out.

use crate::modules::inference::InferenceClient;
use crate::modules::reply_ideas::{ReplyIdeasRequest, ask_with};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Longest reply kept (characters): one speech bubble.
const REPLY_CHARS: usize = 240;
/// The character's description and personality are cut to this many characters in the prompt.
const ABOUT_CHARS: usize = 600;
/// At most this many earlier lines go into the prompt (the newest).
const HISTORY_LINES: usize = 8;
/// One line said earlier is cut to this many characters.
const LINE_CHARS: usize = 300;

/// A line said earlier: by the user or by the guest.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct GuestLine {
    pub from_user: bool,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PetGuestChatRequest {
    pub char_name: String,
    /// The character's description (may be empty).
    pub char_description: String,
    /// The character's personality (may be empty).
    #[serde(default)]
    pub char_personality: String,
    pub user_name: String,
    /// What was said before, oldest first.
    #[serde(default)]
    pub history: Vec<GuestLine>,
    /// What the user says now.
    pub text: String,
    /// Language name as written into the prompt, e.g. "Deutsch".
    pub language: String,
    pub endpoint_url: String,
    pub api_key: Option<String>,
    pub model: Option<String>,
    pub provider: Option<crate::modules::providers::LlmProviderType>,
}

fn cut(text: &str, chars: usize) -> String {
    text.trim().chars().take(chars).collect()
}

fn instructions(req: &PetGuestChatRequest) -> String {
    let (char, user) = (&req.char_name, &req.user_name);
    let mut text = format!(
        "[DESKTOP PET — GUEST TALK]\nYou are {char}, visiting {user}'s desktop as a small pet. \
         {user} talks to you directly. Answer in {lang}, in character, in one or two short \
         sentences (at most 30 words). Plain speech only: no actions between asterisks, no \
         quotation marks, no stage directions, no explanations.",
        lang = req.language,
    );
    for (label, about) in [
        ("About", &req.char_description),
        ("Personality", &req.char_personality),
    ] {
        let about = cut(about, ABOUT_CHARS);
        if !about.is_empty() {
            text.push_str(&format!("\n{label} {char}: {about}"));
        }
    }
    text
}

fn conversation(req: &PetGuestChatRequest) -> String {
    let skip = req.history.len().saturating_sub(HISTORY_LINES);
    let mut text = String::new();
    for line in req.history.iter().skip(skip) {
        let who = if line.from_user {
            &req.user_name
        } else {
            &req.char_name
        };
        text.push_str(&format!("{who}: {}\n", cut(&line.text, LINE_CHARS)));
    }
    text.push_str(&format!(
        "{}: {}\n{}:",
        req.user_name,
        cut(&req.text, LINE_CHARS),
        req.char_name
    ));
    text
}

/// The reply as one bubble: actions between asterisks and a leading "Name:" out, quotes off,
/// lines joined, cut at a sentence end where possible.
pub fn clean_reply(answer: &str, char_name: &str) -> String {
    let mut plain = String::new();
    let mut in_action = false;
    for c in answer.chars() {
        if c == '*' {
            in_action = !in_action;
        } else if !in_action {
            plain.push(c);
        }
    }
    let joined = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    let prefix = format!("{char_name}:");
    let line = joined.strip_prefix(&prefix).unwrap_or(&joined).trim();
    let line = line
        .trim_matches(|c: char| matches!(c, '"' | '\'' | '“' | '”' | '„' | '«' | '»'))
        .trim();
    if line.chars().count() <= REPLY_CHARS {
        return line.to_string();
    }
    let head: String = line.chars().take(REPLY_CHARS).collect();
    // Byte index just after the last sentence end in what fits.
    let end = head
        .char_indices()
        .filter(|(_, c)| matches!(c, '.' | '!' | '?' | '。' | '！' | '？'))
        .map(|(i, c)| i + c.len_utf8())
        .next_back();
    match end {
        Some(end) if head[..end].chars().count() > REPLY_CHARS / 3 => head[..end].to_string(),
        _ => format!("{}…", head.trim_end()),
    }
}

pub async fn reply(client: &InferenceClient, req: PetGuestChatRequest) -> Result<String, String> {
    if req.text.trim().is_empty() {
        return Err(crate::err!("backend.chat.noReplyDraft"));
    }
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
    let answer = ask_with(
        client,
        &shell,
        instructions(&req),
        conversation(&req),
        0.85,
        120,
        Vec::new(),
    )
    .await?;
    let text = clean_reply(&answer, &req.char_name);
    if text.is_empty() {
        return Err(crate::err!("backend.chat.noReplyDraft"));
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(history: Vec<GuestLine>) -> PetGuestChatRequest {
        PetGuestChatRequest {
            char_name: "Lirwen".into(),
            char_description: "An elf archer.".into(),
            char_personality: String::new(),
            user_name: "Sam".into(),
            history,
            text: "Wie geht's?".into(),
            language: "Deutsch".into(),
            endpoint_url: String::new(),
            api_key: None,
            model: None,
            provider: None,
        }
    }

    #[test]
    fn the_prompt_names_both_and_ends_with_the_guests_turn() {
        let req = request(vec![
            GuestLine {
                from_user: true,
                text: "Hallo".into(),
            },
            GuestLine {
                from_user: false,
                text: "Hi!".into(),
            },
        ]);
        let system = instructions(&req);
        assert!(system.contains("Lirwen") && system.contains("Sam") && system.contains("Deutsch"));
        assert!(system.contains("An elf archer.") && !system.contains("Personality"));
        assert_eq!(
            conversation(&req),
            "Sam: Hallo\nLirwen: Hi!\nSam: Wie geht's?\nLirwen:"
        );
    }

    #[test]
    fn only_the_newest_lines_come_along() {
        let history = (0..20)
            .map(|i| GuestLine {
                from_user: i % 2 == 0,
                text: format!("Zeile {i}"),
            })
            .collect();
        let text = conversation(&request(history));
        assert!(
            !text.contains("Zeile 11") && text.contains("Zeile 12") && text.contains("Zeile 19")
        );
    }

    #[test]
    fn cleaning_leaves_plain_speech() {
        assert_eq!(
            clean_reply("*lächelt* Mir geht's gut!\n*winkt* Und dir?", "Lirwen"),
            "Mir geht's gut! Und dir?"
        );
        assert_eq!(clean_reply("Lirwen: „Gern.“", "Lirwen"), "Gern.");
        let long = format!("{} Ende. {}", "Wort ".repeat(30), "mehr ".repeat(40));
        let cut = clean_reply(&long, "Lirwen");
        assert!(cut.ends_with("Ende.") && cut.chars().count() <= REPLY_CHARS);
        assert!(clean_reply(&"ä".repeat(400), "Lirwen").ends_with('…'));
    }
}
