import { describe, expect, it } from 'vitest';
import { FOOTPRINT_MS, STEP_MS, stepFootprints } from '../components/companion/pet/petFootprints';

describe('pet footprints', () => {
  it('leaves one print per step while walking and keeps them where they were left', () => {
    const placed = { x: 1000, scale: 2 };
    let prints = stepFootprints([], placed, 0, true, 200);
    expect(prints).toHaveLength(1);
    expect(prints[0]).toMatchObject({ id: 1, gx: 1190, left: 95, opacity: 1 });
    prints = stepFootprints(prints, placed, STEP_MS - 1, true, 200);
    expect(prints).toHaveLength(1);
    prints = stepFootprints(prints, { x: 900, scale: 2 }, STEP_MS, true, 200);
    expect(prints.map((p) => p.id)).toEqual([1, 2]);
    // The window moved left by 100 physical px: the first print stays on the floor.
    expect(prints[0]!.left).toBe(145);
  });

  it('fades prints out and returns the same list when nothing changes', () => {
    const placed = { x: 0, scale: 1 };
    const first = stepFootprints([], placed, 0, true, 100);
    expect(stepFootprints(first, placed, FOOTPRINT_MS, false, 100)).toEqual([]);
    const none: never[] = [];
    expect(stepFootprints(none, placed, 10, false, 100)).toBe(none);
    expect(stepFootprints(first, null, 10, true, 100)).toEqual([]);
  });
});
