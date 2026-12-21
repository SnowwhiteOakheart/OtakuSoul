import type { LoopRole, MotionRole } from '../../../utils/avatarGestures';
import type { PetThought } from './petMind';
import type { PetPlanKind } from './petPlans';
import type { PetEvent } from '../../../types/generated/PetEvent';
import type { PetEat } from '../../avatar/eatTimeline';
import type { PetHands } from '../../avatar/handTimeline';
import {
  EDGE_SEAT_POSES,
  FLOOR_SEAT_POSES,
  type EdgeSeatPose,
  type FloorSeatPose,
  type SeatPose,
} from '../../avatar/proceduralBody';
import {
  gripAt,
  hangAnchor,
  RECOVER_PHASES,
  recoverTotal,
  type Hang,
  type HangGrip,
  type Landing,
  type Recover,
} from '../../avatar/hangTimeline';

/**
 * Shapes, timings and small helpers of the desktop pet's behaviour (`petBehavior.ts`, which
 * re-exports all of it): what a frame and a cue look like, where the head and eyes are, and the
 * durations the state machine works with.
 */
export type PetMode = 'idle' | 'walking' | 'sitting' | 'falling' | 'dozing' | 'reacting' | 'dragged' | 'talking';

export type PetAction =
  | 'lookAround'
  | 'yawn'
  | 'hop'
  | 'wave'
  | 'think'
  | 'nod'
  | 'walk'
  | 'sit'
  | 'sitFloor'
  | 'jump'
  | 'visit'
  | 'kick'
  | 'social'
  | 'fidget';

export interface Gaze {
  x: number;
  y: number;
}

export interface PetFrame {
  mode: PetMode;
  /** Face for the moment (VRM expression); null = the mood from the chat. */
  expression: string | null;
  /** Where the figure looks (-1…1); null = after the pointer. */
  gaze: Gaze | null;
  /** Eyelids held down: 0 as usual, 1 shut (asleep); between, drowsy. */
  lids: number;
  /** Extra mouth opening (yawn), 0…1. */
  mouth: number;
  /** A small jump is running. */
  hop: boolean;
  /** Walking direction on the floor: -1 left, 1 right, 0 standing. */
  walk: -1 | 0 | 1;
  /** Walking this many times faster than usual (running in a game of tag). */
  pace: number;
  /** Turn of the figure (radians, positive = towards the right of the screen). */
  turn: number;
  /** Motion loop instead of the idle loop (only plays when the avatar has such a motion). */
  loop: LoopRole | null;
  /**
   * Sitting with a pose of its own (VRM, no motion needed): on the ground, knees drawn up, or on a
   * window's edge with the legs hanging down; null when not (or when a sitting motion plays).
   */
  seat: PetSeat | null;
  /** Konkrete zufällig gewählte Sitzvariante (Boden oder Fensterkante); null wenn nicht sitzend. */
  seatPose: SeatPose | null;
  /** Held up by the user (VRM pose: hangs from where it was grabbed); also while it falls after that. */
  hang: PetHang | null;
  /** Getting up after a hard landing (VRM pose); a new `id` starts it again. */
  recover: PetRecover | null;
  /** Eating what it was fed (see `eatTimeline.ts`); a new `id` starts it again. */
  eat: PetEat | null;
  /** What the hands do (VRM; see `handTimeline.ts`); the pet window draws what they hold. */
  hands: PetHands | null;
  /** A small effect around the figure (hearts, stars, a thought …); a new `id` starts it again. */
  fx: PetFx | null;
  /** Building a sandcastle beside itself while it sits on the ground; a new `id` starts one. */
  build: PetBuild | null;
}

/** Effects drawn around the figure by the pet window (every model format). */
export type PetFxKind = 'hearts' | 'dizzy' | 'sparkle' | 'confetti' | 'thinkFood' | 'thinkPlay' | 'knock' | 'chatter' | 'breath' | 'nose' | 'notes';
export interface PetFx {
  kind: PetFxKind;
  id: number;
}
export interface PetBuild {
  id: number;
  /** Which side of the figure (-1 left, 1 right on screen). */
  side: -1 | 1;
}

export type PetSeat = 'floor' | 'edge';
export { EDGE_SEAT_POSES, FLOOR_SEAT_POSES, type EdgeSeatPose, type FloorSeatPose, type SeatPose };

export type PetGrip = HangGrip;
export type PetHang = Hang;
export type PetLanding = Landing;
export type PetRecover = Recover;
export { gripAt, hangAnchor };

/** How long getting up takes after landing on this (the viewer's pose follows the same timeline). */
export const RECOVER_MS = (kind: Landing) => RECOVER_PHASES[kind].total * 1000;
/** How long this getting up takes (a ragdoll fall first makes it longer). */
export const recoverMs = (recover: Pick<PetRecover, 'kind' | 'ragdoll'>) => recoverTotal(recover) * 1000;

/** The landing's speeds (logical px/s; `side` signed) and the window's height (logical px). */
export interface PetImpact {
  down: number;
  side: number;
  height?: number;
}

/** A drop shorter than this (ms in the air) from the shoulders is landed on the feet without a stumble. */
export const SOFT_FALL_MS = 450;
/** Released without falling: the hanging pose still turns into the landing after this long. */
export const HANG_RELEASE_MS = 250;
/** Folded over the hand, the figure is seen from the side. */
export const HANG_HIP_TURN = 1.2;

/** Where the figure was touched: a stroke on the head or a poke elsewhere. */
export type TouchZone = 'head' | 'body';

/**
 * Lower end of the head in the pet window (share of its height, from the top) with the default
 * framing (`frameFullBody`: top fifth free, figure below); used until the figure reports its own.
 */
export const HEAD_ZONE_END = 0.34;
/** The eyes lie this share of the head line's height (counted from the window top). */
export const EYES_IN_HEAD = 0.8;

/**
 * Where the head ends in the pet window: the figure's own head line (projected from the model,
 * so zoom, lift, turning and chibi heads count), else the default; `drop` when it is drawn lower
 * (sitting).
 */
export const headZoneEnd = (headLine: number | null, drop = 0) => (headLine ?? HEAD_ZONE_END) + drop;

/** A touch at this height (share of the window, from the top) strokes the head or pokes the body. */
export const touchZoneAt = (yShare: number, headEnd: number): TouchZone => (yShare < headEnd ? 'head' : 'body');

/** Height of the eyes (share of the window from the top), where the gaze to the pointer starts. */
export const eyeLine = (headEnd: number) => headEnd * EYES_IN_HEAD;

/** How long a press on a hand lasts before it counts as holding it (shorter is a high five). */
export const HOLD_HAND_MS = 450;

/** One-time things to do this tick. */
/**
 * Lines the behaviour asks for (the caller picks the words): dozing off, waking up, being dragged
 * over the floor by a foot, hanging head down for a while.
 */
export type PetBubbleCue =
  /** Something on the pane (`PetBehavior.pane`), and the user's hand there. */
  | 'breath'
  | 'nose'
  | 'palm'
  | 'palmMet'
  | 'doze'
  | 'wake'
  | 'scrape'
  | 'upsideDown'
  | 'hungry'
  | 'bored'
  | 'stretch'
  | 'dizzy'
  | 'splat'
  | 'elegant'
  | 'dangle'
  | 'caught'
  | 'climbed'
  | 'knock'
  | 'kick'
  /** Tea for two begins, and is drunk up. */
  | 'tea'
  | 'teaOver';

/** Dragged over the floor it complains again after this long (ms, random within). */
export const SCRAPE_GAP_MS: [number, number] = [3500, 6500];
/** Held head down this long (ms) without touching the floor, it says so (once per grab). */
export const UPSIDE_DOWN_MS = 2200;

export type PetCue =
  | { kind: 'gesture'; role: MotionRole }
  | { kind: 'bubble'; text: PetBubbleCue }
  /** Jump to a nearby window's edge; the caller plans it and reports back with `jumped`. */
  | { kind: 'jump' }
  /** Something happened to the figure that it may comment on (the caller decides whether and how often). */
  | { kind: 'event'; event: PetEvent }
  /** Fond of the user: it walks over to the pointer by itself (the caller walks it, see `come`). */
  | { kind: 'visit' }
  /** Standing on a window it gives it a little kick (the caller moves that window, if allowed). */
  | { kind: 'kick'; direction: -1 | 1 }
  /** It wants to do this: the caller looks whether it can (`follow` or `noPlan`). */
  | { kind: 'plan'; plan: PetPlanKind }
  /** A step of its plan: the caller walks it there (`goTo`, then `goalReached`). */
  | { kind: 'walkTo'; x: number }
  /** It bends for the ball; puts it down again (`home`: brought back, else dropped on the way). */
  | { kind: 'take' }
  | { kind: 'give'; home: boolean }
  /** Where it waits for the other pet; `synced` goes on. */
  | { kind: 'sync'; n: number }
  /** The time with the other pet is over (done, or something came in between). */
  | { kind: 'socialOver' }
  /** A step of its plan: onto that window, or down (null); reported back with `jumped` or `planFailed`. */
  | { kind: 'leap'; target: string | null }
  /** It sets out to do this, and why (its needs, `petMind.ts`). */
  | { kind: 'thought'; thought: PetThought }
  /** It did what it had set out to do. */
  | { kind: 'planOver'; plan: PetPlanKind }
  /** It fell: hurled down by the user, or on its own (its window went). */
  | { kind: 'fell'; thrown: boolean }
  /** It played with the user (caught the pointer): counts for the bond. */
  | { kind: 'play' };

/** Landing this fast (logical px/s, down) it is dazed: stars over the head, sitting a while. */
export const HARD_LANDING = 1700;
/** Hitting a screen side this fast in the air (logical px/s) it squashes against it. */
export const WALL_SPLAT = 1300;
/** Thrown sideways at least this fast and landing softly, it lands with a flourish. */
export const ELEGANT_SIDE = 350;
/** How long the stars circle after a hard hit (ms). */
export const DIZZY_MS = 3200;
/** Held by the collar or a hand this long, it says something about it (once per grab). */
export const DANGLE_SAY_MS = 2000;
/** Chasing the pointer gives up after this long. */
export const CHASE_MS = 4500;
/** How a meal went down (see `petBond.ts`): its favourite, not its thing, the same again, fine. */
export type MealTaste = 'favorite' | 'disliked' | 'again' | 'fine';
/** A sandcastle takes this long (it sits at least this long when it builds one). */
export const BUILD_MS = 14_000;

/** Without pointer movement this long, the figure dozes off (shorter when tired or at night). */
export const DOZE_AFTER_MS = 3 * 60_000;

/**
 * What the inner state does to the idle behaviour: hormones (0…100, 50 = neutral, so without
 * the companion's hormones nothing changes) and the time of day.
 */
export interface PetDrive {
  fatigue: number;
  dopamine: number;
  cortisol: number;
  night: boolean;
}

export const NEUTRAL_DRIVE: PetDrive = { fatigue: 50, dopamine: 50, cortisol: 50, night: false };

export { isNightHour } from '../../../utils/dayTime';

/** 0 at neutral or below, 1 at the top of the scale. */
export const above = (value: number) => Math.min(1, Math.max(0, (value - 50) / 50));
/** 0.2 at the bottom of the scale, 1 at neutral, 1.8 at the top. */
export const lift = (value: number) => Math.min(1.8, Math.max(0.2, 1 + ((value - 50) / 50) * 0.8));
/** Without pointer movement this long, the figure looks around on its own. */
export const LOOK_AROUND_AFTER_MS = 4000;
/** Pause between two actions. */
export const ACTION_GAP_MS: [number, number] = [8000, 20_000];
export const REACT_MS = 1400;
export const HOP_MS = 600;
/** A walk lasts this long (random within). */
export const WALK_MS: [number, number] = [3000, 7000];
/** Sitting on a window's edge lasts this long (random within). */
export const SIT_MS: [number, number] = [12_000, 30_000];
/** How far the figure turns into its walking direction (about 50°, the face stays visible). */
export const WALK_TURN = 0.9;
/** Seated, the figure turns to the side (about 75°): seen in profile, the face still a little. */
export const SIT_TURN = 1.3;
/** Turned to the other pet. */
export const SOCIAL_TURN = 0.8;
/** A glance after a window switch lasts this long; the next one waits this long. */
export const GLANCE_MS = 900;
export const GLANCE_GAP_MS = 8000;
/** "Komm her" gives up after this long (target out of reach, e.g. on another floor). */
export const COME_MS = 30_000;
/** Walking to a window's corner to sit there gives up after this long (it sits where it got to). */
export const CORNER_WALK_MS = 15_000;
/** After sitting down at a corner, the menu's seat sends it there again only after this long (no pacing). */
export const CORNER_REST_MS = 10_000;
