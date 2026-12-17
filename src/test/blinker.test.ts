import { describe, expect, it } from 'vitest';
import { createBlinker } from '../components/avatar/avatarStage';

describe('createBlinker', () => {
  it('closes faster than it opens', () => {
    const blink = createBlinker(() => 0.5);
    // The first blink starts on the first frame after 2 s and lasts 0.2 s; shut at 35 %.
    expect(blink(2.01)).toBe(0);
    expect(blink(2.01 + 0.035)).toBeGreaterThan(0.6);
    expect(blink(2.01 + 0.07)).toBeCloseTo(1, 2);
    // Halfway back up takes longer than halfway down.
    expect(blink(2.01 + 0.07 + 0.065)).toBeGreaterThan(0.6);
    expect(blink(2.3)).toBe(0);
    // The next one comes later (1.8 + 4.5 · 0.25 s).
    expect(blink(3)).toBe(0);
  });

  it('blinks twice in a row now and then', () => {
    const blink = createBlinker(() => 0.05);
    blink(2.01);
    blink(2.3);
    // The second follows 0.12 s after the first ended.
    blink(2.43);
    expect(blink(2.5)).toBeGreaterThan(0.5);
  });
});
