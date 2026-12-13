import type { Rect } from '../petPhysics';

/**
 * The toy ball: a small window of its own (`PetBall.tsx`) the user grabs and throws. It bounces
 * along the ground of its screen; the pet runs after it and brings it back. Pure physics in
 * physical px (`scale` px per logical px), positions are the ball's centre.
 */
export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** Window and ball size (logical px): small enough not to count as a window to stand on. */
export const BALL_WINDOW = 56;
export const BALL_RADIUS = 20;
/** Logical px/s². */
const GRAVITY = 2400;
/** Share of the speed kept when it bounces off the ground and off a wall. */
const BOUNCE = 0.62;
const WALL_BOUNCE = 0.7;
/** Rolling, it loses this much speed per second (logical px/s²), and stops below this speed. */
const ROLL_DRAG = 420;
const STOP = 14;
/** Below this speed a bounce ends on the ground (logical px/s). */
const SETTLE = 130;
export const BALL_STEP_S = 1 / 60;

export interface BallStep {
  ball: Ball;
  /** Hit the ground or a wall, this hard (logical px/s; 0 = not). */
  hit: number;
  still: boolean;
}

export function stepBall(ball: Ball, area: Rect, scale: number, dt: number = BALL_STEP_S): BallStep {
  const r = BALL_RADIUS * scale;
  const floor = area.y + area.height - r;
  let { x, y, vx, vy } = ball;
  let hit = 0;
  const rolling = y >= floor - 0.5 && Math.abs(vy) < 1;
  if (rolling) {
    y = floor;
    vy = 0;
    const slower = Math.max(0, Math.abs(vx) - ROLL_DRAG * scale * dt);
    vx = Math.sign(vx) * (slower < STOP * scale ? 0 : slower);
  } else {
    vy += GRAVITY * scale * dt;
    y += vy * dt;
    if (y >= floor) {
      y = floor;
      hit = vy / scale;
      vy = vy < SETTLE * scale ? 0 : -vy * BOUNCE;
      vx *= 0.86;
    }
  }
  x += vx * dt;
  const [left, right] = [area.x + r, area.x + area.width - r];
  if (x < left || x > right) {
    x = Math.min(right, Math.max(left, x));
    hit = Math.max(hit, Math.abs(vx) / scale);
    vx = -vx * WALL_BOUNCE;
  }
  return { ball: { x, y, vx, vy }, hit, still: y >= floor - 0.5 && vx === 0 && vy === 0 };
}

/** Where a thrown ball comes to rest. */
export function restingPlace(ball: Ball, area: Rect, scale: number): number {
  let step: BallStep = { ball, hit: 0, still: false };
  for (let t = 0; t < 20 && !step.still; t += BALL_STEP_S) step = stepBall(step.ball, area, scale);
  return step.ball.x;
}

/** Ball → pet: grabbed, or thrown (it will rest at `to`; thrown from `from`, physical x), or put away. */
export type BallNews = { do: 'held' } | { do: 'thrown'; from: number; to: number } | { do: 'gone' };
/** Pet → ball: in the pet's hands now, or put down at these feet (`side` of them). */
export type BallOrder = { do: 'take' } | { do: 'give'; x: number; y: number; side: -1 | 1 };
