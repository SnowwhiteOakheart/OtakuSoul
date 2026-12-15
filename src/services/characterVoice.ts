import { api } from './api';
import type { CharacterProfile, VoiceConfig } from '../types';
import { DEFAULT_VOICE_DESCRIPTION } from '../utils/setupBundle';

/** Card extension with the character's voice: `{ "description": "A calm, warm young voice …" }`. */
export const CARD_VOICE_KEY = 'otakusoul_voice';

/** The default voice: characters without a saved voice of their own speak with it (backend `DEFAULT_VOICE_ID`). */
export const DEFAULT_VOICE_ID = 'default_voice';

/**
 * A character's voice as the default for all: without what belongs to that one character (its
 * voice description and speaking style). A neutral description stays for cards without one
 * (VoiceDesign needs a description); a card's own description wins when loaded (`inherited`).
 */
export function asDefaultVoice(config: VoiceConfig): VoiceConfig {
  const { inherited: _inherited, ...rest } = config;
  return { ...rest, openai_instructions: DEFAULT_VOICE_DESCRIPTION, local_style: '' };
}

/** The voice description the character card brings along (English, for VoiceDesign / OpenAI TTS). */
export function cardVoiceDescription(character?: CharacterProfile | null): string {
  const extensions = character?.card.data.extensions as Record<string, unknown> | undefined;
  const voice = extensions?.[CARD_VOICE_KEY] as { description?: unknown } | undefined;
  return typeof voice?.description === 'string' ? voice.description.trim() : '';
}

/** A voice setting without its own description takes the one from the character card. */
export function withCardVoice(config: VoiceConfig, character?: CharacterProfile | null): VoiceConfig {
  // The default voice's neutral description gives way to the card's own.
  if (config.openai_instructions?.trim() && !config.inherited) return config;
  const description = cardVoiceDescription(character);
  return description ? { ...config, openai_instructions: description } : config;
}

/** The character's saved voice settings, completed by the card's voice description. */
export async function loadCharacterVoiceConfig(charId: string, characters: (CharacterProfile | null | undefined)[]): Promise<VoiceConfig> {
  const config = await api.getCharacterVoiceConfig(charId);
  return withCardVoice(config, characters.find((c) => c?.id === charId));
}
