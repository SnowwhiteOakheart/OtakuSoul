//! Suggestions for the player when the game master's plan brings none: they follow the story's
//! genre, so a slice-of-life story does not offer to "secure the surroundings".

use super::*;
use crate::modules::content_lang::ContentLang;

fn choice(lang: &ContentLang, text: &str, action_type: &str, badge: Option<&str>) -> TaggedChoice {
    TaggedChoice {
        text: lang.t(text).to_string(),
        badge: badge.map(|badge| lang.t(badge).to_string()),
        action_type: action_type.to_string(),
    }
}

/// Three suggestions matching the genre of the story (gallery data); skill badges only in 5e
/// scenes, where checks name a skill.
pub(super) fn fallback_choices(
    definition: &SceneDefinition,
    lang: &ContentLang,
) -> Vec<TaggedChoice> {
    let genre = definition
        .story_info()
        .map(|info| info.genre)
        .unwrap_or_default();
    let skill = |name: &'static str| definition.is_5e().then_some(name);
    match genre.as_str() {
        "slice_of_life" | "comedy" | "romance" => vec![
            choice(lang, "Talk to someone nearby", "say", None),
            choice(lang, "Look around for something interesting", "do", None),
            choice(lang, "Say what is on your mind", "say", None),
        ],
        "mystery" => vec![
            choice(lang, "Look for clues", "do", skill("Investigation")),
            choice(lang, "Ask someone about what happened", "say", None),
            choice(lang, "Think over what you know so far", "think", None),
        ],
        "horror" => vec![
            choice(lang, "Listen carefully", "do", skill("Perception")),
            choice(lang, "Stay close to the others", "say", None),
            choice(lang, "Look for a way out", "do", None),
        ],
        _ => vec![
            choice(lang, "Advance carefully", "do", None),
            choice(
                lang,
                "Secure and search the surroundings",
                "do",
                skill("Perception"),
            ),
            choice(
                lang,
                "Agree on the next move with the companions",
                "say",
                None,
            ),
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scene(genre: Option<&str>, five_e: bool) -> SceneDefinition {
        let mut definition = StageEngine::new().get_state().definition;
        definition.extensions = match genre {
            Some(genre) => serde_json::json!({ STORY_EXTENSION: {
                "genre": genre, "minutes": 20, "difficulty": "easy"
            }}),
            None => serde_json::Value::Null,
        };
        definition.rules =
            five_e.then(|| serde_json::from_value(serde_json::json!({ "ruleset": "5e" })).unwrap());
        definition
    }

    fn texts(choices: &[TaggedChoice]) -> Vec<String> {
        choices.iter().map(|c| c.text.clone()).collect()
    }

    #[test]
    fn slice_of_life_gets_everyday_suggestions_without_badges() {
        let lang = ContentLang("en".into());
        let choices = fallback_choices(&scene(Some("slice_of_life"), false), &lang);
        assert_eq!(choices.len(), 3);
        assert!(!texts(&choices).iter().any(|t| t.contains("surroundings")));
        assert!(choices.iter().all(|c| c.badge.is_none()));
    }

    #[test]
    fn skill_badges_only_in_5e_scenes() {
        let lang = ContentLang("en".into());
        let narrative = fallback_choices(&scene(Some("fantasy"), false), &lang);
        assert!(narrative.iter().all(|c| c.badge.is_none()));
        let five_e = fallback_choices(&scene(Some("fantasy"), true), &lang);
        assert_eq!(five_e[1].badge.as_deref(), Some("Perception"));
    }

    #[test]
    fn scenes_without_gallery_data_keep_the_adventure_suggestions() {
        let lang = ContentLang("en".into());
        let choices = fallback_choices(&scene(None, false), &lang);
        assert_eq!(choices[0].text, "Advance carefully");
    }

    #[test]
    fn every_suggestion_is_translated() {
        let mut keys = Vec::new();
        let lang = ContentLang("en".into());
        for genre in ["slice_of_life", "mystery", "horror", "fantasy"] {
            for choice in fallback_choices(&scene(Some(genre), true), &lang) {
                keys.push(choice.text);
                keys.extend(choice.badge);
            }
        }
        for (code, raw) in [
            ("de", include_str!("../../../../../presets/locales/de.json")),
            ("ru", include_str!("../../../../../presets/locales/ru.json")),
            ("ja", include_str!("../../../../../presets/locales/ja.json")),
        ] {
            let dict: HashMap<String, String> = serde_json::from_str(raw).unwrap();
            for key in &keys {
                let text = dict
                    .get(key)
                    .unwrap_or_else(|| panic!("{code}: {key} fehlt"));
                assert_ne!(text, key, "{code}: {key} unübersetzt");
            }
        }
    }
}
