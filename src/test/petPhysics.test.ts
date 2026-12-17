import { describe, expect, it } from 'vitest';
import { GaitMeter } from '../components/avatar/gait';
import {
  bounds,
  edgeCorner,
  MAX_THROW,
  planJump,
  rampWalk,
  stepBody,
  throwVelocity,
  usablePlatforms,
  walkArea,
  WALK_PACE,
  WALK_RAMP_S,
  type Body,
  type Platform,
} from '../components/companion/petPhysics';

const area = { x: 0, y: 0, width: 1920, height: 1040 };
const size = { width: 300, height: 440 };
const floor = 1040 - 440;
const at = (x: number, y: number, support: string | null = null, edge: Body['edge'] = null): Body => ({
  x,
  y,
  vy: 0,
  support,
  edge,
});

/** Steps at 30 fps until it lands (or gives up). */
function fall(body: Body, platforms: Platform[] = []) {
  for (let i = 0; i < 120; i++) {
    const step = stepBody(body, size, area, 1 / 30, 0, 1, platforms);
    body = step.body;
    if (step.landed) return { body, landed: true };
  }
  return { body, landed: false };
}

describe('petPhysics on the floor', () => {
  it('falls from the air and lands on the floor of the work area', () => {
    const { body, landed } = fall(at(500, 100));
    expect(landed).toBe(true);
    expect(body).toMatchObject({ x: 500, y: floor, vy: 0, vx: 0, support: null });
  });

  it('stands still on the floor and snaps up when below it', () => {
    expect(stepBody(at(10, floor), size, area, 0.1, 0, 1)).toMatchObject({ grounded: true, landed: false });
    expect(stepBody(at(10, floor + 80), size, area, 0.1, 0, 1).body.y).toBe(floor);
  });

  it('walks only on the ground, at a pace that grows with the pet', () => {
    expect(stepBody(at(500, floor), size, area, 1, 1, 2).body.x).toBeCloseTo(500 + WALK_PACE * size.height);
    expect(stepBody(at(500, 0), size, area, 0.1, 1, 1).body.x).toBe(500);
  });

  it('stops at the side walls and reports which one', () => {
    const { minX, maxX } = bounds(size, area);
    expect(stepBody(at(minX + 1, floor), size, area, 1, -1, 1)).toMatchObject({ wall: -1, body: { x: minX } });
    expect(stepBody(at(maxX - 1, floor), size, area, 1, 1, 1)).toMatchObject({ wall: 1, body: { x: maxX } });
    // The window may stand a little outside, so the figure itself reaches the edge.
    expect(minX).toBeLessThan(area.x);
    expect(maxX + size.width).toBeGreaterThan(area.x + area.width);
  });

  it('uses the work area of a second monitor', () => {
    const second = { x: 1920, y: -200, width: 1280, height: 984 };
    expect(stepBody(at(2100, 900), size, second, 0.1, 0, 1).body.y).toBe(-200 + 984 - 440);
  });
});

describe('petPhysics across monitors', () => {
  // Laptop left, a taller external screen to its right, a third one far away above.
  const laptop = { x: 0, y: 0, width: 1920, height: 1040 };
  const external = { x: 1920, y: -400, width: 2560, height: 1400 };
  const away = { x: 5000, y: -2000, width: 1000, height: 800 };
  const monitors = [laptop, external, away];

  it('walks through to a monitor beside it, with the floor of the one under the feet', () => {
    const onLaptop = walkArea(monitors, 1000, laptop);
    expect(onLaptop).toEqual({ x: 0, y: 0, width: 1920 + 2560, height: 1040 });
    const onExternal = walkArea(monitors, 2500, laptop);
    expect(onExternal).toEqual({ x: 0, y: -400, width: 1920 + 2560, height: 1400 });
  });

  it('keeps the wall where no monitor continues', () => {
    expect(walkArea(monitors, 5500, laptop)).toEqual(away);
    expect(walkArea([laptop], 100, laptop)).toEqual(laptop);
  });
});

describe('petPhysics when thrown', () => {
  it('takes the speed of the last moves, clamped', () => {
    const samples = [
      { t: 0, x: 100, y: 500 },
      { t: 50, x: 150, y: 480 },
      { t: 100, x: 200, y: 460 },
    ];
    expect(throwVelocity(samples, 1)).toEqual({ vx: 1000, vy: -400 });
    expect(throwVelocity([{ t: 0, x: 0, y: 0 }, { t: 10, x: 1000, y: 0 }], 1).vx).toBe(MAX_THROW);
    expect(throwVelocity([{ t: 0, x: 0, y: 0 }], 1)).toEqual({ vx: 0, vy: 0 });
  });

  it('flies sideways and up, then lands and stops', () => {
    let body: Body = { ...at(500, floor), vx: 800, vy: -900 };
    let maxHeight = floor;
    let landedAt = -1;
    for (let i = 0; i < 200 && landedAt < 0; i++) {
      const step = stepBody(body, size, area, 1 / 30, 0, 1);
      body = step.body;
      maxHeight = Math.min(maxHeight, body.y);
      if (step.landed) landedAt = i;
    }
    expect(maxHeight).toBeLessThan(floor - 50);
    expect(body.x).toBeGreaterThan(600);
    expect(body).toMatchObject({ y: floor, vx: 0, vy: 0 });
  });

  it('bounces off a wall in the air', () => {
    const { maxX } = bounds(size, area);
    const step = stepBody({ ...at(maxX - 5, 100), vx: 1000 }, size, area, 1 / 30, 0, 1);
    expect(step.wall).toBe(1);
    expect(step.body.vx).toBeLessThan(0);
  });

  it('clamps upward throws at the top work-area edge so the head stays on screen', () => {
    const step = stepBody({ ...at(500, 10), vy: -1500 }, size, area, 0.05, 0, 1);
    expect(step.body.y).toBe(area.y);
    expect(step.body.vy).toBeGreaterThanOrEqual(0);
  });
});

describe('petPhysics on other windows', () => {
  // A window whose top edge runs from x 400 to 1400 at y 700.
  const editor: Platform = { id: 'editor', left: 400, right: 1400, y: 700 };

  it('lands on the first window edge under its feet', () => {
    const { body, landed } = fall(at(700, 0), [editor]);
    expect(landed).toBe(true);
    expect(body).toMatchObject({ y: 700 - 440, support: 'editor' });
  });

  it('lands on a title bar it was let go a little inside of', () => {
    // Feet 20 px below the top edge of the window.
    const { body } = fall(at(700, 700 + 20 - 440), [editor]);
    expect(body).toMatchObject({ y: 700 - 440, support: 'editor' });
    // Far inside the window it falls on to the floor.
    expect(fall(at(700, 700 + 120 - 440), [editor]).body).toMatchObject({ y: floor, support: null });
  });

  it('falls past a window that is not under its feet', () => {
    const { body } = fall(at(1500, 0), [editor]);
    expect(body).toMatchObject({ y: floor, support: null });
  });

  it('turns at the ends of the window instead of walking off', () => {
    // Feet (window centre) at the right end of the edge: they stop 2 px inside it.
    const step = stepBody(at(1400 - 150 - 3, 260, 'editor'), size, area, 1, 1, 1, [editor]);
    expect(step).toMatchObject({ grounded: true, wall: 1, body: { x: 1400 - 150 - 2, y: 260, support: 'editor' } });
  });

  it('falls when the window moves or closes', () => {
    const moved = stepBody(at(700, 260, 'editor'), size, area, 1 / 30, 0, 1, [{ ...editor, y: 760 }]);
    expect(moved).toMatchObject({ grounded: false, body: { support: null } });
    const closed = stepBody(at(700, 260, 'editor'), size, area, 1 / 30, 0, 1, []);
    expect(closed.body.support).toBeNull();
  });

  it('rides along with a moved window when riding is on', () => {
    const standing = at(700, 260, 'editor', { left: 400, right: 1400, y: 700 });
    // The window went 50 px right and 80 px down.
    const moved: Platform = { id: 'editor', left: 450, right: 1450, y: 780 };
    const step = stepBody(standing, size, area, 1 / 30, 0, 1, [moved], true);
    expect(step).toMatchObject({ grounded: true, landed: false, body: { x: 750, y: 780 - 440, support: 'editor' } });
    expect(step.body.edge).toEqual({ left: 450, right: 1450, y: 780 });
    // Without riding it falls.
    expect(stepBody(standing, size, area, 1 / 30, 0, 1, [moved]).body.support).toBeNull();
  });

  it('rides along with a window moved only sideways, and stays put without riding', () => {
    const standing = at(700, 260, 'editor', { left: 400, right: 1400, y: 700 });
    const moved: Platform = { id: 'editor', left: 440, right: 1440, y: 700 };
    const step = stepBody(standing, size, area, 1 / 30, 0, 1, [moved], true);
    expect(step.body).toMatchObject({ x: 740, y: 260, support: 'editor' });
    expect(step.body.edge).toEqual({ left: 440, right: 1440, y: 700 });
    // Carried sideways: the figure keeps its balance (`PetBehavior.wobble`).
    expect(step.rode).toBe(40);
    // Without riding it keeps its place on the screen (the feet are still over the window).
    expect(stepBody(standing, size, area, 1 / 30, 0, 1, [moved]).body).toMatchObject({ x: 700, support: 'editor' });
  });

  it('falls off a ridden window that closes or is covered under the feet', () => {
    const standing = at(700, 260, 'editor', { left: 400, right: 1400, y: 700 });
    expect(stepBody(standing, size, area, 1 / 30, 0, 1, [], true).body.support).toBeNull();
    // Now only the left part is visible (width changed: no shift), the feet are not on it.
    const covered: Platform = { id: 'editor', left: 400, right: 600, y: 760 };
    expect(stepBody(standing, size, area, 1 / 30, 0, 1, [covered], true).body.support).toBeNull();
  });

  it('ignores window edges with no room for the figure above', () => {
    const maximised: Platform = { id: 'max', left: 0, right: 1920, y: 0 };
    const narrow: Platform = { id: 'narrow', left: 700, right: 740, y: 700 };
    expect(usablePlatforms([maximised, narrow, editor], size, area)).toEqual([editor]);
  });
});

describe('planJump', () => {
  const edge = (id: string, left: number, right: number, y: number): Platform => ({ id, left, right, y });
  /** Flies the planned jump with the pet's own physics and returns where it ends. */
  function fly(body: Body, platforms: Platform[]) {
    const plan = planJump(body, size, area, 1, platforms)!;
    let current: Body = { ...body, vx: plan.vx, vy: plan.vy, support: null, edge: null };
    for (let t = 0; t < 4; t += 0.033) {
      const step = stepBody(current, size, area, 0.033, 0, 1, platforms);
      current = step.body;
      if (step.landed) break;
    }
    return { plan, current };
  }

  it('climbs straight up onto a window edge above', () => {
    const { plan, current } = fly(at(650, floor), [edge('w', 700, 1100, 900)]);
    expect(plan).toMatchObject({ target: 'w', vx: 0 });
    expect(plan.vy).toBeLessThan(0);
    expect(current.support).toBe('w');
  });

  it('jumps sideways onto an edge in reach and lands on it', () => {
    const { plan, current } = fly(at(650, floor), [edge('w', 1100, 1500, 900)]);
    expect(plan.vx).toBeGreaterThan(0);
    expect(current.support).toBe('w');
  });

  it('jumps down from one window to a lower one', () => {
    const platforms = [edge('high', 600, 1000, 600), edge('low', 1100, 1500, 850)];
    const { plan, current } = fly(at(650, 600 - size.height, 'high'), platforms);
    expect(plan.target).toBe('low');
    expect(current.support).toBe('low');
  });

  it('gives up when the edge is too high or too far, or in the air', () => {
    expect(planJump(at(650, floor), size, area, 1, [edge('high', 600, 1000, 500)])).toBeNull();
    expect(planJump(at(100, floor), size, area, 1, [edge('far', 1500, 1900, 900)])).toBeNull();
    expect(planJump(at(650, 100), size, area, 1, [edge('w', 700, 1100, 900)])).toBeNull();
    expect(planJump(at(650, floor), size, area, 1, [])).toBeNull();
  });
});

describe('dancing at the screen edge', () => {
  it('glides back inside instead of snapping, and stays inside', () => {
    const win = { width: 300, height: 400 };
    const field = { x: 0, y: 0, width: 1920, height: 1080 };
    const { floor: ground } = bounds(win, field);
    let body: Body = { x: -80, y: ground, vy: 0, vx: 0, support: null, edge: null };
    const first = stepBody(body, win, field, 0.05, 0, 1, [], false, { keepInside: true });
    // Normal walls would allow -90; dancing pulls it in, but only by a step.
    expect(first.body.x).toBeGreaterThan(-80);
    expect(first.body.x).toBeLessThan(0);
    for (let i = 0; i < 40; i++) body = stepBody(body, win, field, 0.05, 0, 1, [], false, { keepInside: true }).body;
    expect(body.x).toBe(0);
    // Without dancing the overhang stays allowed.
    const calm = stepBody({ ...body, x: -80 }, win, field, 0.05, 0, 1, [], false, {});
    expect(calm.body.x).toBe(-80);
  });

  it('peeking slides further out on one side only, and glides back when it ends', () => {
    const win = { width: 300, height: 400 };
    const field = { x: 0, y: 0, width: 1920, height: 1080 };
    const { floor: ground } = bounds(win, field);
    let body: Body = { x: 0, y: ground, vy: 0, vx: 0, support: null, edge: null };
    for (let i = 0; i < 80; i++) body = stepBody(body, win, field, 0.05, -1, 1, [], false, { peek: -1 }).body;
    expect(body.x).toBe(-180);
    // The other wall stays as it was.
    expect(bounds(win, field, false, -1).maxX).toBe(bounds(win, field).maxX);
    // Peek over: it slides back to the normal limit (-90), not abruptly.
    const first = stepBody(body, win, field, 0.05, 0, 1, [], false, {}).body;
    expect(first.x).toBeGreaterThan(-180);
    expect(first.x).toBeLessThan(-90);
    for (let i = 0; i < 40; i++) body = stepBody(body, win, field, 0.05, 0, 1, [], false, {}).body;
    expect(body.x).toBe(-90);
  });
});

describe('getting going and stopping', () => {
  it('reaches full pace over WALK_RAMP_S and turns around through standing', () => {
    let gait = 0;
    const dt = WALK_RAMP_S / 10;
    for (let i = 0; i < 5; i++) gait = rampWalk(gait, 1, dt);
    expect(gait).toBeCloseTo(0.5);
    for (let i = 0; i < 10; i++) gait = rampWalk(gait, 1, dt);
    expect(gait).toBe(1);
    const seen: number[] = [];
    for (let i = 0; i < 25; i++) seen.push((gait = rampWalk(gait, -1, dt)));
    expect(seen.some((g) => Math.abs(g) < 1e-9)).toBe(true);
    expect(gait).toBe(-1);
  });
});

describe('step rhythm', () => {
  it('follows the window: full pace in 33 ms steps reads as a stroll, a stop as standing', () => {
    const meter = new GaitMeter();
    // 60 frames/s, the window moves every other frame by two frames' worth.
    for (let i = 0; i < 120; i++) meter.update(i % 2 ? 0 : (2 * WALK_PACE) / 60, 1 / 60);
    expect(meter.gait).toBeGreaterThan(0.85);
    expect(meter.gait).toBeLessThan(1.15);
    for (let i = 0; i < 60; i++) meter.update(0, 1 / 60);
    expect(meter.gait).toBeLessThan(0.01);
  });
});

describe('edgeCorner', () => {
  const on = (x: number, edge = { left: 600, right: 1200, y: 500 }): Body => ({ x, y: 60, vy: 0, support: 'w', edge });
  it('points to the nearer end of the window and knows when the feet are there', () => {
    // Feet at 800: the left end (600) is nearer; the seat is a thigh (0.18 × 440 ≈ 79 px) inside it.
    expect(edgeCorner(on(650), size, area, 1)).toEqual({ toward: -1, outward: -1 });
    expect(edgeCorner(on(900), size, area, 1)).toEqual({ toward: 1, outward: 1 });
    expect(edgeCorner(on(950), size, area, 1)).toEqual({ toward: 0, outward: 1 });
    expect(edgeCorner(on(971), size, area, 1)).toEqual({ toward: 0, outward: 1 });
    // Past the seat, right at the end: back a little.
    expect(edgeCorner(on(1050), size, area, 1)).toEqual({ toward: -1, outward: 1 });
  });
  it('skips an end past the screen side and knows nothing off a window', () => {
    // Snapped to the left side of the screen: only the right end is a corner to sit on.
    expect(edgeCorner(on(-100, { left: 0, right: 900, y: 500 }), size, area, 1)).toEqual({ toward: 1, outward: 1 });
    expect(edgeCorner({ ...on(650), support: null, edge: null }, size, area, 1)).toBeNull();
  });
});
