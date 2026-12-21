import type { MotionRole } from '../../utils/avatarGestures';
import type { PetPose } from '../../services/desktopPet';
import { withoutEmotionTag } from '../../utils/replyTags';
import { EAT_TOTAL_S, eatMouth, type PetEat } from '../avatar/eatTimeline';
import { HAND_POSE_S, SIP_EVERY_S, waltzTurn, type HandPoseKind, type PetHands, type RpsShape } from '../avatar/handTimeline';
import {
  EDGE_SEAT_POSES,
  FLOOR_SEAT_POSES,
  type EdgeSeatPose,
  type FloorSeatPose,
  type SeatPose,
} from '../avatar/proceduralBody';
import { landingFor, RECOVER_PHASES, recoverClock, type Landing } from '../avatar/hangTimeline';
import type { EdgeCorner } from './petPhysics';
import { leading, pull, reasonFor, serves, type Urges } from './pet/petMind';
import {
  PLAN_FETCH_MS,
  PLAN_GLANCE_MS,
  PLAN_LEAP_MS,
  PLAN_MS,
  PLAN_RETRY_MS,
  PLAN_WALK_MS,
  planSteps,
  planWeights,
  STEP_GAP_MS,
  type PetPlan,
  type PetPlanKind,
  type PlanStep,
  type PetScout,
} from './pet/petPlans';
import { SYNC_WAIT_MS, type SocialAct, type SocialStep } from './pet/petSocial';
import { LIVELINESS_PACE, NEUTRAL_TRAITS, traitsOf, type Liveliness, type Nature, type Traits } from './pet/petTemperament';

/**
 * What the desktop pet does on its own: a small state machine driven by time and by what
 * happens to it (pointer, dragging, pats, chat replies). It only decides; `DesktopPet` turns
 * the frames into gaze, face, mouth and hops, which every model format can show. Gestures are
 * extra: they play only when the figure has a motion for that use.
 *
 * With desktop physics on (`petPhysics.ts`) the figure also walks along the floor and falls
 * when let go in the air; `DesktopPet` reports the floor contact and walls back.
 */
export * from './pet/petBehaviorModel';
import {
  ACTION_GAP_MS,
  BUILD_MS,
  CHASE_MS,
  COME_MS,
  DANGLE_SAY_MS,
  DIZZY_MS,
  DOZE_AFTER_MS,
  ELEGANT_SIDE,
  GLANCE_GAP_MS,
  GLANCE_MS,
  Gaze,
  HANG_HIP_TURN,
  HANG_RELEASE_MS,
  HARD_LANDING,
  HOP_MS,
  LOOK_AROUND_AFTER_MS,
  MealTaste,
  NEUTRAL_DRIVE,
  PetAction,
  PetBuild,
  PetCue,
  PetDrive,
  PetFrame,
  PetFx,
  PetFxKind,
  PetHang,
  PetImpact,
  PetMode,
  PetRecover,
  PetSeat,
  REACT_MS,
  SCRAPE_GAP_MS,
  SIT_MS,
  SIT_TURN,
  SOCIAL_TURN,
  CORNER_REST_MS,
  CORNER_WALK_MS,
  SOFT_FALL_MS,
  TouchZone,
  UPSIDE_DOWN_MS,
  WALK_MS,
  WALK_TURN,
  WALL_SPLAT,
  above,
  lift,
  recoverMs,
} from './pet/petBehaviorModel';


const DURATION: Record<PetAction, number> = {
  lookAround: 3600,
  yawn: 2200,
  hop: HOP_MS,
  wave: 2500,
  think: 2800,
  nod: 1500,
  walk: WALK_MS[0],
  sit: SIT_MS[0],
  sitFloor: SIT_MS[0],
  jump: 400,
  visit: 400,
  kick: 900,
  social: 1000,
  fidget: 2600,
};

/** Touches within this long belong together: pokes add up, strokes deepen (ms). */
const POKE_MEMORY_MS = 7000;
/** Tea for two lasts four sips. */
export const TEA_MS = SIP_EVERY_S * 4 * 1000;
/** The last share of the time before dozing in which it is visibly sleepy. */
const DROWSY_SHARE = 0.25;
/** Before a walk of its own it looks that way this long (ms). */
const WALK_LOOK_MS = 450;
/** Following a thrown ball with the eyes before it runs (ms). */
const WATCH_MS = 650;
/** It flinches from a pointer shooting past its face at most this often (ms). */
const DODGE_GAP_MS = 15_000;
/** Typing seen at one input poll counts as busy this long (ms; the poll is every 15 s). */
const BUSY_MS = 20_000;
const BUSY_POINTER_REST_MS = 10_000;
/** A loud sound startles it at most this often (ms). */
const STARTLE_GAP_MS = 60_000;
/** Shy at being stared at at most this often (ms). */
const SHY_GAP_MS = 45_000;
/** After waking it stretches this long after the eye rub began (rubbing 2.6 s, standing up 0.9 s, a breath). */
const WAKE_STRETCH_MS = 3900;
/** A sigh breathes out between these (s, see `sighLift` in `handTimeline.ts`). */
const SIGH_OUT_S = [1.0, 1.9] as const;
/** A wobble on a moving window starts at most this often (ms). */
const WOBBLE_GAP_MS = 1400;
/** Rock-paper-scissors: it looks at the hand it shows this long (ms). */
const GAME_HAND_LOOK_MS = 700;
/** Shuffling cups it looks up at the user this long, this often (ms). */
const GAME_CHECK_MS = 450;
const GAME_CHECK_EVERY_MS = 3100;
/** Sulking it turns this far away from the hand that poked it (radians). */
const SULK_TURN = 0.75;

/** How the figure took a touch (`PetBehavior.pat`); the pet window picks the words. */
export type TouchReaction = 'blush' | 'melt' | 'startle' | 'annoyed' | 'sulk' | 'woken';
const PAT_STREAK_MS = 4500;

/** The action it did last counts only this much in the next choice. */
const REPEAT_SHARE = 0.25;

interface RunningAction {
  kind: PetAction;
  start: number;
  end: number;
  /** Look targets of `lookAround`, one per third. */
  gazes?: Gaze[];
  /** Direction of `walk`. */
  direction?: -1 | 1;
  /** A walk of its own starts with a look that way, then the turn, then the first step (ms). */
  setOff?: number;
  /** A walk to the pointer ("Komm her"), ended by `arrived`. */
  come?: boolean;
  /** A walk to the window's corner to sit there: as an action, to read, or kept by the menu. */
  corner?: 'sit' | 'read' | 'kept';
  /** That walk is chasing the pointer (a game): caught at the end. */
  chase?: boolean;
  /** Sitting on the ground it builds a sandcastle. */
  build?: PetBuild;
  /** A step of the plan: the next one follows when it is over. */
  planned?: boolean;
  /** The plan's walk to a place, ended by `goalReached`. */
  goal?: boolean;
  /** Running: this many times the usual walk. */
  pace?: number;
  /** With the other pet: what it does, and on which side that one is. */
  social?: { act: SocialAct; side: -1 | 1; sync?: number };
}

/** It must have stood this long for a drop to count as a fall. */
const STOOD_MS = 3000;

/** The hands in a game with the user (`setGameHands`). */
export type GameHands = { kind: 'rps'; shape: RpsShape } | { kind: 'shuffle'; pace: number; floor?: PetHands['floor'] };

/** Music that is silent for longer than this has ended (ms); the watcher reports every short pause. */
const DANCE_PAUSE_MS = 20_000;

export class PetBehavior {
  private mode: PetMode = 'idle';
  private modeUntil = 0;
  private reactExpression: string | null = null;
  private reactGaze: Gaze | null = null;
  /** Turned away while it reacts (sulking), radians; 0 = as usual. */
  private reactTurn = 0;
  /** Recent pokes and the strokes on the head in a row. */
  private pokes: number[] = [];
  private patStreak = 0;
  private patLast = Number.NEGATIVE_INFINITY;
  private lastPointer: number;
  private nextActionAt: number;
  private action: RunningAction | null = null;
  private hopUntil = 0;
  private talkUntil = 0;
  private speaking = false;
  private cues: PetCue[] = [];
  private idleActions = true;
  private saving = false;
  private music = false;
  private beatUntil = 0;
  /** Dancing because the user asked, until then (0 = not asked). */
  private danceUntil = 0;
  /** Told to stop: it sits this music out, over the gaps between songs too (`DANCE_PAUSE_MS`). */
  private danceRefused = false;
  /** The music (and any asked dance) was last heard then. */
  private musicAt = Number.NEGATIVE_INFINITY;
  private danceAt = Number.NEGATIVE_INFINITY;
  private lastGlance = Number.NEGATIVE_INFINITY;
  private physics = true;
  private grounded = true;
  /** Standing on another window's edge (sitting is only done there, legs over the edge). */
  private onWindow = false;
  /** The nearest corner of that window (from the physics): a VRM sits there, legs over the side. */
  private corner: EdgeCorner | null = null;
  /** When it last sat down at a corner: right after, a step too far starts no new walk. */
  private cornerAt = Number.NEGATIVE_INFINITY;
  private sitMotion = false;
  /** The figure can sit down on the ground by itself (VRM: a pose of its own). */
  private floorSit = false;
  /** Playing on the ground (the shell game): seated cross-legged facing the user (`setFloorGame`). */
  private floorGame = false;
  /** Posture chosen in the menu: `auto` decides itself, `stand` never walks or sits, `sit` stays seated. */
  private pose: PetPose = 'auto';
  /** Which way it turns while seated (chosen anew each time it sits down). */
  private sitSide: -1 | 1 = 1;
  /** Zufällig gewählte Boden- und Kanten-Sitzhaltung beim Hinsetzen. */
  private floorPose: FloorSeatPose = 'hugKnees';
  private edgePose: EdgeSeatPose = 'dangle';
  private nextPoseShiftAt = Number.POSITIVE_INFINITY;
  /** A window's edge is within jumping reach. */
  private canJump = false;
  /** In the air by its own jump (a happy leap, not a startled fall). */
  private leaping = false;
  private drive: PetDrive = NEUTRAL_DRIVE;
  private dancingNow = false;
  /** Peeking in from a screen side: stays there, no walking off by itself. */
  private peeking = false;
  /** The menu is open around the figure: no new idle actions (see `attend`). */
  private attending = false;
  /** Held up (and falling afterwards) by this grip. */
  private hang: PetHang | null = null;
  /** Let go at this time (still hanging until it falls or lands). */
  private releasedAt: number | null = null;
  private fallStart = 0;
  private recovering: (PetRecover & { start: number }) | null = null;
  /** Eating right now (since `start`), and the last meal's number. */
  private eating: (PetEat & { start: number; taste: MealTaste }) | null = null;
  private eatId = 0;
  /** Held by a foot near the floor (lying or at an angle) and when it last moved along it. */
  private groundDrag = false;
  private groundMovedAt = Number.NEGATIVE_INFINITY;
  private nextScrapeAt = 0;
  /** Since when it hangs head down off the floor, and whether it said so in this grab. */
  private upsideSince: number | null = null;
  private upsideSaid = false;
  private recoverId = 0;
  /** Since when it is held up (for saying something while dangling), and whether it said it. */
  private dragSince = 0;
  private dangleSaid = false;
  /** Tea for two: the cup's pose id and when it is drunk up. */
  private tea: { id: number; until: number } | null = null;
  /** A timed hand pose (stretch, belly, ledge) and the held ones (letter, book) with their ids. */
  private handPose: (PetHands & { start: number }) | null = null;
  private handId = 0;
  private carryId: number | null = null;
  /** The hands in a game with the user (rock-paper-scissors, the shell game) and their pose id. */
  private gameHands: (GameHands & { id: number }) | null = null;
  private lastDodge = Number.NEGATIVE_INFINITY;
  private lastWobble = Number.NEGATIVE_INFINITY;
  private lastStartle = Number.NEGATIVE_INFINITY;
  private lastShy = Number.NEGATIVE_INFINITY;
  /** Woken on the ground: seated until then. */
  private bedUntil = Number.NEGATIVE_INFINITY;
  /** Up again after a doze: when it stretches (VRM). */
  private stretchAt = Number.POSITIVE_INFINITY;
  /** Until then the user is busy typing. */
  private busyUntil = Number.NEGATIVE_INFINITY;
  /** When the hand in rock-paper-scissors was shown. */
  private shownAt = Number.NEGATIVE_INFINITY;
  /** Where the user points in a game at the pet (a cup). */
  private gameLook: Gaze | null = null;
  /** The ball in its hands (the hands' pose id), and whether it got home with it. */
  private ballId: number | null = null;
  private ballHome = false;
  /** Until then its hand on the pane waits for the user's. */
  private palmUntil = 0;
  private readId: number | null = null;
  /** The effect showing, until when. */
  private fx: (PetFx & { until: number }) | null = null;
  private fxId = 0;
  private buildId = 0;
  /** Bond level with the user (0…5, see `petBond.ts`): fonder figures wave, visit and glow more. */
  private affection = 0;
  /** Pomodoro focus: it sits down with a book, no other idle actions, no dozing. */
  private focus = false;
  /** Shown over a fullscreen game: it keeps still and quiet (`setGame`). */
  private game = false;
  /** May kick the window it stands on (the user allowed moving windows). */
  private kicks = false;
  /** Sandcastles allowed, and how bored it is (0…1): bored, it builds more often. */
  private builds = true;
  private boredom = 0;
  /** Hit hard: the stars circle until then. */
  private dizzyUntil = 0;
  /** Falls as a ragdoll first (see `setRagdoll`). */
  private ragdollOn = false;
  /** Hanging from a window's edge it caught (then pulling itself up). */
  private onLedge = false;
  /** Its temperament and pace (`setNature`); without them it makes no plans. */
  private traits: Traits = NEUTRAL_TRAITS;
  private pace = { plan: 0, pause: 1 };
  /** Its needs (null: none, as for the guest): they weigh what it does, see `petMind.ts`. */
  private urges: Urges | null = null;
  /** Let go by the user and not yet down; since when it stands. */
  private letGo = false;
  private standingSince: number | null = null;
  private stood = false;
  /** What it is up to, step by step, and the kinds that were not possible just now. */
  private plan: PetPlan | null = null;
  private readonly planBlocked = new Map<PetPlanKind, number>();
  /** Since when it stands on a window (it wants down again after a while). */
  private onWindowSince: number | null = null;
  /** The last action it chose by itself: not the same again right away. */
  private lastKind: PetAction | null = null;
  /** The other pet: which side it is on (null: alone), and whether something is going on with it. */
  private peerSide: -1 | 1 | null = null;
  private socialOn = false;
  /** The last time with the other pet ended early. */
  brokeOff = false;

  constructor(
    now: number,
    private readonly random: () => number = Math.random,
  ) {
    this.lastPointer = now;
    this.nextActionAt = now + this.gap();
  }

  private gap() {
    const [min, max] = ACTION_GAP_MS;
    return (min + this.random() * (max - min)) * this.traits.pause * this.pace.pause;
  }

  /** How long it stays seated by itself. */
  private sitMs() {
    return (SIT_MS[0] + this.random() * (SIT_MS[1] - SIT_MS[0])) * this.traits.rest * (this.urges ? 0.7 + 4 * this.urges.rest ** 2 : 1);
  }

  /** The character's nature and how lively the user wants it; from then on it makes plans. */
  setNature(nature: Nature, liveliness: Liveliness) {
    this.traits = traitsOf(nature);
    this.pace = LIVELINESS_PACE[liveliness];
  }

  /** Sitting or asleep: it recovers. */
  get resting(): boolean {
    const seated = this.action?.kind === 'sit' || this.action?.kind === 'sitFloor' || this.keptSeat !== null;
    return this.mode === 'dozing' || (this.mode === 'idle' && seated);
  }

  /** What it needs right now; from then on it chooses by that. */
  setUrges(urges: Urges | null) {
    this.urges = urges;
  }

  /** Wählt zufällig eine Boden- und eine Kanten-Sitzhaltung und plant den nächsten Haltungswechsel. */
  private pickSeatPose(now?: number) {
    this.floorPose = FLOOR_SEAT_POSES[Math.min(FLOOR_SEAT_POSES.length - 1, Math.floor(this.random() * FLOOR_SEAT_POSES.length))]!;
    this.edgePose = EDGE_SEAT_POSES[Math.min(EDGE_SEAT_POSES.length - 1, Math.floor(this.random() * EDGE_SEAT_POSES.length))]!;
    this.nextPoseShiftAt = now !== undefined ? now + 45_000 + this.random() * 25_000 : 0;
  }

  private react(now: number, expression: string | null, ms = REACT_MS, gaze: Gaze | null = null) {
    this.mode = 'reacting';
    this.modeUntil = now + ms;
    this.reactExpression = expression;
    this.reactGaze = gaze;
    this.reactTurn = 0;
    this.action = null;
    this.nextActionAt = Math.max(this.nextActionAt, now + ms + this.gap());
  }

  /** Starts a hand pose with an end (stretching, the belly, the ledge). */
  private startHands(now: number, kind: HandPoseKind, side?: PetHands['side']) {
    this.handId += 1;
    this.handPose = { kind, id: this.handId, start: now, side };
  }

  /**
   * A small bodily reaction: a VRM moves its own body (`kind` – a cheer, a flinch, a wave);
   * figures without the poses hop as before.
   */
  private body(now: number, kind: 'cheer' | 'flinch' | 'wave') {
    // Holding the ball or a letter it keeps it in its hands (the face does the rest).
    if (this.ballId !== null || this.carryId !== null) return;
    if (this.floorSit) this.startHands(now, kind);
    else this.hopUntil = now + HOP_MS;
  }

  /** Pose checks only (`pet:test-hang` with `hands`): starts a pose of the hands as it is. */
  showHands(now: number, kind: HandPoseKind, side?: PetHands['side']) {
    this.startHands(now, kind, side);
  }

  /** Shows an effect for `ms`. */
  private showFx(now: number, kind: PetFxKind, ms: number) {
    this.fxId += 1;
    this.fx = { kind, id: this.fxId, until: now + ms };
  }

  /** Bond level with the user (see `petBond.ts`). */
  setAffection(level: number) {
    this.affection = Math.max(0, Math.min(5, level));
  }

  /** The bond grew a level: delighted, a hop, hearts. */
  levelUp(now: number) {
    if (this.mode === 'dozing') this.mode = 'idle';
    if (this.mode === 'dragged' || this.mode === 'falling') return;
    this.react(now, 'happy', 1800, { x: 0, y: 0.1 });
    this.body(now, 'cheer');
    this.showFx(now, 'hearts', 2600);
    this.cues.push({ kind: 'gesture', role: 'happy' });
  }

  /**
   * The user is (back) here: it wakes, waves and hops; fond of the user (`warm`) hearts go up.
   * The caller says the words (morning, back after a while …).
   */
  greet(now: number, warm: boolean) {
    this.lastPointer = now;
    if (this.mode === 'dozing') this.mode = 'idle';
    if (this.mode === 'dragged' || this.mode === 'falling' || this.onLedge) return;
    this.react(now, 'happy', 1800, { x: 0, y: 0.1 });
    this.body(now, 'wave');
    this.cues.push({ kind: 'gesture', role: 'greeting' });
    if (warm) this.showFx(now, 'hearts', 2400);
  }

  /** Going away (the pet is hidden): a wave goodbye. */
  farewell(now: number) {
    if (this.mode === 'dozing') this.mode = 'idle';
    this.react(now, 'happy', 1500, { x: 0, y: 0.1 });
    if (this.floorSit) this.startHands(now, 'wave');
    this.cues.push({ kind: 'gesture', role: 'greeting' });
  }

  /** A pomodoro phase or timer is done: delighted, a hop and confetti. */
  celebrate(now: number) {
    this.lastPointer = now;
    if (this.mode === 'dozing') this.mode = 'idle';
    if (this.mode === 'dragged' || this.mode === 'falling' || this.onLedge) return;
    this.react(now, 'happy', 1800, { x: 0, y: 0.1 });
    this.body(now, 'cheer');
    this.showFx(now, 'confetti', 2400);
    this.cues.push({ kind: 'gesture', role: 'happy' });
  }

  /**
   * Hungry or bored: a hint now and then – it looks over, rubs its belly or thinks of playing
   * (never sad, nothing is taken away). Only when it is idle; false when it could not now.
   */
  hint(now: number, need: 'hunger' | 'boredom', ownWords = false): boolean {
    if (this.mode !== 'idle' || this.attending || this.focused || this.peeking || this.action?.come) return false;
    this.react(now, need === 'hunger' ? 'relaxed' : 'neutral', 3200, { x: 0, y: 0.15 });
    if (need === 'hunger') this.startHands(now, 'belly');
    // Bored, a VRM sighs (the chest rises, the head sinks breathing out); the others hop.
    else if (this.floorSit) this.startHands(now, 'sigh');
    else this.hopUntil = now + HOP_MS;
    this.showFx(now, need === 'hunger' ? 'thinkFood' : 'thinkPlay', 3600);
    if (!ownWords) this.cues.push({ kind: 'bubble', text: need === 'hunger' ? 'hungry' : 'bored' });
    return true;
  }

  /**
   * Nobody has paid it any attention for a while: it turns to the user and knocks on the screen
   * from inside, as on a pane of glass. Only standing and with nothing else in mind; false when
   * it could not now. Figures without poses of their own wave instead.
   */
  knock(now: number, ownWords = false): boolean {
    const busy = this.attending || this.focused || this.peeking || this.saving || !this.idleActions || this.danceUntil > 0 || this.plan || this.action?.come;
    if (this.mode !== 'idle' || busy || !this.grounded || this.keptSeat) return false;
    this.react(now, 'happy', HAND_POSE_S.knock * 1000, { x: 0, y: 0.1 });
    if (this.floorSit) this.startHands(now, 'knock');
    else this.cues.push({ kind: 'gesture', role: 'greeting' });
    this.showFx(now, 'knock', HAND_POSE_S.knock * 1000);
    if (!ownWords) this.cues.push({ kind: 'bubble', text: 'knock' });
    return true;
  }

  /**
   * Something on the pane between it and the user: breathes on it and draws a heart, presses its
   * nose flat, or lays its hand on it and waits for the user's (`palmMet`). As `knock`, false when
   * it could not now. The last two need a figure with poses of its own.
   */
  pane(now: number, kind: 'breath' | 'nose' | 'palm'): boolean {
    const busy = this.attending || this.focused || this.peeking || this.saving || !this.idleActions || this.danceUntil > 0 || this.plan || this.action?.come;
    if (this.mode !== 'idle' || busy || !this.grounded || this.keptSeat || (kind !== 'breath' && !this.floorSit)) return false;
    const pose = kind === 'breath' ? 'draw' : kind;
    const ms = HAND_POSE_S[pose] * 1000;
    this.react(now, kind === 'nose' ? 'relaxed' : 'happy', ms, kind === 'breath' ? { x: -0.35, y: -0.05 } : { x: 0, y: 0 });
    if (this.floorSit) this.startHands(now, pose);
    if (kind !== 'palm') this.showFx(now, kind, ms);
    this.palmUntil = kind === 'palm' ? now + ms - 600 : 0;
    this.cues.push({ kind: 'bubble', text: kind });
    return true;
  }

  /**
   * Something the bond brought (`petUnlocks.ts`): a bow, the big heart, their dance or tea for two.
   * False when it cannot now (carried, busy, in focus …, or seated for good and the pose needs its
   * legs). The first three need a figure with poses of its own.
   */
  treat(now: number, kind: 'bow' | 'heart' | 'ourDance' | 'tea'): boolean {
    const busy =
      this.attending || this.focused || this.floorGame || this.gameHands || this.peeking || this.eating || this.recovering || this.ballId !== null || this.carryId !== null || this.action?.come;
    if (busy || !this.grounded || this.onLedge || this.mode === 'dragged' || this.mode === 'falling') return false;
    if (kind !== 'tea' && !this.floorSit) return false;
    if ((kind === 'bow' || kind === 'ourDance') && this.keptSeat && !this.tea) return false;
    this.lastPointer = now;
    this.plan = null;
    this.danceUntil = 0;
    this.tea = null;
    if (kind === 'tea') {
      this.mode = 'idle';
      this.action = null;
      this.handPose = null;
      this.handId += 1;
      this.tea = { id: this.handId, until: now + TEA_MS };
      this.sitSide = this.seatSide();
      this.pickSeatPose(now);
      this.nextActionAt = now + TEA_MS + this.gap();
      this.cues.push({ kind: 'bubble', text: 'tea' });
      return true;
    }
    const pose = kind === 'ourDance' ? 'waltz' : kind;
    const ms = HAND_POSE_S[pose] * 1000;
    this.react(now, 'happy', ms, kind === 'bow' ? null : { x: 0, y: 0.05 });
    this.startHands(now, pose);
    if (kind !== 'bow') this.showFx(now, kind === 'heart' ? 'hearts' : 'notes', kind === 'heart' ? 2600 : ms);
    return true;
  }

  /** Tea is over: drunk up together, or something came between. */
  private endTea(now: number) {
    if (!this.tea) return;
    const lost = this.mode === 'dragged' || this.mode === 'falling' || this.focused || this.floorGame || this.danceUntil > 0 || this.action?.kind === 'walk';
    if (!lost && now < this.tea.until) return;
    this.tea = null;
    if (lost) return;
    this.lastPointer = now;
    this.showFx(now, 'hearts', 2600);
    this.cues.push({ kind: 'bubble', text: 'teaOver' }, { kind: 'play' });
  }

  /** Its hand waits on the pane. */
  palmWaits(now: number): boolean {
    return now < this.palmUntil && this.handPose?.kind === 'palm';
  }

  /** The user's pointer met its hand on the pane. */
  palmMet(now: number) {
    if (!this.palmWaits(now)) return;
    this.palmUntil = 0;
    this.showFx(now, 'hearts', 2600);
    this.cues.push({ kind: 'bubble', text: 'palmMet' });
  }

  /** Long at the computer: it stretches demonstratively (the caller suggests a break). */
  stretch(now: number): boolean {
    if ((this.mode !== 'idle' && this.mode !== 'dozing') || this.attending || this.focused) return false;
    this.mode = 'idle';
    this.lastPointer = now;
    this.react(now, 'relaxed', HAND_POSE_S.stretch * 1000, { x: 0, y: 0.45 });
    this.startHands(now, 'stretch');
    this.cues.push({ kind: 'bubble', text: 'stretch' });
    return true;
  }

  /**
   * Pomodoro focus on or off: it sits down (on the ground or an edge, when it can) and reads,
   * starts nothing else and does not doze off; standing figures just hold the book.
   */
  setFocus(on: boolean, now = 0) {
    if (on === this.focus) return;
    this.focus = on;
    if (on) {
      this.handId += 1;
      this.readId = this.handId;
      if (!this.action?.come) this.action = null;
      this.nextActionAt = now;
    } else {
      this.readId = null;
      if (this.action?.kind === 'sitFloor' || this.action?.kind === 'sit') this.action = null;
      this.nextActionAt = Math.max(this.nextActionAt, now + this.gap());
    }
  }

  /**
   * Shown over a fullscreen game (the user called it there): it sits down where it can, starts
   * nothing else and keeps its bubbles to itself, so the game stays in front.
   */
  setGame(on: boolean, now = 0) {
    if (on === this.game) return;
    this.game = on;
    if (on) {
      if (!this.action?.come) this.action = null;
      this.nextActionAt = now;
    } else {
      if (this.action?.kind === 'sitFloor' || this.action?.kind === 'sit') this.action = null;
      this.nextActionAt = Math.max(this.nextActionAt, now + this.gap());
    }
  }

  /** Whether it can sit down on the ground for a game right now (a VRM on the ground, not on a window). */
  get canFloorGame() {
    return this.floorSit && this.grounded && !this.onWindow;
  }

  /**
   * A game on the ground (the shell game): it sits down cross-legged facing the user and starts
   * nothing else until it ends. False when it cannot sit on the ground now (then it plays standing).
   */
  setFloorGame(on: boolean): boolean {
    if (!on) {
      this.floorGame = false;
      return false;
    }
    if (!this.floorGame && !this.canFloorGame) return false;
    this.floorGame = true;
    if (!this.action?.come) this.action = null;
    return true;
  }

  /** In focus or by a game right now (the caller keeps quiet then). */
  /** In focus or a game it makes no noise. */
  get quiet() {
    return this.focused || this.game;
  }

  get focused() {
    return this.focus || this.game;
  }

  /** Carrying a letter (a message from the character): holds it out until the caller is done. */
  setCarry(on: boolean) {
    if (on && this.carryId === null) {
      this.handId += 1;
      this.carryId = this.handId;
    } else if (!on) {
      this.carryId = null;
    }
  }

  /**
   * The hands in a game with the user: rock-paper-scissors (the fist counting, then the hand
   * shown, in the same pose so the hand changes without dropping) or shuffling the cups; null
   * puts them down. Counting starts a new pose, so the fist pumps in time with the game's panel.
   */
  setGameHands(pose: GameHands | null, now = 0) {
    // The moment the hand is shown (it looks at it first, then at the user).
    const shown = pose?.kind === 'rps' && pose.shape !== 'fist';
    const was = this.gameHands?.kind === 'rps' && this.gameHands.shape !== 'fist';
    if (shown && !was) this.shownAt = now;
    if (!pose) this.gameHands = null;
    else if (!this.gameHands || this.gameHands.kind !== pose.kind || (pose.kind === 'rps' && pose.shape === 'fist')) {
      this.handId += 1;
      this.gameHands = { ...pose, id: this.handId };
    } else this.gameHands = { ...pose, id: this.gameHands.id };
  }

  /**
   * Where the eyes go in a game at the pet: shuffling it watches its own hands (the cups), with a
   * quick look up at the user now and then; in rock-paper-scissors it watches the user while
   * counting, then its own hand as it is shown, then the user again. Time-driven, no chance.
   */
  private gameGaze(now: number): Gaze | null {
    if (this.gameLook) return this.gameLook;
    const game = this.gameHands;
    if (!game) return null;
    if (game.kind === 'rps') {
      const shown = game.shape !== 'fist';
      // Its right hand is on the screen's left.
      if (shown && now - this.shownAt < GAME_HAND_LOOK_MS) return { x: -0.25, y: -0.35 };
      return { x: 0, y: 0.02 };
    }
    // A checking look at the user while it mixes.
    if (now % GAME_CHECK_EVERY_MS < GAME_CHECK_MS) return { x: 0, y: 0.02 };
    const floor = game.floor;
    const down = floor ? -0.8 : -0.5;
    if (floor?.ball) return { x: (floor.ball.slot - 1) * 0.35, y: floor.ball.hold ? -0.2 : down };
    const swap = floor?.swap;
    // Over the two cups being swapped (slot 0 on the screen's left).
    return { x: swap ? ((swap[0] + swap[1]) / 2 - 1) * 0.35 : 0, y: down };
  }

  /** The user points at a cup while guessing: the eyes follow (null: done). */
  glanceAtGame(gaze: Gaze | null) {
    this.gameLook = gaze;
  }

  /** Whether it may kick the window it stands on (the user allowed moving windows). */
  setKicks(on: boolean) {
    this.kicks = on;
  }

  /** Traces on (sandcastles), and how bored it is (0…1): bored, it builds more often. */
  setTraces(on: boolean, boredom = 0) {
    this.builds = on;
    this.boredom = boredom;
  }

  /**
   * Hit a screen side flying (thrown): squashed, stars circle. `speed`: logical px/s sideways.
   * Still in the air afterwards, it lands dazed.
   */
  wallHit(now: number, speed: number) {
    if (speed < WALL_SPLAT || this.mode !== 'falling' || this.leaping) return;
    this.dizzyUntil = now + DIZZY_MS;
    this.showFx(now, 'dizzy', DIZZY_MS);
    this.cues.push({ kind: 'bubble', text: 'splat' });
  }

  /**
   * Caught a window's edge in the air: it hangs by its hands, then pulls itself up (the physics
   * moves the window, see `petPhysics.ts`); `false` once it stands on the edge.
   */
  setLedge(on: boolean, now: number) {
    if (on === this.onLedge) return;
    this.onLedge = on;
    if (on) {
      this.leaping = false;
      this.mode = 'reacting';
      this.modeUntil = Number.POSITIVE_INFINITY;
      this.reactExpression = 'surprised';
      this.reactGaze = { x: 0, y: 0.5 };
      this.action = null;
      this.startHands(now, 'ledge');
    } else {
      this.handPose = null;
      this.react(now, 'happy', 1200, { x: 0, y: 0.1 });
      this.cues.push({ kind: 'bubble', text: 'climbed' });
      this.cues.push({ kind: 'gesture', role: 'happy' });
    }
  }

  /** Off the edge without climbing up (the window went, it was re-placed): the hanging just ends. */
  dropLedge(now: number) {
    if (!this.onLedge) return;
    this.onLedge = false;
    this.handPose = null;
    if (this.mode === 'reacting' && this.modeUntil === Number.POSITIVE_INFINITY) this.react(now, 'surprised', 600);
  }

  /** On a window's edge it caught right now. */
  get ledge() {
    return this.onLedge;
  }

  /** The pointer moved somewhere on the desktop. */
  pointer(now: number) {
    this.lastPointer = now;
    if (this.mode === 'dozing') {
      // Woken it is drowsy, not startled: heavy eyes, a hand rubbing them (VRM).
      this.wake(now);
      this.cues.push({ kind: 'bubble', text: 'wake' });
      this.cues.push({ kind: 'event', event: 'woke' });
    }
  }

  /** Lifted up; `hang` says where (only for figures with the hanging pose, see `canHang`). */
  dragStart(now: number, hang: PetHang | null = null) {
    this.lastPointer = now;
    this.leaping = false;
    this.mode = 'dragged';
    this.action = null;
    this.recovering = null;
    this.hang = hang;
    this.releasedAt = null;
    // Lifted while eating: the meal is over (the food is gone with it).
    this.eating = null;
    this.groundDrag = false;
    this.groundMovedAt = Number.NEGATIVE_INFINITY;
    this.nextScrapeAt = 0;
    this.upsideSince = null;
    this.upsideSaid = false;
    this.dragSince = now;
    this.dangleSaid = false;
    this.onLedge = false;
    this.handPose = null;
  }

  /**
   * Held by a foot while the user drags it (from the caller's window moves): `grounded` when the
   * body lies on or leans against the floor, `moving` when it is pulled along it right now. Being
   * scraped over the floor it gets cross and complains now and then; hanging head down a while
   * it says that once.
   */
  dragAlong(now: number, grounded: boolean, moving: boolean) {
    if (this.mode !== 'dragged' || this.hang?.grip !== 'feet') return;
    this.lastPointer = now;
    this.groundDrag = grounded;
    if (grounded) {
      this.upsideSince = null;
      if (!moving) return;
      this.groundMovedAt = now;
      if (now >= this.nextScrapeAt) {
        const [min, max] = SCRAPE_GAP_MS;
        this.nextScrapeAt = now + min + this.random() * (max - min);
        this.cues.push({ kind: 'bubble', text: 'scrape' });
      }
      return;
    }
    this.upsideSince ??= now;
    if (!this.upsideSaid && now - this.upsideSince >= UPSIDE_DOWN_MS) {
      this.upsideSaid = true;
      this.cues.push({ kind: 'bubble', text: 'upsideDown' });
    }
  }

  dragEnd(now: number) {
    this.lastPointer = now;
    if (this.mode === 'dragged') {
      this.react(now, 'relaxed', 900);
      this.cues.push({ kind: 'event', event: 'thrown' });
      this.letGo = true;
      if (this.hang) this.releasedAt = now;
    }
  }

  /** Whether the figure can hang from where it is grabbed (VRM: the same pose support as sitting). */
  get canHang() {
    return this.floorSit;
  }

  /** Lands after hanging: what it hits depends on how it hung; a short drop from the shoulders is nothing. */
  private landFromHang(now: number, airborne: number, impact: PetImpact | null = null) {
    const grip = this.hang?.grip;
    this.hang = null;
    this.releasedAt = null;
    if (!grip || !this.floorSit) return false;
    const kind = landingFor(grip);
    if (kind === 'feet' && airborne < SOFT_FALL_MS) return false;
    this.startRecover(now, kind, impact);
    this.react(now, 'surprised', recoverMs(this.recovering!));
    return true;
  }

  /** Getting up after a landing: as a ragdoll first when switched on (with the landing's speed). */
  private startRecover(now: number, kind: Landing, impact: PetImpact | null) {
    this.recoverId += 1;
    const height = impact?.height && impact.height > 0 ? impact.height : 0;
    const ragdoll =
      this.ragdollOn && kind !== 'feet'
        ? { down: height ? (impact?.down ?? 0) / height : 0, side: height ? (impact?.side ?? 0) / height : 0 }
        : null;
    this.recovering = { kind, id: this.recoverId, start: now, ragdoll };
    this.sitSide = this.random() < 0.5 ? -1 : 1;
    this.pickSeatPose(now);
  }

  /** Falls as a ragdoll before getting up (switch `PetPrefs.ragdoll`, VRM only). */
  setRagdoll(on: boolean) {
    this.ragdollOn = on;
  }

  /**
   * Touched by the user, with memory of the touches just before. On the head it blushes and lowers
   * its eyes; stroked on and on it melts and leans into the hand. Poked it startles, poked again
   * it gets cross and at last turns away sulking with its arms crossed. Asleep it wakes drowsy.
   * `side` is where the touch was (screen: -1 left, 1 right). Returns how it took it (the caller
   * picks the words).
   */
  pat(now: number, zone: TouchZone = 'head', side: -1 | 1 = 1): TouchReaction {
    this.lastPointer = now;
    if (this.mode === 'dozing') {
      this.wake(now);
      return 'woken';
    }
    if (zone === 'head') {
      this.patStreak = now - this.patLast < PAT_STREAK_MS ? this.patStreak + 1 : 1;
      this.patLast = now;
      this.pokes = [];
      if (this.patStreak >= 3) {
        // Stroked on: eyes closed, leaning into the hand.
        this.react(now, 'relaxed', 3000, { x: side * 0.15, y: -0.3 });
        // The figure faces the user: a hand on the right of the screen is at its left.
        if (this.floorSit) this.startHands(now, 'lean', side === 1 ? 'left' : 'right');
        if (this.affection >= 2) this.showFx(now, 'hearts', 2000);
        return 'melt';
      }
      this.react(now, 'blush', 2200, { x: 0, y: -0.35 });
      this.cues.push({ kind: 'gesture', role: 'happy' });
      // Fond of the user, little hearts go up.
      if (this.affection >= 4) this.showFx(now, 'hearts', 2000);
      return 'blush';
    }
    this.pokes = [...this.pokes.filter((at) => now - at < POKE_MEMORY_MS), now];
    // Patient natures take one more before they mind.
    const patience = this.traits.patience > 1.1 ? 1 : 0;
    const count = this.pokes.length - patience;
    if (count >= 4) {
      // Enough: it turns away from the hand, arms crossed, cross for a while.
      this.react(now, 'angry', 3400, { x: -side * 0.55, y: 0.05 });
      this.reactTurn = -side * SULK_TURN;
      if (this.floorSit) this.startHands(now, 'cross');
      this.pokes = [];
      return 'sulk';
    }
    if (count === 3) {
      this.react(now, 'angry', 1500, { x: side * 0.3, y: 0 });
      this.body(now, 'flinch');
      return 'annoyed';
    }
    this.react(now, 'surprised', 900, { x: side * 0.4, y: 0 });
    this.body(now, 'flinch');
    return 'startle';
  }

  /** Woken from a doze: drowsy, a hand rubbing the eyes (VRM), not a startled jump. */
  private wake(now: number) {
    // Asleep on the ground it stays seated while it rubs its eyes, then gets up.
    if (this.mode === 'dozing' && this.sleepsSeated()) this.bedUntil = now + 2600;
    this.react(now, 'relaxed', 2600, { x: 0, y: -0.25 });
    if (this.floorSit) {
      this.startHands(now, 'rubEyes');
      // Properly awake it stretches once, without a word (not the break reminder).
      this.stretchAt = now + WAKE_STRETCH_MS;
    } else this.hopUntil = now + HOP_MS;
  }

  /** Something small with its own hands, chosen by how it feels (`fidget` action). */
  private fidget(now: number) {
    const { fatigue, night } = this.drive;
    const kind =
      this.pick<HandPoseKind>([
        ['rubEyes', 1 + above(fatigue) * 3 + (night ? 2 : 0)],
        ['hair', 2.5],
        ['scratch', 1.5],
        ['cross', 1 + this.boredom * 3],
      ]) ?? 'hair';
    // The hair on either side by turns (no extra chance: the sequence of choices stays as it was).
    this.startHands(now, kind, kind === 'hair' && this.handId % 2 === 0 ? 'left' : undefined);
    return HAND_POSE_S[kind] * 1000;
  }

  /** A quick click on a hand: a high five – delight, a little jump and a wave. */
  highFive(now: number) {
    this.lastPointer = now;
    this.react(now, 'happy', 1500, { x: 0, y: 0.1 });
    this.body(now, 'cheer');
    this.cues.push({ kind: 'gesture', role: 'greeting' });
  }

  /** The character wrote on their own: wakes up, brightens and waves for attention. */
  announce(now: number) {
    this.lastPointer = now;
    if (this.mode === 'dozing') this.mode = 'idle';
    this.react(now, 'happy', 1600, { x: 0, y: 0.1 });
    this.body(now, 'wave');
    this.cues.push({ kind: 'gesture', role: 'greeting' });
  }

  /** Fed something: delighted for a moment, a little hop and a happy gesture. */
  /**
   * Fed something: it brings it to its mouth, takes three bites and chews (`eatTimeline.ts`),
   * looking at it contentedly; when it is finished it is delighted (a hop and a happy gesture).
   */
  eat(now: number, taste: MealTaste = 'fine') {
    this.lastPointer = now;
    if (this.mode === 'dozing') this.mode = 'idle';
    this.eatId += 1;
    this.eating = { id: this.eatId, start: now, taste };
    this.react(now, 'relaxed', EAT_TOTAL_S * 1000, { x: 0, y: -0.25 });
  }

  /** A hand is held (pressed without dragging): it blushes and looks at it until let go. */
  holdHand(now: number) {
    this.lastPointer = now;
    this.mode = 'reacting';
    // Until `releaseHand` (or a drag) ends it; idle actions wait as after any reaction.
    this.modeUntil = Number.POSITIVE_INFINITY;
    this.reactExpression = 'blush';
    this.reactGaze = { x: 0, y: -0.45 };
    this.action = null;
  }

  /** The held hand is let go: a happy moment, then back to normal. */
  releaseHand(now: number) {
    this.lastPointer = now;
    if (this.mode === 'reacting' && this.modeUntil === Number.POSITIVE_INFINITY) this.react(now, 'happy', 1200);
  }

  /** A chat reply is shown for `ms`; the figure attends to it meanwhile. */
  say(now: number, ms: number) {
    this.talkUntil = Math.max(this.talkUntil, now + ms);
    if (this.mode === 'dozing') this.mode = 'idle';
  }

  setSpeaking(speaking: boolean) {
    this.speaking = speaking;
  }

  /** Hormones and time of day: tired figures yawn and doze sooner, lively ones hop and walk more. */
  setDrive(drive: PetDrive) {
    this.drive = drive;
  }

  /** Pointer-free time after which it dozes off. */
  private dozeAfter() {
    const { fatigue, night } = this.drive;
    return DOZE_AFTER_MS * (1 - 0.6 * above(fatigue)) * (night ? 0.5 : 1) * this.traits.awake * (this.urges ? 1.2 - 0.6 * this.urges.rest : 1);
  }

  /**
   * The last stretch before it dozes off (`DROWSY_SHARE` of the time): sleepy face, eyes low, and
   * every few seconds the head sinks and jerks up. Nothing while the user is busy with it.
   */
  private drowsyFace(now: number): Partial<Pick<PetFrame, 'expression' | 'gaze' | 'lids'>> {
    if (this.focus || this.game || this.plan) return {};
    const after = this.dozeAfter();
    const share = (now - this.lastPointer - after * (1 - DROWSY_SHARE)) / (after * DROWSY_SHARE);
    if (share <= 0) return {};
    // A slow wave whose top is sharp: the head sinks, then snaps back.
    const sink = Math.max(0, Math.sin(now / 1500)) ** 6 * Math.min(1, share * 1.5);
    // Heavy lids, nearly shut while the head sinks.
    return { expression: 'neutral', gaze: { x: 0, y: -0.25 - 0.55 * sink }, lids: Math.min(1, share) * (0.35 + 0.55 * sink) };
  }

  /** Music plays on the computer: the figure looks relaxed and nods on the beats. */
  setMusic(playing: boolean) {
    this.music = playing;
  }

  /**
   * The user asked it to dance, music or not: it drops what it was up to and starts nothing else
   * meanwhile. False when it cannot now (carried, falling, in focus or a game).
   */
  dance(now: number, ms: number): boolean {
    if (this.mode === 'dragged' || this.mode === 'falling' || this.focused || this.floorGame || this.onLedge) return false;
    this.lastPointer = now;
    this.plan = null;
    this.action = null;
    this.handPose = null;
    if (this.mode === 'dozing' || (this.mode === 'reacting' && !this.eating && !this.recovering)) this.mode = 'idle';
    this.danceRefused = false;
    this.danceUntil = now + ms;
    return true;
  }

  /** Enough danced, also to the music that plays now. */
  stopDance(now: number) {
    this.danceUntil = 0;
    this.danceAt = Number.NEGATIVE_INFINITY;
    this.danceRefused = this.music;
    this.nextActionAt = Math.max(this.nextActionAt, now + this.gap());
  }

  /** Dancing along with the other pet: goes on until then (only while it still does). */
  keepDancing(now: number, ms: number) {
    if (this.danceUntil > 0) this.danceUntil = now + ms;
  }

  /** It dances because it was asked to (not only to music). */
  get danceAsked() {
    return this.danceUntil > 0;
  }

  /** Told to stop while the music goes on. */
  get sitsOut() {
    return this.danceRefused && this.music;
  }

  /** The user starts something else with it: the dance they asked for is over. */
  dropDance() {
    this.danceUntil = 0;
  }

  /** The dancing is really over, not only a quiet passage or the gap between two songs. */
  danceOver(now: number) {
    return now - this.danceAt > DANCE_PAUSE_MS;
  }

  /** It dances, or will again once it is done talking or looking (asked, or to music). */
  get wantsDance() {
    return this.danceUntil > 0 || (this.music && !this.danceRefused && !this.saving);
  }

  /** A beat of that music. */
  beat(now: number) {
    if (this.music && this.mode === 'idle' && !this.saving) this.beatUntil = now + 200;
  }

  /** Another window came to the front: a quick glance after it (not more often than every 8 s). */
  windowSwitched(now: number, toward: { x: number; y: number } | null = null) {
    // Reading in focus it does not look up (it would get up and sit down anew).
    if (this.mode !== 'idle' || this.saving || this.focused || this.danceUntil > 0 || now - this.lastGlance < GLANCE_GAP_MS) return;
    this.lastGlance = now;
    // Over to where the window is, when the caller knows it; else to one side.
    const gaze = toward ?? { x: (this.random() < 0.5 ? -1 : 1) * 0.7, y: 0.05 };
    this.react(now, null, GLANCE_MS, gaze);
  }

  /**
   * The window it stands on is pulled sideways (`direction` = the way it goes): standing, it
   * throws its arms out (VRM) and looks at its feet, a little alarmed; seated it holds on.
   */
  wobble(now: number, direction: -1 | 1) {
    if (this.mode === 'dragged' || this.mode === 'falling' || this.mode === 'dozing' || this.eating) return;
    if (this.action?.kind === 'sit' || this.keptSeat) return;
    if (now - this.lastWobble < WOBBLE_GAP_MS) return;
    this.lastWobble = now;
    this.react(now, 'surprised', HAND_POSE_S.balance * 1000, { x: -direction * 0.2, y: -0.6 });
    if (this.floorSit) this.startHands(now, 'balance', direction === 1 ? 'left' : 'right');
    else this.hopUntil = now + HOP_MS;
  }

  /**
   * The pointer shot right past its face: it flinches back, now and then (`DODGE_GAP_MS`);
   * seated it only jerks its hands up, it does not get up for it.
   */
  dodge(now: number) {
    if (now - this.lastDodge < DODGE_GAP_MS || this.focused || this.floorGame) return;
    const seated = this.action?.kind === 'sit' || this.action?.kind === 'sitFloor' || this.keptSeat !== null;
    if (this.mode === 'idle' && seated) {
      this.lastDodge = now;
      if (this.floorSit) this.startHands(now, 'flinch');
    } else if (this.mode === 'idle') {
      this.lastDodge = now;
      this.lastPointer = now;
      this.react(now, 'surprised', 700);
      this.body(now, 'flinch');
    }
  }

  /**
   * A sudden loud sound on the computer: awake it jumps (a flinch, wide eyes), asleep it wakes
   * with a start. Not in focus or a game, at most every `STARTLE_GAP_MS`.
   */
  startle(now: number) {
    if (now - this.lastStartle < STARTLE_GAP_MS || this.focused || this.music) return;
    if (this.mode !== 'idle' && this.mode !== 'dozing' && this.mode !== 'sitting') return;
    this.lastStartle = now;
    const seated = this.action?.kind === 'sit' || this.action?.kind === 'sitFloor' || this.keptSeat !== null;
    if (seated && this.mode !== 'dozing') {
      if (this.floorSit) this.startHands(now, 'flinch');
      return;
    }
    this.react(now, 'surprised', 1200, { x: 0, y: 0.15 });
    this.body(now, 'flinch');
  }

  /** Stared at (the pointer rests before its face): shy, it blushes and looks aside, now and then. */
  stared(now: number) {
    if (this.mode !== 'idle' || this.focused || this.attending || now - this.lastShy < SHY_GAP_MS) return;
    if (this.action && this.action.kind !== 'sit' && this.action.kind !== 'sitFloor') return;
    this.lastShy = now;
    // Seated it stays as it is (a reaction would end the sitting).
    if (this.action !== null || this.keptSeat !== null) return;
    this.react(now, 'blush', 2400, { x: (this.sitSide === 1 ? -1 : 1) * 0.5, y: -0.4 });
    if (this.floorSit) this.startHands(now, 'hair');
  }

  /** The user typed (input without the pointer moving): busy, so it keeps quieter a while. */
  userBusy(now: number) {
    // Only when the pointer has rested a while (else it is mouse work, not typing).
    if (now - this.lastPointer > BUSY_POINTER_REST_MS) this.busyUntil = now + BUSY_MS;
  }

  /** Something flies by (a thrown ball): idle, it follows it with its eyes for a moment. */
  watch(now: number, gaze: Gaze) {
    if (this.mode !== 'idle' || this.focused) return;
    this.react(now, 'surprised', WATCH_MS, gaze);
  }

  /** Power-saving: no random actions (dozing and reactions to the user stay). */
  setSaving(on: boolean) {
    this.saving = on;
    if (on && !this.action?.come) this.action = null;
  }

  /** Random actions on or off (pet menu). */
  setIdleActions(on: boolean) {
    this.idleActions = on;
    if (!on) this.action = null;
  }

  /** Gravity and walking on or off (pet menu); without them the figure stays where it is put. */
  setPhysics(on: boolean) {
    this.physics = on;
    if (!on) {
      this.grounded = true;
      this.dropLedge(0);
      if (this.action?.kind === 'walk') this.action = null;
      if (this.mode === 'falling') this.mode = 'idle';
      this.leaping = false;
    }
  }

  /**
   * Floor contact from the physics: leaving it starts a fall, touching it again is a landing.
   * `impact`: the speeds it came down with (logical px/s; `down` falling, `side` sideways): hard
   * it is dazed, thrown sideways and soft it lands with a flourish.
   */
  setGrounded(grounded: boolean, now: number, impact: PetImpact | null = null) {
    if (!this.physics) return;
    const was = this.grounded;
    this.grounded = grounded;
    if (grounded && !was && this.mode === 'falling' && !this.leaping) {
      const hard = (impact !== null && impact.down >= HARD_LANDING) || now < this.dizzyUntil;
      // Put down gently or hopping by itself is no fall; nor is dropping in when the pet opens.
      if (this.letGo ? hard : this.stood) this.cues.push({ kind: 'fell', thrown: this.letGo });
    }
    if (grounded) {
      this.letGo = false;
      this.standingSince ??= now;
    } else if (this.standingSince !== null) {
      this.stood = now - this.standingSince > STOOD_MS;
      this.standingSince = null;
    }
    if (!grounded && this.mode !== 'dragged' && this.mode !== 'falling') {
      this.mode = 'falling';
      this.action = null;
      this.fallStart = now;
    } else if (grounded && !was && this.mode === 'falling') {
      if (this.leaping) {
        this.leaping = false;
        this.react(now, 'happy', 700);
      } else if (this.landFromHang(now, now - this.fallStart, impact)) {
        // The landing is the pose's (no hop, no landing motion over it).
        this.cues.push({ kind: 'event', event: 'landed' });
        if ((impact && impact.down >= HARD_LANDING) || now < this.dizzyUntil) this.showFx(now, 'dizzy', DIZZY_MS);
        return;
      } else if ((impact && impact.down >= HARD_LANDING) || now < this.dizzyUntil) {
        // Dazed: it sits where it landed rubbing its head (VRM), stars circling.
        this.landDazed(now, impact);
        this.cues.push({ kind: 'event', event: 'landed' });
        return;
      } else if (impact && Math.abs(impact.side) >= ELEGANT_SIDE) {
        // Thrown and landed softly: a little flourish, as if it meant to.
        this.react(now, 'happy', 1100, { x: 0, y: 0.1 });
        this.showFx(now, 'sparkle', 1400);
        if (this.random() < 0.5) this.cues.push({ kind: 'bubble', text: 'elegant' });
      } else {
        this.react(now, 'surprised', 700);
        this.hopUntil = now + HOP_MS;
        this.cues.push({ kind: 'event', event: 'landed' });
      }
      this.cues.push({ kind: 'gesture', role: 'land' });
    }
  }

  /** A hard landing: stars, and (VRM) sitting up rubbing its head; others look miserable a moment. */
  private landDazed(now: number, impact: PetImpact | null = null) {
    this.hang = null;
    this.releasedAt = null;
    this.dizzyUntil = Math.max(this.dizzyUntil, now + DIZZY_MS);
    this.showFx(now, 'dizzy', DIZZY_MS);
    this.cues.push({ kind: 'bubble', text: 'dizzy' });
    if (this.floorSit) {
      this.startRecover(now, 'back', impact);
      this.react(now, 'sad', recoverMs(this.recovering!));
    } else {
      this.react(now, 'sad', DIZZY_MS);
    }
  }

  /** Whether it stands on another window's edge (from the physics). */
  setOnWindow(onWindow: boolean, now = 0) {
    this.onWindow = onWindow;
    this.onWindowSince = onWindow ? (this.onWindowSince ?? now) : null;
    if (!onWindow && (this.action?.kind === 'sit' || this.action?.corner)) this.action = null;
    // From the ground onto a window (or back): a seat of the other kind starts over.
    if (onWindow && this.action?.kind === 'sitFloor') this.action = null;
  }

  /** The nearest usable corner of the window it stands on (from the physics). */
  setCorner(corner: EdgeCorner | null) {
    this.corner = corner;
  }

  /** Which way to turn sitting down: outward at a window's corner, else either way. */
  private seatSide(): -1 | 1 {
    const corner = this.corner;
    if (this.floorSit && this.onWindow && corner?.toward === 0) return corner.outward;
    return this.random() < 0.5 ? -1 : 1;
  }

  /**
   * Sitting down on a window's edge (a VRM, its legs hang): first a walk to the nearest corner,
   * so the legs hang over the side and not in front of the window. False when it is there already.
   */
  private toCorner(now: number, then: NonNullable<RunningAction['corner']>): boolean {
    const corner = this.corner;
    if (!this.floorSit || !this.onWindow || !corner || corner.toward === 0) return false;
    if (then === 'kept' && now - this.cornerAt < CORNER_REST_MS) return false;
    this.action = { kind: 'walk', start: now, end: now + CORNER_WALK_MS, direction: corner.toward, corner: then };
    return true;
  }

  /** At the corner (or given up on it): it sits down there, turned outward. */
  private atCorner(now: number) {
    const action = this.action;
    if (!action?.corner) return;
    this.action = null;
    this.cornerAt = now;
    // Facing out over the corner's side (not the way it last walked: it may have stepped back).
    this.sitSide = this.corner?.outward ?? action.direction ?? this.sitSide;
    if (!this.onWindow) return;
    if (action.corner === 'kept') return;
    this.pickSeatPose(now);
    const end = action.corner === 'read' ? Number.POSITIVE_INFINITY : now + this.sitMs();
    this.action = { kind: 'sit', start: now, end, planned: action.planned };
    if (action.corner === 'sit') this.cues.push({ kind: 'event', event: 'sat' });
  }

  /** Whether a window's edge is within jumping reach (from the physics). */
  setCanJump(canJump: boolean) {
    this.canJump = canJump;
  }

  /** The caller started the planned jump: a hop to take off, then a happy leap until it lands. */
  jumped(now: number) {
    this.lastPointer = now;
    this.leaping = true;
    // A VRM crouched and springs off by itself; the others hop.
    if (!this.floorSit) this.hopUntil = now + HOP_MS;
    this.nextActionAt = now + this.gap();
    if (this.plan?.steps[0]?.do === 'leap') this.stepDone(now);
  }

  /** Whether the avatar has a sitting motion; without one it never sits. */
  setSitMotion(available: boolean) {
    this.sitMotion = available;
    if (!available && !this.floorSit && this.action?.kind === 'sit') this.action = null;
  }

  /** Posture from the menu; a chosen one ends what the figure was doing by itself. */
  setPose(pose: PetPose) {
    if (pose === 'sit' && this.pose !== 'sit') {
      this.sitSide = this.seatSide();
      this.pickSeatPose();
    }
    this.pose = pose;
    const own = this.action?.kind;
    if (pose !== 'auto' && (own === 'walk' || own === 'sit' || own === 'sitFloor') && !this.action?.come) this.action = null;
  }

  /** Seated because the menu says so (and the figure can): on a window's edge or the ground. */
  private get keptSeat(): PetSeat | null {
    if (this.floorGame && this.floorSit && this.grounded && !this.onWindow) return 'floor';
    if (this.tea && this.floorSit && this.grounded) return this.onWindow ? 'edge' : 'floor';
    if (this.pose !== 'sit' || this.danceUntil > 0 || !this.floorSit || !this.grounded || this.action?.kind === 'walk') return null;
    return this.onWindow ? 'edge' : 'floor';
  }

  /** Turn of a seated figure: to its side. */
  private seatTurn(seat: PetSeat | null): number {
    if (this.floorGame) return 0;
    return seat ? this.sitSide * SIT_TURN : 0;
  }

  /** Whether the figure can sit on the ground (a VRM pose); without it, it only sits on edges. */
  setFloorSit(available: boolean) {
    this.floorSit = available;
    if (!available && this.action?.kind === 'sitFloor') this.action = null;
    if (!available && !this.sitMotion && this.action?.kind === 'sit') this.action = null;
  }

  /** The figure ran into a side wall (-1 left, 1 right): a walk that way turns around. */
  bumped(wall: -1 | 1, now = 0) {
    const action = this.action;
    if (action?.kind !== 'walk' || action.direction !== wall) return;
    // The window's end: the corner it walked to for sitting.
    if (action.corner) return this.atCorner(now);
    // As near to the plan's place as it gets.
    if (action.goal) return this.goalReached(now);
    // Called over but blocked: it stops at the wall and greets from there.
    if (action.come) this.arrived(now);
    else action.direction = wall === 1 ? -1 : 1;
  }

  /**
   * "Komm her": walks that way until `arrived` (with physics, standing). Returns false when it
   * cannot walk now (dragged, falling, physics off); the caller then moves it otherwise.
   */
  come(now: number, direction: -1 | 1, chase = false): boolean {
    if (!this.physics || !this.grounded || this.mode === 'dragged' || this.mode === 'falling' || this.onLedge) return false;
    // A game needs a free figure: not while it eats, gets up, reads or is busy otherwise.
    if (chase && (this.mode !== 'idle' || this.focused || this.peeking || this.attending || this.action?.come)) return false;
    this.lastPointer = now;
    this.mode = 'idle';
    this.talkUntil = 0;
    this.plan = null;
    this.action = { kind: 'walk', start: now, end: now + (chase ? CHASE_MS : COME_MS), direction, come: true, chase };
    return true;
  }

  /** Walking to the pointer right now. */
  get coming(): boolean {
    return !!this.action?.come;
  }

  /** At the pointer (or there by a jump): ends the walk with a hop and a wave (caught it, in a chase). */
  arrived(now: number) {
    this.lastPointer = now;
    if (this.action?.chase) {
      this.action = null;
      this.react(now, 'happy', 1300, { x: 0, y: 0.2 });
      this.body(now, 'cheer');
      this.cues.push({ kind: 'bubble', text: 'caught' });
      this.cues.push({ kind: 'gesture', role: 'happy' });
      this.cues.push({ kind: 'play' });
      this.nextActionAt = now + this.gap();
      return;
    }
    if (this.action?.come) this.action = null;
    if (this.mode === 'dozing') this.mode = 'idle';
    this.nextActionAt = now + this.gap();
    this.body(now, 'wave');
    this.cues.push({ kind: 'gesture', role: 'greeting' });
  }

  /** Free to do as it likes: nothing the user chose or is doing with it speaks against a plan. */
  private get free() {
    return (
      this.pace.plan > 0 &&
      !this.tea &&
      this.idleActions &&
      !this.saving &&
      !this.focused &&
      !this.peeking &&
      this.pose === 'auto' &&
      this.physics &&
      // Dancing it stays where it is.
      !this.music &&
      this.danceUntil === 0
    );
  }

  /** Sometimes it sets its mind on something instead of a single action; false when it does not now. */
  private considerPlan(now: number): boolean {
    if (!this.free || !this.grounded || this.onLedge) return false;
    const weights = planWeights(
      {
        onWindow: this.onWindow,
        windowMs: this.onWindowSince === null ? 0 : now - this.onWindowSince,
        floorSit: this.floorSit,
        fatigue: above(this.drive.fatigue),
        night: this.drive.night,
      },
      this.traits,
      this.urges,
    ).filter(([kind, weight]) => weight > 0 && now >= (this.planBlocked.get(kind) ?? 0));
    // A strong need it can plan for makes it set out sooner; one it cannot (tired up on a window) rather sits down.
    const lead = this.urges && leading(this.urges);
    const helps = !lead || weights.some(([kind]) => serves(kind, lead));
    const chance = this.pace.plan * this.traits.eager * (lead ? (helps ? 1.25 : 0.25) : 1);
    if (this.random() >= Math.min(0.85, chance)) return false;
    const kind = this.pick(weights);
    if (!kind) return false;
    this.cues.push({ kind: 'plan', plan: kind });
    // The caller answers right after this tick; without an answer it goes on as usual.
    this.nextActionAt = now + 1000;
    return true;
  }

  /** Off to its favourite place to sit there (it wakes up for it); false when it cannot now. */
  settle(): boolean {
    if (!this.free || !this.floorSit || this.onWindow || !this.grounded || this.plan || this.attending) return false;
    if (this.mode === 'dozing') this.mode = 'idle';
    if (this.mode !== 'idle' || this.action) return false;
    this.cues.push({ kind: 'plan', plan: 'nest' });
    return true;
  }

  /** The caller found what the plan needs: off it goes. */
  follow(now: number, kind: PetPlanKind, scout: PetScout) {
    // Meanwhile it may have set out after the ball or with the other pet.
    if (this.mode !== 'idle' || this.action || this.plan || !this.free) return;
    this.plan = { kind, steps: planSteps(kind, scout, this.random), readyAt: now, until: now + PLAN_MS };
    this.cues.push({ kind: 'thought', thought: { what: kind, need: reasonFor(this.urges, kind), because: scout.because } });
  }

  /** Where the other pet is (null: none): now and then it looks over. */
  setPeer(side: -1 | 1 | null) {
    this.peerSide = side;
  }

  /** It would join the other pet right now. */
  get sociable(): boolean {
    const busy = this.action?.come || this.action?.chase || this.action?.build;
    return this.free && this.mode === 'idle' && this.grounded && !this.onLedge && !this.plan && !this.attending && !busy;
  }

  /** It could run after the ball right now (also while music plays: the user asked for it). */
  get playful(): boolean {
    return this.willing && this.mode === 'idle' && this.grounded && !this.onLedge && !this.attending && this.plan?.kind !== 'fetch';
  }

  /** A fetch goes on where its own plans would not: to music, on battery, calm or not. */
  private get willing() {
    return this.physics && this.idleActions && !this.focused && !this.peeking && this.pose !== 'sit';
  }

  /** After the ball: down to the ground (`down`), there, and back with it to where it was thrown from. */
  fetch(now: number, down: PlanStep[], ball: number, home: number): boolean {
    if (!this.playful) return false;
    this.danceUntil = 0;
    const pace = 1.9 + this.traits.eager * 0.5;
    this.action = null;
    this.ballHome = false;
    this.plan = {
      kind: 'fetch',
      steps: [...down, { do: 'walk', x: ball, pace }, { do: 'glance', gaze: { x: 0, y: -0.9 } }, { do: 'take' }, { do: 'walk', x: home, pace: pace * 0.75 }],
      readyAt: now,
      until: now + PLAN_MS,
    };
    return true;
  }

  /** The ball is in its hands now, or no longer. */
  holdBall(on: boolean) {
    if (on) this.handId += 1;
    this.ballId = on ? this.handId : null;
  }

  /** The user has the ball again, or it is out of reach: no more running after it. */
  dropFetch(now: number) {
    if (this.plan?.kind !== 'fetch') return;
    this.plan = null;
    if (this.action?.planned) this.action = null;
    this.nextActionAt = now + this.gap();
  }

  /** Something with the other pet: works these steps off like a plan; false when it cannot now. */
  meet(now: number, steps: SocialStep[]): boolean {
    if (!this.sociable || this.danceUntil > 0) return false;
    this.action = null;
    this.plan = { kind: 'social', steps: [...steps], readyAt: now, until: now + PLAN_MS };
    this.socialOn = true;
    this.brokeOff = true;
    return true;
  }

  /** The other pet is at this `sync` step too: on with it. */
  synced(now: number, n: number) {
    if (this.plan?.kind === 'social' && this.action?.social?.sync === n) this.stepDone(now);
  }

  /** The other pet is gone or busy: back to its own things. */
  partWays(now: number) {
    if (this.plan?.kind !== 'social') return;
    this.plan = null;
    if (this.action?.planned) this.action = null;
    this.nextActionAt = now + this.gap();
  }

  /** That plan is not possible here: something else, and not again for a while. */
  noPlan(now: number, kind: PetPlanKind) {
    this.planBlocked.set(kind, now + PLAN_RETRY_MS);
    this.nextActionAt = now;
  }

  /** A step did not work (the window went, the place is out of reach): it gives up, wondering. */
  planFailed(now: number) {
    const plan = this.plan;
    if (!plan) return;
    this.plan = null;
    if (plan.kind !== 'social' && plan.kind !== 'fetch') this.planBlocked.set(plan.kind, now + PLAN_RETRY_MS);
    this.action = null;
    if (this.mode === 'idle') this.perform(now, 'think');
  }

  /** What it is up to right now (null = nothing in particular). */
  get planning(): PetPlanKind | 'social' | 'fetch' | null {
    return this.plan?.kind ?? null;
  }

  /** On its way to the plan's place. */
  get heading(): boolean {
    return !!this.action?.goal;
  }

  /** The caller walks it to the plan's place: this way, until `goalReached`. */
  goTo(now: number, direction: -1 | 1) {
    const step = this.plan?.steps[0];
    if (step?.do !== 'walk' || this.mode !== 'idle') return;
    // The ball may lie two screens away.
    const limit = this.plan?.kind === 'fetch' ? PLAN_FETCH_MS : PLAN_WALK_MS;
    this.action = { kind: 'walk', start: now, end: now + limit, direction, goal: true, planned: true, pace: step.pace };
  }

  goalReached(now: number) {
    if (this.plan?.steps[0]?.do === 'walk') this.stepDone(now);
  }

  /** The plan's step is over: a breath, then the next one; after the last it is free again. */
  private stepDone(now: number) {
    const plan = this.plan;
    if (!plan) return;
    this.action = null;
    plan.steps.shift();
    const [min, max] = STEP_GAP_MS;
    // With the other pet it keeps time.
    plan.readyAt = plan.kind === 'social' || plan.kind === 'fetch' ? now : now + min + this.random() * (max - min);
    if (plan.steps.length === 0) {
      if (plan.kind === 'social') this.brokeOff = false;
      if (plan.kind === 'fetch') this.ballHome = true;
      if (plan.kind !== 'social' && plan.kind !== 'fetch') this.cues.push({ kind: 'planOver', plan: plan.kind });
      this.plan = null;
      this.nextActionAt = now + this.gap();
    }
  }

  /** Starts the plan's current step (again, when something came in between). */
  private nextStep(now: number) {
    const step = this.plan?.steps[0];
    if (!step || now < this.plan!.readyAt || !this.grounded || this.onLedge) return;
    switch (step.do) {
      case 'glance':
        this.action = { kind: 'lookAround', start: now, end: now + PLAN_GLANCE_MS, gazes: [step.gaze, step.gaze, step.gaze] };
        break;
      case 'walk':
        // Stands until the caller answers with `goTo` or `goalReached`.
        this.action = { kind: 'walk', start: now, end: now + 1000, direction: undefined };
        this.cues.push({ kind: 'walkTo', x: step.x });
        break;
      case 'leap':
        if (this.floorSit) this.startHands(now, 'jump');
        this.action = { kind: 'jump', start: now, end: now + PLAN_LEAP_MS };
        this.cues.push({ kind: 'leap', target: step.target });
        break;
      case 'take':
        this.action = { kind: 'nod', start: now, end: now + 500 };
        this.cues.push({ kind: 'take' });
        break;
      case 'sync':
        this.action = { kind: 'social', start: now, end: now + SYNC_WAIT_MS, social: { act: 'look', side: step.side, sync: step.n } };
        this.cues.push({ kind: 'sync', n: step.n });
        break;
      case 'social':
        this.playAlong(now, step.act, step.ms, step.side);
        break;
      case 'act':
        this.perform(now, step.action);
        break;
      case 'rest':
        if (this.onWindow && (this.sitMotion || this.floorSit)) this.perform(now, 'sit');
        else this.perform(now, !this.onWindow && this.floorSit ? 'sitFloor' : 'lookAround');
        break;
    }
    if (this.action) this.action.planned = true;
  }

  /** What it does with the other pet now: its gesture, hop, hands and effects. */
  private playAlong(now: number, act: SocialAct, ms: number, side: -1 | 1) {
    this.action = { kind: 'social', start: now, end: now + ms, social: { act, side } };
    if (act === 'wave') this.cues.push({ kind: 'gesture', role: 'greeting' });
    if (act === 'laugh') this.body(now, 'cheer');
    if (act === 'startled') this.body(now, 'flinch');
    if (act === 'laugh') this.cues.push({ kind: 'gesture', role: 'happy' });
    if (act === 'talk') this.showFx(now, 'chatter', ms);
    if (act === 'fond') this.showFx(now, 'hearts', 2000);
    if (act === 'five') {
      // The arm nearer to the viewer; figures without the pose hop up to it.
      if (this.floorSit) this.startHands(now, 'five', side === 1 ? 'right' : 'left');
      else this.hopUntil = now + HOP_MS;
      if (side === 1) this.showFx(now, 'sparkle', 1400);
    }
    if (act === 'sit') {
      this.pickSeatPose(now);
      this.sitSide = side;
    }
  }

  private pick<T>(weights: [T, number][]): T | undefined {
    let at = this.random() * weights.reduce((sum, [, w]) => sum + w, 0);
    return weights.find(([, w]) => (at -= w) < 0)?.[0];
  }

  private startAction(now: number) {
    if (this.considerPlan(now)) return;
    const pointerIdle = now - this.lastPointer > LOOK_AROUND_AFTER_MS;
    // Looking around only when the pointer rests; otherwise the figure looks after it.
    // Tiredness yawns more, dopamine hops and walks more, cortisol looks around restlessly; at
    // night the figure yawns more and stays calm (few hops, waves and walks).
    const { fatigue, dopamine, cortisol, night } = this.drive;
    // Fond of the user it is livelier and waves more.
    // The user is busy at the keyboard: it keeps quiet, settles down and watches rather than romping.
    const busy = now < this.busyUntil;
    const lively = lift(dopamine) * (night ? 0.4 : 1) * (1 + this.affection * 0.08) * (busy ? 0.45 : 1);
    // A posture chosen in the menu: no walking or sitting by itself.
    const free = this.pose === 'auto' && !this.peeking;
    const weights: [PetAction, number][] = [
      ['lookAround', pointerIdle ? 35 * (1 + above(cortisol) * 1.5) : 0],
      ['yawn', (now - this.lastPointer > 60_000 ? 25 : 10) * (1 + above(fatigue) * 2 + (night ? 1 : 0))],
      ['hop', 15 * lively],
      ['wave', 10 * (night ? 0.4 : 1) * (1 + this.affection * 0.15)],
      ['think', 15],
      ['nod', 10],
      // Small things with its own hands (VRM): hair, an itch, rubbing tired eyes, arms crossed.
      ['fidget', this.floorSit ? 14 * (1 + above(fatigue) + this.boredom) : 0],
      ['walk', free && this.physics && this.grounded ? 30 * lively : 0],
      // On a window's edge it sits with the legs hanging (own pose, or a sitting motion) …
      ['sit', free && this.physics && this.onWindow && (this.sitMotion || this.floorSit) ? 25 : 0],
      // … on the ground with the knees drawn up (own pose), more often when tired.
      ['sitFloor', free && this.grounded && this.floorSit && !this.onWindow ? 14 * (1 + above(fatigue)) * (busy ? 1.8 : 1) : 0],
      ['jump', free && this.physics && this.grounded && this.canJump ? 18 : 0],
      // Fond of the user, it now and then comes over by itself.
      ['visit', free && this.physics && this.grounded && this.affection >= this.traits.visitFrom ? 4 + (this.affection - this.traits.visitFrom) * 3 : 0],
      ['kick', free && this.physics && this.onWindow && this.kicks ? 6 : 0],
    ];
    const kind =
      this.pick(
        weights.map(([action, w]): [PetAction, number] => [
          action,
          w * (this.traits.actions[action] ?? 1) * pull(this.urges, action) * (action === this.lastKind ? REPEAT_SHARE : 1),
        ]),
      ) ?? 'hop';
    this.lastKind = kind;
    if (kind === 'visit' || kind === 'jump' || kind === 'sit' || kind === 'sitFloor') {
      this.cues.push({ kind: 'thought', thought: { what: kind === 'sitFloor' ? 'sit' : kind, need: reasonFor(this.urges, kind) } });
    }
    this.perform(now, kind);
  }

  /** Starts that action: how long it takes, where it looks, its gesture. */
  private perform(now: number, kind: PetAction) {
    const action: RunningAction = { kind, start: now, end: now + DURATION[kind] };
    if (kind === 'walk') {
      action.direction = this.random() < 0.5 ? -1 : 1;
      action.end = now + WALK_MS[0] + this.random() * (WALK_MS[1] - WALK_MS[0]);
      action.setOff = now + WALK_LOOK_MS;
    }
    if (kind === 'sit' && this.toCorner(now, 'sit')) return;
    if (kind === 'sit' || kind === 'sitFloor') {
      action.end = now + this.sitMs();
      this.sitSide = this.seatSide();
      this.pickSeatPose(now);
    }
    // Sitting on the ground it sometimes builds a sandcastle (more often when it is bored).
    if (kind === 'sitFloor' && this.builds && this.random() < 0.35 + this.boredom * 0.4) {
      this.buildId += 1;
      action.build = { id: this.buildId, side: this.sitSide === 1 ? -1 : 1 };
      action.end = Math.max(action.end, now + BUILD_MS + 6000);
    }
    if (kind === 'visit') this.cues.push({ kind: 'visit' });
    if (kind === 'kick') this.stamp(now);
    if (kind === 'lookAround') {
      const side = this.random() < 0.5 ? -1 : 1;
      action.gazes = [
        { x: side * (0.5 + this.random() * 0.4), y: this.random() * 0.4 - 0.1 },
        { x: -side * (0.4 + this.random() * 0.4), y: this.random() * 0.3 },
        { x: 0, y: 0 },
      ];
      // Not alone: it looks over to the other pet.
      if (this.peerSide && this.random() < 0.6) action.gazes[0] = { x: this.peerSide * 0.85, y: 0.05 };
    }
    if (kind === 'hop') this.hopUntil = now + HOP_MS;
    // A VRM waves, covers its yawn and thinks with a hand at the chin; the others hop or play clips.
    if (kind === 'wave') this.body(now, 'wave');
    if (kind === 'yawn' && this.floorSit) this.startHands(now, 'cover');
    if (kind === 'think' && this.floorSit) this.startHands(now, 'chin');
    if (kind === 'fidget') action.end = now + this.fidget(now);
    if (kind === 'jump') {
      // A VRM crouches first (the caller launches at `JUMP_CROUCH_S`).
      if (this.floorSit) this.startHands(now, 'jump');
      this.cues.push({ kind: 'jump' });
    }
    if (kind === 'sit') this.cues.push({ kind: 'event', event: 'sat' });
    const gesture: Partial<Record<PetAction, MotionRole>> = { wave: 'greeting', think: 'thinking', nod: 'nod', yawn: 'yawn' };
    if (gesture[kind]) this.cues.push({ kind: 'gesture', role: gesture[kind] });
    this.action = action;
  }

  /**
   * Standing on a window it stamps on it, and the window moves a little (the caller, at
   * `KICK_HIT_S`). A VRM lifts its knee for it; the others hop.
   */
  kick(now: number) {
    this.action = { kind: 'kick', start: now, end: now + DURATION.kick };
    this.stamp(now);
  }

  private stamp(now: number) {
    if (this.floorSit) this.startHands(now, 'kick');
    else this.hopUntil = now + HOP_MS;
    this.cues.push({ kind: 'kick', direction: this.random() < 0.5 ? -1 : 1 });
    this.cues.push({ kind: 'bubble', text: 'kick' });
  }

  private actionFrame(now: number): Pick<PetFrame, 'expression' | 'gaze' | 'mouth'> {
    const action = this.action;
    if (!action) return { expression: null, gaze: null, mouth: 0 };
    if (action.kind === 'walk' && action.direction) {
      // Chasing the pointer it is having fun.
      return { expression: action.chase ? 'happy' : null, gaze: { x: action.direction * 0.5, y: -0.1 }, mouth: 0 };
    }
    const t = Math.min(1, (now - action.start) / (action.end - action.start));
    switch (action.kind) {
      case 'lookAround':
        return { expression: null, gaze: action.gazes![glanceAt(action.gazes!, t)]!, mouth: 0 };
      case 'yawn':
        return { expression: 'relaxed', gaze: { x: 0, y: 0.35 }, mouth: Math.sin(Math.PI * t) * 0.9 };
      case 'think':
        return { expression: 'neutral', gaze: { x: 0.45, y: 0.55 }, mouth: 0 };
      case 'nod':
        // Two nods with the head, also without a nodding motion (the head follows the gaze).
        return { expression: null, gaze: { x: 0, y: 0.05 - 0.4 * Math.max(0, Math.sin(t * Math.PI * 4)) }, mouth: 0 };
      case 'wave':
        return { expression: 'happy', gaze: null, mouth: 0 };
      case 'social':
        return this.socialFace(action.social!, t);
      case 'kick':
        return { expression: 'happy', gaze: { x: 0, y: -0.5 }, mouth: 0 };
      default:
        return { expression: null, gaze: null, mouth: 0 };
    }
  }

  private socialFace({ act, side }: { act: SocialAct; side: -1 | 1 }, t: number): Pick<PetFrame, 'expression' | 'gaze' | 'mouth'> {
    const over = { x: side * 0.6, y: 0.05 };
    switch (act) {
      case 'talk':
        return { expression: 'happy', gaze: over, mouth: 0.25 + 0.25 * Math.sin(t * 60) * Math.sin(t * 23) };
      case 'listen':
        return { expression: null, gaze: over, mouth: 0 };
      case 'blush':
        return { expression: 'blush', gaze: { x: -side * 0.2, y: -0.45 }, mouth: 0 };
      case 'startled':
        return { expression: 'surprised', gaze: over, mouth: 0 };
      case 'sit':
        // Side by side it looks around, and over to the other one now and then.
        return { expression: 'relaxed', gaze: t % 0.4 < 0.15 ? over : { x: 0, y: 0.1 }, mouth: 0 };
      case 'look':
        return { expression: null, gaze: over, mouth: 0 };
      default:
        return { expression: 'happy', gaze: over, mouth: 0 };
    }
  }

  /**
   * The pet's menu is open around the figure: it stops what it was doing (walking, sitting by
   * itself) and starts nothing new until `endAttend`; it keeps looking after the pointer.
   */
  attend(now: number) {
    this.lastPointer = now;
    this.attending = true;
    if (this.mode === 'dozing') this.mode = 'idle';
    if (!this.action?.come) this.action = null;
  }

  /** The menu is closed: idle actions may come again after the usual pause. */
  endAttend(now: number) {
    if (!this.attending) return;
    this.attending = false;
    this.lastPointer = now;
    this.nextActionAt = Math.max(this.nextActionAt, now + this.gap());
  }

  /** Peeking in from the side (the caller walks it there with `come`): no random walks or sitting meanwhile. */
  setPeeking(on: boolean) {
    this.peeking = on;
    if (!on && this.action?.come) this.action = null;
  }

  /** The figure dances to music right now (the window then keeps inside the screen). */
  get dancing() {
    return this.dancingNow;
  }

  /** Hanging: the grip, and folded over the hand it turns sideways (seen in profile). */
  private hangFrame(): Pick<PetFrame, 'hang' | 'turn'> {
    const hang = this.hang;
    return { hang, turn: hang?.grip === 'hip' ? (hang.at.x < 0 ? -HANG_HIP_TURN : HANG_HIP_TURN) : 0 };
  }

  /**
   * Getting up: startled at the impact, then it sits rubbing its head or back (sad, looking
   * down), relieved at the end. Landing on the feet is only a startled crouch.
   */
  private recoverFrame(now: number, recovering: PetRecover & { start: number }): Pick<PetFrame, 'expression' | 'gaze' | 'recover' | 'turn'> {
    // On the scripted timeline (a ragdoll fall first keeps it lying meanwhile).
    const elapsed = recoverClock(recovering, (now - recovering.start) / 1000) * 1000;
    const recover = { kind: recovering.kind, id: recovering.id, ragdoll: recovering.ragdoll ?? null };
    if (recovering.kind === 'feet') return { expression: elapsed < 500 ? 'surprised' : 'relaxed', gaze: null, recover, turn: 0 };
    const phases = RECOVER_PHASES[recovering.kind];
    // Sitting up it turns to the side like any floor seat (the knees do not point at the camera);
    // lying flat it still faces the screen.
    const turn = elapsed >= phases.settle * 1000 && elapsed < phases.rub * 1000 ? this.sitSide * SIT_TURN : 0;
    if (elapsed < phases.settle * 1000) return { expression: 'surprised', gaze: { x: 0, y: -0.2 }, recover, turn };
    if (elapsed < phases.rub * 1000) return { expression: 'sad', gaze: { x: 0, y: -0.45 }, recover, turn };
    return { expression: 'relaxed', gaze: null, recover, turn };
  }

  /** Focus started (or it got up): sit down where it stands to read, if it can sit there. */
  private sitToRead(now: number) {
    const canEdge = this.physics && this.onWindow && (this.sitMotion || this.floorSit);
    const canFloor = this.grounded && this.floorSit && !this.onWindow;
    if (!canEdge && !canFloor) return;
    if (canEdge && this.toCorner(now, 'read')) return;
    this.sitSide = this.seatSide();
    this.pickSeatPose(now);
    this.action = { kind: canEdge ? 'sit' : 'sitFloor', start: now, end: Number.POSITIVE_INFINITY };
  }

  /** The hands: a timed pose first, else a letter held out, else the book in focus. */
  private handsFrame(frame: PetFrame): PetHands | null {
    if (frame.hang || frame.recover || frame.eat) return null;
    if (this.gameHands && frame.mode !== 'dragged' && frame.mode !== 'falling') return { ...this.gameHands };
    if (this.handPose) return { kind: this.handPose.kind, id: this.handPose.id, side: this.handPose.side };
    if (this.ballId !== null && frame.mode !== 'dragged' && frame.mode !== 'falling') return { kind: 'carry', id: this.ballId, item: 'ball' };
    if (this.carryId !== null && frame.mode !== 'dragged' && frame.mode !== 'falling') return { kind: 'carry', id: this.carryId };
    if (this.tea && frame.mode !== 'dragged' && frame.mode !== 'falling') return { kind: 'carry', id: this.tea.id, item: 'cup' };
    if (this.readId !== null && frame.mode !== 'dragged' && frame.mode !== 'falling' && frame.mode !== 'walking') {
      return { kind: 'read', id: this.readId };
    }
    return null;
  }

  /** Advances to `now` and returns the frame plus the one-time cues since the last tick. */
  tick(now: number): { frame: PetFrame; cues: PetCue[] } {
    this.advance(now);
    const frame = this.modeFrame(now);
    this.dressFrame(frame, now);
    if (this.socialOn && this.plan?.kind !== 'social') {
      this.socialOn = false;
      this.cues.push({ kind: 'socialOver' });
    }
    // The run is over with the ball in its hands: it puts it down, proud when it got home.
    if (this.ballId !== null && this.plan?.kind !== 'fetch') {
      this.ballId = null;
      this.cues.push({ kind: 'give', home: this.ballHome });
      if (this.ballHome) {
        this.react(now, 'happy', REACT_MS);
        this.body(now, 'cheer');
        this.cues.push({ kind: 'play' });
      }
    }
    const cues = this.cues;
    this.cues = [];
    return { frame, cues };
  }

  /** Moves timers and the mode on: poses run out, the meal ends, it dozes off or starts an action. */
  private advance(now: number) {
    // Let go near the ground (no fall): it still drops out of the hanging pose.
    if (this.hang && this.releasedAt !== null && this.mode !== 'falling' && now - this.releasedAt > HANG_RELEASE_MS) {
      this.landFromHang(now, 0);
    }
    if (this.recovering && now >= this.recovering.start + recoverMs(this.recovering)) this.recovering = null;
    this.finishMeal(now);
    this.endTea(now);
    if (this.music) this.musicAt = now;
    else if (now - this.musicAt > DANCE_PAUSE_MS) this.danceRefused = false;
    if (this.wantsDance) this.danceAt = now;
    if (this.danceUntil > 0 && (now >= this.danceUntil || this.focused || this.floorGame || this.mode === 'dragged' || this.mode === 'falling')) {
      this.danceUntil = 0;
      // After a long dance it does not drop off on the spot.
      this.lastPointer = now;
      this.nextActionAt = Math.max(this.nextActionAt, now + this.gap());
    }
    if (this.mode === 'reacting' && now >= this.modeUntil) this.mode = 'idle';
    const talking = this.speaking || now < this.talkUntil;
    if (this.mode === 'idle' || this.mode === 'talking') this.mode = talking ? 'talking' : 'idle';
    if (this.mode === 'idle' && !this.focus && this.danceUntil === 0 && this.plan?.kind !== 'social' && this.plan?.kind !== 'fetch' && now - this.lastPointer > this.dozeAfter()) {
      this.mode = 'dozing';
      this.action = null;
      this.cues.push({ kind: 'bubble', text: 'doze' });
    }

    // On the way to a window's corner: there (or long enough under way), it sits down.
    // (Walked a step past the seat, it sits there too: the corner is then the other way.)
    if (this.action?.corner && (now >= this.action.end || this.corner?.toward !== this.action.direction)) this.atCorner(now);
    // Carried off, fallen, asleep or the user wants something else: the plan is forgotten.
    const lost = this.mode === 'dragged' || this.mode === 'dozing' || (this.mode === 'falling' && !this.leaping);
    if (this.plan && (lost || !(this.plan.kind === 'fetch' ? this.willing : this.free) || now >= this.plan.until)) {
      this.plan = null;
      if (this.action?.planned) this.action = null;
      this.nextActionAt = Math.max(this.nextActionAt, now + this.gap());
    }
    if (this.action && now >= this.action.end) {
      const { planned, kind } = this.action;
      if (planned && this.plan) {
        // Never got there, or never took off.
        if (kind === 'walk' || kind === 'jump' || this.action.social?.sync !== undefined) this.planFailed(now);
        else this.stepDone(now);
      } else {
        this.action = null;
        this.nextActionAt = now + this.gap();
      }
    }
    if (this.mode !== 'idle') {
      this.action = null;
    } else if (this.floorGame) {
      // Playing on the ground: it stays seated and starts nothing else.
      this.action = null;
    } else if (this.focused) {
      // Focus or a game: it sits down (to read in focus, where it can) and starts nothing else.
      if (!this.action && !this.attending) this.sitToRead(now);
    } else if (this.danceUntil > 0) {
      // Dancing on request: nothing else starts (being called over interrupts it).
    } else if (!this.action && this.pose === 'sit' && !this.attending && this.grounded && this.toCorner(now, 'kept')) {
      // Seated by the menu on a window: to its corner first, the legs over the side.
    } else if (this.plan) {
      if (!this.action && !this.attending) this.nextStep(now);
    } else if (!this.action && this.idleActions && !this.saving && !this.attending && !this.tea && now >= this.nextActionAt) {
      this.startAction(now);
    }
    // Held by the collar or a hand a while: it says so (once per grab).
    if (this.mode === 'dragged' && !this.dangleSaid && (this.hang?.grip === 'shoulder' || this.hang?.grip === 'hand')) {
      if (now - this.dragSince >= DANGLE_SAY_MS) {
        this.dangleSaid = true;
        this.cues.push({ kind: 'bubble', text: 'dangle' });
      }
    }
    if (this.handPose && now >= this.handPose.start + HAND_POSE_S[this.handPose.kind] * 1000) this.handPose = null;
    if (now >= this.stretchAt) {
      this.stretchAt = Number.POSITIVE_INFINITY;
      // Only when nothing else has its hands or attention by now.
      if (this.mode === 'idle' && !this.handPose && this.ballId === null && this.carryId === null && !this.attending && !this.focused) {
        this.startHands(now, 'stretch');
      }
    }
    if (this.fx && now >= this.fx.until) this.fx = null;
  }

  /** The meal is over: delighted, a hop and a happy gesture. */
  private finishMeal(now: number) {
    const eating = this.eating;
    if (eating && now >= eating.start + EAT_TOTAL_S * 1000) {
      this.eating = null;
      if (this.mode === 'reacting') {
        if (eating.taste === 'disliked') {
          // Not its thing: a pulled face, no hop.
          this.react(now, 'sad', 1300, { x: 0, y: -0.1 });
        } else if (eating.taste === 'again') {
          this.react(now, 'relaxed', 1000, { x: 0, y: 0.1 });
        } else {
          this.react(now, 'happy', eating.taste === 'favorite' ? 1800 : 1200, { x: 0, y: 0.1 });
          this.body(now, 'cheer');
          this.cues.push({ kind: 'gesture', role: 'happy' });
          if (eating.taste === 'favorite') this.showFx(now, 'hearts', 2400);
        }
      }
    }
  }

  /** The frame of the current mode (and action), before hands, effects and seat pose. */
  /** A figure that can sit on the ground dozes seated there (not on a window). */
  private sleepsSeated() {
    return this.floorSit && this.physics && this.grounded && !this.onWindow;
  }

  /** Breathing out in a sigh, the mouth opens a little. */
  private sighMouth(now: number) {
    if (this.handPose?.kind !== 'sigh') return 0;
    const t = (now - this.handPose.start) / 1000;
    return t > SIGH_OUT_S[0] && t < SIGH_OUT_S[1] ? 0.18 * Math.sin((Math.PI * (t - SIGH_OUT_S[0])) / (SIGH_OUT_S[1] - SIGH_OUT_S[0])) : 0;
  }

  private modeFrame(now: number): PetFrame {
    const still = {
      lids: 0,
      mouth: 0,
      hop: false,
      walk: 0 as const,
      pace: 1,
      turn: 0,
      loop: null,
      seat: null,
      seatPose: null as SeatPose | null,
      hang: null,
      recover: null,
      eat: null,
      hands: null,
      fx: null,
      build: null,
    };
    const kept = this.keptSeat;
    let frame: PetFrame;
    switch (this.mode) {
      case 'dozing':
        {
          // A figure that can sit on the ground does not sleep standing: it sits down to doze.
          const bed: PetSeat | null = kept ?? (this.sleepsSeated() ? 'floor' : null);
          // A neutral face: the shut lids do the sleeping (`relaxed` squints on top and overshoots on some rigs).
          frame = { ...still, mode: 'dozing', expression: 'neutral', gaze: { x: 0, y: -0.8 }, loop: 'sleep', seat: bed, turn: this.seatTurn(bed), lids: 1 };
        }
        break;
      case 'dragged': {
        // Scraped over the floor: cross while pulled, sulking while it lies still; head down a
        // while it gets unhappy; otherwise startled.
        const scraped = this.groundDrag && now - this.groundMovedAt < 600;
        const expression = this.groundDrag
          ? scraped
            ? 'angry'
            : 'sad'
          : this.upsideSince !== null && now - this.upsideSince > UPSIDE_DOWN_MS
            ? 'sad'
            : 'surprised';
        // Lying, it looks up at the hand holding its foot.
        const gaze = this.groundDrag ? { x: 0, y: 0.45 } : { x: 0, y: -0.6 };
        frame = { ...still, mode: 'dragged', expression, gaze, loop: 'fall', ...this.hangFrame() };
        break;
      }
      case 'falling':
        frame = this.leaping
          ? { ...still, mode: 'falling', expression: 'happy', gaze: null, loop: 'fall' }
          : { ...still, mode: 'falling', expression: 'surprised', gaze: { x: 0, y: -0.7 }, loop: 'fall', ...this.hangFrame() };
        break;
      case 'reacting':
        frame = this.recovering
          ? { ...still, mode: 'reacting', ...this.recoverFrame(now, this.recovering) }
          : this.hang
            ? { ...still, mode: 'reacting', expression: 'surprised', gaze: { x: 0, y: -0.6 }, ...this.hangFrame() }
            : {
                ...still,
                mode: 'reacting',
                expression: this.reactExpression,
                gaze: this.reactGaze,
                seat: kept ?? (now < this.bedUntil ? 'floor' : null),
                turn: this.reactTurn && !kept ? this.reactTurn : this.seatTurn(kept ?? (now < this.bedUntil ? 'floor' : null)),
              };
        break;
      case 'talking':
        frame = { ...still, mode: 'talking', expression: null, gaze: null, loop: 'talk', seat: kept, turn: this.seatTurn(kept) };
        break;
      default: {
        const setting = this.action?.kind === 'walk' && now < (this.action.setOff ?? 0);
        const direction = this.action?.kind === 'walk' && !setting ? (this.action.direction ?? 0) : 0;
        // On an edge a VRM figure sits with its own pose; others play their sitting motion.
        const edge = this.action?.kind === 'sit';
        const sitting = edge && !this.floorSit;
        const social = this.action?.social;
        const together: PetSeat | null = social?.act === 'sit' && this.floorSit ? (this.onWindow ? 'edge' : 'floor') : null;
        const seat: PetSeat | null = together ?? (this.action?.kind === 'sitFloor' ? 'floor' : edge && this.floorSit ? 'edge' : kept);
        const asked = this.danceUntil > 0 && !this.action;
        const swaying = asked || (this.music && !this.action && !this.saving && !this.tea);
        frame = {
          ...still,
          ...this.actionFrame(now),
          // Listening to music: relaxed, the head dips on each beat.
          ...(swaying ? { expression: asked ? 'happy' : 'relaxed', gaze: now < this.beatUntil ? { x: 0, y: -0.55 } : null } : {}),
          // Nodding off: heavy-lidded, the head sinking now and then and jerking up again.
          ...(!swaying && !this.action ? this.drowsyFace(now) : {}),
          mode: direction ? 'walking' : sitting || seat ? 'sitting' : 'idle',
          seat,
          walk: direction,
          pace: this.action?.pace ?? 1,
          // Setting off the eyes lead (at once), the body turns after them (the turn is damped).
          turn: direction || setting ? (this.action?.direction ?? 0) * WALK_TURN : social && !seat ? social.side * SOCIAL_TURN : this.seatTurn(seat),
          // Music without anything else to do: it dances (with a dance motion; otherwise it nods along).
          loop: direction ? 'walk' : sitting ? 'sit' : swaying && (asked || !this.danceRefused) ? 'dance' : social?.act === 'talk' ? 'talk' : null,
        };
      }
    }
    return frame;
  }

  /** Adds what applies in every mode: hands, effects, eating, hop and the seat pose. */
  private dressFrame(frame: PetFrame, now: number) {
    this.dancingNow = frame.loop === 'dance';
    // Hanging from a ledge the legs dangle (the falling loop, where the figure has one).
    if (this.onLedge) frame.loop = 'fall';
    frame.hands = this.handsFrame(frame);
    // Playing at the pet the eyes follow the game (unless a reaction looks elsewhere).
    if (frame.gaze === null && frame.mode !== 'dragged' && frame.mode !== 'falling') frame.gaze = this.gameGaze(now);
    frame.fx = this.fx ? { kind: this.fx.kind, id: this.fx.id } : null;
    frame.build = this.mode === 'idle' && this.action?.kind === 'sitFloor' ? (this.action.build ?? null) : null;
    // Dazed in the air (squashed against a side): it looks miserable while it falls.
    if (this.mode === 'falling' && now < this.dizzyUntil) frame.expression = 'sad';
    // Eating: the same mouth path as a yawn chews; the viewer brings the food to the mouth.
    if (this.eating && this.mode === 'reacting') {
      frame.eat = this.eating;
      frame.mouth = eatMouth((now - this.eating.start) / 1000);
    }
    // Their dance turns the whole figure, once each way.
    if (this.handPose?.kind === 'waltz' && this.mode === 'reacting') frame.turn = waltzTurn((now - this.handPose.start) / 1000);
    frame.hop = now < this.hopUntil && this.mode !== 'dragged';
    frame.mouth = Math.max(frame.mouth, this.sighMouth(now));
    if (frame.seat !== null) {
      if (this.nextPoseShiftAt === 0 || !Number.isFinite(this.nextPoseShiftAt)) {
        this.nextPoseShiftAt = now + 45_000 + this.random() * 25_000;
      } else if (now >= this.nextPoseShiftAt) {
        this.pickSeatPose(now);
      }
      // Asleep on the ground it hugs its knees, the head on them.
      frame.seatPose =
        frame.seat === 'edge'
          ? this.edgePose
          : this.floorGame
            ? 'crissCross'
            : (frame.mode === 'dozing' || now < this.bedUntil) && !this.keptSeat
              ? 'hugKnees'
              : this.floorPose;
    } else {
      this.nextPoseShiftAt = Number.POSITIVE_INFINITY;
      frame.seatPose = null;
    }
  }
}

/**
 * Which of the three looks of `lookAround` holds at `t` (0…1): not three equal thirds but an
 * uneven rhythm (a long look, a quick one, or the other way round), taken from the looks
 * themselves so it costs no extra chance.
 */
export function glanceAt(gazes: Gaze[], t: number): number {
  const [first, second] = gazes;
  if (!first || !second) return 0;
  const a = 0.18 + Math.min(1, Math.abs(first.x)) * 0.32;
  const b = a + 0.18 + Math.min(1, Math.abs(second.x)) * 0.3;
  return t < a ? 0 : t < b ? 1 : 2;
}

/** Longest speech bubble text; the rest is in the chat. */
const BUBBLE_CHARS = 180;

/**
 * A chat reply as speech bubble text: without emotion tag and markdown marks, cut at a word
 * boundary.
 */
export function bubbleText(content: string): string {
  const plain = withoutEmotionTag(content)
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/[*_~`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= BUBBLE_CHARS) return plain;
  const cut = plain.slice(0, BUBBLE_CHARS);
  const space = cut.lastIndexOf(' ');
  return `${(space > BUBBLE_CHARS * 0.6 ? cut.slice(0, space) : cut).replace(/[,;:.!?-]+$/, '')}…`;
}

/** Where the speech bubble leans: towards the screen's middle when the figure stands near an edge. */
export type BubbleSide = 'left' | 'center' | 'right';
/** Outer share of the monitor's width on each side in which the bubble leans inwards. */
const BUBBLE_EDGE_SHARE = 0.3;

/** The bubble's side for a figure whose middle is at `x` on a monitor area starting at `left`. */
export function bubbleSide(x: number, left: number, width: number): BubbleSide {
  if (width <= 0) return 'center';
  const share = (x - left) / width;
  if (share < BUBBLE_EDGE_SHARE) return 'right';
  if (share > 1 - BUBBLE_EDGE_SHARE) return 'left';
  return 'center';
}

/** How long a reply stays in the bubble: long enough to read, 4–12 s. */
export const bubbleMs = (text: string) => Math.min(12_000, Math.max(4000, 800 + text.length * 55));
