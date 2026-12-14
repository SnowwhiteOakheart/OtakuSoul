import { invoke } from '@tauri-apps/api/core';
import type { PetGuestChatRequest } from '../../types/generated/PetGuestChatRequest';
import type { PetRemarkRequest } from '../../types/generated/PetRemarkRequest';
import type { PetAmbient, PetWeather } from '../desktopPet';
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

  /** Whether Godot is set up to draw the pet's figure. */
  petFigureAvailable: async (): Promise<boolean> => {
    return await invoke<boolean>('pet_figure_available');
  },

  /** Lets Godot draw this window's figure; the answer comes as `pet:figure`. */
  openPetFigure: async (figure: { path: string; nodes: number[]; rest: number[]; morphs: number[][] }): Promise<void> => {
    await invoke('open_pet_figure', { figure });
  },

  /** One picture of the figure (see `figureStream.ts`). */
  sendPetFigureFrame: async (bytes: Uint8Array): Promise<void> => {
    await invoke('pet_figure_frame', bytes);
  },

  /** What the Godot figure wears, which parts are hidden, whether it is away. */
  changePetFigure: async (message: Record<string, unknown>): Promise<void> => {
    await invoke('change_pet_figure', { message });
  },

  closePetFigure: async (): Promise<void> => {
    await invoke('close_pet_figure');
  },

  /** Moves the window the pet stands on (platform id) `dx` physical px sideways; whether it moved. */
  nudgePetWindow: async (id: string, dx: number): Promise<boolean> => {
    return await invoke<boolean>('nudge_pet_window', { id, dx });
  },

  /** The weather at the place the user typed for the pet (only when its weather is switched on). */
  petWeather: async (city: string): Promise<PetWeather> => {
    return await invoke<PetWeather>('pet_weather', { city });
  },

  /** The program that was in front last (not the pet), lower-case file name; '' if unknown. */
  getPetLastApp: async (): Promise<string> => {
    return await invoke<string>('get_pet_last_app');
  },

  /** The pet's global shortcut (chosen or default) and whether the system accepted it. */
  getPetShortcut: async (): Promise<{ shortcut: string; default: string; registered: boolean }> => {
    return await invoke('get_pet_shortcut');
  },

  /** Chooses the pet's shortcut ('' = default); rejects when another program holds it. */
  setPetShortcut: async (shortcut: string): Promise<{ shortcut: string; default: string; registered: boolean }> => {
    return await invoke('set_pet_shortcut', { shortcut });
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
