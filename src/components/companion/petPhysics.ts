/**
 * Desktop physics of the pet: the pet window is the body (top-left corner, physical pixels),
 * the floor is the bottom of the monitor's work area (above the taskbar / dock), its sides are
 * walls. Top edges of other windows (`desktop_windows.rs`) are platforms: a falling pet lands on
 * the first one under its feet, walks along it and turns at its ends; when the window moves,
 * closes or gets covered there, the pet falls – or, with `ride`, moves along with the window.
 * Speeds are logical pixels, scaled to the monitor.
 */
import { climbLift, CLIMB_TOTAL_S } from '../avatar/handTimeline';
import { PET_LEDGE_GRIP } from '../../services/avatarViewState';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A walkable stretch of a window's top edge (physical px); one window may have several. */
export interface Platform {
  id: string;
  left: number;
  right: number;
  y: number;
}

export interface Body {
  x: number;
  y: number;
  /** Falling speed, physical px/s (down positive). */
  vy: number;
  /** Sideways speed in the air (a throw), physical px/s; gone once it lands. */
  vx?: number;
  /** The window it stands on; null = the floor or in the air. */
  support: string | null;
  /** That window's edge as last seen, to follow it when it moves (riding). */
  edge: { left: number; right: number; y: number } | null;
  /** Hanging from a window's edge it caught in the air, and since when (s); then it climbs up. */
  ledge?: { id: string; t: number } | null;
}

export interface StepResult {
  body: Body;
  /** Standing on the floor or a window after this step. */
  grounded: boolean;
  /** Touched ground in this step after falling. */
  landed: boolean;
  /** Ran into a wall or the end of a window: -1 left, 1 right, 0 none. */
  wall: -1 | 0 | 1;
  /** Landed in this step with these speeds (physical px/s; `down` falling, `side` sideways, signed). */
  impact?: { down: number; side: number } | null;
  /** Hit a side in the air this fast (physical px/s), 0 otherwise. */
  wallSpeed?: number;
  /** Caught a window's edge in this step / hangs or climbs there / stood up on it. */
  caught?: boolean;
  onLedge?: boolean;
  climbed?: boolean;
  /** Carried sideways by the window it stands on in this step (physical px, signed). */
  rode?: number;
}

/**
 * Where the raised hands are (share of the window's height from its top): a window's edge
 * passing there while it falls is caught (the figure hangs from it, then climbs up).
 */
export const LEDGE_GRIP = PET_LEDGE_GRIP;
/** It catches an edge only this far inside its ends (share of the window's width). */
const LEDGE_INSET = 0.15;

type Size = { width: number; height: number };

/** Logical px/s². */
export const GRAVITY = 2600;
/**
 * Walking speed in window heights per second (a stroll, not a run): it grows with the pet, so the
 * steps (`WALK_CYCLE_HZ` in `proceduralBody`) fit the ground at every size.
 */
export const WALK_PACE = 0.2;
/** Walking starts and stops over this long (s): a step to get going, a step to stop. */
export const WALK_RAMP_S = 0.3;

/** The walking speed (share of `WALK_PACE`, signed) after `dt` seconds towards `direction`. */
export const rampWalk = (gait: number, direction: number, dt: number) => {
  const step = dt / WALK_RAMP_S;
  return gait + Math.max(-step, Math.min(step, direction - gait));
};
/** Fastest fall, logical px/s. */
const MAX_FALL = 2400;
/** Fastest throw, logical px/s (a flick of the mouse should not shoot it off the screen). */
export const MAX_THROW = 2600;
/** Share of sideways speed lost per second in the air. */
const AIR_DRAG = 0.6;
/** Share of sideways speed kept when bouncing off a wall. */
const WALL_BOUNCE = 0.45;

/** Speed of a throw from the window's last moves (physical px and ms), clamped to MAX_THROW. */
export function throwVelocity(samples: { t: number; x: number; y: number }[], scale: number) {
  if (samples.length < 2) return { vx: 0, vy: 0 };
  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  const seconds = (last.t - first.t) / 1000;
  if (seconds <= 0) return { vx: 0, vy: 0 };
  const limit = MAX_THROW * scale;
  const clampSpeed = (v: number) => Math.max(-limit, Math.min(limit, v));
  return { vx: clampSpeed((last.x - first.x) / seconds), vy: clampSpeed((last.y - first.y) / seconds) };
}
/**
 * Share of the window that may stand outside the work area at the sides: the figure is
 * narrower than its window and should reach the screen edge.
 */
const SIDE_OVERHANG = 0.3;
/** A platform that moved more than this (physical px) is gone from under the feet. */
const SUPPORT_TOLERANCE = 2;
/**
 * Let go with the feet a little inside a title bar (logical px below its top edge) still lands
 * on it: nobody drops the figure exactly onto the edge.
 */
export const LANDING_GRACE = 28;
/**
 * A stretch of the same window counts as the moved edge when its width changed by at most this
 * (physical px); otherwise part of it got covered and the horizontal shift is unknown.
 */
const SAME_WIDTH = 4;

/** Monitors closer than this (physical px) count as side by side (rounding, small gaps). */
const MONITOR_GAP = 8;

/**
 * The area to walk in: floor and height from the monitor under the feet, walls only where no
 * other monitor continues to the side, so the figure walks over to the next screen.
 */
export function walkArea(monitors: Rect[], feetX: number, fallback: Rect): Rect {
  const under = monitors.find((m) => feetX >= m.x && feetX < m.x + m.width) ?? fallback;
  const beside = (a: Rect, b: Rect) => Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0;
  let left = under;
  let right = under;
  for (let guard = 0; guard < monitors.length; guard++) {
    const next = monitors.find((m) => m !== left && Math.abs(m.x + m.width - left.x) <= MONITOR_GAP && beside(m, under));
    if (!next) break;
    left = next;
  }
  for (let guard = 0; guard < monitors.length; guard++) {
    const next = monitors.find((m) => m !== right && Math.abs(m.x - (right.x + right.width)) <= MONITOR_GAP && beside(m, under));
    if (!next) break;
    right = next;
  }
  return { x: left.x, y: under.y, width: right.x + right.width - left.x, height: under.height };
}

/** Share of the window that is outside the screen while the figure peeks in from the side. */
export const PEEK_OVERHANG = 0.6;
/** Overshoot (physical px) beyond a wall from which the figure glides back instead of snapping. */
const GLIDE_MIN = 8;

/** Options of a step: dancing keeps the figure inside the screen, peeking lets it slide out on one side. */
export interface StepOptions {
  keepInside?: boolean;
  peek?: -1 | 0 | 1;
  /** Falling past a window's edge, the hands catch it (thrown up there, or a jump fell short). */
  ledges?: boolean;
}

/** While dancing the figure glides back inside the screen at this speed (window heights per second). */
export const DANCE_PAN = 1.2;

/** The floor (window top when the feet are on it) and the side limits for a window of `size`; `inside`: no overhang. */
export function bounds(size: Size, area: Rect, inside = false, peek: -1 | 0 | 1 = 0) {
  const overhang = inside ? 0 : size.width * SIDE_OVERHANG;
  // Peeking: on that side the figure slides further out, only part of it stays in view.
  const left = peek === -1 ? size.width * PEEK_OVERHANG : overhang;
  const right = peek === 1 ? size.width * PEEK_OVERHANG : overhang;
  return {
    floor: area.y + area.height - size.height,
    minX: area.x - left,
    maxX: area.x + area.width - size.width + right,
  };
}

/** The nearest corner of the window it stands on: which way to walk there (0 = there) and which side it is. */
export interface EdgeCorner {
  toward: -1 | 0 | 1;
  outward: -1 | 1;
}

/**
 * Within this far of the seat at a corner (logical px) the feet count as there: stopping, the
 * walk coasts a little on (`WALK_RAMP_S`), that must not start another walk.
 */
const CORNER_NEAR = 24;
/**
 * The seat at a corner is this far inside the window's end (share of the pet window's height,
 * about a thigh): the bottom sits on the window, the knees reach past the end, the shins hang beside it.
 */
const CORNER_INSET = 0.18;
/** Walking on a window, the feet stop this far inside its ends (logical px). */
const END_KEEP = 2;

/**
 * Where the nearest corner of the window it stands on is, for sitting with the legs over the
 * side; null off a window or when both ends are past the screen's side (a window snapped there).
 */
export function edgeCorner(body: Body, size: Size, area: Rect, scale: number): EdgeCorner | null {
  const { edge } = body;
  if (body.support === null || !edge) return null;
  const { minX, maxX } = bounds(size, area, true);
  const feet = body.x + size.width / 2;
  const ends = ([-1, 1] as const)
    .map((side) => ({ side, at: side === -1 ? edge.left : edge.right }))
    .filter(({ at }) => at - size.width / 2 >= minX - 1 && at - size.width / 2 <= maxX + 1)
    .sort((a, b) => Math.abs(a.at - feet) - Math.abs(b.at - feet));
  // The seat itself is a thigh inside that end.
  const near = ends[0];
  if (!near) return null;
  const away = near.at - near.side * CORNER_INSET * size.height - feet;
  return { toward: Math.abs(away) <= CORNER_NEAR * scale ? 0 : away < 0 ? -1 : 1, outward: near.side };
}

/**
 * Platforms the pet fits on: inside the work area, with room for the whole figure above
 * (a maximised window's edge at the top of the screen is no place to stand).
 */
export function usablePlatforms(platforms: Platform[], size: Size, area: Rect): Platform[] {
  const bottom = area.y + area.height;
  return platforms.filter(
    (p) =>
      p.y - size.height >= area.y &&
      p.y < bottom - 4 &&
      p.right > area.x &&
      p.left < area.x + area.width &&
      p.right - p.left >= size.width * 0.25,
  );
}

/**
 * The window under the feet moved: the same window's edge with the figure shifted along, or
 * undefined when the feet would not be on it any more (closed, covered there, moved away).
 */
function movedEdge(
  usable: Platform[],
  support: string,
  edge: NonNullable<Body['edge']>,
  feetX: number,
): { platform: Platform; dx: number } | undefined {
  const width = edge.right - edge.left;
  return usable
    .filter((p) => p.id === support)
    .map((platform) => ({
      platform,
      dx: Math.abs(platform.right - platform.left - width) <= SAME_WIDTH ? platform.left - edge.left : 0,
    }))
    .find(({ platform, dx }) => feetX + dx >= platform.left && feetX + dx <= platform.right);
}

/** A jump that ends on a window's edge: launch speeds (physical px/s; up is negative `vy`). */
export interface JumpPlan {
  vx: number;
  vy: number;
  /** The window it lands on. */
  target: string;
}

/** Highest edge the figure jumps up to, lowest it jumps down to, widest gap it jumps over (logical px). */
export const JUMP_MAX_RISE = 240;
export const JUMP_MAX_DROP = 320;
export const JUMP_MAX_GAP = 320;
/** The jump clears the target edge by this much at its peak (logical px). */
const JUMP_CLEARANCE = 40;
/** Aims this far inside the target's ends (logical px, at most a quarter of its width). */
const JUMP_INSET = 40;
/** Step of the trial flight; the pet's physics runs at about this rate. */
const JUMP_SIM_DT = 0.033;
/** Air drag eats some of the sideways speed: try launching faster by these factors. */
const JUMP_BOOSTS = [1, 1.12, 1.25, 1.4, 1.6];
const JUMP_MAX_CANDIDATES = 3;

/**
 * A jump from where the figure stands to the edge of a nearby window – up (climbing), across or
 * down – found by flying trial jumps through `stepBody` itself, so what lands here lands there.
 * Null when it does not stand on something or no edge is in reach. `only`: just that
 * window, jumping as high as `maxRise` (physical px) for it.
 */
export function planJump(
  body: Body,
  size: Size,
  area: Rect,
  scale: number,
  platforms: Platform[],
  only: string | null = null,
  maxRise = JUMP_MAX_RISE * scale,
): JumpPlan | null {
  const { floor } = bounds(size, area);
  if (body.support === null && body.y < floor - 0.5) return null;
  const feetX = body.x + size.width / 2;
  const feetY = body.y + size.height;
  const gravity = GRAVITY * scale;
  const candidates = usablePlatforms(platforms, size, area)
    .filter((p) => p.id !== body.support && (only === null || p.id === only))
    .map((p) => {
      const gap = feetX < p.left ? p.left - feetX : feetX > p.right ? feetX - p.right : 0;
      return { p, gap, rise: feetY - p.y };
    })
    .filter(({ gap, rise }) => gap <= JUMP_MAX_GAP * scale && rise <= maxRise && rise >= -JUMP_MAX_DROP * scale)
    .sort((a, b) => a.gap + Math.abs(a.rise) * 0.5 - (b.gap + Math.abs(b.rise) * 0.5))
    .slice(0, JUMP_MAX_CANDIDATES);

  for (const { p, rise } of candidates) {
    const inset = Math.min(JUMP_INSET * scale, (p.right - p.left) / 4);
    const aim = Math.min(p.right - inset, Math.max(p.left + inset, feetX));
    const dx = aim - feetX;
    const peak = Math.max(rise, 0) + JUMP_CLEARANCE * scale;
    const vy = Math.sqrt(2 * gravity * peak);
    const flight = vy / gravity + Math.sqrt((2 * (peak - rise)) / gravity);
    for (const boost of dx === 0 ? [0] : JUMP_BOOSTS) {
      const vx = (dx / flight) * boost;
      let trial: Body = { ...body, vy: -vy, vx, support: null, edge: null };
      for (let t = 0; t < 4; t += JUMP_SIM_DT) {
        const result = stepBody(trial, size, area, JUMP_SIM_DT, 0, scale, platforms);
        trial = result.body;
        if (result.landed) {
          if (trial.support === p.id) return { vx, vy: -vy, target: p.id };
          break;
        }
      }
    }
  }
  return null;
}

/**
 * Advances the body by `dt` seconds; `walk` is the walking speed and direction (−1 … 1 of `WALK_PACE`,
 * 0 = stand; more than 1 runs). With `ride`
 * the figure moves along with the window it stands on instead of falling off it.
 */
export function stepBody(
  body: Body,
  size: Size,
  area: Rect,
  dt: number,
  walk: number,
  scale: number,
  platforms: Platform[] = [],
  ride = false,
  options: StepOptions = {},
): StepResult {
  const { keepInside = false, peek = 0, ledges = false } = options;
  const { floor, minX, maxX } = bounds(size, area, keepInside, peek);
  const usable = usablePlatforms(platforms, size, area);
  let { x, y, vy, support } = body;
  let vx = body.vx ?? 0;
  const { edge } = body;
  const feetX = () => x + size.width / 2;
  const feetY = y + size.height;
  let landed = false;
  let impact: StepResult['impact'] = null;

  // Hanging from a caught edge: it hangs a moment, then pulls itself up and stands on it.
  if (body.ledge) {
    const held = usable.find((p) => p.id === body.ledge!.id && feetX() >= p.left && feetX() <= p.right);
    if (held) {
      const t = body.ledge.t + dt;
      const hangY = held.y - size.height * LEDGE_GRIP;
      const standY = held.y - size.height;
      const edgeNow = { left: held.left, right: held.right, y: held.y };
      if (t >= CLIMB_TOTAL_S) {
        return {
          body: { x, y: standY, vy: 0, vx: 0, support: held.id, edge: edgeNow, ledge: null },
          grounded: true,
          landed: true,
          wall: 0,
          climbed: true,
        };
      }
      return {
        body: { x, y: hangY + (standY - hangY) * climbLift(t), vy: 0, vx: 0, support: null, edge: null, ledge: { id: held.id, t } },
        grounded: true,
        landed: false,
        wall: 0,
        onLedge: true,
      };
    }
    // The window went away under the hands: it falls.
  }

  // Still standing where it stood? A window that moved, closed or got covered there is gone.
  let standing: Platform | undefined;
  let rode = 0;
  if (support !== null) {
    // Riding: the window moved (up, down or sideways, its width the same): it goes along.
    if (ride && edge) {
      const moved = movedEdge(usable, support, edge, feetX());
      if (moved && (moved.dx !== 0 || Math.abs(moved.platform.y - feetY) > SUPPORT_TOLERANCE)) {
        x += moved.dx;
        rode = moved.dx;
        standing = moved.platform;
      }
    }
    standing ??= usable.find(
      (p) => p.id === support && Math.abs(p.y - feetY) <= SUPPORT_TOLERANCE && feetX() >= p.left && feetX() <= p.right,
    );
    if (!standing) support = null;
  }

  if (standing) {
    y = standing.y - size.height;
    vy = 0;
  } else if (y < floor - 0.5 || vy < 0) {
    vy = Math.min(vy + GRAVITY * scale * dt, MAX_FALL * scale);
    // A throw carries on sideways, slowed by the air.
    x += vx * dt;
    vx *= Math.max(0, 1 - AIR_DRAG * dt);
    const nextFeet = feetY + vy * dt;
    // The highest platform passed in this step under the feet (or just above them, see LANDING_GRACE).
    const grace = LANDING_GRACE * scale;
    const hit = usable
      .filter((p) => p.y >= feetY - grace && p.y <= nextFeet && feetX() >= p.left && feetX() <= p.right)
      .sort((a, b) => a.y - b.y)[0];
    // Falling with the feet already below an edge: the raised hands may catch it as they pass.
    const grip = y + size.height * LEDGE_GRIP;
    const inset = size.width * LEDGE_INSET;
    const caught =
      ledges && vy > 0 && !hit
        ? usable
            .filter((p) => p.y > grip && p.y <= grip + vy * dt && p.y < feetY && feetX() >= p.left + inset && feetX() <= p.right - inset)
            .sort((a, b) => a.y - b.y)[0]
        : undefined;
    if (caught) {
      return {
        body: { x, y: caught.y - size.height * LEDGE_GRIP, vy: 0, vx: 0, support: null, edge: null, ledge: { id: caught.id, t: 0 } },
        grounded: true,
        landed: false,
        wall: 0,
        caught: true,
        onLedge: true,
      };
    }
    const fall = { down: vy, side: vx };
    if (hit) {
      y = hit.y - size.height;
      support = hit.id;
      standing = hit;
      impact = fall;
      vy = 0;
      vx = 0;
      landed = true;
    } else {
      y += vy * dt;
      if (y < area.y) {
        y = area.y;
        vy = Math.max(0, vy);
      }
      if (y >= floor) {
        y = floor;
        impact = fall;
        vy = 0;
        vx = 0;
        landed = true;
      }
    }
  } else {
    // On the floor, or below it (taskbar moved, other monitor): stand on it.
    y = floor;
    vy = 0;
    vx = 0;
  }
  const grounded = !!standing || y >= floor - 0.5;

  if (grounded && walk !== 0) x += walk * WALK_PACE * size.height * dt;
  let wall: -1 | 0 | 1 = 0;
  let wallSpeed = 0;
  // On a window its ends are walls too: the figure walks back instead of off it (a little
  // inside, so rounding the window's position never puts the feet past the end).
  const keep = END_KEEP * scale;
  const left = standing ? Math.max(minX, standing.left + keep - size.width / 2) : minX;
  const right = standing ? Math.min(maxX, standing.right - keep - size.width / 2) : maxX;
  const pan = DANCE_PAN * size.height * dt;
  // A walking step that runs a little past the wall is a wall hit, not something to glide back from.
  const walked = grounded && walk !== 0 ? Math.abs(walk) * WALK_PACE * size.height * dt : 0;
  const glideMin = Math.max(GLIDE_MIN * scale, walked * 1.5);
  if (x < left && grounded && left - x > glideMin) {
    // Far beyond the wall (dancing at the edge, peek ended, dropped there): glide back, don't snap.
    x = Math.min(left, x + pan);
  } else if (x > right && grounded && x - right > glideMin) {
    x = Math.max(right, x - pan);
  } else if (x < left) {
    x = left;
    wall = -1;
    if (!grounded) wallSpeed = Math.abs(vx);
    vx = Math.abs(vx) * WALL_BOUNCE;
  } else if (x > right) {
    x = right;
    wall = 1;
    if (!grounded) wallSpeed = Math.abs(vx);
    vx = -Math.abs(vx) * WALL_BOUNCE;
  }
  const nextEdge = standing ? { left: standing.left, right: standing.right, y: standing.y } : null;
  return { body: { x, y, vy, vx, support, edge: nextEdge, ledge: null }, grounded, landed, wall, impact, wallSpeed, rode };
}
