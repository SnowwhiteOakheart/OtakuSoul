/** A dance the figure can play: its clip (file or animation of the model) and its length (s). */
export interface DanceClip {
  name: string;
  seconds: number;
}

/** The dance the user asked for: one clip, or any (`null`). `id` makes asking again count. */
export interface DanceRequest {
  clip: string | null;
  id: number;
}

/** Without music a dance of the user's choice lasts at least this long, and ends with its clip (s). */
const DANCE_MIN_S = 30;
/** A whole song's choreography is danced to the end, but nothing goes on forever (s). */
const DANCE_MAX_S = 300;
/** "Any" lasts this long: time for a few changes (s). */
const ANY_DANCE_S = 60;

/** How long an asked dance goes on (ms): whole rounds of its clip. */
export function danceMs(clip: DanceClip | null): number {
  if (!clip || !(clip.seconds > 0)) return ANY_DANCE_S * 1000;
  const rounds = Math.max(1, Math.ceil(DANCE_MIN_S / clip.seconds));
  return Math.min(DANCE_MAX_S, rounds * clip.seconds) * 1000;
}

/** A clip's name as the menu shows it: `ual_dance.vrma` → "Dance", `Hip_Hop-Dancing.fbx` → "Hip Hop Dancing". */
export function danceLabel(name: string): string {
  const words = name
    .replace(/\.(vrma|fbx|vmd)$/i, '')
    .replace(/^ual_/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : name;
}

/** A dance under way: its clip and when the round began (clock time, ms). */
export interface DanceBeat {
  clip: string;
  at: number;
}

/** The figure's motions, as far as dancing together needs them. */
export interface Dancer {
  dances: DanceClip[];
  beat: () => DanceBeat | null;
  /** Dances this in step with another figure (null: on its own again). */
  follow: (beat: DanceBeat | null) => void;
}

/** What the pet tells its guest: whether it dances, on request or to music, and what. */
export interface DanceCall {
  dancing: boolean;
  asked: boolean;
  beat: DanceBeat | null;
  /** Told to stop although the music plays: the guest stops too. */
  still?: boolean;
}

/** The guest dances on this long after the pet's last word about it (ms). */
const FOLLOW_MS = 1500;

/** The behaviour of a figure that dances along. */
interface DancingPet {
  dance: (now: number, ms: number) => boolean;
  keepDancing: (now: number, ms: number) => void;
  dropDance: () => void;
  stopDance: (now: number) => void;
  readonly danceAsked: boolean;
}

/** The guest's side of dancing together: joins in, keeps up, and sits out once it was told to stop. */
export class DanceFollower {
  private heardAt = Number.NEGATIVE_INFINITY;
  private joined = false;
  private satOut = false;
  private still = false;

  hear(now: number, call: DanceCall, pet: DancingPet, dancer: Dancer | null) {
    this.heardAt = now;
    if (call.still && !this.still) {
      pet.stopDance(now);
      this.joined = false;
    }
    this.still = !!call.still;
    // The pet may only be talking in between: the guest dances on until it is back.
    if (call.beat || !call.dancing) dancer?.follow(call.beat);
    if (!call.asked) {
      if (this.joined) pet.dropDance();
      this.joined = false;
      this.satOut = false;
      return;
    }
    // It no longer dances although the pet does: told to stop, carried off, fed …
    if (this.joined && !pet.danceAsked) {
      this.joined = false;
      this.satOut = true;
    }
    if (this.joined) pet.keepDancing(now, FOLLOW_MS);
    else if (!this.satOut && dancer?.dances.length) this.joined = pet.dance(now, FOLLOW_MS);
  }

  /** Nothing heard from the pet for a while (closed, stepped back): the guest is on its own. */
  lost(now: number, dancer: Dancer | null) {
    if (now - this.heardAt <= FOLLOW_MS) return;
    dancer?.follow(null);
    this.joined = false;
    this.satOut = false;
  }
}
