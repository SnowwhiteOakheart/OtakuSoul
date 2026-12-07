#![allow(clippy::collapsible_if)]
//! Data model of a Soul Stage scene: world state, combat, arcs, inventory, messages and scene files.

use super::*;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DcCheckResult {
    pub target_dc: i32,
    pub passed: bool,
    pub margin: i32, // sum - target_dc
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DiceRollResult {
    pub formula: String,
    pub dice_count: u32,
    pub die_faces: u32,
    pub modifier: i32,
    pub individual_rolls: Vec<u32>,
    pub sum: i32,
    pub is_critical_success: bool,
    pub is_critical_failure: bool,
    pub dc_check: Option<DcCheckResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorldState {
    /// Free text in the reply language, e.g. "Dusk".
    pub time_of_day: String,
    pub weather: String,
    pub location: String,
    pub danger_level: u32, // 1..5
    pub active_quest: String,
    #[serde(default)]
    pub key_facts: HashMap<String, String>,
}

impl Default for WorldState {
    fn default() -> Self {
        let lang = crate::modules::content_lang::ContentLang::current();
        Self {
            time_of_day: lang.t("Dusk").to_string(),
            weather: lang.t("Misty haze").to_string(),
            location: lang.t("The order's old library").to_string(),
            danger_level: 2,
            active_quest: lang
                .t("Examine the ancient grimoire about dimensional rifts.")
                .to_string(),
            key_facts: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CampaignClock {
    pub id: String,
    pub name: String,
    pub current: u32,
    pub max: u32,           // e.g. 4, 6, 8
    pub clock_type: String, // "danger" | "progress" | "mystery"
}

// Kampf-Modelltypen leben im gemeinsamen 5e-Kern (auch für OtakuSoul-Android).
pub use otakusoul_rules5e::{CombatCondition, Combatant, EncounterState};

// --- Story Arcs & Inventory ---

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StoryArc {
    pub id: String,
    pub title: String,
    pub description: String,
    pub stage: u32,
    pub max_stage: u32,
    pub is_revealed: bool,
    pub is_resolved: bool,
}

// Inventory entries, campaign objectives and the 5e scene rules live in the shared rules crate
// (the 5e flow changes them); the scene keeps using them under their old names.
pub use super::rules5e::{CampaignObjective, InventoryItem, SceneGoal, SceneRules};

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StageRelationship {
    pub subject: String,
    pub target: String,
    #[serde(default)]
    pub affinity: i32,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub role_view: String,
    #[serde(default)]
    pub last_shift_reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ConsequenceEntry {
    pub id: String,
    pub text: String,
    pub created_at: String,
}

// --- Scene & Turn Message Models ---

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DiceEventData {
    pub formula: String,
    pub rolls: Vec<u32>,
    pub modifier: i32,
    pub total: i32,
    pub target_dc: Option<i32>,
    pub passed: Option<bool>,
    pub is_crit_success: bool,
    pub is_crit_fail: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ClockUpdateData {
    pub clock_id: String,
    pub clock_name: String,
    pub delta: i32,
    pub current: u32,
    pub max: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct RestEventData {
    pub rest_type: String, // "short" | "long"
    pub recovered_hp: i32,
    pub recovered_stress: i32,
    pub campfire_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(tag = "type")]
pub enum StageEventCard {
    #[serde(rename = "dice_roll")]
    DiceRoll(DiceEventData),
    #[serde(rename = "clock_update")]
    ClockUpdate(ClockUpdateData),
    #[serde(rename = "rest")]
    Rest(RestEventData),
    #[serde(rename = "discovery")]
    Discovery { text: String },
    #[serde(rename = "consequence")]
    Consequence { text: String },
    #[serde(rename = "item_use")]
    ItemUse {
        item_name: String,
        hp_recovered: i32,
        stress_recovered: i32,
        cleared_condition: Option<String>,
    },
    #[serde(rename = "bond_milestone")]
    BondMilestone {
        companion: String,
        affinity: i32,
        milestone: i32,
    },
    #[serde(rename = "combat")]
    Combat { action: String, text: String },
    /// A companion tells what happened between the sessions (with whom).
    #[serde(rename = "offscreen")]
    Offscreen { companions: Vec<String> },
    /// The party's standing with a faction changed (`delta` this beat, `standing` -3…+3 now).
    #[serde(rename = "reputation")]
    Reputation {
        faction: String,
        standing: i32,
        delta: i32,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS, schemars::JsonSchema)]
#[ts(export)]
pub struct TaggedChoice {
    pub text: String,
    #[serde(default)]
    pub badge: Option<String>,
    #[serde(default = "default_action_type")]
    pub action_type: String, // "say" | "do" | "think" | "direct" | "custom"
}

pub(super) fn default_action_type() -> String {
    "do".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SceneTurnMessage {
    pub id: String,
    pub sender_id: String,
    pub sender_name: String,
    pub sender_role: String, // "gm" | "player" | "companion" | "npc"
    #[serde(default)]
    pub avatar_url: Option<String>,
    pub content: String,
    #[serde(default = "default_turn_mode")]
    pub turn_mode: String, // "say" | "do" | "think" | "direct" | "whisper"
    #[serde(default)]
    pub whisper_target: Option<String>,
    #[serde(default)]
    pub event_card: Option<StageEventCard>,
    pub timestamp: u64,
    /// The background on screen when the line was said (`SceneState::current_bg`); missing in
    /// lines from before it was recorded. The webtoon export follows the places with it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub bg: Option<String>,
    /// Scene pictures made from the story up to this line (names in the Stage backgrounds); the
    /// webtoon shows them as panels of their own after it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[ts(as = "Option<Vec<String>>", optional)]
    pub images: Vec<String>,
}

pub(super) fn default_turn_mode() -> String {
    "do".to_string()
}

impl SceneDefinition {
    pub fn localized(&self, lang: &str) -> SceneDefinition {
        let Some(translation) = crate::modules::characters::i18n_translation(
            self.extensions
                .get(crate::modules::characters::I18N_EXTENSION),
            lang,
        ) else {
            return self.clone();
        };
        let mut loc = self.clone();
        for &field in &[
            "title",
            "description",
            "world_context",
            "starting_location",
            "time_of_day",
            "opening_narration",
            "first_message",
            "gm_tone",
            "narrator_style",
        ] {
            if let Some(val) = translation.get(field).and_then(|v| v.as_str()) {
                if !val.trim().is_empty() {
                    match field {
                        "title" => loc.title = val.to_string(),
                        "description" => loc.description = val.to_string(),
                        "world_context" => loc.world_context = val.to_string(),
                        "starting_location" => loc.starting_location = val.to_string(),
                        "time_of_day" => loc.time_of_day = val.to_string(),
                        "opening_narration" => loc.opening_narration = val.to_string(),
                        "first_message" => loc.first_message = val.to_string(),
                        "gm_tone" => loc.gm_tone = val.to_string(),
                        "narrator_style" => loc.narrator_style = val.to_string(),
                        _ => {}
                    }
                }
            }
        }
        loc
    }

    /// Gallery data of a bundled story (`extensions.otakusoul_story`), if the scene has it.
    pub fn story_info(&self) -> Option<StoryInfo> {
        self.extensions
            .get(STORY_EXTENSION)
            .and_then(|value| serde_json::from_value(value.clone()).ok())
    }
}

/// Extension key with the gallery data of a story.
pub const STORY_EXTENSION: &str = "otakusoul_story";

/// What the story gallery shows about a scene: genre, length, difficulty, content notes and the
/// first suggestions per language (they replace the generic ones at the start).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StoryInfo {
    /// `fantasy`, `adventure`, `slice_of_life`, `comedy`, `romance`, `mystery`, `scifi` or `horror`.
    pub genre: String,
    /// Typical playing time of a first session in minutes.
    pub minutes: u32,
    /// `easy`, `medium` or `hard`.
    pub difficulty: String,
    /// Content notes (ids translated by the frontend: `mild_danger`, `mild_violence`, `action`, `spooky`,
    /// `suspense`, `flirting`, `romance`, `dark_themes`, `death`).
    #[serde(default)]
    pub notes: Vec<String>,
    /// Recommended for a first story.
    #[serde(default)]
    pub beginner: bool,
    /// Opening suggestions per language code.
    #[serde(default)]
    pub choices: HashMap<String, Vec<TaggedChoice>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SceneDefinition {
    #[serde(default)]
    pub id: String,
    pub title: String,
    pub description: String,
    #[serde(default)]
    pub world_context: String,
    #[serde(default)]
    pub starting_location: String,
    #[serde(default)]
    pub time_of_day: String,
    #[serde(default)]
    pub opening_narration: String,
    #[serde(default)]
    pub first_message: String,
    #[serde(default)]
    pub party: Vec<String>,
    #[serde(default = "default_gm_tone")]
    pub gm_tone: String,
    #[serde(default = "default_narrator_style")]
    pub narrator_style: String,
    #[serde(default)]
    pub persona: String,
    #[serde(default)]
    pub lorebook: Vec<String>,
    #[serde(default)]
    pub solo_mode: bool,
    #[serde(default = "default_actor_depth")]
    pub max_actor_depth: u32,
    #[serde(default = "default_true")]
    pub dice_rolls_enabled: bool,
    #[serde(default)]
    pub starting_bg: String,
    #[serde(default)]
    pub starting_ambient: String,
    #[serde(default)]
    pub lock_bg: bool,
    #[serde(default)]
    pub disable_ambient: bool,
    /// No stories of what the companions did between the sessions.
    #[serde(default)]
    pub disable_offscreen: bool,
    #[serde(default)]
    pub folder: String,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub last_played: Option<String>,
    #[serde(default)]
    pub extensions: serde_json::Value,
    /// Rules of the scene; absent = narrative scene (stress, free checks).
    #[serde(default)]
    pub rules: Option<SceneRules>,
    /// Secrets the game master starts with (copied into the state when the story begins).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[ts(as = "Option<Vec<GmSecret>>", optional)]
    pub gm_secrets: Vec<GmSecret>,
}

impl SceneDefinition {
    /// The scene uses the 5e rules engine.
    pub fn is_5e(&self) -> bool {
        self.rules
            .as_ref()
            .is_some_and(|rules| rules.ruleset == "5e")
    }
}

pub(super) fn default_gm_tone() -> String {
    "Epic Fantasy".to_string()
}

pub(super) fn default_narrator_style() -> String {
    crate::modules::content_lang::ContentLang::current()
        .t("Measured, vivid prose in the present tense.")
        .to_string()
}

pub(super) fn default_actor_depth() -> u32 {
    3
}

pub(super) fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ScenePreview {
    pub id: String,
    pub title: String,
    pub description: String,
    pub party: Vec<String>,
    pub location: String,
    pub time_of_day: String,
    pub gm_tone: String,
    pub folder: String,
    pub is_preset: bool,
    pub starting_bg: String,
    pub last_played: Option<String>,
    #[serde(default)]
    pub has_progress: bool,
    #[serde(default)]
    pub turn_count: usize,
    /// The scene uses the 5e rules engine (badge in the lobby).
    #[serde(default)]
    pub rules_5e: bool,
    /// An act of a 5e adventure (it has goals and belongs to a series of acts).
    #[serde(default)]
    pub adventure: bool,
    /// Gallery data of a bundled story.
    #[serde(default)]
    #[ts(optional)]
    pub story: Option<StoryInfo>,
    /// Content for adults (`extensions.otakusoul_nsfw`): hidden while adult content is off.
    #[serde(default)]
    pub nsfw: bool,
    /// The lorebooks the scene reads (names in the source language, or ids).
    #[serde(default)]
    pub lorebook: Vec<String>,
}

/// A piece of live text during a Stage turn (event `stage-stream`); the message with the same
/// id arrives complete in the turn result.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StageStreamEvent {
    pub message_id: String,
    pub sender_name: String,
    /// `gm` or `companion`.
    pub sender_role: String,
    pub avatar_url: Option<String>,
    /// New text since the last event.
    pub text: String,
    /// The message is complete.
    pub done: bool,
    /// Not text but the scene's new look and sound, sent as soon as the plan is applied (the
    /// other fields are then empty).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub media: Option<StageMedia>,
}

/// What the plan changed about place, picture and sound, before the narration streams.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StageMedia {
    pub scene_id: String,
    pub location: String,
    pub time_of_day: String,
    pub weather: String,
    pub current_bg: Option<String>,
    pub current_ambient: Option<String>,
    pub current_music_mood: Option<String>,
    /// The game master asks for a new scene picture (the interface decides whether to make one).
    pub scene_image: bool,
}

/// Something only the game master knows (the "GM screen"): a hidden motive, a trap, a threat or
/// an off-screen goal. The narrator and the characters never see it until it is revealed.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct GmSecret {
    pub id: String,
    /// `motive`, `trap`, `threat`, `goal` or `other`.
    #[serde(default = "default_secret_kind")]
    pub kind: String,
    /// Whom or what it concerns (an NPC's name, a place); may be empty.
    #[serde(default)]
    pub about: String,
    pub text: String,
    /// Revealed to the party; the game master keeps it only as background.
    #[serde(default)]
    pub revealed: bool,
}

pub(super) fn default_secret_kind() -> String {
    "other".to_string()
}

/// The kinds of secrets the planner and the editor know.
pub const SECRET_KINDS: [&str; 5] = ["motive", "trap", "threat", "goal", "other"];

/// Receives live text during a turn.
pub type StageStream<'a> = &'a (dyn Fn(StageStreamEvent) + Send + Sync);

/// A character's place in this story, on top of their card: what the scene has made of them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CharacterOverlay {
    pub name: String,
    #[serde(default)]
    pub current_role: String,
    #[serde(default)]
    pub arc_stage: String,
    /// Facts that changed for this character (`"injury": "left arm in a sling"`).
    #[serde(default)]
    pub facts: std::collections::BTreeMap<String, String>,
}

/// Scene knowledge that comes into play when its keywords show up.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StageLoreCard {
    pub id: String,
    pub title: String,
    pub content: String,
    /// Empty = always relevant.
    #[serde(default)]
    pub keywords: Vec<String>,
    /// `party` (everyone may know it) or `gm` (only the game master).
    #[serde(default = "default_lore_audience")]
    pub audience: String,
}

pub(super) fn default_lore_audience() -> String {
    "party".to_string()
}

/// A resolved story arc, condensed when it ended.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ArchivedArc {
    pub arc_id: String,
    pub title: String,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SceneState {
    pub definition: SceneDefinition,
    pub world: WorldState,
    #[serde(default)]
    pub clocks: Vec<CampaignClock>,
    pub combat: EncounterState,
    #[serde(default)]
    pub arcs: Vec<StoryArc>,
    #[serde(default)]
    pub inventory: Vec<InventoryItem>,
    #[serde(default)]
    pub objectives: Vec<CampaignObjective>,
    #[serde(default)]
    pub relationships: Vec<StageRelationship>,
    #[serde(default)]
    pub consequence_ledger: Vec<ConsequenceEntry>,
    #[serde(default)]
    pub chat_log: Vec<SceneTurnMessage>,
    #[serde(default)]
    pub pending_choices: Vec<TaggedChoice>,
    #[serde(default = "default_current_turn_actor")]
    pub current_turn_actor: String,
    #[serde(default)]
    pub current_bg: Option<String>,
    /// Ambient sound playing now (file name); the scene's start value or the planner's pick.
    #[serde(default)]
    pub current_ambient: Option<String>,
    /// Mood of the Stage music the game master picked last (`stage_music::MOODS`); a fight
    /// overrides it in the interface.
    #[serde(default)]
    pub current_music_mood: Option<String>,
    /// Summaries of resolved story arcs; the planner keeps them in mind instead of the open list.
    #[serde(default)]
    pub arc_archive: Vec<ArchivedArc>,
    /// Turns since the last consistency check of the facts.
    #[serde(default)]
    pub turns_since_audit: u32,
    /// How each character currently stands in this story (role, personal arc, changing facts).
    #[serde(default)]
    pub overlays: Vec<CharacterOverlay>,
    /// Scene lore with an audience: the party, or only the game master.
    #[serde(default)]
    pub lore_cards: Vec<StageLoreCard>,
    /// The game master's screen: secrets only the planner sees until it reveals them.
    #[serde(default)]
    pub gm_secrets: Vec<GmSecret>,
    /// The powers of the story and the party's standing with them (public).
    #[serde(default)]
    #[ts(as = "Option<Vec<StageFaction>>", optional)]
    pub factions: Vec<StageFaction>,
    /// What NPCs believe: rumours, knowledge and mistaken ideas (truth known to the planner only).
    #[serde(default)]
    #[ts(as = "Option<Vec<NpcBelief>>", optional)]
    pub npc_beliefs: Vec<NpcBelief>,
    /// Per character: how much of the log has gone into their Soul Memory.
    #[serde(default)]
    pub memory_sync: HashMap<String, usize>,
    /// What each character was told in private (whispers), by name.
    #[serde(default)]
    pub private_knowledge: HashMap<String, Vec<String>>,
    /// Running summaries are isolated by audience: planner, narrator, character name.
    #[serde(default)]
    pub history_summaries: HashMap<String, StageHistorySummary>,
    #[serde(default)]
    pub npcs: Vec<StageNpc>,
    /// Battle map of the current or last fight (5e scenes); while exploring with fog of war.
    #[serde(default)]
    pub map: Option<super::rules5e::BattleMap>,
    /// What happened while exploring the map (5e scenes).
    #[serde(default)]
    pub exploration: Vec<super::rules5e::ExploreEvent>,
}

impl SceneState {
    /// The parts the 5e flow (`rules5e::fight`, exploring) works on, borrowed field by field.
    pub fn table(&mut self) -> super::rules5e::Table<'_> {
        super::rules5e::Table {
            combat: &mut self.combat,
            map: &mut self.map,
            rules: self.definition.rules.as_ref(),
            party: &self.definition.party,
            inventory: &mut self.inventory,
            objectives: &mut self.objectives,
            exploration: &mut self.exploration,
        }
    }

    /// Appends a line to the log and notes the background it was said in front of.
    pub fn push_message(&mut self, mut message: SceneTurnMessage) {
        if message.bg.is_none() {
            message.bg = self
                .current_bg
                .clone()
                .or_else(|| Some(self.definition.starting_bg.clone()))
                .filter(|bg| !bg.trim().is_empty() && !bg.eq_ignore_ascii_case("none"));
        }
        self.chat_log.push(message);
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StageHistorySummary {
    pub text: String,
    /// Number of leading chat messages already folded into the summary.
    pub until: usize,
}

pub(super) fn default_current_turn_actor() -> String {
    "PLAYER".to_string()
}
