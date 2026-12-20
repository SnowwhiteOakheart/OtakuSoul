import type { SttConfig, VoiceConfig } from '../types';
import { translate } from '../i18n';
import { afterWakeWord } from '../utils/wakeWord';
import { api } from './api';
import { VoiceCapture, type VoiceCaptureResult } from './voiceCapture';

/** Standing by: an ordinary voice is enough, for a fifth of a second; the moment before is kept. */
const WAKE_TRIGGER = { thresholdFactor: 1, minSpeechMs: 200, preRollMs: 700 } as const;
/** Silence that ends what was said (ms), at most. */
const WAKE_SILENCE_MS = 600;
/** Longer speech is hardly a call: it is cut there and looked at. */
const WAKE_MAX_MS = 30_000;
/** Failures in a row until it gives up and says why. */
const MAX_FAILS = 3;

/** Whether what the microphone hears stays on this computer (Whisper here or a server on it). */
export function isLocalStt(stt: Pick<SttConfig, 'engine' | 'endpoint'>): boolean {
  if (stt.engine === 'native_whisper') return true;
  if (stt.engine !== 'openai') return false;
  try {
    const host = new URL(stt.endpoint).hostname;
    return host === 'localhost' || host === '[::1]' || /^127(\.\d{1,3}){3}$/.test(host);
  } catch {
    return false;
  }
}

export interface PetWakeHooks {
  /** The character's voice (speech recognition), `null` until it is loaded. */
  config: () => VoiceConfig | null;
  /** Switched on, and the pet is there to show that the microphone is open. */
  wanted: () => boolean;
  /** Someone else has the microphone or the figure is busy (conversation, call, dictation, writing). */
  busy: () => boolean;
  /** The app itself is making sound: what is heard meanwhile may be her own voice. */
  sounding: () => boolean;
  /** The wake words (her name or the user's phrase). */
  words: () => string[];
  /** She was called; `request` is what followed the name (`''` = only the name). */
  onCalled: (request: string) => void;
  /** Whether the microphone is open for the wake word. */
  onListening: (listening: boolean) => void;
  onError: (text: string) => void;
}

/**
 * Waits for the desktop pet's wake word. The microphone is open, but only the last moment is
 * kept until someone speaks; that utterance is recognised on this computer, and unless it begins
 * with the wake word it is forgotten: not sent, not shown, not logged.
 */
export class PetWakeListener {
  private capture: VoiceCapture | null = null;
  /** The running watch; 0 = none. Older steps see another number and give up. */
  private run = 0;
  private count = 0;
  private fails = 0;
  private gaveUp = false;
  private open = false;

  constructor(private readonly hooks: PetWakeHooks) {}

  /** The microphone is open for the wake word right now (or the last utterance is looked at). */
  get listening(): boolean {
    return this.open;
  }

  /** Something changed (switch, pet, conversation, other recordings): starts or stops accordingly. */
  sync() {
    const wanted = this.hooks.wanted();
    if (!wanted) this.gaveUp = false;
    const go = wanted && !this.gaveUp && !this.hooks.busy();
    if (!go) return this.halt();
    if (this.run) return;
    const config = this.hooks.config();
    // Not loaded yet: the next change starts it.
    if (!config) return;
    if (!isLocalStt(config.stt)) {
      this.gaveUp = true;
      this.hooks.onError(translate(config.stt.engine === 'disabled' ? 'voice.needStt' : 'pet.wakeLocalOnly'));
      return;
    }
    this.run = ++this.count;
    void this.listen(this.run);
  }

  /** Other speech recognition, microphone or devices: begins anew with them. */
  restart() {
    this.gaveUp = false;
    this.fails = 0;
    this.halt();
    this.sync();
  }

  private halt() {
    this.run = 0;
    const capture = this.capture;
    this.capture = null;
    if (capture) void capture.cancel().catch(() => undefined);
    this.tell(false);
  }

  private tell(listening: boolean) {
    if (this.open === listening) return;
    this.open = listening;
    this.hooks.onListening(listening);
  }

  private async listen(run: number) {
    const stt = this.hooks.config()?.stt;
    if (!stt) return this.halt();
    const capture = new VoiceCapture();
    let ownSound = false;
    try {
      await capture.start({
        background: true,
        inputDeviceId: stt.input_device_id,
        vadThreshold: stt.vad_threshold,
        silenceMs: Math.min(stt.vad_silence_ms, WAKE_SILENCE_MS),
        speechModel: stt.speech_model !== false,
        autoStopOnSilence: true,
        maxDurationMs: WAKE_MAX_MS,
        bargeIn: { ...WAKE_TRIGGER, onBargeIn: () => (ownSound = this.hooks.sounding()) },
        onAutoStop: (result) => {
          if (run !== this.run) return;
          this.capture = null;
          void this.heard(run, ownSound || this.hooks.sounding() ? null : result);
        },
        onLost: () => {
          if (run === this.run) this.fail(translate('pet.micLost'));
        },
      });
    } catch (reason) {
      if (run === this.run) this.fail(reason instanceof Error ? reason.message : String(reason));
      return;
    }
    // Switched off while the microphone was opening.
    if (run !== this.run) return void capture.cancel().catch(() => undefined);
    this.capture = capture;
    this.tell(true);
  }

  private async heard(run: number, recording: VoiceCaptureResult | null) {
    const config = this.hooks.config();
    if (recording && config) {
      let text = '';
      try {
        text = await api.transcribeSpeech(recording.audioBase64, config.stt);
        this.fails = 0;
      } catch (reason) {
        if (run !== this.run) return;
        this.fails += 1;
        if (this.fails >= MAX_FAILS) return this.fail(reason instanceof Error ? reason.message : String(reason));
      }
      if (run !== this.run) return;
      const request = afterWakeWord(text, this.hooks.words());
      if (request !== null) {
        this.halt();
        this.hooks.onCalled(request);
        return;
      }
    }
    await this.listen(run);
  }

  private fail(text: string) {
    this.gaveUp = true;
    this.halt();
    this.hooks.onError(text);
  }
}
