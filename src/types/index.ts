export type { SyncConfig } from './generated/SyncConfig';
export type { SyncSnapshot } from './generated/SyncSnapshot';
export type { SyncTargetKind } from './generated/SyncTargetKind';
export type { StageNpc } from './generated/StageNpc';
export type { StageNpcDraft } from './generated/StageNpcDraft';
export interface StageNpcPromotion { scene: SceneState; character: CharacterProfile; }
// Types that match the Rust side exactly come from ts-rs (src/types/generated, created by
// `cargo test`); the rest are still hand-written and checked against Rust in wireCheck.ts.
import type { AppPaths } from './generated/AppPaths';
import type { StageFaction } from './generated/StageFaction';
import type { NpcBelief } from './generated/NpcBelief';
import type { ProactiveSettings } from './generated/ProactiveSettings';
import type { JournalSettings } from './generated/JournalSettings';
import type { JournalRequest } from './generated/JournalRequest';
import type { JournalOutcome } from './generated/JournalOutcome';
import type { QuickReply } from './generated/QuickReply';
import type { RuntimeVariant } from './generated/RuntimeVariant';
import type { RuntimeProgress } from './generated/RuntimeProgress';
import type { RuntimeInfo } from './generated/RuntimeInfo';
import type { RuntimeKind } from './generated/RuntimeKind';
import type { TtsModelInfo } from './generated/TtsModelInfo';
import type { TtsModelProgress } from './generated/TtsModelProgress';
import type { WhisperModelInfo } from './generated/WhisperModelInfo';
import type { WhisperModelProgress } from './generated/WhisperModelProgress';
import type { TtsVoiceInfo } from './generated/TtsVoiceInfo';
import type { TtsLocalSettings } from './generated/TtsLocalSettings';
import type { ClonedVoice } from './generated/ClonedVoice';
import type { DesignedVoice } from './generated/DesignedVoice';
import type { ImageModelInfo } from './generated/ImageModelInfo';
import type { ImagePromptRequest } from './generated/ImagePromptRequest';
import type { CharacterReference } from './generated/CharacterReference';
import type { ImageModelProgress } from './generated/ImageModelProgress';
import type { LoraInfo } from './generated/LoraInfo';
import type { QuickReplyRequest } from './generated/QuickReplyRequest';
import type { StarterModel } from './generated/StarterModel';
import type { ChatLora } from './generated/ChatLora';
import type { BenchmarkResult } from './generated/BenchmarkResult';
import type { DiskSpace } from './generated/DiskSpace';
import type { PromptLog } from './generated/PromptLog';
import type { PromptLogMessage } from './generated/PromptLogMessage';
import type { LoraSelection } from './generated/LoraSelection';
import type { OwnLoraMeta } from './generated/OwnLoraMeta';
import type { LocalImageStatus } from './generated/LocalImageStatus';
import type { VramPlan } from './generated/VramPlan';
import type { VramStrategy } from './generated/VramStrategy';
import type { OpenRouterModelInfo } from './generated/OpenRouterModelInfo';
import type { BackupGroupSelection } from './generated/BackupGroupSelection';
import type { CampaignClock } from './generated/CampaignClock';
import type { CampaignObjective } from './generated/CampaignObjective';
import type { CharacterDraft } from './generated/CharacterDraft';
import type { ChatSession } from './generated/ChatSession';
import type { ChatRelation } from './generated/ChatRelation';
import type { ChatStyle } from './generated/ChatStyle';
import type { ChubCharacterDetail } from './generated/ChubCharacterDetail';
import type { CombatCondition } from './generated/CombatCondition';
import type { ContextUsage } from './generated/ContextUsage';
import type { ArchivedArc } from './generated/ArchivedArc';
import type { CharacterOverlay } from './generated/CharacterOverlay';
import type { StageLoreCard } from './generated/StageLoreCard';
import type { StageStreamEvent } from './generated/StageStreamEvent';
import type { StageMedia } from './generated/StageMedia';
import type { GmSecret } from './generated/GmSecret';
import type { Attachment } from './generated/Attachment';
import type { TranslateRequest } from './generated/TranslateRequest';
import type { ReplyIdeasRequest } from './generated/ReplyIdeasRequest';
import type { MacroInput } from './generated/MacroInput';
import type { ReplyReplacement } from './generated/ReplyReplacement';
import type { GroupMember } from './generated/GroupMember';
import type { GroupRouteRequest } from './generated/GroupRouteRequest';
import type { PromptTemplate } from './generated/PromptTemplate';
import type { BuiltinPromptTemplate } from './generated/BuiltinPromptTemplate';
import type { AssembledPrompt } from './generated/AssembledPrompt';
import type { PromptAssembly } from './generated/PromptAssembly';
import type { PromptParts } from './generated/PromptParts';
import type { ChatSummaryRequest } from './generated/ChatSummaryRequest';
import type { ConsequenceEntry } from './generated/ConsequenceEntry';
import type { DcCheckResult } from './generated/DcCheckResult';
import type { DiaryEntry } from './generated/DiaryEntry';
import type { DoneEvent } from './generated/DoneEvent';
import type { EmotionState } from './generated/EmotionState';
import type { EpisodicMemory } from './generated/EpisodicMemory';
import type { PromptMemories } from './generated/PromptMemories';
import type { IntentionEntry } from './generated/IntentionEntry';
import type { IntentionDraft } from './generated/IntentionDraft';
import type { MemoryAtlas } from './generated/MemoryAtlas';
import type { AtlasNode } from './generated/AtlasNode';
import type { AtlasEdge } from './generated/AtlasEdge';
import type { CleanupGroup } from './generated/CleanupGroup';
import type { CleanupProposal } from './generated/CleanupProposal';
import type { MemoryCleanupRequest } from './generated/MemoryCleanupRequest';
import type { MemoryChange } from './generated/MemoryChange';
import type { GatewayCharacterEntry } from './generated/GatewayCharacterEntry';
import type { GatewayLorebookEntry } from './generated/GatewayLorebookEntry';
import type { GatewaySceneEntry } from './generated/GatewaySceneEntry';
import type { GatewayCollectionEntry } from './generated/GatewayCollectionEntry';
import type { InstalledHubItem } from './generated/InstalledHubItem';
import type { GeneratedImageInfo } from './generated/GeneratedImageInfo';
import type { GeneratedImageResult } from './generated/GeneratedImageResult';
import type { GpuInfo } from './generated/GpuInfo';
import type { HardwareInfo } from './generated/HardwareInfo';
import type { HealingLogEntry } from './generated/HealingLogEntry';
import type { KokoroConfig } from './generated/KokoroConfig';
import type { KokoroDownloadProgress } from './generated/KokoroDownloadProgress';
import type { KokoroInstallResult } from './generated/KokoroInstallResult';
import type { LayerRecommendation } from './generated/LayerRecommendation';
import type { Live2dCatalogItem } from './generated/Live2dCatalogItem';
import type { Live2dZipCandidate } from './generated/Live2dZipCandidate';
import type { Inochi2dCatalogItem } from './generated/Inochi2dCatalogItem';
import type { MusicPackInfo } from './generated/MusicPackInfo';
import type { StageMusicTrack } from './generated/StageMusicTrack';
import type { SceneMusicPlan } from './generated/SceneMusicPlan';
import type { PlannedMood } from './generated/PlannedMood';
import type { StoryMusic } from './generated/StoryMusic';
import type { MoodMusic } from './generated/MoodMusic';
import type { MusicAsset } from './generated/MusicAsset';
import type { MusicModelInfo } from './generated/MusicModelInfo';
import type { MusicModelProgress } from './generated/MusicModelProgress';
import type { MusicGenProgress } from './generated/MusicGenProgress';
import type { SongRequest } from './generated/SongRequest';
import type { SongEntry } from './generated/SongEntry';
import type { StudioFolder } from './generated/StudioFolder';
import type { StudioKind } from './generated/StudioKind';
import type { StudioImage } from './generated/StudioImage';
import type { ImageStudioRequest } from './generated/ImageStudioRequest';
import type { ImageStudioProgress } from './generated/ImageStudioProgress';
import type { ImageStudioModel } from './generated/ImageStudioModel';
import type { ScannedInochi2d } from './generated/ScannedInochi2d';
import type { Inochi2dMapping } from './generated/Inochi2dMapping';
import type { Inochi2dChannel } from './generated/Inochi2dChannel';
import type { LlmProviderType } from './generated/LlmProviderType';
import type { LogEntry } from './generated/LogEntry';
import type { MemoryBackupInfo } from './generated/MemoryBackupInfo';
import type { Neurohormones } from './generated/Neurohormones';
import type { RvcConfig } from './generated/RvcConfig';
import type { ScannedVoice } from './generated/ScannedVoice';
import type { ScannedVrm } from './generated/ScannedVrm';
import type { AvatarMotion } from './generated/AvatarMotion';
import type { ModelClip } from './generated/ModelClip';
import type { ModelFace } from './generated/ModelFace';
import type { ModelFaceInfo } from './generated/ModelFaceInfo';
import type { FaceMorph } from './generated/FaceMorph';
import type { ServerState } from './generated/ServerState';
import type { ServerStatus } from './generated/ServerStatus';
import type { StageRelationship } from './generated/StageRelationship';
import type { StoryArc } from './generated/StoryArc';
import type { SttConfig } from './generated/SttConfig';
import type { SttEngine } from './generated/SttEngine';
import type { ToolExecutionResult } from './generated/ToolExecutionResult';
import type { TtsEngine } from './generated/TtsEngine';
import type { TtsFilterMode } from './generated/TtsFilterMode';
import type { VoiceConfig } from './generated/VoiceConfig';
import type { VoiceEffects } from './generated/VoiceEffects';
import type { WebServerConfig } from './generated/WebServerConfig';
import type { WebServerStatus } from './generated/WebServerStatus';
import type { WorldState } from './generated/WorldState';
import type { Stats5e } from './generated/Stats5e';
import type { CombatEvent } from './generated/CombatEvent';
import type { GridPos } from './generated/GridPos';
import type { TurnBudget } from './generated/TurnBudget';
import type { BattleMap } from './generated/BattleMap';
import type { ExploreEvent } from './generated/ExploreEvent';
import type { CombatOptions } from './generated/CombatOptions';
import type { SpellOption } from './generated/SpellOption';
import type { SpellData } from './generated/SpellData';
import type { ItemData } from './generated/ItemData';
import type { Area } from './generated/Area';
import type { SceneRules } from './generated/SceneRules';
export type {
  Stats5e,
  GridPos,
  TurnBudget,
  BattleMap,
  ExploreEvent,
  CombatOptions,
  SpellOption,
  SpellData,
  ItemData,
  Area,
  CombatEvent,
  SceneRules,
  AppPaths,
  RuntimeKind,
  ImageModelInfo,
  ImageModelProgress,
  LoraInfo,
  LoraSelection,
  OwnLoraMeta,
  QuickReplyRequest,
  StarterModel,
  ChatLora,
  BenchmarkResult,
  DiskSpace,
  PromptLog,
  PromptLogMessage,
  ImagePromptRequest,
  CharacterReference,
  TtsModelInfo,
  TtsModelProgress,
  WhisperModelInfo,
  WhisperModelProgress,
  TtsVoiceInfo,
  TtsLocalSettings,
  ClonedVoice,
  DesignedVoice,
  LocalImageStatus,
  VramPlan,
  VramStrategy,
  RuntimeVariant,
  RuntimeProgress,
  RuntimeInfo,
  OpenRouterModelInfo,
  BackupGroupSelection,
  CampaignClock,
  CampaignObjective,
  CharacterDraft,
  ChatSession,
  ChatRelation,
  ChatStyle,
  ChatSummaryRequest,
  ChubCharacterDetail,
  CombatCondition,
  ConsequenceEntry,
  ContextUsage,
  ArchivedArc,
  CharacterOverlay,
  StageLoreCard,
  StageStreamEvent,
  StageMedia,
  GmSecret,
  Attachment,
  TranslateRequest,
  ReplyIdeasRequest,
  MacroInput,
  ReplyReplacement,
  GroupMember,
  GroupRouteRequest,
  PromptTemplate,
  BuiltinPromptTemplate,
  AssembledPrompt,
  PromptAssembly,
  PromptParts,
  DcCheckResult,
  DiaryEntry,
  DoneEvent,
  EmotionState,
  EpisodicMemory,
  PromptMemories,
  IntentionEntry,
  IntentionDraft,
  MemoryAtlas,
  JournalSettings,
  JournalRequest,
  JournalOutcome,
  AtlasNode,
  AtlasEdge,
  CleanupGroup,
  CleanupProposal,
  MemoryCleanupRequest,
  MemoryChange,
  GatewayCharacterEntry,
  GatewayLorebookEntry,
  GatewaySceneEntry,
  GatewayCollectionEntry,
  InstalledHubItem,
  GeneratedImageInfo,
  GeneratedImageResult,
  GpuInfo,
  HardwareInfo,
  HealingLogEntry,
  KokoroConfig,
  KokoroDownloadProgress,
  KokoroInstallResult,
  LayerRecommendation,
  Live2dCatalogItem,
  Live2dZipCandidate,
  Inochi2dCatalogItem,
  MusicPackInfo,
  StageMusicTrack,
  SceneMusicPlan,
  PlannedMood,
  StoryMusic,
  MoodMusic,
  MusicAsset,
  MusicModelInfo,
  MusicModelProgress,
  MusicGenProgress,
  SongRequest,
  SongEntry,
  StudioFolder,
  StudioKind,
  StudioImage,
  ImageStudioRequest,
  ImageStudioProgress,
  ImageStudioModel,
  ScannedInochi2d,
  Inochi2dMapping,
  Inochi2dChannel,
  LlmProviderType,
  LogEntry,
  MemoryBackupInfo,
  Neurohormones,
  RvcConfig,
  ScannedVoice,
  ScannedVrm,
  AvatarMotion,
  ModelClip,
  ModelFace,
  ModelFaceInfo,
  FaceMorph,
  ServerState,
  ServerStatus,
  StageRelationship,
  StoryArc,
  SttConfig,
  SttEngine,
  ToolExecutionResult,
  TtsEngine,
  TtsFilterMode,
  VoiceConfig,
  VoiceEffects,
  WebServerConfig,
  WebServerStatus,
  WorldState,
};

export interface LlamaServerConfig {
  binary_path?: string;
  model_path: string;
  port: number;
  context_size: number;
  gpu_layers: number;
  threads?: number;
  flash_attn: boolean;
  reasoning_mode?: boolean;
  thinking_budget?: number;
  batch_size?: number;
  ubatch_size?: number;
  cache_type_k?: string;
  cache_type_v?: string;
  mlock?: boolean;
  no_mmap?: boolean;
  cpu_moe?: boolean;
  mmproj_path?: string | null;
  /** LoRA adapter on top of the model (`--lora`). */
  lora_path?: string | null;
  /** Strength of the adapter, 0–2. */
  lora_scale?: number;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  thought?: string;
  attachments?: Attachment[];
}

export interface SamplingParams {
  temperature?: number;
  top_p?: number;
  top_k?: number;
  min_p?: number;
  max_tokens?: number;
  repeat_penalty?: number;
  presence_penalty?: number;
  frequency_penalty?: number;
  dynatemp_range?: number;
  dynatemp_exponent?: number;
  dry_multiplier?: number;
  dry_base?: number;
  dry_allowed_length?: number;
  dry_penalty_last_n?: number;
  xtc_threshold?: number;
  xtc_probability?: number;
  stop_strings?: string[];
}

export interface ChatRequest {
  endpoint_url: string;
  api_key?: string;
  model?: string;
  provider?: LlmProviderType;
  messages: ChatMessage[];
  sampling?: SamplingParams;
  reasoning_mode?: boolean;
}

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = Record<string, JsonValue>;

// Phase 3: Character Cards, Lorebooks & State Variables
export interface CharacterData {
  name: string;
  description: string;
  personality: string;
  scenario: string;
  first_mes: string;
  mes_example: string;
  alternate_greetings: string[];
  system_prompt?: string;
  post_history_instructions?: string;
  creator_notes?: string;
  character_version?: string;
  tags: string[];
  creator?: string;
  character_book?: JsonValue;
  extensions: {
    custom_title?: string;
    custom_avatar?: string;
    custom_live2d?: string;
    /** Inochi2D puppet: file name (or path) of the `.inp`/`.inx`. */
    custom_inochi2d?: string;
    custom_vrm?: string;
    custom_expressions?: Record<string, string>;
    custom_i18n?: {
      source_language?: string;
      translations?: Record<string, Partial<Record<'description' | 'personality' | 'scenario' | 'first_mes' | 'mes_example' | 'system_prompt' | 'post_history_instructions' | 'custom_title' | 'sow_title', string>> & { alternate_greetings?: string[] }>;
    };
    sow_title?: string;
    sow_avatar?: string;
    sow_live2d?: string;
    sow_vrm?: string;
    expressions?: Record<string, string>;
    sow_expressions?: Record<string, string>;
    sow_i18n?: {
      source_language?: string;
      translations?: Record<string, Partial<Record<'description' | 'personality' | 'scenario' | 'first_mes' | 'mes_example' | 'system_prompt' | 'post_history_instructions' | 'custom_title' | 'sow_title', string>> & { alternate_greetings?: string[] }>;
    };
    [key: string]: unknown;
  };
}

export interface CharacterCardV2 {
  spec: string;
  spec_version: string;
  data: CharacterData;
}

export interface CharacterProfile {
  id: string;
  card: CharacterCardV2;
  /** A new picture as data URL, or (cards from disk) the asset URL of `avatar_path`. */
  avatar_data_url?: string;
  /** The PNG holding the picture; see `utils/characterAvatar.ts`. */
  avatar_path?: string;
  source_path?: string;
  bound_lorebooks: string[];
}

export interface LorebookEntry {
    extensions?: Record<string, unknown>;
  uid?: number;
  name: string;
  key: string[];
  secondary_keys?: string[];
  exclude_key: string[];
  regex_keys?: string[];
  content: string;
  trigger_type: string; // 'keyword' | 'regex' | 'always_on' | 'tension'
  probability?: number;
  priority?: number;
  enabled?: boolean;
  injection_behavior?: string; // 'passive' | 'active'
  case_sensitive?: boolean;
  match_whole_words?: boolean;
  chain_requires?: string[];
  chain_activates?: string[];
  tension_threshold?: number;
}

export interface Lorebook {
    extensions?: Record<string, unknown>;
  id?: string;
  name: string;
  description: string;
  scan_depth?: number;
  is_global?: boolean;
  file_path?: string;
  entries: LorebookEntry[];
}

export interface EvaluatedLoreResult {
  passive_entries: LorebookEntry[];
  active_entries: LorebookEntry[];
  activated_entry_names: string[];
  triggered_tension_events: string[];
  new_tension: number;
}

export interface StateVariable {
  name: string;
  value: string;
  var_type: 'int' | 'str' | 'bool' | 'progress';
  max_value?: number;
}

// Phase 5 & 11: Cognitive Soul Memory
export interface PsychologyState {
  primary_emotion: string;
  intensity: number; // 1..5
  psychological_tension: string;
  emotional_decay_counter: number;
  active_agenda: string;
  immediate_focus: string;
  core_identity?: string[];
  cognitive_dissonance?: string;
  updated_at: number;
}

export interface RelationshipState {
  user_name: string;
  role_in_story?: string;
  known_attributes?: string;
  trust_level: string;
  dynamic_description?: string;
  unspoken_tension: string;
  preferences_habits: string[];
  shared_milestones: string[];
  updated_at: number;
}

export interface MemoryPipelineRequest {
  character_id: string;
  user_name: string;
  chat_id?: string;
  endpoint_url: string;
  api_key?: string;
  model?: string;
  provider?: LlmProviderType;
  recent_turn_count?: number;
  include_diary?: boolean;
  /** Dialogue to learn from instead of the chat (Stage). */
  transcript?: string;
  /** Group chat: names by speaker ID ('' = the chat's own character). */
  speaker_names?: Record<string, string>;
}
export type SoulMemoryPipelineRequest = MemoryPipelineRequest;

export interface MemoryPipelineResult {
  no_change: boolean;
  character_id: string;
  psychology: PsychologyState;
  relationship: RelationshipState;
  topics_processed: string[];
  diary_entry?: DiaryEntry | null;
  healing_entries: string[];
  /** Memories found contradicted: retired, or flagged for review when protected. */
  contradicted_memories?: number;
}
export type SoulMemoryPipelineResult = MemoryPipelineResult;

export interface CognitiveOverview {
  psychology: PsychologyState;
  relationship: RelationshipState;
  recent_memories: EpisodicMemory[];
  recent_diary: DiaryEntry[];
  healing_logs: HealingLogEntry[];
}

export interface PromptContext {
  char_name: string;
  user_name: string;
  character: CharacterData;
  active_lore: LorebookEntry[];
  active_directives?: LorebookEntry[];
  state_variables: StateVariable[];
  cognitive?: CognitiveOverview;
  /** Memories picked for this reply; the overview's memories without it. */
  memories?: PromptMemories;
  reply_language?: string;
  allow_reasoning?: boolean;
  author_note?: string;
  author_note_depth?: number;
  chat_summary?: string;
  template?: PromptTemplate;
  macro_seed?: string;
  idle_seconds?: number;
  reply_length?: string;
  avoid_phrases?: string[];
  group?: GroupMember[];
  /** Ask for an expression tag at the reply's end (`[emotion: …]`). */
  emotion_tags?: boolean;
  /** The avatar (3D/Live2D) shows the six moods: offer them without portrait pictures. */
  avatar_moods?: boolean;
}

// Phase 6: Soul Stage Tabletop RPG

export interface DiceRollResult {
  formula: string;
  dice_count: number;
  die_faces: number;
  modifier: number;
  individual_rolls: number[];
  sum: number;
  is_critical_success: boolean;
  is_critical_failure: boolean;
  dc_check?: DcCheckResult | null;
}

export interface Combatant {
  id: string;
  name: string;
  role: 'player' | 'companion' | 'enemy' | 'boss';
  hp: number;
  max_hp: number;
  stress: number;
  max_stress: number;
  initiative: number;
  conditions: CombatCondition[];
  skills: Record<string, number>;
  /** Rules values in 5e scenes. */
  stats5e?: Stats5e | null;
  /** Square on the battle map. */
  position?: GridPos | null;
}

export interface EncounterState {
  is_active: boolean;
  /** Optional flanking rule of the scene (missing = off). */
  flanking?: boolean;
  round: number;
  current_turn_index: number;
  combatants: Combatant[];
  combat_log: string[];
  /** Rules events of the current fight (5e scenes). */
  events?: CombatEvent[];
  /** What the current combatant has left this turn (5e). */
  turn?: TurnBudget;
  reactions_used?: string[];
  /** Ongoing spell effects (concentration, repeated saves). */
  effects?: import('./generated/ActiveEffect').ActiveEffect[];
  /** How hard the fight is for the party (5e, XP budget). */
  difficulty?: import('./generated/Difficulty').Difficulty;
}

// Phase 15: Soul Stage (KI-Game-Master Orchestrator)
export interface ScenePreview {
  id: string;
  title: string;
  description: string;
  party: string[];
  location: string;
  time_of_day: string;
  gm_tone: string;
  folder: string;
  is_preset: boolean;
  starting_bg: string;
  last_played?: string | null;
  has_progress?: boolean;
  turn_count?: number;
  rules_5e?: boolean;
  /** An act of a 5e adventure (goals, a series of acts). */
  adventure?: boolean;
  /** Gallery data of a bundled story (genre, length, difficulty, notes, first suggestions). */
  story?: import('./generated/StoryInfo').StoryInfo;
  /** Content for adults: hidden while adult content is off. */
  nsfw?: boolean;
  /** The lorebooks the scene reads (names in the source language, or ids). */
  lorebook?: string[];
}

export interface SceneDefinition {
    extensions?: Record<string, unknown>;
  id: string;
  title: string;
  description: string;
  world_context: string;
  starting_location: string;
  time_of_day: string;
  opening_narration: string;
  first_message: string;
  party: string[];
  gm_tone: string;
  narrator_style: string;
  persona: string;
  lorebook: string[];
  folder?: string;
  lock_bg?: boolean;
  disable_ambient?: boolean;
  /** No stories of what the companions did between the sessions. */
  disable_offscreen?: boolean;
  solo_mode: boolean;
  max_actor_depth: number;
  dice_rolls_enabled: boolean;
  starting_bg: string;
  starting_ambient: string;
  created_at: string;
  last_played?: string | null;
  /** 5e rules engine; absent = narrative scene. */
  rules?: SceneRules | null;
  /** Secrets the game master starts with (copied into the state when the story begins). */
  gm_secrets?: GmSecret[];
}

export interface InventoryItem {
  id: string;
  name: string;
  description: string;
  quantity: number;
  item_type: string;
  hp_restore?: number;
  stress_restore?: number;
  clears_condition?: string | null;
  /** SRD equipment id for 5e gear and loot. */
  srd_id?: string;
}

export interface TaggedChoice {
  text: string;
  badge?: string | null;
  action_type?: string;
}

export interface DiceEventData {
  type: 'dice_roll';
  formula: string;
  rolls: number[];
  modifier: number;
  total: number;
  target_dc?: number | null;
  passed?: boolean | null;
  is_crit_success: boolean;
  is_crit_fail: boolean;
}

export interface ClockUpdateData {
  type: 'clock_update';
  clock_id: string;
  clock_name: string;
  delta: number;
  current: number;
  max: number;
}

export interface RestEventData {
  type: 'rest';
  rest_type: string;
  recovered_hp: number;
  recovered_stress: number;
  campfire_note: string;
}

export interface DiscoveryEventData {
  type: 'discovery';
  text: string;
}

export interface ConsequenceEventData {
  type: 'consequence';
  text: string;
}

export interface ItemUseEventData {
  type: 'item_use';
  item_name: string;
  hp_recovered: number;
  stress_recovered: number;
  cleared_condition?: string | null;
}

export interface BondMilestoneEventData {
  type: 'bond_milestone';
  companion: string;
  affinity: number;
  milestone: number;
}

export interface CombatEventData {
  type: 'combat';
  action: 'started' | 'reinforcement' | 'ended' | string;
  text: string;
}

/** A companion tells what happened between the sessions (teller first). */
export interface OffscreenEventData {
  type: 'offscreen';
  companions: string[];
}

/** The party's standing with a faction changed (-3 hostile … +3 allied). */
export interface ReputationEventData {
  type: 'reputation';
  faction: string;
  standing: number;
  delta: number;
}

export type StageEventCard =
  | ReputationEventData
  | OffscreenEventData
  | DiceEventData
  | ClockUpdateData
  | RestEventData
  | DiscoveryEventData
  | ConsequenceEventData
  | ItemUseEventData
  | BondMilestoneEventData
  | CombatEventData;

export interface SceneTurnMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_role: 'gm' | 'player' | 'companion' | 'npc' | string;
  avatar_url?: string | null;
  content: string;
  turn_mode: 'say' | 'do' | 'think' | 'whisper' | 'direct' | string;
  whisper_target?: string | null;
  event_card?: StageEventCard | null;
  timestamp: number;
  /** Background on screen when the line was said (missing in older lines). */
  bg?: string;
  /** Scene pictures made from the story up to this line (Stage background names). */
  images?: string[];
}

export interface SceneState {
  definition: SceneDefinition;
  world: WorldState;
  clocks: CampaignClock[];
  combat: EncounterState;
  arcs: StoryArc[];
  inventory: InventoryItem[];
  objectives: CampaignObjective[];
  relationships: StageRelationship[];
  consequence_ledger: ConsequenceEntry[];
  chat_log: SceneTurnMessage[];
  pending_choices: TaggedChoice[];
  current_turn_actor: string;
  current_bg?: string | null;
  /** Ambient sound playing now (file name). */
  current_ambient?: string | null;
  /** Stage music mood the game master picked last (`MUSIC_MOODS`); a fight overrides it. */
  current_music_mood?: string | null;
  /** Summaries of resolved story arcs. */
  arc_archive?: ArchivedArc[];
  turns_since_audit?: number;
  overlays?: CharacterOverlay[];
  lore_cards?: StageLoreCard[];
  /** The game master's screen: secrets only the planner sees until it reveals them. */
  gm_secrets?: GmSecret[];
  /** The powers of the story and the party's standing with them (-3 … +3). */
  factions?: StageFaction[];
  /** What NPCs believe (true, rumor or false – the truth is for the planner only). */
  npc_beliefs?: NpcBelief[];
  memory_sync?: Record<string, number>;
  /** What each character was told in private (whispers). */
  private_knowledge?: Record<string, string[]>;
  npcs?: import('./generated/StageNpc').StageNpc[];
  history_summaries?: Record<string, import('./generated/StageHistorySummary').StageHistorySummary>;
  /** Battle map of the current or last fight (5e scenes); while exploring with fog of war. */
  map?: BattleMap | null;
  /** What happened while exploring the map (5e scenes). */
  exploration?: ExploreEvent[];
}

export type StageState = SceneState;

export interface StageTurnRequest {
  scene_id: string;
  user_input: string;
  turn_mode: 'say' | 'do' | 'think' | 'whisper' | 'direct' | string;
  whisper_target?: string | null;
  force_next_actor?: string | null;
}

// Phase 7 & 16: Soul Companion, Neurohormones, MCP & Desktop Agent

export interface ToolCallRequest {
  id: string;
  tool_name: string;
  arguments: JsonObject;
  requires_confirmation: boolean;
  status: 'pending' | 'approved' | 'rejected' | 'executed';
  created_at: number;
}

export interface CompanionSettings {
  auto_approve_safe_tools: boolean;
  countdown_seconds: number;
  enable_neurohormones: boolean;
}

export interface CompanionState {
  hormones: Neurohormones;
  emotion?: EmotionState;
  pending_tool_calls: ToolCallRequest[];
  tool_history: ToolExecutionResult[];
  settings: CompanionSettings;
  active_window_title?: string;
  is_afk?: boolean;
  overlay_active?: boolean;
}

export interface EnvironmentSnapshot {
  cpu_usage_percent: number;
  ram_used_mb: number;
  ram_total_mb: number;
  ram_percent: number;
  disk_free_gb: number;
  disk_total_gb: number;
  disk_percent: number;
  battery_percent?: number | null;
  battery_charging?: boolean | null;
  gpu_name?: string | null;
  gpu_temp_c?: number | null;
  gpu_util_percent?: number | null;
  gpu_vram_used_mb?: number | null;
  gpu_vram_total_mb?: number | null;
  uptime_seconds: number;
  active_processes_count: number;
}

export interface McpServerConfig {
  id: string;
  name: string;
  transport: 'stdio' | 'http' | 'sse';
  command?: string | null;
  args?: string[] | null;
  env?: Record<string, string> | null;
  url?: string | null;
  enabled: boolean;
}

export interface McpToolInfo {
  server_id: string;
  name: string;
  description: string;
  input_schema: JsonObject;
}

export interface CompanionPlugin {
  id: string;
  name: string;
  description: string;
  command: string;
  args: string[];
  requires_approval: boolean;
  parameters_schema: JsonObject;
}

// Phase 8: Paths, Settings, Scans & Personas

export interface ScannedModel {
  name: string;
  path: string;
  size_mb: number;
  runtime: 'standard' | 'prism' | 'sd-server' | string;
  recommended_context: number;
  compatibility_note: string;
}

export interface AppSettings {
  server_config: LlamaServerConfig;
  sampling: SamplingParams;
  selected_backend: 'local' | 'cloud';
  cloud_provider: LlmProviderType;
  cloud_endpoint: string;
  cloud_api_key: string;
  cloud_model: string;
  cloud_context_tokens: number;
  active_preset_id?: string | null;
  reply_language: string;
  lorebook_scan_depth: number;
  active_character_id: string | null;
  active_persona_id: string | null;
  active_vrm_path: string | null;
  active_live2d_path?: string | null;
  active_inochi2d_path?: string | null;
  global_lorebooks?: string[];
  scene_tension_enabled?: boolean;
  avatar_mode?: AvatarMode;
  app_language?: string;
  theme?: 'obsidian' | 'cyberpunk' | 'sakura' | 'midnight' | 'emerald' | string;
  color_mode?: 'system' | 'light' | 'dark';
  ui_style?: 'glow' | 'pop';
  onboarding_completed?: boolean;
  stage_last_scene?: string;
  /** Page the app opens with: start page or straight into the chat. */
  start_tab?: 'home' | 'chat';
  /** Technical options are visible. */
  expert_mode?: boolean;
  experience_level?: 'beginner' | 'normal' | 'pro' | '';
  /** Closing the window keeps the app running in the tray. */
  close_to_tray?: boolean;
  reroll_repeats?: boolean;
  nsfw_enabled?: boolean;
  adult_confirmed?: boolean;
  avoid_phrases?: string[];
  reply_replacements?: ReplyReplacement[];
  tray_hint_shown?: boolean;
  /** The chat model may use tools (date/time, calculator, web search). */
  chat_tools?: boolean;
  /** With a local model the companion looks at the screen without asking each time. */
  screen_without_asking_local?: boolean;
  prompt_template?: PromptTemplate;
  /** The chat character writes on their own (opt-in). */
  proactive?: ProactiveSettings;
  /** Evening reflection and monthly review (opt-in). */
  journal?: JournalSettings;
  /** Buttons above the chat input. */
  quick_replies?: QuickReply[];
  /** Server and sampler settings per local model, by file name. */
  model_profiles?: Record<string, ModelProfile>;
}

/** How the avatar is shown: 3D model, Live2D, Inochi2D puppet or picture. */
export type AvatarMode = '3d' | 'live2d' | 'inochi2d' | '2d';

/** Kinds of avatar models in the library: 3D (VRM, glTF, MMD), Live2D, Inochi2D. */
export type AvatarKind = 'vrm' | 'live2d' | 'inochi2d';

// Phase 14: Live2D & Emotion Classification
export interface ScannedLive2d {
  id: string;
  name: string;
  model_path: string;
  preview_image?: string | null;
  version: string;
  /** Imported or downloaded by the user: can be removed. */
  removable: boolean;
  /** Preview picture taken in the avatar manager. */
  thumbnail?: string | null;
}

export interface EmotionResult {
  emotion: string;
  vrm_expression: 'happy' | 'angry' | 'sad' | 'surprised' | 'relaxed' | 'neutral';
  live2d_expression: string;
  confidence: number;
  intensity: number;
  /** An extra portrait slot (blush, teasing, …); empty = one of the six moods. */
  portrait?: string;
}

export interface UserPersona {
  id: string;
  name: string;
  description: string;
  avatar_data_url?: string | null;
}

// Phase 9: Vollwertiger Chat, Swipes & HUD Presets

export interface SwipeVariant {
  content: string;
  thought?: string | null;
}

export interface StoredChatMessage {
  id: string;
  chat_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thought?: string | null;
  order_index: number;
  swipe_index: number;
  swipes: SwipeVariant[];
  created_at: number;
  attachments: Attachment[];
  /** Character of a reply in a group chat; empty or missing = the chat's own character. */
  speaker_id?: string;
  /** A private whisper in a group chat: the only character (by ID) who may read it. */
  whisper_to?: string | null;
}

export interface HudPreset {
  id: string;
  name: string;
  category: string;
  description: string;
  icon: string;
  color: string;
  defaultVariables: StateVariable[];
}

// Phase 10: LLM-Provider & llama.cpp-Tuning
export interface LlmPreset {
  id: string;
  name: string;
  description: string;
  is_builtin: boolean;
  sampling: SamplingParams;
}

export interface HfModelSummary {
  id: string;
  author: string;
  downloads: number;
  likes: number;
  pipeline_tag?: string | null;
  last_modified?: string | null;
}

export interface HfGgufFile {
  filename: string;
  size_bytes: number;
  sha256: string | null;
  size_formatted: string;
  download_url: string;
  quantization: string;
  runtime: 'standard' | 'prism' | 'legacy';
  recommended: boolean;
  compatibility_note: string;
  /** Files of a model split into parts, in order; then `filename` is the first part and
   * `size_bytes` the size of all parts. Empty or missing for a single file. */
  parts?: HfGgufPart[];
}

/** Server and sampler values the model catalog gives a family of local models (`model_catalog.rs`). */
export interface ModelDefaults {
  /** Applies to models whose file name contains one of these texts. */
  match: string[];
  server: Partial<LlamaServerConfig>;
  sampling: Partial<SamplingParams>;
}

/** What the app remembers for one local model (by file name in `AppSettings.model_profiles`). */
export interface ModelProfile {
  server_config: LlamaServerConfig;
  sampling: SamplingParams;
  active_preset_id: string | null;
}

/** One file of a split GGUF model. */
export interface HfGgufPart {
  filename: string;
  size_bytes: number;
  sha256: string | null;
  download_url: string;
}

export interface DownloadProgressEvent {
  filename: string;
  downloaded_bytes: number;
  total_bytes: number;
  percent: number;
  speed_mbps: number;
  eta_seconds?: number | null;
  finished: boolean;
  error?: string | null;
}

// Phase 13: Voice & TTS

// Soul Hub Types (Soul Gateway, Chub AI, World Lorebooks, Stage Scenarios)

export interface ChubSearchItem {
  id: number;
  name: string;
  full_path: string;
  description?: string | null;
  tagline?: string | null;
  avatar_url?: string | null;
  star_count: number;
  n_favorites: number;
  n_tokens: number;
  n_chats: number;
  topics: string[];
  nsfw_image: boolean;
}

export interface ChubSearchResult {
  items: ChubSearchItem[];
  total_count?: number | null;
  has_more: boolean;
}

export interface CharacterImportResult {
  profile: CharacterProfile;
  imported_lorebook?: string | null;
}

// --- Phase 17: Ecosystem, Backups, Image Generation & Web Client ---

export interface BackupManifest {
  schema_version: number;
  app_version: string;
  created_at: string;
  groups: BackupGroupSelection;
  files_count: number;
  description?: string | null;
}

export interface BackupEntryInfo {
  id: string;
  filename: string;
  file_path: string;
  size_bytes: number;
  created_at: string;
  is_safety_snapshot: boolean;
  manifest?: BackupManifest | null;
}

export interface ImageGenConfig {
  provider: string;
  api_url: string;
  api_key?: string | null;
  positive_prompt_prefix: string;
  negative_prompt: string;
  width: number;
  height: number;
  steps: number;
  cfg_scale: number;
  sampler_name: string;
  seed: number;
  /** Catalog id of the local image model (provider `local`). */
  local_model_id?: string | null;
  vram_strategy?: VramStrategy;
  /** LoRAs for the local image model; each applies only to its own model family. */
  local_loras?: LoraSelection[];
  /** Download optional files too (Qwen-Image's vision weights for selfies). */
  reference_extras?: boolean;
}

export interface CharacterWizardInput {
  name: string;
  concept: string;
  archetype: string;
  visual_style: string;
  personality_traits: string;
  world_background: string;
  relationship_to_user: string;
  greeting_scenario: string;
  target_language?: string | null;
}

// Phase 18: Logging & Updater

export interface UpdateInfo {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  release_notes?: string | null;
  release_url: string;
  published_at?: string | null;
}

export type { StageFaction, NpcBelief };
