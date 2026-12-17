import { describe, expect, it } from 'vitest';
import { PetAttention } from '../components/companion/pet/petAttention';

/** A fixed chance stream: the same choices every run. */
const seq = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe('PetAttention', () => {
  it('follows a moving pointer and lets go of it once it rests', () => {
    const attention = new PetAttention(seq([0.5, 0.1, 0.9, 0.3]));
    const pointer = { x: 0.6, y: 0.2 };
    attention.see(0, { x: 0, y: 0 }, { x: 0, y: 0 });
    attention.see(50, pointer, { x: 0.3, y: 0.1 });
    expect(attention.gaze(100, { pointer, talking: false })).toEqual(pointer);
    // Resting for long, it does not stare at it all the time.
    const looks = new Set<string>();
    for (let now = 4000; now < 40_000; now += 100) looks.add(JSON.stringify(attention.gaze(now, { pointer, talking: false })));
    expect(looks.size).toBeGreaterThan(1);
  });

  it('notices a pointer moving far away, where the gaze is clamped at the edge', () => {
    const attention = new PetAttention(seq([0.9, 0.9]));
    const edge = { x: 1, y: 0 };
    // Resting first: it looks elsewhere.
    attention.see(0, edge, { x: 5, y: 0 });
    expect(attention.gaze(5000, { pointer: edge, talking: false })).not.toEqual(edge);
    // Just after losing interest a far move leaves it cold …
    attention.see(5000, edge, { x: 5, y: 0 });
    attention.see(5050, edge, { x: 5.3, y: 0.2 });
    expect(attention.gaze(5100, { pointer: edge, talking: false })).not.toEqual(edge);
    // … later a brisk move far off on the desktop (the clamped gaze does not change) catches it.
    attention.see(10_000, edge, { x: 5.3, y: 0.2 });
    attention.see(10_050, edge, { x: 5.6, y: 0.4 });
    expect(attention.gaze(10_100, { pointer: edge, talking: false })).toEqual(edge);
  });

  it('knows when the pointer rests right before the face', () => {
    const attention = new PetAttention();
    const face = { x: 0.1, y: 0.05 };
    attention.see(0, face, { x: 2, y: 1 });
    attention.see(50, face, { x: 2.1, y: 1 });
    expect(attention.restingNear(1000, face, 3500)).toBe(false);
    expect(attention.restingNear(4000, { x: 0.8, y: 0 }, 3500)).toBe(false);
    expect(attention.restingNear(4000, face, 3500)).toBe(true);
    // Once per rest.
    expect(attention.restingNear(9000, face, 3500)).toBe(false);
  });

  it('looks mostly at the user while talking', () => {
    const attention = new PetAttention();
    const pointer = { x: -0.9, y: 0.5 };
    let atUser = 0;
    let total = 0;
    for (let now = 0; now < 120_000; now += 100, total += 1) {
      const gaze = attention.gaze(now, { pointer, talking: true });
      if (gaze.x === 0) atUser += 1;
    }
    expect(atUser / total).toBeGreaterThan(0.5);
  });
});
