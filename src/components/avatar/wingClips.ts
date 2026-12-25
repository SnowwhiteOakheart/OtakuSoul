import { AnimationClip, MathUtils, PropertyBinding, Quaternion, type Object3D } from 'three';

/**
 * What the wings should do; `null`: whatever they like, standing around. `flutter`: they beat low,
 * where there is no room above (held up, it hangs near the window's top).
 */
export type WingWish = 'open' | 'folded' | 'beat' | 'flutter' | 'glide' | null;

/** In the air: the wings beat this long (a jump, the start of a fall), then the figure glides (s). */
const TAKE_OFF_BEAT_S = 0.9;

/**
 * What the wings do in this state. `held`: hanging from the pointer; let go it keeps its hanging
 * pose until it lands, but glides. `airTime`: seconds of the `fall` loop so far.
 */
export function wingWish(state: { grounded: boolean; held: boolean; loop: string | null; airTime: number }): WingWish {
  if (state.grounded) return 'folded';
  if (state.held) return 'flutter';
  if (state.loop === 'fall') return state.airTime < TAKE_OFF_BEAT_S ? 'beat' : 'glide';
  return state.loop === 'walk' || state.loop === 'sit' || state.loop === 'sleep' ? 'folded' : null;
}

/** Seconds to fold, to spread, and to spread in a hurry before flying. */
const FOLD_S = 1.2;
const TAKE_OFF_S = 0.4;
/** Seconds between resting and flying, and between beating and gliding. */
const BLEND_S = 0.35;
/** Share of gliding in a flutter. */
const FLUTTER_GLIDE = 0.6;
/** Beats per second (the clip is one beat). */
const BEATS = 1.6;
/** Folded only after this long, not for every few steps. */
const FOLD_AFTER_S = 0.6;
/** Flying takes over from the folding clip when the wings are this far open (0 = open). */
const OPEN_ENOUGH = 0.35;
/** Standing around, they stay open and folded this long (random within). */
const OPEN_S = [35, 60] as const;
const FOLDED_S = [20, 35] as const;

const toward = (from: number, to: number, by: number) => from + MathUtils.clamp(to - from, -by, by);
const smooth = (share: number) => share * share * (3 - 2 * share);

/** Width of the wings spread and at rest, and at most when flying (heights of a view of the whole figure). */
const SPAN_REST = 0.55;
const SPAN_FLYING = 0.82;
/** How far the wings may move out in a view of this width / height without being cut off. */
export const wingReach = (aspect: number) => MathUtils.clamp((aspect - SPAN_REST) / (SPAN_FLYING - SPAN_REST), 0.35, 1);

/** Rotations of one node in one clip, read without a mixer. */
class Track {
  private next = 1;
  private readonly to = new Quaternion();

  constructor(private readonly times: ArrayLike<number>, private readonly values: ArrayLike<number>) {}

  at(time: number, into: Quaternion) {
    const { times, values } = this;
    const last = times.length - 1;
    if (last < 1) return into.fromArray(values, 0);
    if (this.next > last || (times[this.next - 1] ?? 0) > time) this.next = 1;
    while (this.next < last && (times[this.next] ?? 0) <= time) this.next += 1;
    const [a, b] = [times[this.next - 1] ?? 0, times[this.next] ?? 0];
    into.fromArray(values, (this.next - 1) * 4);
    this.to.fromArray(values, this.next * 4);
    return into.slerp(this.to, b > a ? MathUtils.clamp((time - a) / (b - a), 0, 1) : 1);
  }
}

/**
 * Wings that move by the clips of their figure's own file (`Wings_Fold`, `Wings_Folded_Idle`,
 * `Wings_Flap`, `Wings_Glide`; so far only Snowwhite Oakheart). Like Nudgeling's `wings.rs`, which
 * beats fully when held (its window has the room). Null unless all four are there for the same bones. Runs before the spring bones.
 */
export function createWingClips(scene: Object3D, clips: readonly AnimationClip[]) {
  const find = (name: string) => clips.find((clip) => clip.name === name);
  const [fold, rest, beat, glide] = [find('Wings_Fold'), find('Wings_Folded_Idle'), find('Wings_Flap'), find('Wings_Glide')];
  if (!fold || !rest || !beat || !glide) return null;

  const bones: { node: Object3D; base: Quaternion; fold: Track; rest: Track; beat: Track; glide: Track }[] = [];
  for (const { name } of fold.tracks) {
    if (!name.endsWith('.quaternion')) continue;
    const node = scene.getObjectByName(PropertyBinding.parseTrackName(name).nodeName);
    const [f, r, b, g] = [fold, rest, beat, glide].map((clip) => {
      const track = clip.tracks.find((other) => other.name === name);
      return track && new Track(track.times, track.values);
    });
    if (!node || !f || !r || !b || !g) return null;
    bones.push({ node, base: node.quaternion.clone(), fold: f, rest: r, beat: b, glide: g });
  }
  if (!bones.length) return null;

  const pose = new Quaternion();
  const other = new Quaternion();
  /** 0 open … 1 folded, breathing while folded, 0 resting … 1 flying, 0 beating … 1 gliding. */
  let folded = 0;
  let resting = 0;
  let flying = 0;
  let gliding = 0;
  let wishedFor = 0;
  let beatTime = 0;
  let slowTime = 0;
  let folds = false;
  let untilChange = MathUtils.randFloat(...OPEN_S);

  const reset = () => {
    for (const bone of bones) bone.node.quaternion.copy(bone.base);
  };

  return {
    /**
     * Moves the wings; true while they are spread and still, as in the file. `idle`: nothing else
     * goes on. `reach`: how far they move out when flying (1 = as in the clips, see `wingReach`).
     */
    update(delta: number, wish: WingWish, idle: boolean, reach = 1): boolean {
      if (wish || !idle) {
        folds = false;
        untilChange = MathUtils.randFloat(...OPEN_S);
      } else if ((untilChange -= delta) <= 0) {
        folds = !folds;
        untilChange = folds ? MathUtils.randFloat(...FOLDED_S) : MathUtils.randFloat(...OPEN_S);
      }
      const goal = wish ?? (folds ? 'folded' : 'open');
      const flies = goal === 'beat' || goal === 'flutter' || goal === 'glide';
      wishedFor = goal === 'folded' ? wishedFor + delta : 0;
      if (wishedFor > FOLD_AFTER_S) {
        // First out of the air, then together.
        if (flying < 0.5) folded = toward(folded, 1, delta / FOLD_S);
      } else if (goal !== 'folded') {
        folded = toward(folded, 0, delta / (flies ? TAKE_OFF_S : FOLD_S));
      }
      const glides = goal === 'glide' ? 1 : goal === 'flutter' ? FLUTTER_GLIDE : 0;
      if (flying <= 0) {
        // Starts with the wings up.
        beatTime = 0;
        gliding = glides;
      } else if (flies) {
        gliding = toward(gliding, glides, delta / BLEND_S);
      }
      flying = toward(flying, flies && folded < OPEN_ENOUGH ? 1 : 0, delta / BLEND_S);
      resting = toward(resting, folded >= 1 ? 1 : 0, delta / BLEND_S);
      beatTime = (beatTime + delta * BEATS * beat.duration) % beat.duration;
      // A whole number of both loops.
      slowTime = (slowTime + delta) % (rest.duration * glide.duration);
      if (folded <= 0 && flying <= 0) {
        reset();
        return true;
      }
      for (const bone of bones) {
        bone.fold.at(folded * fold.duration, pose);
        if (resting > 0) pose.slerp(bone.rest.at(slowTime % rest.duration, other), smooth(resting));
        if (flying > 0) {
          const air = bone.node.quaternion;
          bone.beat.at(beatTime, air);
          if (gliding > 0) air.slerp(bone.glide.at(slowTime % glide.duration, other), smooth(gliding));
          pose.slerp(air, smooth(flying) * reach);
        }
        bone.node.quaternion.copy(pose);
      }
      return false;
    },
    reset,
  };
}
