import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../services/api', () => ({
  api: {
    synthesizeSpeech: vi.fn(async (text: string, voice: { voice_id?: string }) => `audio:${voice.voice_id ? `${voice.voice_id}:` : ''}${text}`),
    getCharacterVoiceConfig: vi.fn(async () => ({ engine: 'edge', voice_id: 'erzaehler' })),
  },
}));
vi.mock('../services/audioPlayer', () => ({
  audioPlayer: { enqueue: vi.fn(), stop: vi.fn(), waitForIdle: vi.fn(async () => {}), isBusy: vi.fn(() => false), now: vi.fn(() => 10) },
  gainFromVoiceVolume: () => 1,
}));
import { StreamingTtsManager } from '../services/streamingTts';
import { forgetNarratorVoice } from '../services/narratorVoice';
import { audioPlayer } from '../services/audioPlayer';
import { api } from '../services/api';
import type { VoiceConfig } from '../types';

const played = () => vi.mocked(audioPlayer.enqueue).mock.calls.map((call) => call[0]);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('sentence-wise speech while the reply streams', () => {
  beforeEach(() => vi.clearAllMocks());

  it('holds local speech back until the reply is complete', async () => {
    const tts = new StreamingTtsManager();
    const local = { engine: 'local' } as VoiceConfig;
    tts.push('Hallo du. ', local);
    tts.push('Wie geht es? Gut', local);
    await settle();
    expect(played()).toEqual([]);
    tts.flush('', local);
    await tts.waitForIdle();
    expect(played()).toEqual(['audio:Hallo du.', 'audio:Wie geht es?', 'audio:Gut']);
  });

  it('speaks a local voice with feelings only once the reply and its mood are known', async () => {
    const tts = new StreamingTtsManager();
    const local = { engine: 'local', local_emotion: true } as VoiceConfig;
    tts.push('Hallo du. ', local);
    tts.push('Schön! [emotion: happy]', local);
    await settle();
    expect(api.synthesizeSpeech).not.toHaveBeenCalled();
    tts.flush('', local);
    await tts.waitForIdle();
    const reply = 'Hallo du. Schön! [emotion: happy]';
    expect(vi.mocked(api.synthesizeSpeech).mock.calls).toEqual([
      ['Hallo du.', local, reply],
      ['Schön!', local, reply],
      ['[emotion: happy]', local, reply],
    ]);
  });

  it('synthesizes a local voice without feelings while the reply streams', async () => {
    const tts = new StreamingTtsManager();
    tts.push('Hallo du. Noch', { engine: 'local', local_emotion: false } as VoiceConfig);
    await settle();
    expect(api.synthesizeSpeech).toHaveBeenCalledTimes(1);
    expect(played()).toEqual([]);
  });

  it('is busy while local speech is held back or still made', async () => {
    const tts = new StreamingTtsManager();
    const local = { engine: 'local', local_emotion: false } as VoiceConfig;
    expect(tts.isBusy()).toBe(false);
    tts.push('Hallo du. Noch', local);
    expect(tts.isBusy()).toBe(true);
    await settle();
    expect(tts.isBusy()).toBe(true);
    tts.flush('', local);
    await tts.waitForIdle();
    expect(tts.isBusy()).toBe(false);
    tts.push('Und noch. Was', local);
    tts.cancel();
    await settle();
    expect(tts.isBusy()).toBe(false);
  });

  it('plays other engines sentence by sentence right away', async () => {
    const tts = new StreamingTtsManager();
    tts.push('Hallo du. Noch', { engine: 'edge' } as VoiceConfig);
    await settle();
    expect(played()).toEqual(['audio:Hallo du.']);
  });

  it('speaks each reply of a group round with its own voice', async () => {
    const tts = new StreamingTtsManager();
    const ayu = { engine: 'local', voice_id: 'ayu' } as VoiceConfig;
    const sora = { engine: 'edge', voice_id: 'sora' } as VoiceConfig;
    tts.push('Hallo du. ', ayu);
    tts.flush('', ayu);
    tts.push('Und ich? ', sora);
    tts.flush('', sora);
    // A reply without streamed tokens still uses its own voice and text.
    tts.flush('Ich auch.', ayu);
    await tts.waitForIdle();
    expect(played()).toEqual(['audio:ayu:Hallo du.', 'audio:sora:Und ich?', 'audio:ayu:Ich auch.']);
  });

  it('drops held audio when the reply is cancelled', async () => {
    const tts = new StreamingTtsManager();
    tts.push('Hallo du. ', { engine: 'local' } as VoiceConfig);
    await settle();
    tts.cancel();
    tts.flush();
    expect(played()).toEqual([]);
  });

  it('announces each sentence when its audio starts, with its length', async () => {
    vi.useFakeTimers();
    try {
      // The player schedules each clip: the first at 10.5 s (now 10 s), lasting 2 s.
      vi.mocked(audioPlayer.enqueue).mockImplementation((_url, _gain, _device, _effects, onScheduled) => {
        onScheduled?.(10.5, 12.5);
      });
      const tts = new StreamingTtsManager();
      const heard: [string, number][] = [];
      tts.onSentence((text, ms) => heard.push([text, ms]));
      tts.push('Hallo du. ', { engine: 'edge' } as VoiceConfig);
      await vi.advanceTimersByTimeAsync(0);
      expect(heard).toEqual([]);
      await vi.advanceTimersByTimeAsync(500);
      expect(heard).toEqual([['Hallo du.', 2000]]);
    } finally {
      vi.mocked(audioPlayer.enqueue).mockReset();
      vi.useRealTimers();
    }
  });

  it('leaves actions to the narrator when the character wants that', async () => {
    forgetNarratorVoice();
    const tts = new StreamingTtsManager();
    const shiori = { engine: 'edge', voice_id: 'shiori', narrator_for_actions: true } as VoiceConfig;
    tts.push('*Sie schiebt die Brille hoch.* „Einen?', shiori);
    tts.push(' Ich habe drei Listen.“ *lacht*', shiori);
    tts.flush('', shiori);
    await tts.waitForIdle();
    expect(played()).toEqual([
      'audio:erzaehler:Sie schiebt die Brille hoch.',
      'audio:shiori:„Einen?',
      'audio:shiori:Ich habe drei Listen.“',
      'audio:erzaehler:lacht',
    ]);
  });
});
