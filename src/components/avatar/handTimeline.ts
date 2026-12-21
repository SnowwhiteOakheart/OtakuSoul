/**
 * Desktop pet: what the hands do besides eating (`eatTimeline.ts`), shared by the behaviour
 * (when), the VRM viewer (where the hands go) and the pet window (the things held). No three.js.
 *
 * - `stretch`: both arms up over the head (a break reminder), then down again.
 * - `belly`: one hand on the belly, rubbing it (hungry).
 * - `carry`: one hand in front of the chest, holding something out (a letter).
 * - `read`: both hands in front, holding a book (focus mode).
 * - `ledge`: both hands up on a window's edge it caught, then pulling itself up.
 * - `kick`: not the hands but a leg – the knee lifts and the foot stamps on the window it stands on
 *   (the window moves at `KICK_HIT_S`).
 * - `jump`: crouching to take off (the physics launches at `JUMP_CROUCH_S`), arms swung back.
 * - `knock`: leaning forward it knocks on the screen from inside, as on a pane of glass.
 * - `five`: one hand up in front of the shoulder, clapping the other pet's (`FIVE_HIT_S`).
 * - `draw`: a finger drawing a heart on the breathed-on pane (`heartAt`, `DRAW_S`).
 * - `nose`: both palms on the pane, the nose flat against it.
 * - `palm`: one palm on the pane, waiting for the user's hand.
 * - `rps`: rock-paper-scissors, the right fist in front of the chest pumping with the count
 *   (`rpsPump`), then thrust out as the hand it shows (`shape`); held until the game ends it.
 * - `shuffle`: the shell game, both hands in front of the belly sliding cups past each other
 *   (`shuffleSway`, one swap per `pace` seconds); held until the game ends it.
 *
 * - `flinch`: startled by a poke – the hands jerk up before the chest, the knees give a little.
 * - `rubEyes`: one hand rubbing an eye (woken up, drowsy).
 * - `cover`: one hand over the mouth (a yawn).
 * - `wave`: one hand up beside the head, waving.
 * - `chin`: one hand at the chin (thinking).
 * - `scratch`: one hand scratching the side of the head (embarrassed, puzzled).
 * - `hair`: one hand tucking the hair behind the ear.
 * - `cross`: the arms crossed before the chest (sulking).
 * - `lean`: no hands – the head leans into a stroking hand (`side` = the figure's side the hand is on).
 * - `cheer`: both fists up before the chest, a bounce in the knees (instead of a hop).
 * - `balance`: the window under it is pulled away – the arms out to the sides, the body leaning
 *   against the pull (`side` = the figure's side it leans to).
 * - `bow`: a bow, the right hand on the chest (`bowBend`).
 * - `heart`: both arms over the head, a big heart.
 * - `waltz`: arms open to a partner, swaying in three-four time, one turn each way (`waltzTurn`).
 * - `sigh`: no hands – breathing in the chest rises, breathing out the shoulders and head sink.
 *
 * Times in seconds since the pose started; `carry` and `read` last until the behaviour ends them.
 */
export type HandPoseKind =
  | 'stretch'
  | 'belly'
  | 'carry'
  | 'read'
  | 'ledge'
  | 'kick'
  | 'jump'
  | 'knock'
  | 'five'
  | 'draw'
  | 'nose'
  | 'palm'
  | 'rps'
  | 'shuffle'
  | 'flinch'
  | 'rubEyes'
  | 'cover'
  | 'wave'
  | 'chin'
  | 'scratch'
  | 'hair'
  | 'cross'
  | 'lean'
  | 'cheer'
  | 'balance'
  | 'sigh'
  | 'bow'
  | 'heart'
  | 'waltz';

/** Poses of one hand (the right one unless `side` says otherwise). */
export const ONE_HANDED: readonly HandPoseKind[] = ['belly', 'carry', 'knock', 'five', 'draw', 'palm', 'rps', 'rubEyes', 'cover', 'wave', 'chin', 'scratch', 'hair', 'bow'];
/** Poses that move no arm (the viewer turns head or spine only). */
export const NO_HANDS: readonly HandPoseKind[] = ['kick', 'jump', 'lean', 'sigh'];

/** The hand shown in rock-paper-scissors; `fist` while counting. */
export type RpsShape = 'fist' | 'rock' | 'paper' | 'scissors';

/** A new `id` starts the pose again (the viewer keeps its own clock from then on). */
export interface PetHands {
  kind: HandPoseKind;
  id: number;
  /** The hand of a one-handed pose (the right one, unless said otherwise). */
  side?: 'left' | 'right';
  /** What `carry` holds (a letter, unless said otherwise). */
  item?: 'ball' | 'cup';
  /** What the hand shows in `rps`. */
  shape?: RpsShape;
  /** Seconds per swap in `shuffle`. */
  pace?: number;
  /**
   * `shuffle` on the ground: the cups stand on the floor in front of the seated figure and the
   * hands carry them (`swapMotion` in `games/shells.ts`); a new `step` starts the next swap.
   */
  floor?: { swap: [number, number] | null; step: number; ball?: { slot: number; hold: boolean } };
}

/** Caught a window's edge: hangs this long … */
export const CLIMB_HANG_S = 1.1;
/** … then pulls itself up within this long. */
export const CLIMB_PULL_S = 0.9;
export const CLIMB_TOTAL_S = CLIMB_HANG_S + CLIMB_PULL_S;
/** A stamp on the window it stands on: this long, the foot comes down at `KICK_HIT_S`. */
export const KICK_S = 0.9;
export const KICK_HIT_S = 0.42;
/** Crouching before a jump; it leaves the ground at the end and springs straight while rising. */
export const JUMP_CROUCH_S = 0.22;
const JUMP_SPRING_S = 0.12;

/** Knocking on the screen: three knocks, a moment waiting, two more (the rings on the glass come with them). */
export const KNOCK_HITS_S = [0.75, 1.0, 1.25, 2.1, 2.35];
export const KNOCK_S = 3.3;
/** A knock swings this long to either side of its hit. */
const KNOCK_SWING_S = 0.11;

/** How long a pose with an end takes (seconds); the others are held. */
export const HAND_POSE_S: Record<HandPoseKind, number> = {
  stretch: 2.8,
  belly: 2.6,
  carry: Number.POSITIVE_INFINITY,
  read: Number.POSITIVE_INFINITY,
  ledge: CLIMB_TOTAL_S,
  kick: KICK_S,
  jump: JUMP_CROUCH_S + JUMP_SPRING_S,
  knock: KNOCK_S,
  five: 1.4,
  draw: 5.4,
  nose: 4,
  palm: 9,
  rps: Number.POSITIVE_INFINITY,
  shuffle: Number.POSITIVE_INFINITY,
  flinch: 0.9,
  rubEyes: 2.6,
  cover: 2.1,
  wave: 2.3,
  chin: 2.8,
  scratch: 2.4,
  hair: 1.9,
  cross: 3.4,
  lean: 3,
  cheer: 1.3,
  balance: 1.6,
  sigh: 2.4,
  bow: 2.8,
  heart: 3.4,
  waltz: 11,
};

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** How far the hands are in the pose (0 resting, 1 there): eased in, held, eased out at the end. */
export function handWeight(kind: HandPoseKind, t: number): number {
  if (t <= 0) return 0;
  const total = HAND_POSE_S[kind];
  // Caught at once (the hands are on the edge when it hangs), let go once it stands.
  // Kick and jump shape themselves (`kickLift`, `jumpCrouch`): the weight only opens and closes them.
  // A flinch and a cheer jerk up at once; the slow, drowsy ones come up slowly.
  const raise =
    kind === 'ledge' || kind === 'kick' || kind === 'jump'
      ? 0.05
      : kind === 'flinch' || kind === 'cheer'
        ? 0.1
        : kind === 'stretch' || kind === 'rubEyes' || kind === 'lean'
          ? 0.7
          : kind === 'cover'
            ? 0.3
            : 0.4;
  const lower =
    kind === 'ledge' ? 0.15 : kind === 'kick' || kind === 'jump' ? 0.05 : kind === 'stretch' || kind === 'lean' ? 0.6 : kind === 'flinch' ? 0.5 : 0.4;
  if (t >= total) return 0;
  const up = smooth(t / raise);
  return Number.isFinite(total) ? Math.min(up, smooth((total - t) / lower)) : up;
}

/** Pulling up from the edge: 0 while it hangs, 1 once the body is up. */
export const climbLift = (t: number) => smooth((t - CLIMB_HANG_S) / CLIMB_PULL_S);

/** The finger draws from here to there (s); the heart on the pane appears with it. */
export const DRAW_S = [1.5, 3.9] as const;
/** The heart's outline at `u` (0 … 1 around, from the dip at the top): −1 … 1, y up. */
export function heartAt(u: number): { x: number; y: number } {
  const a = u * Math.PI * 2;
  const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
  return { x: Math.sin(a) ** 3, y: (y + 2.5) / 16 };
}
/** How far the finger is around the heart. */
export const drawn = (t: number) => Math.min(1, Math.max(0, (t - DRAW_S[0]) / (DRAW_S[1] - DRAW_S[0])));

/** Clapping hands: they meet then. */
export const FIVE_HIT_S = 0.65;
/** The clapping hand: 0 drawn back, 1 at the other one's. */
export const fivePress = (t: number) => smooth((t - 0.4) / (FIVE_HIT_S - 0.4)) * (1 - 0.5 * smooth((t - 0.85) / 0.3));

/** The knocking hand: 0 drawn back, 1 on the glass. */
export const knockPress = (t: number) =>
  Math.max(...KNOCK_HITS_S.map((hit) => smooth(1 - Math.abs(t - hit) / KNOCK_SWING_S)));

/** Stretching, the body leans back a little at the top (0…1). */
export const stretchArch = (t: number) => handWeight('stretch', t) * smooth((t - 0.5) / 0.8);

/** The stamp: the knee comes up, then the foot goes down hard just before `KICK_HIT_S` (0 … 1). */
export const kickLift = (t: number) =>
  t < KICK_HIT_S - 0.1 ? smooth((t - 0.04) / (KICK_HIT_S - 0.14)) : 1 - smooth((t - (KICK_HIT_S - 0.1)) / 0.1);

/** Before a jump: down into a crouch until take-off, then straight again while it rises (0 … 1). */
export const jumpCrouch = (t: number) =>
  t < JUMP_CROUCH_S ? smooth(t / JUMP_CROUCH_S) : 1 - smooth((t - JUMP_CROUCH_S) / JUMP_SPRING_S);

/** One beat of the count in rock-paper-scissors (s; the game's panel counts as fast). */
export const RPS_BEAT_S = 0.8;
/** The fist counting: up and down once per beat (0 down … 1 up), still once the hand is shown. */
export const rpsPump = (t: number, shape: RpsShape | undefined) =>
  shape && shape !== 'fist' ? 0 : Math.abs(Math.sin((Math.PI * t) / RPS_BEAT_S));

/** The fingers bent in a shape: the four of the fist, none for paper, ring and little for scissors. */
export function rpsCurled(shape: RpsShape | undefined): string[] {
  if (shape === 'paper') return [];
  if (shape === 'scissors') return ['Ring', 'Little'];
  return ['Index', 'Middle', 'Ring', 'Little'];
}

/** Shuffling cups: the hands slide past each other once per swap (−1 … 1, the left hand's way; the right goes the other). */
export const shuffleSway = (t: number, pace = 0.4) => Math.sin((Math.PI * t) / Math.max(0.1, pace));

/** The flinch's knee give and the cheer's bounce (0 … 1): a quick dip, up again. */
export const kneeDip = (kind: HandPoseKind, t: number) =>
  kind === 'flinch'
    ? smooth(t / 0.08) * (1 - smooth((t - 0.12) / 0.35)) * 0.55
    : kind === 'cheer'
      ? Math.max(0, Math.sin((Math.PI * t) / 0.45)) * (1 - smooth((t - 0.8) / 0.3)) * 0.4
      : kind === 'waltz'
        ? // Down on the first beat of each bar.
          handWeight(kind, t) * 0.18 * (0.5 + 0.5 * Math.cos((2 * Math.PI * t) / WALTZ_BAR_S))
        : 0;

/** The waving hand: −1 … 1 sideways, a little over two waves a second. */
export const waveSwing = (t: number) => Math.sin(t * Math.PI * 2 * 2.2);

/** The bow: down, held a moment, up again (0 … 1). */
export const bowBend = (t: number) => smooth((t - 0.25) / 0.7) * (1 - smooth((t - 1.75) / 0.75));

/** The waltz: one bar of three beats takes this long (s). */
export const WALTZ_BAR_S = 1.5;
/** Swaying from side to side, one side per bar (−1 … 1). */
export const waltzSway = (t: number) => Math.sin((Math.PI * t) / WALTZ_BAR_S);
/** The two turns (s): out to the right all the way round, later back again. */
const WALTZ_TURNS_S = [2.4, 6.4] as const;
const WALTZ_TURN_S = 2.4;
/** How far the figure has turned (radians): once round, and back the other way. */
export const waltzTurn = (t: number) =>
  Math.PI * 2 * (smooth((t - WALTZ_TURNS_S[0]) / WALTZ_TURN_S) - smooth((t - WALTZ_TURNS_S[1]) / WALTZ_TURN_S));

/** Drinking from the cup it carries: a sip every so often (s), up at the mouth in the middle of it. */
export const SIP_EVERY_S = 7;
export const SIP_S = 2;
/** The cup: 0 before the chest, 1 at the mouth. */
export const sipLift = (t: number) => {
  const at = (t % SIP_EVERY_S) - (SIP_EVERY_S - SIP_S);
  return smooth(at / 0.6) * (1 - smooth((at - 1.3) / 0.6));
};

/** Tucking the hair: 0 at the cheek, 1 behind the ear. */
export const tuckAt = (t: number) => smooth((t - 0.45) / 0.8);

/** A sigh: the chest rises breathing in (to 1), then sinks below rest breathing out (to −1). */
export const sighLift = (t: number) => smooth(t / 0.9) - 2 * smooth((t - 1.0) / 0.8) + smooth((t - 1.9) / 0.5);
