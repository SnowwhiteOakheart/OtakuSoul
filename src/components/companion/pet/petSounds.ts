import { EAT_BITES_S } from '../../avatar/eatTimeline';
import { FIVE_HIT_S, KICK_HIT_S, KNOCK_HITS_S, type HandPoseKind } from '../../avatar/handTimeline';
import { WALK_CYCLE_HZ } from '../../avatar/proceduralBody';

/**
 * The pet's small noises, made on the spot (no sound files): knuckles on glass, soft steps, a
 * landing, chewing, a clap. Which ones and when is pure (`soundsFor`, `nextStep`); `PetSounds`
 * plays them.
 */
export type PetSound = 'knock' | 'step' | 'land' | 'bite' | 'clap' | 'stamp' | 'squeak' | 'bounce' | 'chime';

/** What the sounds depend on, read from the behaviour's frame. */
export interface SoundState {
  fx: { kind: string; id: number } | null;
  hands: { kind: HandPoseKind; id: number } | null;
  eat: { id: number } | null;
  falling: boolean;
}

/** Sounds that begin with this frame: the kind and when (s from now). `guest`: the pet makes their shared ones. */
export function soundsFor(was: SoundState, is: SoundState, guest = false): { sound: PetSound; at: number }[] {
  const out: { sound: PetSound; at: number }[] = [];
  if (is.fx?.kind === 'knock' && was.fx?.id !== is.fx.id) for (const at of KNOCK_HITS_S) out.push({ sound: 'knock', at });
  if (is.fx?.kind === 'breath' && was.fx?.id !== is.fx.id) for (const at of [1.6, 2.2, 2.8, 3.4]) out.push({ sound: 'squeak', at });
  if (is.fx?.kind === 'nose' && was.fx?.id !== is.fx.id) out.push({ sound: 'squeak', at: 0.7 });
  if (is.eat && was.eat?.id !== is.eat.id) for (const at of EAT_BITES_S) out.push({ sound: 'bite', at });
  if (is.hands && was.hands?.id !== is.hands.id) {
    if (is.hands.kind === 'five' && !guest) out.push({ sound: 'clap', at: FIVE_HIT_S });
    if (is.hands.kind === 'kick') out.push({ sound: 'stamp', at: KICK_HIT_S });
  }
  if (was.falling && !is.falling) out.push({ sound: 'land', at: 0 });
  return out;
}

/** Between two steps at this pace (ms). */
export const stepGap = (pace: number) => 1000 / (2 * WALK_CYCLE_HZ * Math.max(0.5, pace));

/** One burst: filtered noise and/or a tone that dies away. */
interface Voice {
  /** Peak, 0…1 (before the pet's volume). */
  gain: number;
  /** Dies away over this long (s). */
  decay: number;
  noise?: { type: BiquadFilterType; hz: number; q: number };
  tone?: { from: number; to: number; type?: OscillatorType };
}

/**
 * Steps stay below what the desktop's loudness meter counts as sound (`AUDIBLE` 0.02 in
 * `desktop_audio.rs`): a long walk would otherwise be music to the pet itself.
 */
export const STEP_PEAK = 0.018;

/** Loud enough to notice, but below what startles the pet when it hears itself (`LOUD_FROM_QUIET` in `DesktopPet`). */
export const CHIME_PEAK = 0.3;
/** The bell's notes (s from now) and when the line after it may start (ms). */
export const CHIME_NOTES_S = [0, 0.28, 0.56];
export const CHIME_MS = 1300;

const VOICES: Record<PetSound, Voice[]> = {
  // Knuckles on a pane: a short dull body with a bright click.
  knock: [
    { gain: 0.3, decay: 0.07, tone: { from: 420, to: 300 } },
    { gain: 0.12, decay: 0.16, tone: { from: 1650, to: 1600 } },
    { gain: 0.16, decay: 0.015, noise: { type: 'highpass', hz: 2500, q: 0.7 } },
  ],
  step: [{ gain: STEP_PEAK, decay: 0.05, noise: { type: 'lowpass', hz: 700, q: 0.8 } }],
  land: [
    { gain: 0.26, decay: 0.13, tone: { from: 130, to: 60 } },
    { gain: 0.12, decay: 0.08, noise: { type: 'lowpass', hz: 900, q: 0.7 } },
  ],
  bite: [
    { gain: 0.14, decay: 0.05, noise: { type: 'bandpass', hz: 1800, q: 1.2 } },
    { gain: 0.09, decay: 0.09, noise: { type: 'bandpass', hz: 900, q: 1 } },
  ],
  clap: [{ gain: 0.3, decay: 0.05, noise: { type: 'bandpass', hz: 1300, q: 0.9 } }],
  stamp: [{ gain: 0.28, decay: 0.12, tone: { from: 160, to: 70 } }],
  squeak: [{ gain: 0.07, decay: 0.22, tone: { from: 900, to: 1500 } }],
  bounce: [{ gain: 0.2, decay: 0.1, tone: { from: 320, to: 170 } }],
  // The timer: one note of a small bell, with its overtone (`CHIME_NOTES` says when).
  chime: [
    { gain: CHIME_PEAK * 0.8, decay: 0.75, tone: { from: 880, to: 876 } },
    { gain: CHIME_PEAK * 0.2, decay: 0.3, tone: { from: 2640, to: 2630 } },
  ],
};

/** Plays the sounds; the audio output opens with the first one and rests again when it is quiet. */
export class PetSounds {
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private restTimer: number | undefined;

  play(sound: PetSound, volume: number, delay = 0) {
    if (volume <= 0) return;
    try {
      const context = (this.context ??= new AudioContext());
      if (context.state === 'suspended') void context.resume().catch(() => {});
      this.master ??= new GainNode(context);
      this.master.connect(context.destination);
      const start = context.currentTime + 0.01 + delay;
      for (const voice of VOICES[sound]) this.burst(context, voice, volume, start);
      // An open output keeps the sound device awake.
      window.clearTimeout(this.restTimer);
      this.restTimer = window.setTimeout(() => void context.suspend().catch(() => {}), (delay + 4) * 1000);
      // Visible to tests.
      document.documentElement.dataset.petSound = `${sound} ${context.state}`;
    } catch (e) {
      console.warn('Geräusch nicht abspielbar:', e);
    }
  }

  /** What was still to come falls silent (it was interrupted). */
  hush() {
    this.master?.disconnect();
    this.master = null;
  }

  close() {
    window.clearTimeout(this.restTimer);
    void this.context?.close().catch(() => {});
    this.context = null;
    this.master = null;
    this.noise = null;
  }

  private burst(context: AudioContext, voice: Voice, volume: number, start: number) {
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(voice.gain * volume, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.004 + voice.decay);
    gain.connect(this.master!);
    // A little different each time.
    const detune = 0.94 + Math.random() * 0.12;
    const end = start + voice.decay + 0.05;
    if (voice.tone) {
      const tone = new OscillatorNode(context, { type: voice.tone.type ?? 'sine', frequency: voice.tone.from * detune });
      tone.frequency.setValueAtTime(voice.tone.from * detune, start);
      tone.frequency.exponentialRampToValueAtTime(voice.tone.to * detune, start + voice.decay);
      tone.connect(gain);
      tone.start(start);
      tone.stop(end);
    }
    if (voice.noise) {
      const source = new AudioBufferSourceNode(context, { buffer: this.noiseBuffer(context) });
      const filter = new BiquadFilterNode(context, { type: voice.noise.type, frequency: voice.noise.hz * detune, Q: voice.noise.q });
      source.connect(filter).connect(gain);
      source.start(start, Math.random() * 0.5);
      source.stop(end);
    }
  }

  private noiseBuffer(context: AudioContext) {
    if (this.noise) return this.noise;
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return buffer;
  }
}
