import { invoke } from '@tauri-apps/api/core';
import type { PetGuestChatRequest } from '../../types/generated/PetGuestChatRequest';
import type { PetRemarkRequest } from '../../types/generated/PetRemarkRequest';
import type { GameRemarkRequest } from '../../types/generated/GameRemarkRequest';
import type { PetAmbient, PetShortcut, PetShortcutKey, PetWeather } from '../desktopPet';
import type { HidingSpot } from '../../games/hide';
import type {
  CompanionPlugin,
  CompanionSettings,
  CompanionState,
  EnvironmentSnapshot,
  JsonObject,
  McpServerConfig,
  McpToolInfo,
  Neurohormones,
  ToolCallRequest,
  ToolExecutionResult,
} from '../../types';

export const companionApi = {
  getCompanionState: async (): Promise<CompanionState> => {
    return await invoke<CompanionState>('get_companion_state');
  },

  applyHormoneInteraction: async (
    interactionType: string
  ): Promise<Neurohormones> => {
    return await invoke<Neurohormones>('apply_hormone_interaction', {
      interactionType,
    });
  },

  requestToolCall: async (
    toolName: string,
    args: JsonObject
  ): Promise<ToolCallRequest> => {
    return await invoke<ToolCallRequest>('request_tool_call', {
      toolName,
      arguments: args,
    });
  },

  resolveToolCall: async (
    callId: string,
    approved: boolean,
    /** Looking at the screen with a local model: allowed until the app ends. */
    forSession = false
  ): Promise<ToolExecutionResult> => {
    return await invoke<ToolExecutionResult>('resolve_tool_call', {
      callId,
      approved,
      forSession,
    });
  },

  updateCompanionSettings: async (
    settings: CompanionSettings
  ): Promise<void> => {
    return await invoke<void>('update_companion_settings', { settings });
  },

  getCompanionEnvironmentSnapshot: async (): Promise<EnvironmentSnapshot> => {
    return await invoke<EnvironmentSnapshot>('get_companion_environment_snapshot');
  },

  detectDesktopWindow: async (): Promise<string> => {
    return await invoke<string>('detect_desktop_window');
  },

  listMcpServers: async (): Promise<McpServerConfig[]> => {
    return await invoke<McpServerConfig[]>('list_mcp_servers');
  },

  saveMcpServers: async (servers: McpServerConfig[]): Promise<void> => {
    return await invoke<void>('save_mcp_servers', { servers });
  },

  toggleMcpServer: async (serverId: string, enabled: boolean): Promise<McpServerConfig[]> => {
    return await invoke<McpServerConfig[]>('toggle_mcp_server', { serverId, enabled });
  },

  fetchMcpServerTools: async (serverId: string): Promise<McpToolInfo[]> => {
    return await invoke<McpToolInfo[]>('fetch_mcp_server_tools', { serverId });
  },

  callMcpTool: async (
    serverId: string,
    toolName: string,
    args: JsonObject
  ): Promise<string> => {
    return await invoke<string>('call_mcp_tool', { serverId, toolName, arguments: args });
  },

  listCompanionPlugins: async (): Promise<CompanionPlugin[]> => {
    return await invoke<CompanionPlugin[]>('list_companion_plugins');
  },

  saveCompanionPlugin: async (plugin: CompanionPlugin): Promise<void> => {
    return await invoke<void>('save_companion_plugin', { plugin });
  },

  executeCompanionPlugin: async (
    pluginId: string,
    args: JsonObject
  ): Promise<string> => {
    return await invoke<string>('execute_companion_plugin', { pluginId, arguments: args });
  },

  /** Opens or closes the guest pet (a second, decorative figure; needs the pet open); a new window starts at `placement`. */
  togglePetGuest: async (
    enable: boolean,
    placement?: { x?: number; y?: number; width: number; height: number },
  ): Promise<boolean> => {
    return await invoke<boolean>('toggle_pet_guest', { enable, placement: placement ?? null });
  },

  /** Puts the toy ball on the desktop (needs the pet open) or takes it away; `placement` as for the pet. */
  togglePetBall: async (
    enable: boolean,
    placement?: { x?: number; y?: number; width: number; height: number },
  ): Promise<boolean> => {
    return await invoke<boolean>('toggle_pet_ball', { enable, placement: placement ?? null });
  },

  /** Opens or hides the desktop pet; a new window starts at `placement` (physical position, logical size). */
  toggleDesktopPet: async (
    enable: boolean,
    placement?: { x?: number; y?: number; width: number; height: number },
  ): Promise<boolean> => {
    return await invoke<boolean>('toggle_desktop_pet', { enable, placement: placement ?? null });
  },

  /** Colours of the desktop beside the pet window (Windows); null when unknown. */
  samplePetAmbient: async (): Promise<PetAmbient | null> => {
    return await invoke<PetAmbient | null>('sample_pet_ambient');
  },

  /** One short line of the character about what just happened to the pet; nothing goes into the chat. */
  petRemark: async (request: PetRemarkRequest): Promise<string> => {
    return await invoke<string>('pet_remark', { request });
  },

  /** One short line of the character about a mini-game move; nothing goes into the chat. */
  gameRemark: async (request: GameRemarkRequest): Promise<string> => {
    return await invoke<string>('game_remark', { request });
  },

  /** The guest pet's answer to what the user said to it (one bubble; no chat is touched). */
  petGuestChat: async (request: PetGuestChatRequest): Promise<string> => {
    return await invoke<string>('pet_guest_chat', { request });
  },

  /** Tells the backend the programs the pet steps back for (file names); only a verdict comes back. */
  setPetIgnoredApps: async (apps: string[]): Promise<void> => {
    await invoke('set_pet_ignored_apps', { apps });
  },

  /** Changes whenever the user pressed a key or moved the mouse (Windows: system tick, Linux: a counter); null where unknown. */
  petInputStamp: async (): Promise<number | null> => {
    return await invoke<number | null>('pet_input_stamp');
  },

  /** Moves the window the pet stands on (platform id) `dx` physical px sideways; whether it moved. */
  nudgePetWindow: async (id: string, dx: number): Promise<boolean> => {
    return await invoke<boolean>('nudge_pet_window', { id, dx });
  },

  /** Hide and seek: the windows the pet could hide behind, top to bottom (empty outside Windows). */
  petHidingSpots: async (): Promise<HidingSpot[]> => {
    return await invoke<HidingSpot[]>('pet_hiding_spots');
  },

  /** Hide and seek: the pet goes right below the window `id`; whether it is behind it now. */
  petHideBehind: async (id: string): Promise<boolean> => {
    return await invoke<boolean>('pet_hide_behind', { id });
  },

  /** Hide and seek is over: the pet is on top of all windows again. */
  petStopHiding: async (): Promise<void> => {
    await invoke('pet_stop_hiding');
  },

  /** The weather at the place the user typed for the pet (only when its weather is switched on). */
  petWeather: async (city: string): Promise<PetWeather> => {
    return await invoke<PetWeather>('pet_weather', { city });
  },

  /** The program that was in front last (not the pet), lower-case file name; '' if unknown. */
  getPetLastApp: async (): Promise<string> => {
    return await invoke<string>('get_pet_last_app');
  },

  /** One of the pet's global shortcuts (chosen or default) and whether the system accepted it. */
  getPetShortcut: async (key: PetShortcutKey): Promise<PetShortcut> => {
    return await invoke('get_pet_shortcut', { key });
  },

  /** Chooses one of the pet's shortcuts ('' = default); rejects when another program holds it. */
  setPetShortcut: async (key: PetShortcutKey, shortcut: string): Promise<PetShortcut> => {
    return await invoke('set_pet_shortcut', { key, shortcut });
  },

  /** Over a fullscreen window or ignored program: whether the pet turns its stepping back around there. */
  summonPet: async (on: boolean): Promise<void> => {
    await invoke('summon_pet', { on });
  },

  /** What the pet can be shown besides the whole screen: the window used last, a marked part. */
  getPetLookTargets: async (): Promise<{ window: { id: number; title: string } | null; area: boolean }> => {
    return await invoke('get_pet_look_targets');
  },

  /** Lets the user mark a part of the pet's monitor (`pet:picked`); returns the monitor's middle. */
  openPetPicker: async (): Promise<[number, number]> => {
    return await invoke<[number, number]>('open_pet_picker');
  },

  finishPetPicker: async (area: { x: number; y: number; width: number; height: number } | null): Promise<void> => {
    await invoke('finish_pet_picker', { area });
  },

  /** One webcam photo the pet took on the user's click; it waits for the yes in the main window. */
  requestWebcamLook: async (photo: string): Promise<ToolCallRequest> => {
    return await invoke<ToolCallRequest>('request_webcam_look', { photo });
  },

  /** The webcam photo waiting for approval, to show it with the question. */
  peekWebcamPhoto: async (callId: string): Promise<string | null> => {
    return await invoke<string | null>('peek_webcam_photo', { callId });
  },

  /** The open windows of other programs, topmost first, to show one in a voice call. */
  listLookWindows: async (): Promise<{ id: number; title: string }[]> => {
    return await invoke('list_look_windows');
  },

  /** Forgets an approved picture that was not sent (taken back, call ended). */
  discardLook: async (callId: string): Promise<void> => {
    await invoke('discard_look', { callId });
  },

  /** Brings the main window up for the approval of a look; it steps aside again for the picture. */
  showMainForConsent: async (): Promise<void> => {
    await invoke('show_main_for_consent');
  },

  showMainWindow: async (): Promise<void> => {
    await invoke('show_main_window');
  },

  /** Notification whose click opens the chat (Windows); false: not shown, use the plugin. */
  notifyChat: async (title: string, body: string, charId: string, chatId: string): Promise<boolean> => {
    return await invoke<boolean>('notify_chat', { title, body, charId, chatId });
  },
};
