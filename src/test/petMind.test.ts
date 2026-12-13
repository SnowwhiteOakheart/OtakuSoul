import { describe, expect, it } from 'vitest';
import { drift, emptyMind, feelingAt, FOND, leading, lived, mindForPrompt, parseMind, thoughtWords, WARY, type PetMind, type Urges } from '../components/companion/pet/petMind';
import { scoutPlan, type World } from '../components/companion/pet/petRoutes';
import { HARD_LANDING, PetBehavior } from '../components/companion/petBehavior';
import { emptyBond, parseBond } from '../components/companion/petBond';

const HOUR = 3_600_000;
const noon = new Date(2026, 5, 1, 12).getTime();
const begun = (): PetMind => ({ ...emptyMind(), at: noon });
/** Time passing in half minutes, as while the pet is there. */
const spend = (mind: PetMind, hours: number, resting: boolean) => {
  let next = mind;
  for (let i = 1; i <= hours * 120; i++) next = drift(next, mind.at + i * 30_000, 'shy', resting);
  return next;
};

describe('the needs', () => {
  it('grow while it is up and go down while it rests', () => {
    const up = spend(begun(), 1, false);
    expect(up.drives.rest).toBeGreaterThan(begun().drives.rest + 0.3);
    expect(up.drives.curiosity).toBeGreaterThan(0.9);
    expect(spend(up, 0.25, true).drives.rest).toBeLessThan(up.drives.rest - 0.3);
  });

  it('a long time apart: rested, missing things, but never at the end of its tether', () => {
    const back = drift({ ...begun(), drives: { rest: 1, curiosity: 0.1, closeness: 0.1, play: 0.1 } }, noon + 24 * 14 * HOUR, 'cuddly', false);
    expect(back.drives).toEqual({ rest: 0, curiosity: 0.75, closeness: 0.75, play: 0.75 });
  });

  it('left alone it misses company only so much, a cuddly one more', () => {
    const alone = spend(begun(), 5, false).drives;
    expect(alone.closeness).toBe(0.5);
    expect(drift({ ...begun(), drives: alone }, noon + 60_000, 'cuddly', false).drives.closeness).toBeGreaterThan(0.5);
  });

  it('a clock set back or a first look changes nothing', () => {
    expect(drift(begun(), noon - HOUR, 'shy', false).drives).toEqual(emptyMind().drives);
    expect(drift(emptyMind(), noon, 'shy', false).drives).toEqual(emptyMind().drives);
  });

  it('the strongest leads only when it is strong', () => {
    const urges: Urges = { rest: 0.4, curiosity: 0.3, closeness: 0.2, play: 0.5, hunger: 0.1 };
    expect(leading(urges)).toBeNull();
    expect(leading({ ...urges, play: 0.8 })).toBe('play');
  });
});

describe('what it lived through', () => {
  it('a fall makes the place bad for hours, petting makes it dear for days', () => {
    const fell = lived(begun(), 'fell', noon, 0.82);
    expect(feelingAt(fell, 0.85, noon, 'shy')).toBeLessThan(WARY);
    expect(feelingAt(fell, 0.2, noon, 'shy')).toBe(0);
    expect(feelingAt(fell, 0.85, noon + 24 * HOUR, 'shy')).toBeGreaterThan(WARY);
    const petted = lived(begun(), 'petted', noon, 0.3);
    expect(feelingAt(petted, 0.3, noon + 4 * HOUR, 'shy')).toBeGreaterThanOrEqual(FOND);
    expect(petted.drives.closeness).toBe(0);
  });

  it('being thrown is fun for a playful one only', () => {
    const thrown = lived(begun(), 'thrown', noon, 0.5);
    expect(feelingAt(thrown, 0.5, noon, 'playful')).toBeGreaterThan(0);
    expect(feelingAt(thrown, 0.5, noon, 'shy')).toBeLessThan(0);
  });

  it('counts the same thing going on as one moment and keeps the list short', () => {
    let mind = begun();
    for (let i = 0; i < 5; i++) mind = lived(mind, 'petted', noon + i * 1000, 0.3);
    expect(mind.moments).toEqual([{ kind: 'petted', at: noon + 4000, times: 5, spot: 3 }]);
    for (let i = 0; i < 100; i++) mind = lived(mind, 'played', noon + i * HOUR, 0.3);
    expect(mind.moments.length).toBe(40);
  });

  it('survives storing with the bond; broken values fall back', () => {
    const mind = lived(begun(), 'fell', noon, 0.82);
    expect(parseBond(JSON.stringify({ ...emptyBond(), mind })).mind).toEqual(mind);
    expect(parseBond('{"points":3}').mind).toEqual(emptyMind());
    const odd = parseMind({ drives: { rest: 7, play: 'x' }, at: -1, moments: [{ kind: 'toString', at: 1, times: 1, spot: 0 }, { kind: 'fell', at: 1, times: 1, spot: 99 }, null] });
    expect(odd).toEqual({ ...emptyMind(), drives: { ...emptyMind().drives, rest: 1 } });
  });

  it('tells the model only what is true, and nothing when there is nothing', () => {
    const urges: Urges = { rest: 0.2, curiosity: 0.2, closeness: 0.2, play: 0.2, hunger: 0 };
    expect(mindForPrompt(begun(), urges, noon, 'Ayu', 'Kai')).toBeNull();
    let mind = lived(begun(), 'fell', noon - 30 * HOUR, 0.1);
    for (let i = 0; i < 3; i++) mind = lived(mind, 'petted', noon + i, 0.3);
    const text = mindForPrompt(mind, { ...urges, rest: 0.9 }, noon + HOUR, 'Ayu', 'Kai')!;
    expect(text).toContain('was petted (3 times)');
    expect(text).toContain('Ayu is tired');
    expect(text).not.toContain('fell');
  });
});

describe('places and thoughts', () => {
  const size = { width: 200, height: 400 };
  const world: World = { body: { x: 900, y: 600, vy: 0, support: null, edge: null }, size, area: { x: 0, y: 0, width: 1920, height: 1000 }, scale: 1, platforms: [] };

  it('does not settle where it fell, gladly where it was petted', () => {
    const favorite = 0.85;
    expect(scoutPlan('nest', world, () => 0, null, null, favorite, () => 0.5)!.because).toBe('fond');
    const elsewhere = scoutPlan('nest', world, () => 0, null, null, favorite, (share) => (share > 0.7 ? -0.6 : 0))!;
    expect(elsewhere.because).toBe('wary');
    expect(elsewhere.points[0]).toBeLessThan(1000);
  });

  it('strolls past the place it fell at', () => {
    const rolls = [0.95, 0.1, 0.2, 0.1, 0.1, 0.1];
    const scout = scoutPlan('stroll', world, () => rolls.shift() ?? 0.1, null, null, null, (share) => (share > 0.6 ? -0.6 : 0))!;
    expect(scout.because).toBe('wary');
    expect(scout.points[0]).toBeLessThan(1000);
  });

  it('words the reason it had; a whim stays a whim', () => {
    expect(thoughtWords({ what: 'explore', need: 'curiosity' }, () => 0)).toEqual({ key: 'pet.thought.curiosity1', felt: true });
    expect(thoughtWords({ what: 'nest', need: 'rest', because: 'wary' }, () => 0).key).toBe('pet.thought.wary1');
    expect(thoughtWords({ what: 'stroll', need: null }).felt).toBe(false);
  });

  it('only a real fall counts as one', () => {
    const falls = (letGo: boolean, speed: number, stood = 10_000) => {
      const pet = new PetBehavior(0, () => 0.5);
      pet.setGrounded(false, 0);
      if (stood) {
        pet.setGrounded(true, 10);
        pet.tick(20);
      }
      const at = 20 + stood;
      if (letGo) {
        pet.dragStart(at);
        pet.dragEnd(at + 100);
      }
      pet.setGrounded(false, at + 200);
      pet.setGrounded(true, at + 900, { down: speed, side: 0, height: 400 });
      return pet.tick(at + 950).cues.filter((cue) => cue.kind === 'fell');
    };
    expect(falls(false, 900)).toEqual([{ kind: 'fell', thrown: false }]);
    expect(falls(true, 600)).toEqual([]);
    expect(falls(true, HARD_LANDING + 100)).toEqual([{ kind: 'fell', thrown: true }]);
    expect(falls(false, 900, 0)).toEqual([]);
  });
});
