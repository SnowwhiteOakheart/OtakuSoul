import { describe, expect, it } from 'vitest';
import { asDefaultVoice, withCardVoice } from '../services/characterVoice';
import { DEFAULT_VOICE_DESCRIPTION } from '../utils/setupBundle';
import type { CharacterProfile, VoiceConfig } from '../types';

const card = (description?: string) =>
  ({ id: 'c', card: { data: { extensions: description ? { otakusoul_voice: { description } } : {} } } }) as unknown as CharacterProfile;
const shiori = {
  engine: 'local',
  local_model_id: 'omnivoice',
  voice_id: '',
  openai_instructions: 'A soft-spoken 18-year-old girl.',
  local_style: 'quiet',
  stt: { engine: 'native_whisper' },
} as unknown as VoiceConfig;

describe('default voice', () => {
  it('drops what belongs to the one character and keeps the rest', () => {
    const fallback = asDefaultVoice({ ...shiori, inherited: true });
    expect(fallback).toMatchObject({ engine: 'local', local_model_id: 'omnivoice', local_style: '', openai_instructions: DEFAULT_VOICE_DESCRIPTION });
    expect((fallback.stt as { engine: string }).engine).toBe('native_whisper');
    expect('inherited' in fallback).toBe(false);
  });

  it("lets a card's own description win over the default's, but not over a character's own", () => {
    const inherited = { ...asDefaultVoice(shiori), inherited: true };
    expect(withCardVoice(inherited, card('A deep calm voice.')).openai_instructions).toBe('A deep calm voice.');
    expect(withCardVoice(inherited, card()).openai_instructions).toBe(DEFAULT_VOICE_DESCRIPTION);
    expect(withCardVoice(shiori, card('A deep calm voice.')).openai_instructions).toBe('A soft-spoken 18-year-old girl.');
  });
});
