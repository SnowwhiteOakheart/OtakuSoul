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
    attention.see(0, { x: 0, y: 0 });
    attention.see(50, pointer);
    expect(attention.gaze(100, { pointer, talking: false })).toEqual(pointer);
    // Resting for long, it does not stare at it all the time.
    const looks = new Set<string>();
    for (let now = 4000; now < 40_000; now += 100) looks.add(JSON.stringify(attention.gaze(now, { pointer, talking: false })));
    expect(looks.size).toBeGreaterThan(1);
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
