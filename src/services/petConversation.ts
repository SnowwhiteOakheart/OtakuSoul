import type { VoiceConfig } from '../types';
import { api } from './api';
import { streamingTts } from './streamingTts';
import { BARGE_IN_DEFAULTS, VoiceCapture, type VoiceCaptureResult } from './voiceCapture';
import { translate } from '../i18n';

/** Where a spoken conversation with the desktop pet is. */

/** Silence that ends a turn in a spoken conversation (ms), at most. */
const TALK_SILENCE_MS = 600;
export type PetTalkState = 'off' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface PetConversationHooks {
  /** The character's voice (speech recognition and voice). */
  config: () => VoiceConfig | null;
  /** Says the words to her (into the chat, spoken) and reads her reply aloud, unless `stale()` by then. */
  send: (text: string, stale: () => boolean) => Promise<void>;
  /** Stops her reply being written. */
  abort: () => Promise<void>;
  isGenerating: () => boolean;
  /** The user talked over her: her reply is cut after what was heard. */
  interrupted: (heard: string) => Promise<void>;
  onState: (state: PetTalkState, error?: string) => void;
}

/**
 * Talking with the desktop pet by microphone, hands free: it listens until the user pauses,
 * sends what was said as a spoken exchange, reads her reply and listens again. Talking over her
 * stops her voice (barge-in, where the voice settings allow it). Runs in the main window,
 * where the chat, the voice and the speech recognition are.
 */
export class PetConversation {
  private readonly capture = new VoiceCapture();
  private active = false;
  /** Counts turns: an interruption or stopping makes older steps give up. */
  private turn = 0;
  /** Abort and cutting of an interrupted reply; the next send waits for it. */
  private interruption: Promise<void> | null = null;
  private state: PetTalkState = 'off';

  constructor(private readonly hooks: PetConversationHooks) {}

  get running(): boolean {
    return this.active;
  }

  /** The state last told (for a pet window that opens again meanwhile). */
  get current(): PetTalkState {
    return this.state;
  }

  private tell(state: PetTalkState, error?: string) {
    this.state = state;
    this.hooks.onState(state, error);
  }

  async start() {
    if (this.active) return;
    const config = this.hooks.config();
    if (!config || config.stt.engine === 'disabled') {
      this.tell('error', translate('voice.needStt'));
      return;
    }
    this.active = true;
    // The recognition model loads while the user starts to speak, not after the first sentence.
    void api.warmSpeechRecognition(config.stt).catch(() => undefined);
    await this.listen(false);
  }

  async stop() {
    this.turn += 1;
    this.active = false;
    if (this.capture.isActive()) await this.capture.cancel();
    streamingTts.cancel();
    if (this.hooks.isGenerating()) await this.hooks.abort().catch(() => undefined);
    this.tell('off');
  }

  private fail(reason: unknown) {
    this.active = false;
    void this.capture.cancel().catch(() => undefined);
    this.tell('error', reason instanceof Error ? reason.message : String(reason));
  }

  /** Listens for the next turn; `along` = while she answers, only to notice being talked over. */
  private async listen(along: boolean) {
    const config = this.hooks.config();
    if (!config || !this.active) return;
    if (!along) this.tell('listening');
    try {
      await this.capture.start({
        inputDeviceId: config.stt.input_device_id,
        vadThreshold: config.stt.vad_threshold,
        // Face to face a short pause ends a turn (the saved value stays for the voice call).
        silenceMs: Math.min(config.stt.vad_silence_ms, TALK_SILENCE_MS),
        speechModel: config.stt.speech_model !== false,
        autoStopOnSilence: true,
        maxDurationMs: 60_000,
        bargeIn: along ? { ...BARGE_IN_DEFAULTS, onBargeIn: () => this.interrupt() } : undefined,
        onAutoStop: (result) => {
          if (result) void this.heard(result);
          else if (this.active) void this.listen(false);
        },
      });
    } catch (reason) {
      this.fail(reason);
    }
  }

  /** The user talks while she thinks or speaks: her voice stops, the reply is cut, the recording goes on. */
  private interrupt() {
    this.turn += 1;
    const heard = streamingTts.heard();
    streamingTts.cancel();
    this.tell('listening');
    const work = (async () => {
      if (this.hooks.isGenerating()) await this.hooks.abort().catch(() => undefined);
      if (heard) await this.hooks.interrupted(heard).catch(() => undefined);
    })();
    this.interruption = work;
    void work.finally(() => {
      if (this.interruption === work) this.interruption = null;
    });
  }

  private async heard(recording: VoiceCaptureResult) {
    const config = this.hooks.config();
    if (!config || !this.active) return;
    const turn = ++this.turn;
    const stale = () => turn !== this.turn || !this.active;
    this.tell('thinking');
    try {
      const heardAt = performance.now();
      const text = (await api.transcribeSpeech(recording.audioBase64, config.stt)).trim();
      console.info(`Pet-Gespräch: erkannt in ${Math.round(performance.now() - heardAt)} ms`);
      if (stale()) return;
      // Nothing understood (a cough, the room): listen on.
      if (!text) return void (await this.listen(false));
      // An interrupted reply is aborted and cut first, so the next turn follows the cut one.
      await this.interruption;
      if (stale()) return;
      if (config.stt.barge_in !== false) await this.listen(true);
      await this.hooks.send(text, stale);
      if (stale()) return;
      this.tell('speaking');
      await streamingTts.waitForIdle();
      if (stale()) return;
      if (this.capture.isArmed()) {
        // She finished without being interrupted: the same recording now waits for the user's turn.
        this.capture.disarm();
        this.tell('listening');
      } else if (!this.capture.isActive()) {
        await this.listen(false);
      }
    } catch (reason) {
      if (!stale()) this.fail(reason);
    }
  }
}
