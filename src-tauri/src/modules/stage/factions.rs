//! Factions and what people believe. The party's standing with the powers of a story is public
//! (the player sees it and every NPC knows it); beliefs are private: an NPC acts on the rumours
//! it heard and the mistaken ideas it holds, without knowing which of them are wrong. Only the
//! planner sees whether a belief is true, a rumour or false.

use super::*;
use ts_rs::TS;

/// Lowest and highest standing (-3 hostile … +3 allied).
pub const STANDING_MIN: i32 = -3;
pub const STANDING_MAX: i32 = 3;
/// How far standing may move in one beat.
const MAX_STANDING_STEP: i32 = 2;
const MAX_FACTIONS: usize = 12;
const MAX_NOTE_CHARS: usize = 200;
/// Beliefs per NPC and in the whole scene; the oldest go first.
const MAX_BELIEFS_PER_NPC: usize = 4;
const MAX_BELIEFS: usize = 48;
const MAX_BELIEF_CHARS: usize = 300;
/// `true` (a fact the NPC knows), `rumor` (unconfirmed) or `false` (a mistaken belief).
pub const BELIEF_KINDS: &[&str] = &["true", "rumor", "false"];

/// A power in the story and how it stands towards the party.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StageFaction {
    pub id: String,
    pub name: String,
    /// -3 hostile … 0 neutral … +3 allied.
    #[serde(default)]
    pub standing: i32,
    /// Why they stand there (what the party did), short.
    #[serde(default)]
    pub note: String,
}

/// Something an NPC holds true. Only the planner knows `kind`; the NPC just believes it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct NpcBelief {
    pub npc: String,
    pub text: String,
    #[serde(default = "default_belief_kind")]
    pub kind: String,
}

fn default_belief_kind() -> String {
    "rumor".to_string()
}

/// The planner moves the party's standing with a faction (a new name adds one).
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanFactionUpdate {
    pub name: String,
    #[serde(default)]
    pub standing_delta: i32,
    #[serde(default)]
    pub note: String,
}

/// The planner gives an NPC a belief: what it heard, knows or wrongly assumes.
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanBeliefUpdate {
    pub npc: String,
    pub text: String,
    #[serde(default = "default_belief_kind")]
    pub kind: String,
}

fn standing_word(standing: i32) -> &'static str {
    match standing {
        i32::MIN..=-3 => "hostile",
        -2 => "unfriendly",
        -1 => "wary",
        0 => "neutral",
        1 => "friendly",
        2 => "trusting",
        _ => "allied",
    }
}

/// Changes standing (clamped per beat and overall) and returns what moved, for event cards:
/// `(faction name, new standing, delta)`.
pub fn apply_faction_updates(
    state: &mut SceneState,
    updates: &[PlanFactionUpdate],
) -> Vec<(String, i32, i32)> {
    let mut moved = Vec::new();
    for update in updates {
        let name = update.name.trim();
        let id = normalize_secret_id(name);
        if id.is_empty() {
            continue;
        }
        let note: String = update.note.trim().chars().take(MAX_NOTE_CHARS).collect();
        let index = match state.factions.iter().position(|f| f.id == id) {
            Some(index) => index,
            None => {
                if state.factions.len() >= MAX_FACTIONS {
                    continue;
                }
                state.factions.push(StageFaction {
                    id,
                    name: name.chars().take(80).collect(),
                    standing: 0,
                    note: String::new(),
                });
                state.factions.len() - 1
            }
        };
        let faction = &mut state.factions[index];
        let step = update
            .standing_delta
            .clamp(-MAX_STANDING_STEP, MAX_STANDING_STEP);
        let before = faction.standing;
        faction.standing = (before + step).clamp(STANDING_MIN, STANDING_MAX);
        if !note.is_empty() {
            faction.note = note;
        }
        if faction.standing != before {
            moved.push((
                faction.name.clone(),
                faction.standing,
                faction.standing - before,
            ));
        }
    }
    moved
}

/// Adds beliefs (a repeated text changes its kind); each NPC keeps its newest few.
pub fn apply_belief_updates(state: &mut SceneState, updates: &[PlanBeliefUpdate]) {
    for update in updates {
        let npc = update.npc.trim();
        let text: String = update.text.trim().chars().take(MAX_BELIEF_CHARS).collect();
        if npc.is_empty() || text.is_empty() || npc.eq_ignore_ascii_case("PLAYER") {
            continue;
        }
        let kind = update.kind.trim().to_ascii_lowercase();
        let kind = if BELIEF_KINDS.contains(&kind.as_str()) {
            kind
        } else {
            default_belief_kind()
        };
        state
            .npc_beliefs
            .retain(|b| !(b.npc.eq_ignore_ascii_case(npc) && b.text == text));
        state.npc_beliefs.push(NpcBelief {
            npc: npc.to_string(),
            text,
            kind,
        });
        let held = state
            .npc_beliefs
            .iter()
            .filter(|b| b.npc.eq_ignore_ascii_case(npc))
            .count();
        if held > MAX_BELIEFS_PER_NPC
            && let Some(oldest) = state
                .npc_beliefs
                .iter()
                .position(|b| b.npc.eq_ignore_ascii_case(npc))
        {
            state.npc_beliefs.remove(oldest);
        }
    }
    let excess = state.npc_beliefs.len().saturating_sub(MAX_BELIEFS);
    state.npc_beliefs.drain(..excess);
}

/// Standing with every faction for the planner: `- Name: +1 (friendly) – note`, or `none`.
pub fn factions_context(state: &SceneState) -> String {
    if state.factions.is_empty() {
        return "none".to_string();
    }
    state
        .factions
        .iter()
        .map(|f| {
            let note = if f.note.is_empty() {
                String::new()
            } else {
                format!(" – {}", f.note)
            };
            format!(
                "- {}: {:+} ({}){note}",
                f.name,
                f.standing,
                standing_word(f.standing)
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Who believes what, with the truth only the planner knows, or `none`. Only NPCs present in
/// the scene count (the others keep their beliefs for when they return): the prompt stays short.
pub fn beliefs_context(state: &SceneState) -> String {
    let lines: Vec<String> = state
        .npc_beliefs
        .iter()
        .filter(|b| {
            state
                .npcs
                .iter()
                .any(|n| n.active && n.name.trim().eq_ignore_ascii_case(b.npc.trim()))
        })
        .map(|b| format!("- {} believes ({}): {}", b.npc, b.kind, b.text))
        .collect();
    if lines.is_empty() {
        "none".to_string()
    } else {
        lines.join("\n")
    }
}

/// For an NPC's prompt: the party's reputation (common knowledge) and what the NPC itself
/// believes – without telling which beliefs are wrong.
pub fn npc_outlook_block(state: &SceneState, npc_name: &str) -> String {
    let mut out = String::new();
    if !state.factions.is_empty() {
        let standing: Vec<String> = state
            .factions
            .iter()
            .map(|f| format!("{}: {}", f.name, standing_word(f.standing)))
            .collect();
        out.push_str(&format!(
            "\nThe party's reputation (common knowledge): {}.",
            standing.join(", ")
        ));
    }
    let beliefs: Vec<String> = state
        .npc_beliefs
        .iter()
        .filter(|b| b.npc.trim().eq_ignore_ascii_case(npc_name.trim()))
        .map(|b| format!("- {}", b.text))
        .collect();
    if !beliefs.is_empty() {
        out.push_str(&format!(
            "\nWhat you believe (heard or assumed; you take it as true and act on it):\n{}\nYou know only this and what you witnessed yourself – nothing about other people's secrets.",
            beliefs.join("\n")
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state() -> SceneState {
        let def: SceneDefinition = serde_json::from_value(serde_json::json!({
            "id": "story_factions",
            "title": "T",
            "description": "D",
        }))
        .unwrap();
        build_initial_scene_state(&def)
    }

    fn up(name: &str, delta: i32, note: &str) -> PlanFactionUpdate {
        PlanFactionUpdate {
            name: name.into(),
            standing_delta: delta,
            note: note.into(),
        }
    }

    #[test]
    fn standing_moves_step_by_step_and_stays_in_range() {
        let mut s = state();
        let moved = apply_faction_updates(&mut s, &[up("Graue Hand", 5, "Gold gestohlen")]);
        assert_eq!(moved, vec![("Graue Hand".into(), 2, 2)]);
        apply_faction_updates(&mut s, &[up("graue hand!", 2, "")]);
        assert_eq!(s.factions.len(), 1, "same faction by id");
        assert_eq!(s.factions[0].standing, STANDING_MAX);
        assert_eq!(s.factions[0].note, "Gold gestohlen");
        assert!(apply_faction_updates(&mut s, &[up("Graue Hand", 1, "")]).is_empty());
        apply_faction_updates(&mut s, &[up("Kirche", -9, "")]);
        assert_eq!(s.factions[1].standing, -2);
        let context = factions_context(&s);
        assert!(context.contains("- Graue Hand: +3 (allied) – Gold gestohlen"));
        assert!(context.contains("- Kirche: -2 (unfriendly)"));
    }

    #[test]
    fn beliefs_stay_with_their_npc_without_their_truth() {
        let mut s = state();
        let belief = |npc: &str, text: &str, kind: &str| PlanBeliefUpdate {
            npc: npc.into(),
            text: text.into(),
            kind: kind.into(),
        };
        apply_belief_updates(
            &mut s,
            &[
                belief("Mira", "Der Hafenmeister ist der Dieb.", "false"),
                belief("Mira", "Nachts singt jemand im Leuchtturm.", "seltsam"),
                belief("Tom", "Die Gilde zahlt gut.", "true"),
                belief("PLAYER", "egal", "true"),
            ],
        );
        assert_eq!(s.npc_beliefs.len(), 3);
        assert_eq!(
            s.npc_beliefs[1].kind, "rumor",
            "unknown kind becomes a rumour"
        );
        let mira = npc_outlook_block(&s, "mira");
        assert!(mira.contains("Der Hafenmeister ist der Dieb."));
        assert!(!mira.contains("Die Gilde zahlt gut."), "Tom's belief leaks");
        assert!(
            !mira.contains("false"),
            "the NPC must not learn it is wrong"
        );
        assert_eq!(beliefs_context(&s), "none", "Mira is not in the scene yet");
        s.npcs.push(
            serde_json::from_value(serde_json::json!({
                "id": "npc_mira", "name": "Mira", "archetype": "merchant", "personality": "", "active": true,
            }))
            .unwrap(),
        );
        let planner = beliefs_context(&s);
        assert!(planner.contains("- Mira believes (false): Der Hafenmeister"));
        assert!(
            !planner.contains("Tom"),
            "absent NPCs stay out of the planner prompt"
        );
        for i in 0..6 {
            apply_belief_updates(&mut s, &[belief("Mira", &format!("Gerücht {i}"), "rumor")]);
        }
        let held: Vec<_> = s.npc_beliefs.iter().filter(|b| b.npc == "Mira").collect();
        assert_eq!(held.len(), MAX_BELIEFS_PER_NPC);
        assert_eq!(held.last().unwrap().text, "Gerücht 5");
    }

    #[test]
    fn reputation_is_common_knowledge_for_npcs() {
        let mut s = state();
        apply_faction_updates(&mut s, &[up("Stadtwache", -1, "")]);
        assert!(npc_outlook_block(&s, "Wer auch immer").contains("Stadtwache: wary"));
        assert_eq!(npc_outlook_block(&state(), "Mira"), "");
    }

    #[test]
    fn saves_from_before_factions_still_load() {
        let mut json = serde_json::to_value(state()).unwrap();
        let map = json.as_object_mut().unwrap();
        map.remove("factions");
        map.remove("npc_beliefs");
        let loaded: SceneState = serde_json::from_value(json).unwrap();
        assert!(loaded.factions.is_empty() && loaded.npc_beliefs.is_empty());
    }
}
