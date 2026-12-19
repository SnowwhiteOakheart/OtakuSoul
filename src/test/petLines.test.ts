import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../services/api', () => ({
  api: { petLineAudio: vi.fn(async (text: string) => `audio:${text}`), preparePetLine: vi.fn(async () => true) },
}));
vi.mock('../services/streamingTts', () => ({ streamingTts: { playLine: vi.fn() } }));
import { allFixedLines, timerLine, touchLine } from '../components/companion/pet/touchLines';
import { api } from '../services/api';
import { PetLineSpeaker } from '../services/petLines';
import { streamingTts } from '../services/streamingTts';
import type { VoiceConfig } from '../types';

const edge = { engine: 'edge', voice_id: 'a' } as VoiceConfig;
const spoken = () => vi.mocked(streamingTts.playLine).mock.calls.map((call) => call[0]);

describe('the pet’s fixed lines out loud', () => {
  let taken = false;
  let voice: VoiceConfig | null = edge;
  let mayLoad = true;
  let speaker: PetLineSpeaker;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    taken = false;
    voice = edge;
    mayLoad = true;
    speaker = new PetLineSpeaker({ voice: () => voice, taken: () => taken, mayLoad: async () => mayLoad, lines: () => ['a', 'b'] });
  });
  afterEach(() => {
    speaker.close();
    vi.useRealTimers();
  });

  it('answers a touch, but never over something else being said', async () => {
    await speaker.say({ text: 'Hey!', kind: 'touch' });
    expect(spoken()).toEqual(['Hey!']);
    taken = true;
    await speaker.say({ text: 'Huch!', kind: 'touch' });
    expect(spoken()).toEqual(['Hey!']);
    taken = false;
    // A reply starts while the audio is made.
    vi.mocked(api.petLineAudio).mockImplementationOnce(async () => {
      taken = true;
      return 'audio';
    });
    await speaker.say({ text: 'Hm.', kind: 'touch' });
    expect(spoken()).toEqual(['Hey!']);
  });

  it('drops a touch that took too long', async () => {
    vi.mocked(api.petLineAudio).mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve('audio'), 2000)));
    const late = speaker.say({ text: 'Hey!', kind: 'touch' });
    await vi.advanceTimersByTimeAsync(2000);
    await late;
    expect(spoken()).toEqual([]);
  });

  it('lets the timer wait for a reply being read, not forever', async () => {
    taken = true;
    const first = speaker.say({ text: 'Fertig!', kind: 'timer' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(spoken()).toEqual([]);
    taken = false;
    await vi.advanceTimersByTimeAsync(1000);
    await first;
    expect(spoken()).toEqual(['Fertig!']);
    taken = true;
    const second = speaker.say({ text: 'Nochmal!', kind: 'timer' });
    await vi.advanceTimersByTimeAsync(40_000);
    await second;
    expect(spoken()).toEqual(['Fertig!']);
  });

  it('does not load a speech model beside the chat model for a touch', async () => {
    voice = { engine: 'local' } as VoiceConfig;
    mayLoad = false;
    vi.mocked(api.preparePetLine).mockResolvedValueOnce(false);
    await speaker.say({ text: 'Hey!', kind: 'touch' });
    expect(api.petLineAudio).not.toHaveBeenCalled();
    await speaker.say({ text: 'Hey!', kind: 'touch' });
    expect(spoken()).toEqual(['Hey!']);
  });

  it('prepares the lines once in the quiet after speaking, and stops when that is not free', async () => {
    vi.mocked(api.preparePetLine).mockResolvedValueOnce(false);
    speaker.prepareSoon();
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.preparePetLine).toHaveBeenCalledTimes(1);
    speaker.prepareSoon();
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.preparePetLine).toHaveBeenCalledTimes(3);
    speaker.prepareSoon();
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.preparePetLine).toHaveBeenCalledTimes(3);
  });

  it('prepares exactly what it says', () => {
    const t = (key: string) => key;
    const all = allFixedLines(t).map((line) => line.spoken);
    expect(all).toContain(touchLine('melt', t, 0.99).spoken);
    expect(all).toContain(timerLine('work', t).spoken);
    expect(touchLine('annoyed', t, 0)).toEqual({ text: 'pet.pokeAnnoyed1', spoken: 'pet.pokeAnnoyed1 [emotion: angry]' });
  });
});
