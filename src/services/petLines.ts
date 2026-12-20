import type { VoiceConfig } from '../types';
import { api } from './api';
import type { PetLine } from './desktopPet';
import { streamingTts } from './streamingTts';

/** A touch answered later than this feels like an echo: its voice is dropped (and kept for next time). */
const TOUCH_WAIT_MS = 1500;
/** The timer's line waits this long for a reply being read or a conversation. */
const TIMER_WAIT_MS = 30_000;
const POLL_MS = 500;
/** Quiet this long after something was said: the remaining lines are prepared. */
const PREPARE_AFTER_MS = 3000;

interface Hooks {
  /** The character's voice; null while its lines stay silent (pet closed, switched off, no voice). */
  voice: () => VoiceConfig | null;
  /** Something else has the voice or the microphone now. */
  taken: () => boolean;
  /** Whether a touch may load the local speech model (not beside a running local chat model). */
  mayLoad: () => Promise<boolean>;
  /** All fixed lines in the current language. */
  lines: () => string[];
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Main window side of the pet's fixed lines (`PET_LINE_EVENT`): said in the character's voice
 * without ever cutting off a reply. Their audio comes from disk after the first time; once she
 * has spoken, the rest is prepared in the quiet afterwards (only where that costs nothing).
 */
export class PetLineSpeaker {
  private turn = 0;
  private fetching = false;
  private prepareTimer: ReturnType<typeof setTimeout> | undefined;
  private preparing = false;
  private prepared = '';
  /** Timer lines go one after the other: a second alarm never swallows the first one's words. */
  private timers: Promise<void> = Promise.resolve();

  constructor(private readonly hooks: Hooks) {}

  say(line: PetLine): Promise<void> {
    if (line.kind === 'touch') return this.speak(line);
    this.timers = this.timers.then(() => this.speak(line));
    return this.timers;
  }

  private async speak({ text, kind }: PetLine) {
    const voice = this.hooks.voice();
    if (!voice) return;
    const touch = kind === 'touch';
    if (touch && (this.fetching || this.hooks.taken())) return;
    const turn = ++this.turn;
    const askedAt = performance.now();
    this.fetching = true;
    try {
      if (touch && voice.engine === 'local' && !(await api.preparePetLine(text, voice)) && !(await this.hooks.mayLoad())) return;
      const audio = await api.petLineAudio(text, voice);
      if (touch && performance.now() - askedAt > TOUCH_WAIT_MS) return;
      if (!touch) await this.untilFree(askedAt + TIMER_WAIT_MS);
      if (turn !== this.turn || this.hooks.taken() || this.hooks.voice() !== voice) return;
      streamingTts.playLine(text, audio, voice);
    } catch (e) {
      // The bubble already says it.
      console.warn('Spruch des Pets nicht vorgelesen:', e);
    } finally {
      if (turn === this.turn) this.fetching = false;
      this.prepareSoon();
    }
  }

  private async untilFree(until: number) {
    while (this.hooks.taken() && performance.now() < until) await sleep(POLL_MS);
  }

  /** Call when the voice falls silent. */
  prepareSoon() {
    clearTimeout(this.prepareTimer);
    this.prepareTimer = setTimeout(() => void this.prepare(), PREPARE_AFTER_MS);
  }

  close() {
    clearTimeout(this.prepareTimer);
    this.turn += 1;
  }

  private async prepare() {
    const voice = this.hooks.voice();
    if (!voice || this.preparing) return;
    const lines = this.hooks.lines();
    const key = JSON.stringify([voice, lines]);
    if (key === this.prepared) return;
    this.preparing = true;
    try {
      for (const text of lines) {
        // Anything else goes first; the next silence goes on here.
        if (this.hooks.taken() || this.hooks.voice() !== voice) return;
        if (!(await api.preparePetLine(text, voice))) return;
      }
      this.prepared = key;
    } catch (e) {
      console.warn('Sprüche des Pets nicht vorbereitet:', e);
    } finally {
      this.preparing = false;
    }
  }
}
