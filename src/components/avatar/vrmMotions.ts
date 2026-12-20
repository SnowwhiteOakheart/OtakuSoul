import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { VRM } from '@pixiv/three-vrm';
import { createVRMAnimationClip, VRMAnimationLoaderPlugin, type VRMAnimation } from '@pixiv/three-vrm-animation';
import { api } from '../../services/api';
import type { AvatarMotion } from '../../types';
import type { DanceBeat, DanceClip, Dancer } from '../../utils/dances';
import { bestByMood, pickByMood, type LoopRole, type MotionRole } from '../../utils/avatarGestures';

const FADE_SECONDS = 0.35;
/** With several idle loops, another one takes over after this long (random within). */
const IDLE_SWITCH_SECONDS: [number, number] = [18, 40];
/** With several dances, another one follows at the end of a round after this long (s) … */
const DANCE_SWITCH_SECONDS = 16;
/** … or in the middle of a very long one. */
const DANCE_LONGEST_SECONDS = 75;
/** Back to the same dance within this time, it goes on where it would be (ms). */
const GO_ON_MS = 30_000;
/** Dancing along, a small lag is made up by dancing this much faster or slower, a larger one at once (s). */
const CATCH_UP_SHARE = 0.15;
const CATCH_UP_SECONDS = 0.4;

/** `time` within one round of this length. */
const round = (time: number, length: number) => ((time % length) + length) % length;

/**
 * Reads a motion file and turns it into a clip for this avatar: VRMA directly, Mixamo FBX
 * retargeted onto the VRM humanoid. Null when the file holds no animation.
 */
export async function loadMotionClip(motion: AvatarMotion, vrm: VRM): Promise<THREE.AnimationClip | null> {
  const bytes = await api.readFileBinary(motion.path);
  if (motion.kind === 'fbx') {
    // Loaded only when needed; most users have no FBX motions.
    const [{ FBXLoader }, { retargetMixamoClip }] = await Promise.all([
      import('three/examples/jsm/loaders/FBXLoader.js'),
      import('./mixamoRetarget'),
    ]);
    const rig = new FBXLoader().parse(bytes.buffer as ArrayBuffer, '');
    const source = THREE.AnimationClip.findByName(rig.animations, 'mixamo.com') ?? rig.animations[0];
    if (!source) return null;
    const clip = retargetMixamoClip(source, rig, vrm);
    clip.name = motion.file;
    return clip.tracks.length ? clip : null;
  }
  if (motion.kind === 'vmd') {
    const { retargetVmdToVrm } = await import('./vmdRetarget');
    const clip = retargetVmdToVrm(bytes.buffer, vrm);
    clip.name = motion.file;
    return clip.tracks.length ? clip : null;
  }
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
  const gltf = await loader.parseAsync(bytes.buffer as ArrayBuffer, '');
  const animation = (gltf.userData.vrmAnimations as VRMAnimation[] | undefined)?.[0];
  if (!animation) return null;
  const clip = createVRMAnimationClip(animation, vrm);
  clip.name = motion.file;
  return clip;
}

/** The mood a clip is meant for ('' = any), kept in its `userData`. */
const clipMood = (clip: THREE.AnimationClip): string => (clip.userData?.mood as string | undefined) ?? '';

/**
 * Plays the imported motions on one avatar (VRM scene or MMD mesh): an idle loop (if there is one) and gestures that
 * fade in, play once and fade back. With several motions for one use, those meant for the current
 * mood (`clip.userData.mood`) are preferred; the idle loop follows the mood. `bodyWeight` says how
 * much the animations drive the body, so the procedural pose can fill in the rest.
 */
export class AvatarMotionPlayer implements Dancer {
  private readonly mixer: THREE.AnimationMixer;
  private idle: THREE.AnimationAction | null = null;
  private gesture: THREE.AnimationAction | null = null;
  /** A state loop (walking, sitting) that stands in for the idle loop while it lasts. */
  private loop: THREE.AnimationAction | null = null;
  private loopRole: LoopRole | null = null;
  private clips = new Map<MotionRole, THREE.AnimationClip[]>();
  private extras: THREE.AnimationClip[] = [];
  private mood = 'neutral';
  /** Seconds until the next idle loop takes over (several idle loops only). */
  private idleSwitchIn = IDLE_SWITCH_SECONDS[0];
  /** The dance the user chose (clip name); null = any, changing now and then. */
  private danceChoice: string | null = null;
  /** Seconds the running dance has lasted, and whether it just finished a round. */
  private danceTime = 0;
  private roundOver = false;
  /** The dance of the other figure it dances along with (null: on its own). */
  private led: DanceBeat | null = null;
  /** The dance it was in last: after a word or a gesture it goes on in step, not from the start. */
  private lastBeat: (DanceBeat & { seen: number }) | null = null;
  /** Called with the clip name whenever the idle loop or a gesture starts (for test hooks). */
  onClipChange?: (kind: 'idle' | 'gesture', name: string) => void;
  /** Called with the clip name whenever a state loop starts ('' when it ends; for test hooks). */
  private onLoopClip?: (name: string) => void;

  constructor(root: THREE.Object3D, private readonly onGestureEnd?: () => void) {
    this.mixer = new THREE.AnimationMixer(root);
    this.mixer.addEventListener('loop', (event) => {
      if (event.action === this.loop) this.roundOver = true;
    });
    this.mixer.addEventListener('finished', (event) => {
      if (event.action !== this.gesture) return;
      this.onGestureEnd?.();
      const back = this.loop ?? this.idle;
      if (back) {
        back.reset().play();
        this.fallIn(back);
        back.crossFadeFrom(event.action, FADE_SECONDS, false);
      } else {
        event.action.fadeOut(FADE_SECONDS);
      }
      this.gesture = null;
    });
  }

  /** Motions by use, and clips without a use that can only be played by hand. */
  setClips(clips: Map<MotionRole, THREE.AnimationClip[]>, extras: THREE.AnimationClip[] = []) {
    this.mixer.stopAllAction();
    for (const clip of this.allClips()) this.mixer.uncacheClip(clip);
    this.clips = clips;
    this.extras = extras;
    this.gesture = null;
    const idleClip = this.idleFor(this.mood);
    this.idle = idleClip ? this.mixer.clipAction(idleClip) : null;
    this.idle?.setLoop(THREE.LoopRepeat, Infinity).play();
    this.onClipChange?.('idle', idleClip?.name ?? '');
    // Clips arrive after the state was asked for: start its loop now.
    this.loop = null;
    if (this.loopRole) this.setLoopState(this.loopRole);
  }

  /** Whether a motion has this use (the desktop pet sits only with a sitting motion). */
  has(role: MotionRole): boolean {
    return !!this.clips.get(role)?.length;
  }

  /**
   * Plays the loop of a state (walking, sitting) instead of the idle loop, or goes back to idle
   * (`null`). False when no motion has that use; the avatar then keeps its idle motion.
   */
  setLoopState(role: LoopRole | null): boolean {
    this.loopRole = role;
    const previous = this.loop;
    const options = role ? this.clips.get(role) : undefined;
    const chosen = role === 'dance' ? (this.ledClip ?? options?.find((clip) => clip.name === this.danceChoice)) : undefined;
    const clip = chosen ?? (options?.length ? this.anyOf(options) : undefined);
    if (!clip) {
      if (previous) this.onLoopClip?.('');
      this.loop = null;
      if (previous && !this.gesture) {
        this.idle?.reset().play();
        if (this.idle) this.idle.crossFadeFrom(previous, FADE_SECONDS, false);
        else previous.fadeOut(FADE_SECONDS);
      }
      return false;
    }
    this.enterLoop(clip);
    return true;
  }

  /** Reports each state loop that starts (see `onLoopClip`). */
  watchLoops(listener: (name: string) => void) {
    this.onLoopClip = listener;
  }

  /** The dances of this avatar, as the menu offers them. */
  get dances(): DanceClip[] {
    return (this.clips.get('dance') ?? []).map((clip) => ({ name: clip.name, seconds: clip.duration }));
  }

  /**
   * The user chose a dance (`null`: any); while it dances, that one follows at once. Without `now`
   * the choice is only noted: an old one ran out, the running dance is left alone.
   */
  setDance(name: string | null, now = true) {
    this.danceChoice = name;
    // Asked for, it begins at its start.
    if (now) this.lastBeat = null;
    if (!now || this.ledClip || this.loopRole !== 'dance' || !this.loop) return;
    const chosen = this.clips.get('dance')?.find((clip) => clip.name === name);
    if (chosen) this.enterLoop(chosen);
    else if (name === null) this.nextDance();
  }

  /** What it dances now and since when (clock time), for another figure to dance along. */
  beat(): DanceBeat | null {
    if (this.loopRole !== 'dance' || !this.loop) return null;
    return { clip: this.loop.getClip().name, at: Date.now() - this.loop.time * 1000 };
  }

  /** Dances along with another figure, in step; without that dance it keeps to its own. */
  follow(beat: DanceBeat | null) {
    this.led = beat;
    const clip = this.ledClip;
    if (clip && this.loopRole === 'dance' && this.loop && this.loop.getClip() !== clip) this.enterLoop(clip);
  }

  private get ledClip(): THREE.AnimationClip | undefined {
    return this.led ? this.clips.get('dance')?.find((clip) => clip.name === this.led!.clip) : undefined;
  }

  /** A dance that starts (again) joins its round where the other figure, or it itself, would be by now. */
  private fallIn(action: THREE.AnimationAction) {
    if (this.loopRole !== 'dance' || action !== this.loop) return;
    const { name, duration } = action.getClip();
    const beat = this.led?.clip === name ? this.led : this.lastBeat?.clip === name && Date.now() - this.lastBeat.seen < GO_ON_MS ? this.lastBeat : null;
    if (beat && duration > 0) action.time = round((Date.now() - beat.at) / 1000, duration);
  }

  /** Dancing along it keeps to the beat of the other figure. */
  private keepStep(delta: number) {
    if (!this.loop || !this.led || this.gesture || this.loop.getClip() !== this.ledClip) return;
    const { duration } = this.loop.getClip();
    if (!(duration > 0)) return;
    const lag = round((Date.now() - this.led.at) / 1000 - this.loop.time + duration / 2, duration) - duration / 2;
    const most = CATCH_UP_SHARE * delta;
    const step = Math.abs(lag) > CATCH_UP_SECONDS ? lag : THREE.MathUtils.clamp(lag, -most, most);
    this.loop.time = round(this.loop.time + step, duration);
  }

  /** Another dance than the running one, if there is any. */
  private nextDance() {
    const others = (this.clips.get('dance') ?? []).filter((clip) => clip !== this.loop?.getClip());
    if (others.length) this.enterLoop(this.anyOf(others)!);
  }

  /** Dancing on without a choice of the user: now and then another dance, at the end of a round. */
  private varyDance(delta: number) {
    if (this.loopRole !== 'dance' || !this.loop || this.gesture) return;
    this.danceTime += delta;
    const due = (this.roundOver && this.danceTime >= DANCE_SWITCH_SECONDS) || this.danceTime >= DANCE_LONGEST_SECONDS;
    this.roundOver = false;
    if (due && !this.ledClip && !this.clips.get('dance')?.some((clip) => clip.name === this.danceChoice)) this.nextDance();
  }

  private anyOf(clips: THREE.AnimationClip[]): THREE.AnimationClip | undefined {
    return pickByMood(clips.map((clip) => ({ clip, mood: clipMood(clip) })), this.mood)?.clip;
  }

  /** The loop of a state fades in over whatever played. */
  private enterLoop(clip: THREE.AnimationClip) {
    this.danceTime = 0;
    this.roundOver = false;
    if (this.loop?.getClip() === clip) return;
    const from = this.gesture ?? this.loop ?? this.idle;
    const action = this.mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity);
    action.reset().play();
    if (from && from !== action) action.crossFadeFrom(from, FADE_SECONDS, false);
    else action.fadeIn(FADE_SECONDS);
    this.loop = action;
    this.gesture = null;
    this.fallIn(action);
    this.onLoopClip?.(clip.name);
  }

  /** Desktop pet walking: the walk loop plays at this share of its speed (other loops always at 1). */
  setLoopSpeed(scale: number) {
    if (this.loop) this.loop.timeScale = this.loopRole === 'walk' ? scale : 1;
  }

  /** The avatar's mood changed: switch to the idle loop that fits it best. */
  setMood(mood: string) {
    this.mood = mood;
    const clip = this.idleFor(mood);
    if (!clip || clip === this.idle?.getClip()) return;
    const previous = this.idle;
    this.idle = this.mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity);
    this.onClipChange?.('idle', clip.name);
    // During a gesture or a state loop the new idle loop starts when they end.
    if (this.gesture || this.loop) {
      previous?.fadeOut(FADE_SECONDS);
      return;
    }
    this.idle.reset().play();
    if (previous) this.idle.crossFadeFrom(previous, FADE_SECONDS * 2, false);
  }

  /** Starts a gesture; false when no motion has this use. */
  play(role: MotionRole): boolean {
    const options = this.clips.get(role);
    if (!options?.length || role === 'idle') return false;
    const pick = pickByMood(options.map((clip) => ({ clip, mood: clipMood(clip) })), this.mood);
    return pick ? this.start(pick.clip) : false;
  }

  /** Plays a clip by name once (gestures picked by hand); false when there is none. */
  playClip(name: string): boolean {
    const clip = this.allClips().find((c) => c.name === name);
    return clip ? this.start(clip) : false;
  }

  private start(clip: THREE.AnimationClip): boolean {
    const action = this.mixer.clipAction(clip);
    const previous = this.gesture ?? this.idle;
    action.reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    if (previous && previous !== action) action.crossFadeFrom(previous, FADE_SECONDS, false);
    else action.fadeIn(FADE_SECONDS);
    this.gesture = action;
    this.onClipChange?.('gesture', clip.name);
    return true;
  }

  /** Idle loops for this mood: those meant for it, else those for any mood, else all. */
  private idlesFor(mood: string): THREE.AnimationClip[] {
    const idles = this.clips.get('idle') ?? [];
    const exact = idles.filter((clip) => clipMood(clip) === mood);
    if (exact.length) return exact;
    const any = idles.filter((clip) => !clipMood(clip));
    return any.length ? any : idles;
  }

  /** Several idle loops: now and then another one, so standing around does not repeat. */
  private varyIdle(delta: number) {
    this.idleSwitchIn -= delta;
    if (this.idleSwitchIn > 0) return;
    const [min, max] = IDLE_SWITCH_SECONDS;
    this.idleSwitchIn = min + Math.random() * (max - min);
    if (this.gesture || this.loop || !this.idle) return;
    const others = this.idlesFor(this.mood).filter((clip) => clip !== this.idle?.getClip());
    if (!others.length) return;
    const next = others[Math.floor(Math.random() * others.length)]!;
    const previous = this.idle;
    this.idle = this.mixer.clipAction(next).setLoop(THREE.LoopRepeat, Infinity);
    this.idle.reset().play();
    this.idle.crossFadeFrom(previous, FADE_SECONDS * 3, false);
    this.onClipChange?.('idle', next.name);
  }

  private idleFor(mood: string): THREE.AnimationClip | undefined {
    const idles = this.clips.get('idle') ?? [];
    return bestByMood(idles.map((clip) => ({ clip, mood: clipMood(clip) })), mood)?.clip;
  }

  private allClips(): THREE.AnimationClip[] {
    return [...[...this.clips.values()].flat(), ...this.extras];
  }

  update(delta: number) {
    this.varyIdle(delta);
    this.varyDance(delta);
    this.mixer.update(delta);
    this.keepStep(delta);
    const beat = this.gesture ? null : this.beat();
    if (beat) this.lastBeat = { ...beat, seen: Date.now() };
  }

  get isPlayingGesture(): boolean {
    return this.gesture !== null;
  }

  /** The mixer, for avatars that drive it themselves (MMD runs IK and physics after it). */
  get animationMixer(): THREE.AnimationMixer {
    return this.mixer;
  }

  /** Whether any motion is assigned (MMD then leaves the pose to the mixer). */
  get hasClips(): boolean {
    return this.clips.size > 0;
  }

  /** 0 = only the procedural pose, 1 = only the animations. */
  get bodyWeight(): number {
    let weight = 0;
    for (const action of [this.idle, this.gesture, this.loop]) if (action?.isRunning()) weight += action.getEffectiveWeight();
    // A gesture fading out after its end is no longer running but still blends.
    for (const clip of this.allClips()) {
      const action = this.mixer.existingAction(clip);
      if (action && action !== this.idle && action !== this.gesture && action !== this.loop && action.enabled) {
        weight += action.getEffectiveWeight();
      }
    }
    return Math.min(1, weight);
  }

  /**
   * How much of the body the standing loops (idle, talking) drive: the part of `bodyWeight` whose
   * legs and hips the viewer replaces by the calm standing pose (`CALM_BONES`). Game animation
   * sets stand wide-legged with bent knees ("ready stance"), which looks wrong on a companion
   * who just stands there; walking, sitting, falling and gestures keep their legs.
   */
  get standingWeight(): number {
    let weight = 0;
    if (this.idle?.isRunning()) weight += this.idle.getEffectiveWeight();
    if (this.loopRole === 'talk' && this.loop?.isRunning()) weight += this.loop.getEffectiveWeight();
    return Math.min(1, weight);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
