import { GRAVITY, JUMP_MAX_RISE, LEDGE_GRIP, planJump, stepBody, usablePlatforms, type Body, type Platform, type Rect } from '../petPhysics';
import { FOND, WARY } from './petMind';
import type { PetPlanKind, PetScout } from './petPlans';

/**
 * Where the pet's plans (`petPlans.ts`) can go: which windows it gets onto from where it stands,
 * how it gets down again, and places to walk to. Physical pixels like `petPhysics.ts`, whose
 * `stepBody` flies every jump as a trial first. Pure.
 */
export interface World {
  body: Body;
  size: { width: number; height: number };
  area: Rect;
  scale: number;
  platforms: Platform[];
}

/** Launch speeds (physical px/s; up is negative `vy`). */
export interface Leap {
  vx: number;
  vy: number;
}

const SIM_DT = 0.033;
/** It walks at most this far for a window or a stroll (logical px). */
const FAR = 1100;
/** A stroll's next place is at least this far away (logical px). */
const NEAR = 120;
/** Jumping to catch an edge, the hands rise this far above it (logical px). */
const GRIP_CLEARANCE = 30;
/** Hopping down: up by this much, then this fast away from the window (logical px, px/s). */
const HOP_DOWN_RISE = 36;
const HOP_DOWN_SIDE = [160, 240, 340];

const feetOf = ({ body, size }: World) => body.x + size.width / 2;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Flies a leap with the pet's physics: where it ends (`id` null = the floor), or null in the air. */
function fly({ body, size, area, scale, platforms }: World, leap: Leap): { id: string | null } | null {
  let trial: Body = { ...body, ...leap, support: null, edge: null, ledge: null };
  for (let t = 0; t < 5; t += SIM_DT) {
    const step = stepBody(trial, size, area, SIM_DT, 0, scale, platforms, false, { keepInside: true, ledges: true });
    trial = step.body;
    if (step.caught) return { id: trial.ledge!.id };
    if (step.landed) return { id: trial.support };
  }
  return null;
}

/** Straight up until the hands catch the window's edge (it then climbs up by itself). */
function planClimb(world: World, target: string): Leap | null {
  const { body, size, scale, platforms, area } = world;
  for (const { id, y } of usablePlatforms(platforms, size, area)) {
    if (id !== target) continue;
    const rise = body.y + size.height * LEDGE_GRIP - y + GRIP_CLEARANCE * scale;
    if (rise <= 0 || rise > JUMP_MAX_RISE * scale) continue;
    const leap = { vx: 0, vy: -Math.sqrt(2 * GRAVITY * scale * rise) };
    if (fly(world, leap)?.id === target) return leap;
  }
  return null;
}

/** From a window's end down beside it: the side it is nearer to, if it lands somewhere else. */
function planHopDown(world: World): Leap | null {
  const { body, scale } = world;
  const { edge, support } = body;
  if (support === null || !edge) return null;
  const side = feetOf(world) - edge.left < edge.right - feetOf(world) ? -1 : 1;
  const vy = -Math.sqrt(2 * GRAVITY * HOP_DOWN_RISE) * scale;
  for (const speed of HOP_DOWN_SIDE) {
    const leap = { vx: side * speed * scale, vy };
    const end = fly(world, leap);
    if (end && end.id !== support) return leap;
  }
  return null;
}

/**
 * The leap from where it stands now onto the window `target` (a jump, or up to its edge with the
 * hands), or down from the window it stands on (`target` null). Null when it does not work from here.
 */
export function planLeap(world: World, target: string | null): Leap | null {
  if (target === null) return planHopDown(world);
  const { body, size, area, scale, platforms } = world;
  // Edges its hands are above already while it stands cannot be caught falling: up to there it jumps.
  const reach = Math.max(JUMP_MAX_RISE * scale, size.height * (1 - LEDGE_GRIP));
  const jump = planJump(body, size, area, scale, platforms, target, reach);
  return jump ? { vx: jump.vx, vy: jump.vy } : planClimb(world, target);
}

/** Where the feet can walk without leaving the ground (or window) it stands on. */
export function walkSpan({ body, size, area, scale }: World): [number, number] {
  const min = area.x + size.width / 2;
  const max = area.x + area.width - size.width / 2;
  const { edge, support } = body;
  return support !== null && edge ? [Math.max(min, edge.left + 4 * scale), Math.min(max, edge.right - 4 * scale)] : [min, max];
}

/** The same world with the feet at `x`. */
const standingAt = (world: World, x: number): World => ({ ...world, body: { ...world.body, x: x - world.size.width / 2 } });

/** Windows it can get onto, each with the nearest place to jump from. */
function reachable(world: World): { id: string; x: number; side: number }[] {
  const { body, size, area, scale, platforms } = world;
  const feet = feetOf(world);
  const [min, max] = walkSpan(world);
  if (max < min) return [];
  const found = new Map<string, { id: string; x: number; side: number }>();
  for (const p of usablePlatforms(platforms, size, area)) {
    if (p.id === body.support || found.has(p.id)) continue;
    // Well inside its ends, so the hands find the edge.
    const pad = Math.min(size.width * 0.15 + 20 * scale, (p.right - p.left) / 2);
    const x = clamp(clamp(feet, p.left + pad, p.right - pad), min, max);
    if (Math.abs(x - feet) > FAR * scale) continue;
    if (planLeap(standingAt(world, x), p.id)) found.set(p.id, { id: p.id, x, side: Math.sign((p.left + p.right) / 2 - feet) });
  }
  return [...found.values()];
}

/**
 * Looks for what a plan needs; null when it is not possible here. `avoid` is the window it
 * explored last: it prefers another one. `prefer`: where the other pet is, it goes there. `spot`: its favourite place to nest.
 * `feeling`: what a place on the ground means to it (share of it, −1 … 1): it keeps away from a bad one.
 */
export function scoutPlan(kind: PetPlanKind, world: World, random: () => number, avoid: string | null = null, prefer: string | null = null, spot: number | null = null, feeling: ((share: number) => number) | null = null): PetScout | null {
  const { body, scale, size, area } = world;
  const feet = feetOf(world);
  // Standing on the ground or a window, not in the air or on a ledge.
  if (body.ledge || (body.support === null && body.y < area.y + area.height - size.height - 0.5)) return null;
  const [min, max] = walkSpan(world);
  if (max < min) return null;
  if (kind === 'explore') {
    const all = reachable(world);
    const fresh = all.filter(({ id }) => id !== avoid);
    const friend = all.filter(({ id }) => id === prefer);
    const choice = friend.length > 0 ? friend : fresh.length > 0 ? fresh : all;
    const pick = choice[Math.min(choice.length - 1, Math.floor(random() * choice.length))];
    return pick ? { points: [pick.x], target: pick.id, gaze: { x: pick.side * 0.6, y: 0.6 }, ...(friend.length > 0 && { because: 'friend' as const }) } : null;
  }
  if (kind === 'descend') {
    if (body.support === null) return null;
    const ends = [min, max].sort((a, b) => Math.abs(a - feet) - Math.abs(b - feet));
    for (const x of ends) {
      if (planHopDown(standingAt(world, x))) {
        return { points: [x], target: null, gaze: { x: x === min ? -0.5 : 0.5, y: -0.7 } };
      }
    }
    return null;
  }
  if (kind === 'nest') {
    if (body.support !== null) return null;
    // Its favourite place (a share of the ground), else the nearer end; far away it goes part of the way.
    const share = (x: number) => (max > min ? (x - min) / (max - min) : 0.5);
    const ends = feet - min < max - feet ? [min, max] : [max, min];
    const wanted = [...(spot === null ? [] : [min + spot * (max - min)]), ...ends];
    // Where something bad happened it does not settle for now.
    const place = wanted.find((at) => !feeling || feeling(share(at)) > WARY) ?? wanted[0]!;
    const because = feeling && place !== wanted[0] ? ('wary' as const) : feeling && feeling(share(place)) >= FOND ? ('fond' as const) : undefined;
    const x = spot === null ? place : clamp(place, feet - FAR * scale, feet + FAR * scale);
    return Math.abs(x - feet) > FAR * scale ? null : { points: [x], target: null, gaze: { x: x < feet ? -0.7 : 0.7, y: 0 }, ...(because && { because }) };
  }
  // A stroll: two places, each a little way from the one before.
  const points: number[] = [];
  const ground = body.support === null && max > min ? feeling : null;
  let wary = false;
  let from = feet;
  for (let i = 0; i < 2; i++) {
    const reach = FAR * 0.6 * scale;
    const left = Math.max(0, Math.min(reach, from - min) - NEAR * scale);
    const right = Math.max(0, Math.min(reach, max - from) - NEAR * scale);
    if (left + right <= 0) break;
    const some = () => {
      const at = random() * (left + right);
      return at < left ? from - NEAR * scale - at : from + NEAR * scale + (at - left);
    };
    let to = some();
    if (ground) {
      const like = (x: number) => ground((x - min) / (max - min));
      const others = [to, some(), some()].sort((a, b) => like(b) - like(a));
      // Not where it fell; otherwise somewhere at random.
      if (like(to) <= WARY && like(others[0]!) > WARY) {
        to = others[0]!;
        wary = true;
      }
    }
    from = to;
    points.push(from);
  }
  return points.length > 0 ? { points, target: null, gaze: { x: points[0]! < feet ? -0.7 : 0.7, y: 0.05 }, ...(wary && { because: 'wary' as const }) } : null;
}
