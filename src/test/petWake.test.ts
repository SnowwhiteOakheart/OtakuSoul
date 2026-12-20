import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VoiceConfig } from '../types';
import type { VoiceCaptureOptions, VoiceCaptureResult } from '../services/voiceCapture';

const { transcribe, captures } = vi.hoisted(() => ({
  transcribe: vi.fn<() => Promise<string>>(),
  captures: [] as { options: VoiceCaptureOptions; open: boolean }[],
}));
vi.mock('../services/api', () => ({ api: { transcribeSpeech: transcribe, warmSpeechRecognition: async () => {} } }));
vi.mock('../services/streamingTts', () => ({
  streamingTts: { cancel: () => {}, waitForIdle: async () => {}, heard: () => '', isBusy: () => false },
}));
vi.mock('../services/voiceCapture', async (original) => ({
  ...(await original<typeof import('../services/voiceCapture')>()),
  VoiceCapture: class {
    private mine: (typeof captures)[number] | null = null;
    async start(options: VoiceCaptureOptions) {
      this.mine = { options, open: true };
      captures.push(this.mine);
    }
    async cancel() {
      if (this.mine) this.mine.open = false;
    }
    isActive() {
      return this.mine?.open ?? false;
    }
    isArmed() {
      return false;
    }
  },
}));

import { isLocalStt, PetWakeListener, type PetWakeHooks } from '../services/petWake';
import { PetConversation } from '../services/petConversation';

const RECORDING: VoiceCaptureResult = { audioBase64: 'x', durationMs: 900, peakLevel: 0.2 };
const voice = (stt: object = {}) =>
  ({ stt: { engine: 'native_whisper', endpoint: '', input_device_id: '', vad_threshold: 0.02, vad_silence_ms: 900, ...stt } }) as unknown as VoiceConfig;
const openCapture = () => captures.filter((c) => c.open).at(-1)!;
const settle = () => vi.advanceTimersByTimeAsync(0);
/** Someone says something into the microphone that is open now; `text` is what is recognised. */
const say = async (text: string) => {
  const capture = openCapture();
  transcribe.mockResolvedValueOnce(text);
  capture.options.bargeIn?.onBargeIn();
  capture.open = false;
  capture.options.onAutoStop?.(RECORDING);
  await settle();
};
const open = () => captures.filter((c) => c.open).length;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
  captures.length = 0;
  transcribe.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('isLocalStt', () => {
  it('takes Whisper and servers on this computer, nothing else', () => {
    expect(isLocalStt({ engine: 'native_whisper', endpoint: '' })).toBe(true);
    for (const endpoint of ['http://127.0.0.1:9000/v1', 'http://localhost/stt', 'http://[::1]:80/']) {
      expect(isLocalStt({ engine: 'openai', endpoint })).toBe(true);
    }
    for (const endpoint of ['https://api.openai.com/v1', 'http://192.168.1.5/', 'http://127.0.0.1.example.com/', 'http://localhost.example.com', '']) {
      expect(isLocalStt({ engine: 'openai', endpoint })).toBe(false);
    }
    expect(isLocalStt({ engine: 'disabled', endpoint: 'http://localhost' })).toBe(false);
  });
});

describe('PetWakeListener', () => {
  const make = (over: Partial<PetWakeHooks> = {}) => {
    const state = { wanted: true, busy: false, sounding: false };
    const hooks = {
      config: () => voice(),
      wanted: () => state.wanted,
      busy: () => state.busy,
      sounding: () => state.sounding,
      words: () => ['Ayu'],
      onCalled: vi.fn<(request: string) => void>(),
      onListening: vi.fn<(listening: boolean) => void>(),
      onError: vi.fn<(text: string) => void>(),
      ...over,
    };
    return { state, hooks, wake: new PetWakeListener(hooks) };
  };

  it('forgets what was not meant for her and listens on', async () => {
    const { wake, hooks } = make();
    wake.sync();
    await settle();
    expect(captures[0]!.options.background).toBe(true);
    await say('Wir sehen uns morgen bei Ayu.');
    expect(hooks.onCalled).not.toHaveBeenCalled();
    expect(open()).toBe(1);
    expect(wake.listening).toBe(true);
  });

  it('passes on what follows her name, with the microphone closed', async () => {
    const { wake, hooks } = make();
    wake.sync();
    await settle();
    await say('Hey Ayu, wie spät ist es?');
    expect(hooks.onCalled).toHaveBeenCalledWith('wie spät ist es?');
    expect(open()).toBe(0);
    expect(wake.listening).toBe(false);
  });

  it('closes the microphone when the pet goes or someone else records, and comes back', async () => {
    const { wake, state } = make();
    wake.sync();
    await settle();
    state.busy = true;
    wake.sync();
    expect(open()).toBe(0);
    state.busy = false;
    wake.sync();
    await settle();
    expect(open()).toBe(1);
    state.wanted = false;
    wake.sync();
    expect(open()).toBe(0);
  });

  it('switched off while the microphone opens: it does not stay open', async () => {
    const { wake, state } = make();
    wake.sync();
    state.wanted = false;
    wake.sync();
    await settle();
    expect(open()).toBe(0);
    expect(wake.listening).toBe(false);
  });

  it('drops a verdict that comes after it was switched off', async () => {
    const { wake, state, hooks } = make();
    wake.sync();
    await settle();
    let answer: (text: string) => void = () => {};
    transcribe.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    captures[0]!.open = false;
    captures[0]!.options.onAutoStop?.(RECORDING);
    state.wanted = false;
    wake.sync();
    answer('Ayu, hallo');
    await settle();
    expect(hooks.onCalled).not.toHaveBeenCalled();
    expect(open()).toBe(0);
  });

  it('does not recognise what it heard while the app itself was speaking', async () => {
    const { wake, state, hooks } = make();
    wake.sync();
    await settle();
    state.sounding = true;
    await say('Ayu, das bin ich selbst');
    expect(transcribe).not.toHaveBeenCalled();
    expect(hooks.onCalled).not.toHaveBeenCalled();
    expect(open()).toBe(1);
  });

  it('never opens the microphone with recognition elsewhere and says so once', async () => {
    const { wake, hooks } = make({ config: () => voice({ engine: 'openai', endpoint: 'https://api.openai.com/v1' }) });
    wake.sync();
    wake.sync();
    await settle();
    expect(captures).toHaveLength(0);
    expect(hooks.onError).toHaveBeenCalledTimes(1);
  });

  it('gives up after three failures in a row, not after one', async () => {
    const { wake, hooks } = make();
    wake.sync();
    await settle();
    for (let i = 0; i < 3; i += 1) {
      expect(hooks.onError).not.toHaveBeenCalled();
      transcribe.mockRejectedValueOnce(new Error('kaputt'));
      const capture = openCapture();
      capture.open = false;
      capture.options.onAutoStop?.(RECORDING);
      await settle();
    }
    expect(hooks.onError).toHaveBeenCalledWith('kaputt');
    expect(open()).toBe(0);
  });
});

describe('PetConversation begun by the wake word', () => {
  const make = () => {
    const send = vi.fn<(text: string) => Promise<void>>(async () => {});
    const states: string[] = [];
    const conversation = new PetConversation({
      config: () => voice({ barge_in: true }),
      send,
      abort: async () => {},
      isGenerating: () => false,
      interrupted: async () => {},
      onState: (state) => states.push(state),
    });
    return { conversation, send, states };
  };
  const silence = async () => {
    const capture = openCapture();
    await vi.advanceTimersByTimeAsync(capture.options.noSpeechMs!);
    capture.open = false;
    capture.options.onAutoStop?.(null);
    await settle();
  };

  it('says the request at once, listens for a follow-up and ends in silence', async () => {
    const { conversation, send, states } = make();
    await conversation.start('wie spät ist es?');
    expect(send.mock.calls[0]![0]).toBe('wie spät ist es?');
    // No listening along while she answers: any voice in the room would cut her off.
    expect(captures).toHaveLength(1);
    expect(captures[0]!.options.bargeIn).toBeUndefined();
    expect(captures[0]!.options.noSpeechMs).toBeGreaterThan(9_000);
    await silence();
    expect(conversation.running).toBe(false);
    expect(states.at(-1)).toBe('off');
  });

  it('noise nobody understands does not keep it open for ever', async () => {
    const { conversation, send } = make();
    await conversation.start('');
    await vi.advanceTimersByTimeAsync(6_000);
    await say('');
    expect(captures.at(-1)!.options.noSpeechMs).toBeLessThanOrEqual(4_000);
    await silence();
    expect(conversation.running).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('begun by hand it stays until it is ended by hand', async () => {
    const { conversation } = make();
    await conversation.start();
    expect(captures[0]!.options.noSpeechMs).toBeUndefined();
    captures[0]!.open = false;
    captures[0]!.options.onAutoStop?.(null);
    await settle();
    expect(conversation.running).toBe(true);
    await conversation.stop();
    expect(open()).toBe(0);
  });
});
