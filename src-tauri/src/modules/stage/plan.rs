//! Schema of the game master plan returned by the language model, and its JSON repair.

use super::*;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanDiceCheck {
    pub formula: String,
    pub dc: i32,
    pub skill_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanClockUpdate {
    pub id: String,
    pub delta: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanResourceDelta {
    pub target: String,
    #[serde(default)]
    pub hp_delta: i32,
    #[serde(default)]
    pub stress_delta: i32,
}

/// Changes to a character's place in the story; unset fields stay, facts set to null go.
#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanOverlayUpdate {
    pub name: String,
    #[serde(default)]
    pub current_role: Option<String>,
    #[serde(default)]
    pub arc_stage: Option<String>,
    #[serde(default)]
    pub facts: HashMap<String, Option<String>>,
}

/// New or changed scene lore (matched by title).
#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanLoreCard {
    pub title: String,
    pub content: String,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default = "default_lore_audience")]
    pub audience: String,
}

/// A new or changed secret behind the game master's screen (matched by `id`).
#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanSecretUpdate {
    pub id: String,
    #[serde(default = "default_secret_kind")]
    pub kind: String,
    #[serde(default)]
    pub about: String,
    pub text: String,
}

/// Adds or removes a condition (e.g. "Poisoned") on the player or a companion.
#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanConditionUpdate {
    pub target: String,
    #[serde(default)]
    pub add: Option<String>,
    #[serde(default)]
    pub remove: Option<String>,
    /// How many turns an added condition lasts.
    #[serde(default = "default_condition_turns")]
    pub turns: u32,
}

pub(super) fn default_condition_turns() -> u32 {
    3
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanArcUpdate {
    pub id: String,
    #[serde(default)]
    pub stage_delta: i32,
    #[serde(default)]
    pub reveal: bool,
    #[serde(default)]
    pub resolve: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanObjectiveUpdate {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub progress_delta: i32,
    #[serde(default)]
    pub max: Option<u32>,
    #[serde(default)]
    pub status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanInventoryAdd {
    #[serde(default)]
    pub name: String,
    /// 5e scenes: an SRD equipment id; name and values then come from the data.
    #[serde(default)]
    #[ts(optional)]
    pub srd_id: Option<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_inventory_quantity")]
    pub quantity: u32,
    #[serde(default = "default_inventory_type")]
    pub item_type: String,
    #[serde(default)]
    pub hp_restore: i32,
    #[serde(default)]
    pub stress_restore: i32,
    #[serde(default)]
    pub clears_condition: Option<String>,
}

pub(super) fn default_inventory_quantity() -> u32 {
    1
}
pub(super) fn default_inventory_type() -> String {
    "key".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanCombatant {
    #[serde(default)]
    pub name: String,
    /// 5e scenes: SRD monster id (`goblin`) and how many.
    #[serde(default)]
    #[ts(optional)]
    pub monster: Option<String>,
    #[serde(default)]
    #[ts(optional)]
    pub count: Option<u32>,
    #[serde(default = "default_enemy_hp")]
    pub hp: i32,
    #[serde(default = "default_enemy_role")]
    pub role: String,
}

pub(super) fn default_enemy_hp() -> i32 {
    10
}
pub(super) fn default_enemy_role() -> String {
    "enemy".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanCombatDelta {
    pub target: String,
    pub hp_delta: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct PlanEncounterUpdate {
    pub action: String,
    #[serde(default)]
    pub enemies: Vec<PlanCombatant>,
    /// 5e map: a prepared encounter of the map by id (instead of `enemies`).
    #[serde(default)]
    #[ts(optional)]
    pub encounter: Option<String>,
    /// 5e map: placement zone of the enemies (from the listed zones).
    #[serde(default)]
    #[ts(optional)]
    pub zone: Option<String>,
    #[serde(default)]
    pub hp_updates: Vec<PlanCombatDelta>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct GmPlan {
    pub narration_plan: String,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub time_of_day: Option<String>,
    #[serde(default)]
    pub weather: Option<String>,
    #[serde(default)]
    pub bg_image: Option<String>,
    #[serde(default)]
    pub ambient_audio: Option<String>,
    /// Mood of the Stage music (`stage_music::MOODS`); null keeps the current one.
    #[serde(default)]
    pub music_mood: Option<String>,
    #[serde(default)]
    pub next_actor: Option<String>,
    #[serde(default)]
    pub dice_check: Option<PlanDiceCheck>,
    #[serde(default)]
    pub campaign_clock_updates: Vec<PlanClockUpdate>,
    #[serde(default)]
    pub resource_delta: Option<PlanResourceDelta>,
    #[serde(default)]
    pub condition_updates: Vec<PlanConditionUpdate>,
    #[serde(default)]
    pub story_arc_updates: Vec<PlanArcUpdate>,
    #[serde(default)]
    pub objective_updates: Vec<PlanObjectiveUpdate>,
    #[serde(default)]
    pub inventory_add: Vec<PlanInventoryAdd>,
    #[serde(default)]
    pub inventory_remove: Vec<String>,
    #[serde(default)]
    pub encounter: Option<PlanEncounterUpdate>,
    /// 5e scenes: the party travels to another listed map (outside fights).
    #[serde(default)]
    #[ts(optional)]
    pub map_change: Option<String>,
    #[serde(default)]
    pub player_choices: Vec<TaggedChoice>,
    #[serde(default)]
    pub lasting_consequence: Option<String>,
    /// Established facts to set (`"key": "value"`) or drop (`"key": null`).
    #[serde(default)]
    pub fact_updates: HashMap<String, Option<String>>,
    #[serde(default)]
    pub overlay_updates: Vec<PlanOverlayUpdate>,
    #[serde(default)]
    pub lore_card_updates: Vec<PlanLoreCard>,
    #[serde(default)]
    pub discovery: Option<String>,
    #[serde(default)]
    pub spawn_npcs: Vec<StageNpcDraft>,
    #[serde(default)]
    pub despawn_npcs: Vec<String>,
    /// The beat deserves a new scene picture (arrival somewhere striking, a big reveal).
    #[serde(default)]
    pub scene_image: bool,
    /// Secrets to add or change behind the game master's screen.
    #[serde(default)]
    pub secret_updates: Vec<PlanSecretUpdate>,
    /// Ids of secrets the party discovers in this beat.
    #[serde(default)]
    pub reveal_secrets: Vec<String>,
    /// The party's standing with factions moves (a new name adds a faction).
    #[serde(default)]
    pub faction_updates: Vec<PlanFactionUpdate>,
    /// NPCs learn rumours, facts or mistaken ideas.
    #[serde(default)]
    pub belief_updates: Vec<PlanBeliefUpdate>,
}

/// Robust JSON repair function that extracts and parses GM JSON plans
/// Trailing commas before `]`/`}` that language models like to emit in JSON.
pub(super) static TRAILING_COMMA_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r",\s*([\]\}])").expect("static regex is valid"));

pub fn repair_and_parse_gm_plan(raw: &str) -> GmPlan {
    let mut text = raw.trim();

    // Strip markdown fences
    if text.starts_with("```") {
        if let Some(pos) = text.find('\n') {
            text = &text[pos + 1..];
        }
        if let Some(end) = text.rfind("```") {
            text = &text[..end];
        }
        text = text.trim();
    }

    // Try direct parse
    if let Ok(plan) = serde_json::from_str::<GmPlan>(text) {
        return plan;
    }

    // Extract outer curly braces
    if let (Some(start), Some(end)) = (text.find('{'), text.rfind('}'))
        && start < end
    {
        let candidate = &text[start..=end];
        // Remove trailing commas before closing braces/brackets
        let cleaned = TRAILING_COMMA_RE.replace_all(candidate, "$1");

        if let Ok(plan) = serde_json::from_str::<GmPlan>(&cleaned) {
            return plan;
        }
    }

    // Attempt token repair: count unbalanced braces
    let mut balanced = text.to_string();
    let mut open_braces = 0i32;
    let mut open_brackets = 0i32;
    for c in balanced.chars() {
        match c {
            '{' => open_braces += 1,
            '}' => open_braces -= 1,
            '[' => open_brackets += 1,
            ']' => open_brackets -= 1,
            _ => {}
        }
    }
    while open_brackets > 0 {
        balanced.push(']');
        open_brackets -= 1;
    }
    while open_braces > 0 {
        balanced.push('}');
        open_braces -= 1;
    }
    if let Ok(plan) = serde_json::from_str::<GmPlan>(&balanced) {
        return plan;
    }

    // Fallback default plan
    let lang = crate::modules::content_lang::ContentLang::current();
    GmPlan {
        narration_plan: text.to_string(),
        next_actor: Some("PLAYER".to_string()),
        player_choices: vec![
            TaggedChoice {
                text: lang.t("Search the surroundings").to_string(),
                badge: Some(lang.t("Perception").to_string()),
                action_type: "do".to_string(),
            },
            TaggedChoice {
                text: lang.t("Talk to the party").to_string(),
                badge: None,
                action_type: "say".to_string(),
            },
            TaggedChoice {
                text: lang.t("Move on carefully").to_string(),
                badge: None,
                action_type: "do".to_string(),
            },
        ],
        ..Default::default()
    }
}
