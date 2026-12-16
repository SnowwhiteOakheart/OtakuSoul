import { describe, expect, it } from 'vitest';
import { windowSink } from '../components/companion/pet/petConstants';
import { PET_EDGE_SINK, PET_FEET_SHARE } from '../services/avatarViewState';

describe('where the pet window sits below its body', () => {
  it('sinks standing so the feet touch the floor', () => {
    // The feet stand PET_FEET_SHARE above the window's bottom: that much goes below the floor.
    expect(windowSink(600, 0, 1)).toBeCloseTo(600 * PET_FEET_SHARE);
    expect(windowSink(600, 0, 1)).toBeGreaterThan(5);
  });

  it('keeps the edge seat where it was and does not sink hanging from a ledge', () => {
    expect(windowSink(600, 1, 1)).toBeCloseTo(600 * PET_EDGE_SINK);
    expect(windowSink(600, 0, 0)).toBe(0);
    // Halfway down onto an edge it is between the two.
    const half = windowSink(600, 0.5, 1);
    expect(half).toBeGreaterThan(windowSink(600, 0, 1));
    expect(half).toBeLessThan(windowSink(600, 1, 1));
  });
});
