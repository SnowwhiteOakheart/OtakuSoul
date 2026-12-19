import { VoiceConfig } from '../types';
import { api } from './api';
import { audioPlayer, gainFromVoiceVolume } from './audioPlayer';
import { voiceParts } from './narratorVoice';
import { heardText, type SpokenSentence } from '../utils/bargeIn';

/** One reply being spoken: its text so far and what waits for it to be complete. */
type Reply = {
  done: boolean;
  held: (() => void)[];
  text: string;
  /** Resolves once the reply is complete (its whole text and mood known). */
  complete: Promise<void>;
  finish: () => void;
};

function newReply(): Reply {
  let finish = () => {};
  const complete = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { done: false, held: [], text: '', complete, finish };
}

/**
 * A local voice that takes on feelings speaks each sentence with the mood of the whole reply
 * (its `[emotion: …]` tag comes last), so its synthesis waits for the reply to be complete. Its
 * audio is held back until then anyway.
 */
function waitsForMood(config: VoiceConfig) {
  return config.engine === 'local' && config.local_emotion !== false;
}

const SENTENCE_END = /[.!?…]+[”"')\]]*(?:\s+|$)/g;

function hasUnclosedAsteriskSpan(text: string) {
  let delimiters = 0;
  for (let index = 0; index < text.length;) {
    if (text[index] !== '*' || (index > 0 && text[index - 1] === '\\')) {
      index += 1;
      continue;
    }

    // A run such as **...** is one delimiter, just like *...*.
    delimiters += 1;
    while (text[index] === '*') index += 1;
  }
  return delimiters % 2 !== 0;
}

/** A sentence of the current reply starts playing: its text and roughly how long it plays (ms). */
export type SentenceListener = (text: string, durationMs: number) => void;

/**
 * Converts completed sentences while an LLM response is still streaming.
 * Synthesis stays serialized so audio is always queued in textual order.
 * Local speech shares the GPU with the chat model and runs slower than real time while that
 * still generates, so its audio is held back until the reply is complete and then plays
 * without gaps.
 */
export class StreamingTtsManager {
  private buffer = '';
  private receivedText = false;
  private active = false;
  private session = 0;
  private config: VoiceConfig | null = null;
  private synthesisChain: Promise<void> = Promise.resolve();
  /**
   * The reply being spoken: once it is complete its local speech no longer waits. A group chat
   * round speaks several replies in a row, each with its own voice and its own hold-back.
   */
  private reply: Reply = newReply();
  /** Sentences of the current reply in order, with when they play (for barge-in). */
  private spoken: SpokenSentence[] = [];
  /** Sentences still on their way to the player. */
  private waiting = 0;
  private readonly sentenceListeners = new Set<SentenceListener>();
  /** Timers that announce a sentence when its audio starts. */
  private sentenceTimers = new Set<ReturnType<typeof setTimeout>>();

  /** Called when each sentence starts playing (desktop pet: bubble and face in time with the voice). */
  public onSentence(listener: SentenceListener) {
    this.sentenceListeners.add(listener);
    return () => {
      this.sentenceListeners.delete(listener);
    };
  }

  private announceSentence(text: string, start: number, end: number, session: number) {
    if (this.sentenceListeners.size === 0) return;
    const delay = Math.max(0, (start - audioPlayer.now()) * 1000);
    const timer = setTimeout(() => {
      this.sentenceTimers.delete(timer);
      if (session !== this.session) return;
      this.sentenceListeners.forEach((listener) => listener(text, Math.max(0, (end - start) * 1000)));
    }, delay);
    this.sentenceTimers.add(timer);
  }

  public begin(config: VoiceConfig) {
    this.cancel(false);
    this.active = true;
    this.config = config;
    this.reply = newReply();
    this.spoken = [];
  }

  /**
   * The next reply after a finished one (group chat: another character speaks): its own voice,
   * while what the one before still has queued keeps playing in order.
   */
  private nextReply(config: VoiceConfig) {
    this.config = config;
    this.buffer = '';
    this.receivedText = false;
    this.reply = newReply();
    this.spoken = [];
  }

  public push(token: string, config: VoiceConfig) {
    if (!this.active) this.begin(config);
    else if (this.reply.done) this.nextReply(config);
    this.receivedText = true;
    this.buffer += token;
    this.reply.text += token;
    this.queueCompletedSentences();
  }

  private queueCompletedSentences() {
    let completedUntil = 0;
    SENTENCE_END.lastIndex = 0;
    for (let match = SENTENCE_END.exec(this.buffer); match; match = SENTENCE_END.exec(this.buffer)) {
      const candidateEnd = match.index + match[0].length;
      // Do not send a partial *action with punctuation.* to the backend. The
      // closing asterisk may arrive in a later stream token and the incomplete
      // fragment would otherwise be spoken (including "Stern" by Edge-TTS).
      if (!hasUnclosedAsteriskSpan(this.buffer.slice(0, candidateEnd))) {
        completedUntil = candidateEnd;
      }
    }
    if (completedUntil === 0) return;

    const completed = this.buffer.slice(0, completedUntil).trim();
    this.buffer = this.buffer.slice(completedUntil);
    if (completed) this.queueSynthesis(completed);
  }

  private queueSynthesis(text: string) {
    const config = this.config;
    const session = this.session;
    const reply = this.reply;
    if (!config || config.engine === 'disabled') return;
    const sentence: SpokenSentence = { text, start: null, end: null };
    this.spoken.push(sentence);
    this.waiting += 1;
    const scheduled = (start: number, end: number) => {
      // The first part of a sentence (narrator and voice may take turns) starts it.
      if (sentence.start === null) this.announceSentence(text, start, end, session);
      sentence.start = sentence.start === null ? start : Math.min(sentence.start, start);
      sentence.end = sentence.end === null ? end : Math.max(sentence.end, end);
    };
    this.synthesisChain = this.synthesisChain.then(async () => {
      try {
        if (waitsForMood(config)) await reply.complete;
        if (session !== this.session) return;
        // Actions may go to the narrator: each part with its own voice, in order.
        for (const part of await voiceParts(text, config)) {
          const audioUrl = await api.synthesizeSpeech(part.text, part.voice, reply.text || text);
          if (session !== this.session || !this.active) return;
          const play = () =>
            audioPlayer.enqueue(
              audioUrl,
              gainFromVoiceVolume(part.voice.volume),
              part.voice.output_device_id,
              part.voice.effects,
              scheduled,
            );
          // Local speech (character or narrator) waits until the reply is complete.
          if (!reply.done && (config.engine === 'local' || part.voice.engine === 'local')) reply.held.push(play);
          else if (reply.held.length > 0) reply.held.push(play);
          else play();
        }
      } catch (error) {
        console.error('Satzweises TTS fehlgeschlagen:', error);
      } finally {
        if (session === this.session) this.waiting -= 1;
      }
    });
  }

  public flush(fallbackFullText = '', config?: VoiceConfig) {
    if (!this.active && config) this.begin(config);
    // A reply that streamed no tokens after a finished one still gets its own voice.
    else if (this.reply.done && config) this.nextReply(config);
    if (!this.active || !this.config) return;
    const remainder = (this.receivedText ? this.buffer : fallbackFullText).trim();
    if (!this.receivedText || !this.reply.text.trim()) this.reply.text = fallbackFullText || remainder;
    this.buffer = '';
    if (remainder) this.queueSynthesis(remainder);
    this.releaseHeld();
  }

  /** The reply is complete: play what was held back, later sentences play right away. */
  private releaseHeld() {
    const reply = this.reply;
    reply.done = true;
    reply.finish();
    const held = reply.held;
    reply.held = [];
    held.forEach((play) => play());
  }

  /** What the user has heard of the current reply so far (empty when nothing was played). */
  public heard(): string {
    return heardText(this.spoken, audioPlayer.now());
  }

  /** Something is being spoken or still waits for it (also held-back local speech). */
  public isBusy(): boolean {
    return this.waiting > 0 || this.reply.held.length > 0 || audioPlayer.isBusy();
  }

  /** Plays a line whose audio is already there (the caller checked `isBusy`), announced like a sentence. */
  public playLine(text: string, audioUrl: string, config: VoiceConfig) {
    this.begin(config);
    const session = this.session;
    audioPlayer.enqueue(audioUrl, gainFromVoiceVolume(config.volume), config.output_device_id, config.effects, (start, end) =>
      this.announceSentence(text, start, end, session),
    );
    this.releaseHeld();
  }

  public async waitForIdle() {
    await this.synthesisChain;
    await audioPlayer.waitForIdle();
  }

  public cancel(stopPlayback = true) {
    this.session += 1;
    this.buffer = '';
    this.waiting = 0;
    this.receivedText = false;
    this.active = false;
    this.config = null;
    this.reply = newReply();
    this.spoken = [];
    this.synthesisChain = Promise.resolve();
    this.sentenceTimers.forEach((timer) => clearTimeout(timer));
    this.sentenceTimers.clear();
    if (stopPlayback) audioPlayer.stop();
  }
}

export const streamingTts = new StreamingTtsManager();
