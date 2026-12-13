import { drift, DRIVES, ease, emptyMind, lived, OWN_DOING, type Drive, type PetMind, type Urges } from '../components/companion/pet/petMind';
import { describe, expect, it } from 'vitest';
import { PetBehavior, type PetCue } from '../components/companion/petBehavior';
import { temperamentOf } from '../components/companion/petBond';
import { rampWalk, stepBody, type Body, type Platform } from '../components/companion/petPhysics';
import { planLeap, scoutPlan, type World } from '../components/companion/pet/petRoutes';
import { planSteps, planWeights, type PetPlanKind } from '../components/companion/pet/petPlans';
import { knockGap, NEUTRAL_TRAITS, TEMPERAMENTS, TRAITS, type Liveliness, type Temperament } from '../components/companion/pet/petTemperament';

const area = { x: 0, y: 0, width: 1920, height: 1040 };
const size = { width: 300, height: 440 };
const floorY = area.height - size.height;
const windowAt = (id: string, left: number, right: number, y: number): Platform => ({ id, left, right, y });
const onFloor = (feet: number, platforms: Platform[] = []): World => ({
  body: { x: feet - size.width / 2, y: floorY, vy: 0, support: null, edge: null },
  size,
  area,
  scale: 1,
  platforms,
});
const onWindow = (feet: number, p: Platform, others: Platform[] = []): World => ({
  ...onFloor(feet, [p, ...others]),
  body: { x: feet - size.width / 2, y: p.y - size.height, vy: 0, support: p.id, edge: { left: p.left, right: p.right, y: p.y } },
});

/** Small seeded generator, so a simulated afternoon is the same every time. */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

describe('routes of the pet’s plans', () => {
  it('finds a low window to jump onto and where to walk first', () => {
    const world = onFloor(300, [windowAt('low', 900, 1400, 900)]);
    const scout = scoutPlan('explore', world, () => 0)!;
    expect(scout.target).toBe('low');
    expect(scout.points[0]).toBeGreaterThan(900);
    expect(scout.points[0]).toBeLessThan(1400);
    expect(scout.gaze.x).toBeGreaterThan(0);
  });

  it('climbs a window that is too high to jump onto, but not one out of reach of its hands', () => {
    // 1040 − 520 = 520 px up: higher than a jump (240), within a jump plus raised arms.
    expect(planLeap(onFloor(1100, [windowAt('high', 900, 1400, 520)]), 'high')).not.toBeNull();
    const tall: World = { ...onFloor(1100), area: { ...area, height: 1440 }, platforms: [windowAt('top', 900, 1400, 500)] };
    tall.body.y = 1000;
    expect(planLeap(tall, 'top')).toBeNull();
    expect(scoutPlan('explore', tall, () => 0)).toBeNull();
  });

  it('gets onto edges of every height up to its reach, at every size and scaling', () => {
    for (const scale of [1, 1.25, 1.5]) {
      for (const height of [300, 440, 640]) {
        const big = { x: 0, y: 0, width: 2560 * scale, height: 1440 * scale };
        const pet = { width: height * 0.68 * scale, height: height * scale };
        for (let rise = 40; rise <= height * 0.88 + 180; rise += 20) {
          const world: World = {
            body: { x: 1000 * scale - pet.width / 2, y: big.height - pet.height, vy: 0, support: null, edge: null },
            size: pet,
            area: big,
            scale,
            platforms: [windowAt('w', 700 * scale, 1400 * scale, big.height - rise * scale)],
          };
          expect(planLeap(world, 'w'), `${height}px ×${scale}, ${rise}px hoch`).not.toBeNull();
        }
      }
    }
  });

  it('prefers another window than the one it explored last', () => {
    const world = onFloor(700, [windowAt('a', 300, 800, 900), windowAt('b', 1000, 1500, 900)]);
    for (const roll of [0, 0.5, 0.99]) expect(scoutPlan('explore', world, () => roll, 'a')!.target).toBe('b');
    const only = onFloor(700, [windowAt('a', 300, 800, 900)]);
    expect(scoutPlan('explore', only, () => 0, 'a')!.target).toBe('a');
  });

  it('gets down from a window at its nearer end, and not where the screen ends', () => {
    const open = scoutPlan('descend', onWindow(700, windowAt('w', 600, 1200, 600)), () => 0)!;
    expect(open.points[0]).toBeLessThan(650);
    // The left end is at the screen's side: the right one it is.
    const snapped = scoutPlan('descend', onWindow(300, windowAt('w', 0, 1000, 600)), () => 0)!;
    expect(snapped.points[0]).toBeGreaterThan(950);
    expect(scoutPlan('descend', onWindow(900, windowAt('w', 0, 1920, 600)), () => 0)).toBeNull();
    expect(scoutPlan('descend', onFloor(900), () => 0)).toBeNull();
  });

  it('strolls only to places it can walk to, a little way off', () => {
    const p = windowAt('w', 600, 1200, 600);
    for (let i = 0; i < 20; i++) {
      const { points } = scoutPlan('stroll', onWindow(900, p), seeded(i))!;
      for (const x of points) {
        expect(x).toBeGreaterThanOrEqual(p.left);
        expect(x).toBeLessThanOrEqual(p.right);
      }
      expect(Math.abs(points[0]! - 900)).toBeGreaterThanOrEqual(120);
    }
    expect(scoutPlan('stroll', onWindow(700, windowAt('tiny', 620, 780, 600)), () => 0.5)).toBeNull();
  });
});

describe('temperament', () => {
  it('is fixed per character, and all of them occur', () => {
    expect(temperamentOf('shiori')).toBe(temperamentOf('shiori'));
    const seen = new Set(Array.from({ length: 200 }, (_, i) => temperamentOf(`figure-${i}`)));
    expect(seen.size).toBe(TEMPERAMENTS.length);
  });

  it('shifts what it sets its mind on', () => {
    const share = (temperament: Temperament, kind: PetPlanKind) => {
      const weights = planWeights({ onWindow: false, windowMs: 0, floorSit: true, fatigue: 0, night: false }, TRAITS[temperament]);
      return weights.find(([k]) => k === kind)![1] / weights.reduce((sum, [, w]) => sum + w, 0);
    };
    expect(share('curious', 'explore')).toBeGreaterThan(share('lazy', 'explore'));
    expect(share('lazy', 'nest')).toBeGreaterThan(share('playful', 'nest'));
  });

  it('wants down only from a window, more the longer it is up there', () => {
    const down = (onWindowNow: boolean, windowMs: number) =>
      planWeights({ onWindow: onWindowNow, windowMs, floorSit: true, fatigue: 0, night: false }, NEUTRAL_TRAITS).find(([k]) => k === 'descend')![1];
    expect(down(false, 0)).toBe(0);
    expect(down(true, 180_000)).toBeGreaterThan(down(true, 0));
  });
});

/** The pet with its physics, as `usePetWindowPhysics` and `DesktopPet` connect them. */
function simulate(opts: {
  temperament?: Temperament;
  liveliness?: Liveliness;
  seed?: number;
  minutes: number;
  platforms?: Platform[];
  setup?: (pet: PetBehavior) => void;
  each?: (pet: PetBehavior, now: number, body: Body) => void;
  onCue?: (cue: PetCue) => void;
}) {
  const random = seeded(opts.seed ?? 1);
  const pet = new PetBehavior(0, random);
  pet.setFloorSit(true);
  pet.setNature(opts.temperament ?? 'curious', opts.liveliness ?? 'lively');
  opts.setup?.(pet);
  const platforms = opts.platforms ?? [];
  let body: Body = { x: 200, y: floorY, vy: 0, support: null, edge: null };
  let goal: { x: number; direction: number } | null = null;
  let walk: -1 | 0 | 1 = 0;
  let gait = 0;
  const log: { now: number; cue: PetCue }[] = [];
  const supports: (string | null)[] = [null];
  const world = (): World => ({ body, size, area, scale: 1, platforms });
  for (let now = 0; now < opts.minutes * 60_000; now += 33) {
    pet.pointer(now);
    gait = rampWalk(gait, walk, 0.033);
    const step = stepBody(body, size, area, 0.033, gait, 1, platforms, false, { keepInside: true, ledges: true });
    if (step.caught) pet.setLedge(true, now);
    if (step.climbed) pet.setLedge(false, now);
    pet.setGrounded(step.grounded, now, step.impact ? { down: step.impact.down, side: step.impact.side, height: size.height } : null);
    pet.setOnWindow(step.body.support !== null, now);
    if (step.wall) {
      gait = 0;
      pet.bumped(step.wall, now);
    }
    body = step.body;
    if (step.grounded && !step.onLedge && supports.at(-1) !== body.support) supports.push(body.support);
    if (goal) {
      const dx = goal.x - (body.x + size.width / 2);
      if (!pet.heading) goal = null;
      else if (Math.abs(dx) <= 12 || Math.sign(dx) !== goal.direction) {
        goal = null;
        pet.goalReached(now);
      }
    }
    if (Math.floor(now / 100) === Math.floor((now - 33) / 100)) continue;
    const { frame, cues } = pet.tick(now);
    walk = frame.walk;
    for (const cue of cues) {
      log.push({ now, cue });
      opts.onCue?.(cue);
      if (cue.kind === 'plan') {
        const scout = scoutPlan(cue.plan, world(), random);
        if (scout) pet.follow(now, cue.plan, scout);
        else pet.noPlan(now, cue.plan);
      } else if (cue.kind === 'walkTo') {
        const dx = cue.x - (body.x + size.width / 2);
        if (Math.abs(dx) <= 12) pet.goalReached(now);
        else {
          goal = { x: cue.x, direction: Math.sign(dx) };
          pet.goTo(now, dx < 0 ? -1 : 1);
        }
      } else if (cue.kind === 'leap') {
        const leap = planLeap(world(), cue.target);
        if (leap) {
          body = { ...body, ...leap, support: null, edge: null };
          pet.jumped(now);
        } else pet.planFailed(now);
      }
    }
    opts.each?.(pet, now, body);
  }
  return { log, supports, pet, body };
}

describe('its needs decide what it does', () => {
  const desk = [windowAt('low', 800, 1300, 880), windowAt('high', 1200, 1700, 560)];
  const calm: Urges = { rest: 0.1, curiosity: 0.1, closeness: 0.1, play: 0.1, hunger: 0 };
  const share = (urges: Urges, what: string[]) => {
    const thoughts = [4, 5, 6].flatMap((seed) =>
      simulate({ seed, liveliness: 'normal', minutes: 40, platforms: desk, setup: (pet) => pet.setUrges(urges) }).log.flatMap(({ cue }) => (cue.kind === 'thought' ? [cue.thought] : [])),
    );
    return { share: thoughts.filter((t) => what.includes(t.what)).length / thoughts.length, thoughts };
  };

  it('explores when curious, sits when tired, and says so', () => {
    const curious = share({ ...calm, curiosity: 0.95 }, ['explore', 'stroll']);
    const tired = share({ ...calm, rest: 0.95 }, ['nest', 'sit']);
    expect(curious.share).toBeGreaterThan(share({ ...calm, rest: 0.95 }, ['explore', 'stroll']).share + 0.25);
    expect(tired.share).toBeGreaterThan(share({ ...calm, curiosity: 0.95 }, ['nest', 'sit']).share + 0.25);
    expect(curious.thoughts.filter((t) => t.what === 'explore').every((t) => t.need === 'curiosity')).toBe(true);
    expect(tired.thoughts.filter((t) => t.what === 'nest').every((t) => t.need === 'rest')).toBe(true);
    expect(share(calm, []).thoughts.every((t) => t.need === null)).toBe(true);
  });

  it('settles over hours instead of sticking at either end', () => {
    for (const [temperament, platforms] of TEMPERAMENTS.flatMap((one): [Temperament, Platform[]][] => [[one, desk], [one, []]])) {
      let mind: PetMind = { ...emptyMind(), at: 1 };
      let last = 0;
      const seen: Record<Drive, number[]> = { rest: [], curiosity: [], closeness: [], play: [] };
      const falls: number[] = [];
      let nowMs = 0;
      simulate({
        temperament, liveliness: 'normal', seed: 7, minutes: 240, platforms,
        each: (pet, now) => {
          nowMs = now;
          if (now - last < 30_000) return;
          last = now;
          mind = drift(mind, 1 + now, temperament, pet.resting);
          pet.setUrges({ ...mind.drives, hunger: 0 });
          if (now > 60 * 60_000) for (const key of DRIVES) seen[key].push(mind.drives[key]);
        },
        onCue: (cue) => {
          if (cue.kind === 'planOver' && cue.plan === 'explore') mind = lived(mind, 'explored', mind.at, null);
          else if (cue.kind === 'planOver') mind = ease(mind, OWN_DOING[cue.plan] ?? {});
          if (cue.kind === 'thought' && (cue.thought.what === 'jump' || cue.thought.what === 'visit')) mind = ease(mind, OWN_DOING[cue.thought.what] ?? {});
          if (cue.kind === 'fell') falls.push(nowMs);
        },
      });
      const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length;
      // Only a real fall counts as one: its own climbing and jumping down does not.
      expect(falls, temperament).toEqual([]);
      for (const list of Object.values(seen)) {
        expect(mean(list), temperament).toBeGreaterThan(0.04);
        expect(mean(list), temperament).toBeLessThan(0.85);
        expect(list.at(-1), temperament).toBeLessThan(0.95);
      }
    }
  });
});

describe('the pet follows its plans', () => {
  const desk = [windowAt('low', 800, 1300, 880), windowAt('high', 1200, 1700, 560)];

  it('climbs onto windows by itself and comes down again', () => {
    const { supports } = simulate({ minutes: 30, platforms: desk });
    expect(supports).toContain('low');
    expect(supports).toContain('high');
    expect(supports.lastIndexOf(null)).toBeGreaterThan(0);
  });

  it('never gets stuck: every temperament keeps doing things', () => {
    for (const temperament of TEMPERAMENTS) {
      for (const seed of [2, 3]) {
        const { log } = simulate({ temperament, seed, liveliness: 'normal', minutes: 25, platforms: desk });
        const plans = log.filter(({ cue }) => cue.kind === 'plan');
        expect(plans.length, temperament).toBeGreaterThan(3);
        expect(plans.at(-1)!.now, temperament).toBeGreaterThan(12 * 60_000);
      }
    }
  });

  it('does more when lively than when calm', () => {
    const plans = (liveliness: Liveliness) =>
      simulate({ liveliness, minutes: 30, platforms: desk }).log.filter(({ cue }) => cue.kind === 'plan').length;
    expect(plans('lively')).toBeGreaterThan(plans('calm') * 2);
  });

  it('makes no plans in focus, saving power, held by a posture or with idle actions off', () => {
    const blocks: ((pet: PetBehavior) => void)[] = [
      (pet) => pet.setFocus(true, 0),
      (pet) => pet.setSaving(true),
      (pet) => pet.setPose('stand'),
      (pet) => pet.setIdleActions(false),
      (pet) => pet.setPeeking(true),
      (pet) => pet.setPhysics(false),
    ];
    for (const setup of blocks) {
      expect(simulate({ minutes: 10, platforms: desk, setup }).log.some(({ cue }) => cue.kind === 'plan')).toBe(false);
    }
  });

  it('goes on with its plan after being talked to, and forgets it when carried off', () => {
    const start = () => {
      const pet = new PetBehavior(0, () => 0.5);
      pet.setNature('curious', 'lively');
      pet.follow(0, 'stroll', { points: [500, 900], target: null, gaze: { x: 1, y: 0 } });
      return pet;
    };
    const talked = start();
    talked.tick(100);
    talked.say(200, 1000);
    talked.tick(300);
    expect(talked.planning).toBe('stroll');
    talked.tick(1400);
    expect(talked.tick(1500).frame.gaze).toEqual({ x: 1, y: 0 });

    const lifted = start();
    lifted.tick(100);
    lifted.dragStart(200);
    lifted.tick(300);
    expect(lifted.planning).toBeNull();
  });

  it('gives up when the window is gone before it jumps', () => {
    const pet = new PetBehavior(0, () => 0.99);
    pet.setNature('curious', 'normal');
    pet.follow(0, 'explore', { points: [], target: 'gone', gaze: { x: 0, y: 1 } });
    let leapt = false;
    for (let now = 100; now < 6000 && !leapt; now += 100) {
      if (pet.tick(now).cues.some((cue) => cue.kind === 'leap')) {
        pet.planFailed(now);
        leapt = true;
      }
    }
    expect(leapt).toBe(true);
    expect(pet.planning).toBeNull();
  });

  it('has the steps of a plan in order', () => {
    const steps = planSteps('explore', { points: [10], target: 'w', gaze: { x: 0, y: 1 } }, () => 0.9);
    expect(steps.map((step) => step.do)).toEqual(['glance', 'walk', 'leap', 'act', 'rest']);
  });
});

describe('knocking on the screen', () => {
  it('leans to the glass, says so and goes on afterwards', () => {
    const pet = new PetBehavior(0, () => 0.5);
    pet.setFloorSit(true);
    pet.tick(100);
    expect(pet.knock(200)).toBe(true);
    const { frame, cues } = pet.tick(300);
    expect(frame).toMatchObject({ mode: 'reacting', hands: { kind: 'knock' }, fx: { kind: 'knock' } });
    expect(cues).toContainEqual({ kind: 'bubble', text: 'knock' });
    expect(pet.knock(400)).toBe(false);
    expect(pet.tick(4000).frame).toMatchObject({ mode: 'idle', hands: null, fx: null });
  });

  it('leaves the user alone in focus, with the menu open, asleep or with its own moves off', () => {
    const blocks: ((pet: PetBehavior) => void)[] = [
      (pet) => pet.setFocus(true, 0),
      (pet) => pet.setGame(true, 0),
      (pet) => pet.attend(0),
      (pet) => pet.setIdleActions(false),
      (pet) => pet.setSaving(true),
      (pet) => pet.say(0, 60_000),
      (pet) => pet.dragStart(0),
    ];
    for (const block of blocks) {
      const pet = new PetBehavior(0, () => 0.5);
      block(pet);
      pet.tick(100);
      expect(pet.knock(200)).toBe(false);
    }
  });

  it('waits long, the affectionate less than the shy', () => {
    expect(knockGap('cuddly', 'normal', () => 0)).toBeGreaterThanOrEqual(15 * 60_000);
    expect(knockGap('cuddly', 'normal', () => 0.5)).toBeLessThan(knockGap('shy', 'normal', () => 0.5));
    expect(knockGap('curious', 'lively', () => 0.5)).toBeLessThan(knockGap('curious', 'calm', () => 0.5));
  });
});
