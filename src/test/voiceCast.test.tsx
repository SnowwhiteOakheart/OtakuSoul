// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);

import { api } from '../services/api';
import { CAST_CLONER, VoiceCastSection } from '../components/voice/VoiceCastSection';
import { FeedbackHost } from '../components/ui/feedback';
import { resetApiMocks } from './mockApi';
import type { TtsModelInfo, VoiceCast, VoiceConfig } from '../types';

const cloner = {
  id: CAST_CLONER,
  name: 'Qwen3-TTS 1.7B (Stimmklon)',
  allowed: true,
  installed: true,
  missing_bytes: 0,
} as TtsModelInfo;
const config = { engine: 'local', voice_id: '', local_emotion: true, openai_instructions: 'A soft voice.' } as VoiceConfig;
const cast: VoiceCast = {
  key: 'abc',
  designer: 'qwen3-tts-1.7b-voicedesign',
  cloner: CAST_CLONER,
  language: 'de',
  description: 'A soft voice.',
  created_at: '2026-12-16T10:00:00Z',
  feelings: [
    { feeling: 'neutral', reference: 'cast-abc-neutral', ref_text: 'x', closeness: 0.95, ref_seconds: 4.3 },
    { feeling: 'joy', reference: 'cast-abc-joy', ref_text: 'y', closeness: 0.91, ref_seconds: 6.8 },
  ],
};

const renderSection = (models: TtsModelInfo[] = [cloner], onChange = vi.fn()) =>
  render(
    <>
      <VoiceCastSection
        config={config}
        modelId="qwen3-tts-1.7b-voicedesign"
        description="A soft voice."
        models={models}
        onChange={onChange}
        onModelsChanged={vi.fn()}
      />
      <FeedbackHost />
    </>,
  );

describe('rehearsing the feelings of a VoiceDesign voice', () => {
  beforeEach(() => {
    resetApiMocks();
    vi.mocked(api.getVoiceCast).mockResolvedValue(null);
    vi.mocked(api.onVoiceCastProgress).mockResolvedValue(() => {});
  });

  it('casts the voice of this description and shows the result', async () => {
    vi.mocked(api.castVoiceFeelings).mockResolvedValue(cast);
    renderSection();
    await waitFor(() => expect(api.getVoiceCast).toHaveBeenCalledWith('qwen3-tts-1.7b-voicedesign', '', 'A soft voice.'));
    expect(document.querySelector('[data-voice-cast-state="none"]')).not.toBeNull();
    await userEvent.click(document.querySelector('[data-voice-cast-run]') as HTMLElement);
    expect(api.castVoiceFeelings).toHaveBeenCalledWith('qwen3-tts-1.7b-voicedesign', '', 'A soft voice.');
    await waitFor(() => expect(document.querySelector('[data-voice-cast-state="ready"]')).not.toBeNull());
    expect(api.downloadTtsModel).not.toHaveBeenCalled();
  });

  it('turns feelings off with the checkbox', async () => {
    const onChange = vi.fn();
    vi.mocked(api.getVoiceCast).mockResolvedValue(cast);
    renderSection([cloner], onChange);
    await waitFor(() => expect(document.querySelector('[data-voice-cast-state="ready"]')).not.toBeNull());
    await userEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ local_emotion: false }));
  });

  it('asks before downloading the cloning model', async () => {
    renderSection([{ ...cloner, installed: false, missing_bytes: 2.4 * 1024 ** 3 }]);
    await userEvent.click(document.querySelector('[data-voice-cast-run]') as HTMLElement);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(api.castVoiceFeelings).not.toHaveBeenCalled();
  });
});
