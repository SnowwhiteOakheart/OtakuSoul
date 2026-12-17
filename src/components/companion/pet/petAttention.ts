import type { Gaze } from './petBehaviorModel';

/**
 * Where the figure looks while the behaviour leaves the gaze free (`PetFrame.gaze === null`).
 * A living figure does not stare at the pointer: a moving or nearby pointer catches its eye, it
 * follows it a moment, loses interest when it rests and then looks at the user (straight ahead),
 * glances somewhere else for an uneven while, or back to the pointer now and then. Speaking it
 * looks at the user most of the time. Pure, time and chance injected (its own random stream, so
 * the behaviour's sequence stays as it was).
 */

/** Pointer movement (share of the window height per second) that counts as catching the eye. */
const MOVE_NOTICED = 0.35;
/** Within this distance from the face (window heights) the pointer stays interesting. */
const NEAR = 0.45;
/** Interest in a resting pointer fades within this long (s, random within). */
const HOLD_S: [number, number] = [1.2, 3.2];
/** A fixation elsewhere lasts this long (s, random within; short glances more often). */
const GLANCE_S: [number, number] = [0.5, 2.6];
/** Far from the pet a move must be this many times brisker to catch the eye. */
const FAR_SHARE = 3;
/** After losing interest, far moves leave it cold this long (ms). */
const BORED_MS = 4000;

type Target = 'pointer' | 'user' | 'away';

export interface AttentionInput {
  /** Where the pointer is from the eyes (-1…1, see `pointerGaze`). */
  pointer: Gaze;
  /** It speaks or a reply is shown: mostly at the user. */
  talking: boolean;
}

export class PetAttention {
  private target: Target = 'pointer';
  private until = 0;
  private away: Gaze = { x: 0, y: 0 };
  private lastPointer: Gaze | null = null;
  private lastAt = 0;
  private interestUntil = 0;
  private lastMovedAt = 0;
  private staredFor = Number.NaN;
  /** Lost interest in the pointer: far moves do not catch the eye again until then. */
  private boredUntil = 0;

  constructor(private readonly random: () => number = Math.random) {}

  private span([low, high]: [number, number]) {
    // Skewed towards short: most fixations are brief, some linger.
    const r = this.random();
    return low + (high - low) * r * r;
  }

  /**
   * The pointer moved (or was polled) at `now` (ms): fast or near, it catches the eye. `at` is
   * where it is on the whole desktop in window heights (not clamped like the gaze, so movement
   * far from the pet counts too).
   */
  see(now: number, pointer: Gaze, at: Gaze) {
    const last = this.lastPointer;
    const dt = Math.max(0.016, (now - this.lastAt) / 1000);
    this.lastPointer = at;
    this.lastAt = now;
    if (!last) return;
    const speed = Math.hypot(at.x - last.x, at.y - last.y) / dt;
    if (speed > 0.02) this.lastMovedAt = now;
    const near = Math.hypot(pointer.x, pointer.y) / 2 < NEAR;
    // Far off (mouse work elsewhere) only a brisk move catches the eye, and not right after it
    // lost interest: else it would stare again all the time.
    const far = !near && (speed < MOVE_NOTICED * FAR_SHARE || now < this.boredUntil);
    if (!far && (speed > MOVE_NOTICED || (near && speed > MOVE_NOTICED * 0.3))) {
      this.interestUntil = now + this.span(HOLD_S) * 1000;
      if (this.target !== 'pointer') {
        this.target = 'pointer';
        this.until = this.interestUntil;
      }
    }
  }

  /**
   * The pointer has rested close before the face (`pointer` near the eyes) for `ms` without
   * moving: being stared at.
   */
  restingNear(now: number, pointer: Gaze, ms: number) {
    // Once per rest: it counts again after the pointer moved.
    if (this.staredFor === this.lastMovedAt) return false;
    const resting = this.lastAt > 0 && now - this.lastMovedAt >= ms && Math.abs(pointer.x) < 0.3 && Math.abs(pointer.y) < 0.3;
    if (resting) this.staredFor = this.lastMovedAt;
    return resting;
  }

  /** Where to look now. */
  gaze(now: number, { pointer, talking }: AttentionInput): Gaze {
    if (now >= this.until) this.next(now, talking);
    if (this.target === 'pointer') return pointer;
    if (this.target === 'user') return { x: 0, y: 0.02 };
    return this.away;
  }

  private next(now: number, talking: boolean) {
    const interested = now < this.interestUntil;
    const r = this.random();
    if (interested) {
      this.target = 'pointer';
      this.until = this.interestUntil;
      return;
    }
    if (this.target === 'pointer') this.boredUntil = now + BORED_MS;
    if (talking ? r < 0.8 : r < 0.4) {
      this.target = 'user';
      this.until = now + this.span(talking ? [1.5, 4] : [0.8, 2.8]) * 1000;
    } else if (r < (talking ? 0.9 : 0.62)) {
      // Back to the resting pointer for a moment.
      this.target = 'pointer';
      this.until = now + this.span(GLANCE_S) * 1000;
    } else {
      // Somewhere else: mostly sideways and a little down, rarely up.
      const side = this.random() < 0.5 ? -1 : 1;
      this.away = { x: side * (0.25 + this.random() * 0.55), y: this.random() * 0.35 - 0.25 };
      this.target = 'away';
      this.until = now + this.span(GLANCE_S) * 1000;
    }
  }
}
