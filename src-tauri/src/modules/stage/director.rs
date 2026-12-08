//! Who speaks next: direct address by name, and an LLM routing call after every beat.

use super::*;

/// Words that put a following name into the vocative ("Hey Ayu", "Hör mal, Sora").
const ATTENTION_MARKERS: &str = "hey|hi|hallo|hör mal|hoer mal|sag mal|warte|okay|also|na|du|listen|wait|well|now|so|\
эй|послушай|подожди|окей|ну|итак|слушай|погоди|стой|слышишь";

/// The name `text` speaks to, if any: `Ayu, …`, `@Ayu`, `Hey Ayu`, `…, Ayu?`, `… ! Ayu, …`.
/// With several, see [`detect_direct_addresses`].
pub fn detect_direct_address(text: &str, names: &[String]) -> Option<String> {
    detect_direct_addresses(text, names).into_iter().next()
}

/// Everyone `text` speaks to, in answer order: whoever is asked a question comes first
/// ("Lirwen, klingt gut! Faelion, was meinst du?" → Faelion, Lirwen), otherwise the earliest.
pub fn detect_direct_addresses(text: &str, names: &[String]) -> Vec<String> {
    let text = text.trim();
    // (asked a question, position of the name, name)
    let mut found: Vec<(bool, usize, &String)> = Vec::new();
    for name in names.iter().filter(|n| !n.trim().is_empty()) {
        let n = regex::escape(name.trim());
        let patterns = [
            format!(r"(?i)^(?P<n>{n})[\s,!?.…:]"),
            // A new sentence that opens with the name and a comma: "… ! Faelion, wie …?"
            format!(r"(?i)[.!?…]\s+(?P<n>{n})[,!?:]"),
            format!(r"(?i)@(?P<n>{n})\b"),
            format!(r"(?i)\b(?:{ATTENTION_MARKERS}),?\s+(?P<n>{n})\b"),
            // ", Sora!" addresses Sora; ", Sora hat recht" only mentions him.
            format!(r"(?i),\s+(?P<n>{n})[,!?.…]"),
            format!(r"(?i),\s+(?P<n>{n})[!?.…]?$"),
            format!(r"(?i)^(?P<n>{n})$"),
        ];
        let mut earliest: Option<(usize, usize)> = None;
        for pattern in patterns {
            if let Ok(re) = Regex::new(&pattern)
                && let Some(caps) = re.captures(text)
                && let Some(m) = caps.name("n")
                && earliest.is_none_or(|(start, _)| m.start() < start)
            {
                earliest = Some((m.start(), m.end()));
            }
        }
        if let Some((start, end)) = earliest {
            let question = text[end..]
                .chars()
                .find(|c| matches!(c, '.' | '!' | '?' | '…'))
                == Some('?');
            found.push((question, start, name));
        }
    }
    found.sort_by_key(|(question, pos, _)| (!question, *pos));
    found.into_iter().map(|(_, _, name)| name.clone()).collect()
}

/// Party members and present NPCs who can speak.
pub fn speaking_cast(state: &SceneState) -> Vec<String> {
    let mut cast = state.definition.party.clone();
    for npc in state
        .npcs
        .iter()
        .filter(|n| n.active && n.promoted_character_id.is_none())
    {
        if !cast.iter().any(|c| c.eq_ignore_ascii_case(&npc.name)) {
            cast.push(npc.name.clone());
        }
    }
    cast
}

/// The cast member a planner/routing name means: exact, then a name inside it
/// ("Sora (Psychologin)" → Sora), then a first name ("Stephanie" → Stephanie Dola).
pub fn resolve_actor(name: &str, cast: &[String]) -> Option<String> {
    let name = name.trim();
    if name.is_empty() {
        return None;
    }
    let lower = name.to_lowercase();
    if let Some(exact) = cast.iter().find(|c| c.trim().eq_ignore_ascii_case(name)) {
        return Some(exact.clone());
    }
    let words = |s: &str| -> Vec<String> {
        s.to_lowercase()
            .split(|c: char| !c.is_alphanumeric())
            .filter(|w| !w.is_empty())
            .map(str::to_string)
            .collect()
    };
    let name_words = words(&lower);
    // The longest cast name whose words all appear in `name` ("Sora (Psychologin)").
    let contained = cast
        .iter()
        .filter(|c| {
            let cw = words(c);
            !cw.is_empty() && cw.iter().all(|w| name_words.contains(w))
        })
        .max_by_key(|c| c.len());
    if let Some(c) = contained {
        return Some(c.clone());
    }
    // `name` is a part of exactly one cast name ("Stephanie" → "Stephanie Dola").
    let mut partial = cast.iter().filter(|c| {
        let cw = words(c);
        !name_words.is_empty() && name_words.iter().all(|w| cw.contains(w))
    });
    match (partial.next(), partial.next()) {
        (Some(only), None) => Some(only.clone()),
        _ => None,
    }
}

/// The party member who has waited longest for the spotlight (never spoke first).
pub fn spotlight_pick(party: &[String], recent: &[String]) -> Option<String> {
    party
        .iter()
        .filter(|p| !p.trim().is_empty())
        .min_by_key(|p| {
            recent
                .iter()
                .rposition(|r| r.eq_ignore_ascii_case(p))
                .map_or(0, |i| i + 1)
        })
        .cloned()
}

/// Speakers of the last messages (oldest first), for fair spotlight.
pub fn recent_speakers(state: &SceneState, limit: usize) -> Vec<String> {
    let mut speakers: Vec<String> = state
        .chat_log
        .iter()
        .rev()
        .filter(|m| m.sender_role != "gm")
        .take(limit)
        .map(|m| m.sender_name.clone())
        .collect();
    speakers.reverse();
    speakers
}

pub fn routing_prompt(
    last_speaker: &str,
    last_text: &str,
    candidates: &[String],
    this_turn: &[String],
    recent: &[String],
) -> String {
    routing_prompt_with(
        "[STAGE — ROUTING]",
        last_speaker,
        last_text,
        candidates,
        this_turn,
        recent,
    )
}

/// The routing prompt with its own marker line (the group chat uses "[CHAT — ROUTING]").
pub fn routing_prompt_with(
    marker: &str,
    last_speaker: &str,
    last_text: &str,
    candidates: &[String],
    this_turn: &[String],
    recent: &[String],
) -> String {
    let short: String = last_text.chars().take(400).collect();
    format!(
        r#"{marker}
Your only job: decide who speaks next.

{last_speaker} just said: "{short}"

Who may speak: {candidates}, or PLAYER (the human player).
Already spoke this turn (in order): {this_turn}
Recent speakers (oldest → newest): {recent}

Rules, in this order:
1. Direct address: if {last_speaker} addressed someone by name, that person speaks next.
2. Unanswered question: route to whoever would naturally answer it; a question to the player means PLAYER.
3. Natural reaction: a surprising, emotional or threatening moment earns a reaction from someone present.
4. Do not let two characters ping-pong more than twice; characters who said their piece step back.
5. Fair spotlight: prefer someone who has not spoken in a while, unless a rule above applies.
6. Companions who have not spoken this turn may add a short reaction before the player.
7. When nothing calls for another voice, it is the PLAYER's turn.

Reply ONLY with JSON: {{"next_actor": "<name or PLAYER>"}}"#,
        candidates = candidates.join(", "),
        this_turn = if this_turn.is_empty() {
            "(nobody yet)".to_string()
        } else {
            this_turn.join(" → ")
        },
        recent = if recent.is_empty() {
            "(none)".to_string()
        } else {
            recent.join(", ")
        },
    )
}

/// Schema of the routing answer: `next_actor` is one of the candidates or `PLAYER`, so a local
/// model's grammar cannot name anyone else (or answer in prose).
pub fn routing_schema(candidates: &[String]) -> crate::modules::structured_output::ResponseSchema {
    let mut names: Vec<&str> = candidates.iter().map(String::as_str).collect();
    names.push("PLAYER");
    crate::modules::structured_output::ResponseSchema {
        name: "next_speaker",
        schema: serde_json::json!({
            "type": "object",
            "properties": { "next_actor": { "type": "string", "enum": names } },
            "required": ["next_actor"],
        }),
    }
}

/// The routed speaker: a known candidate, or `PLAYER` for anything else.
pub fn parse_routing(raw: &str, candidates: &[String]) -> Option<String> {
    let start = raw.find('{')?;
    let end = raw.rfind('}')?;
    let value: serde_json::Value = serde_json::from_str(raw.get(start..=end)?).ok()?;
    let next = value.get("next_actor")?.as_str()?.trim();
    if next.eq_ignore_ascii_case("PLAYER") {
        return Some("PLAYER".to_string());
    }
    resolve_actor(next, candidates)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names() -> Vec<String> {
        vec!["Ayu Ikue".into(), "Sora".into(), "Shiro".into()]
    }

    #[test]
    fn routing_schema_allows_only_candidates_and_the_player() {
        let schema = routing_schema(&names()).schema;
        assert_eq!(
            schema["properties"]["next_actor"]["enum"],
            serde_json::json!(["Ayu Ikue", "Sora", "Shiro", "PLAYER"])
        );
        assert_eq!(schema["required"], serde_json::json!(["next_actor"]));
        // The answer it allows is read back as before.
        assert_eq!(
            parse_routing(r#"{"next_actor": "Sora"}"#, &names()).as_deref(),
            Some("Sora")
        );
    }

    #[test]
    fn detects_who_is_addressed() {
        assert_eq!(
            detect_direct_address("Sora, was meinst du?", &names()).as_deref(),
            Some("Sora")
        );
        assert_eq!(
            detect_direct_address("Hey Shiro wach auf", &names()).as_deref(),
            Some("Shiro")
        );
        assert_eq!(
            detect_direct_address("Hör mal, Ayu Ikue, ich brauche Hilfe", &names()).as_deref(),
            Some("Ayu Ikue")
        );
        assert_eq!(
            detect_direct_address("Was sagst du dazu, Sora?", &names()).as_deref(),
            Some("Sora")
        );
        assert_eq!(
            detect_direct_address("@shiro schau mal", &names()).as_deref(),
            Some("Shiro")
        );
        // Names that are only mentioned don't count.
        assert_eq!(
            detect_direct_address("Ich glaube, Sora hat recht.", &names()),
            None
        );
        // Earliest address wins.
        assert_eq!(
            detect_direct_address("Shiro, frag Sora, ob er mitkommt", &names()).as_deref(),
            Some("Shiro")
        );
        // A name opening a later sentence addresses too, and a question goes first.
        let text = "Sora, die Sternenwarte klingt fantastisch! Shiro, wie sicher ist der Weg?";
        assert_eq!(
            detect_direct_addresses(text, &names()),
            vec!["Shiro", "Sora"]
        );
        assert_eq!(
            detect_direct_addresses("Gut gemacht. Sora hat recht.", &names()),
            Vec::<String>::new()
        );
    }

    #[test]
    fn parses_routing_answers() {
        assert_eq!(
            parse_routing(r#"{"next_actor": "sora"}"#, &names()).as_deref(),
            Some("Sora")
        );
        assert_eq!(
            parse_routing("Sure! {\"next_actor\":\"PLAYER\"}", &names()).as_deref(),
            Some("PLAYER")
        );
        assert_eq!(parse_routing(r#"{"next_actor": "Jibril"}"#, &names()), None);
        assert_eq!(parse_routing("no json", &names()), None);
        assert_eq!(
            parse_routing(r#"{"next_actor": "Ayu"}"#, &names()).as_deref(),
            Some("Ayu Ikue")
        );
    }

    #[test]
    fn resolves_loose_actor_names() {
        let cast: Vec<String> = vec!["Sora".into(), "Shiro".into(), "Stephanie Dola".into()];
        assert_eq!(resolve_actor("sora", &cast).as_deref(), Some("Sora"));
        assert_eq!(
            resolve_actor("Sora (Psychologin)", &cast).as_deref(),
            Some("Sora")
        );
        assert_eq!(
            resolve_actor("Stephanie", &cast).as_deref(),
            Some("Stephanie Dola")
        );
        assert_eq!(resolve_actor("Drakonus", &cast), None);
        assert_eq!(resolve_actor("", &cast), None);
    }

    #[test]
    fn spotlight_goes_to_the_longest_silent() {
        let party: Vec<String> = vec!["Sora".into(), "Shiro".into(), "Stephanie Dola".into()];
        assert_eq!(spotlight_pick(&party, &[]).as_deref(), Some("Sora"));
        let recent: Vec<String> = vec!["Haru".into(), "Sora".into(), "Shiro".into()];
        assert_eq!(
            spotlight_pick(&party, &recent).as_deref(),
            Some("Stephanie Dola")
        );
        let recent: Vec<String> = vec!["Stephanie Dola".into(), "Sora".into(), "Shiro".into()];
        assert_eq!(
            spotlight_pick(&party, &recent).as_deref(),
            Some("Stephanie Dola")
        );
        assert_eq!(spotlight_pick(&[], &recent), None);
    }
}
