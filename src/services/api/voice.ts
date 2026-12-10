import { invoke } from '@tauri-apps/api/core';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import type {
  ClonedVoice,
  KokoroDownloadProgress,
  KokoroInstallResult,
  ScannedVoice,
  SttConfig,
  TtsLocalSettings,
  TtsModelInfo,
  TtsModelProgress,
  VoiceConfig,
  WhisperModelInfo,
  WhisperModelProgress,
} from '../../types';

export const voiceApi = {
  listAvailableVoices: async (
    engine: string,
    elevenlabsApiKey = '',
    kokoroVoicesPath = '',
  ): Promise<ScannedVoice[]> => {
    return await invoke<ScannedVoice[]>('list_available_voices', {
      engine,
      elevenlabsApiKey,
      kokoroVoicesPath,
    });
  },

  getKokoroInstallation: async (): Promise<KokoroInstallResult | null> => {
    return await invoke<KokoroInstallResult | null>('get_kokoro_installation');
  },

  installKokoroModel: async (): Promise<KokoroInstallResult> => {
    return await invoke<KokoroInstallResult>('install_kokoro_model');
  },

  onKokoroDownloadProgress: async (
    callback: (data: KokoroDownloadProgress) => void,
  ): Promise<UnlistenFn> => {
    return await listen<KokoroDownloadProgress>('kokoro-download-progress', (event) => {
      callback(event.payload);
    });
  },

  synthesizeSpeech: async (text: string, config: VoiceConfig): Promise<string> => {
    return await invoke<string>('synthesize_speech', { text, config });
  },

  listTtsModels: async (): Promise<TtsModelInfo[]> => {
    return await invoke<TtsModelInfo[]>('list_tts_models');
  },

  /** The OmniVoice terms a free voice description becomes (empty: none recognised). */
  omnivoiceVoiceTerms: async (description: string): Promise<string> => {
    return await invoke<string>('omnivoice_voice_terms', { description });
  },

  downloadTtsModel: async (modelId: string): Promise<void> => {
    await invoke('download_tts_model', { modelId });
  },

  cancelTtsModelDownload: async (): Promise<void> => {
    await invoke('cancel_tts_model_download');
  },

  /** whisper.cpp models the app can download, with the path of those already there. */
  listWhisperModels: async (): Promise<WhisperModelInfo[]> => {
    return await invoke<WhisperModelInfo[]>('list_whisper_models');
  },

  /** Downloads a whisper.cpp model (progress: `onWhisperModelProgress`); returns its path. */
  downloadWhisperModel: async (modelId: string): Promise<string> => {
    return await invoke<string>('download_whisper_model', { modelId });
  },

  cancelWhisperDownload: async (): Promise<void> => {
    await invoke('cancel_whisper_download');
  },

  onWhisperModelProgress: async (callback: (data: WhisperModelProgress) => void): Promise<UnlistenFn> => {
    return await listen<WhisperModelProgress>('whisper-model-progress', (event) => callback(event.payload));
  },

  deleteTtsModel: async (modelId: string): Promise<void> => {
    await invoke('delete_tts_model', { modelId });
  },

  getTtsLocalSettings: async (): Promise<TtsLocalSettings> => {
    return await invoke<TtsLocalSettings>('get_tts_local_settings');
  },

  saveTtsLocalSettings: async (settings: TtsLocalSettings): Promise<void> => {
    await invoke('save_tts_local_settings', { settings });
  },

  listClonedVoices: async (): Promise<ClonedVoice[]> => {
    return await invoke<ClonedVoice[]>('list_cloned_voices');
  },

  createClonedVoice: async (voice: {
    name: string;
    samplesBase64: string;
    sampleRate: number;
    refText: string;
    language: string;
    consent: boolean;
  }): Promise<ClonedVoice> => {
    return await invoke<ClonedVoice>('create_cloned_voice', voice);
  },

  deleteClonedVoice: async (voiceId: string): Promise<void> => {
    await invoke('delete_cloned_voice', { voiceId });
  },

  onTtsModelProgress: async (callback: (data: TtsModelProgress) => void): Promise<UnlistenFn> => {
    return await listen<TtsModelProgress>('tts-model-progress', (event) => callback(event.payload));
  },

  /** Loads the speech recognition model ahead of the first utterance (GPU when possible). */
  warmSpeechRecognition: async (config: SttConfig): Promise<void> => {
    await invoke('warm_speech_recognition', { config });
  },

  transcribeSpeech: async (audioBase64: string, config: SttConfig): Promise<string> => {
    return await invoke<string>('transcribe_speech', { audioBase64, config });
  },

  getCharacterVoiceConfig: async (charId: string): Promise<VoiceConfig> => {
    return await invoke<VoiceConfig>('get_character_voice_config', { charId });
  },

  saveCharacterVoiceConfig: async (charId: string, config: VoiceConfig): Promise<void> => {
    return await invoke<void>('save_character_voice_config', { charId, config });
  },

  /** Speech detection (Silero VAD) for one recording; loads the small model on first use. */
  vadOpen: async (stream: string): Promise<void> => {
    return await invoke<void>('vad_open', { stream });
  },

  /** Speech probability (0–1) of new 16 kHz samples; `null` while a block is incomplete. */
  vadProcess: async (stream: string, samples: number[]): Promise<number | null> => {
    return await invoke<number | null>('vad_process', { stream, samples });
  },

  vadClose: async (stream: string): Promise<void> => {
    return await invoke<void>('vad_close', { stream });
  },
};
