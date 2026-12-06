import { describe, expect, it } from 'vitest';
import { SeatEase, SIT_DOWN_S, STAND_UP_S, sitCurve, sitLean } from '../components/avatar/sitTimeline';

const run = (ease: SeatEase, sit: boolean, seconds: number, dt = 1 / 60) => {
  const values: number[] = [];
  for (let t = 0; t < seconds; t += dt) values.push(ease.update(sit, dt));
  return values;
};

describe('sitting down and getting up', () => {
  it('sits down in SIT_DOWN_S along an S-curve and gets up in STAND_UP_S', () => {
    const ease = new SeatEase();
    const down = run(ease, true, SIT_DOWN_S + 0.05);
    expect(ease.value).toBe(1);
    // Slow start and slow landing: the first and last steps are much smaller than the middle one.
    const steps = down.slice(1).map((v, i) => v - down[i]!);
    const middle = Math.max(...steps);
    expect(steps[0]!).toBeLessThan(middle / 20);
    expect(steps.at(-3)!).toBeLessThan(middle / 5);
    run(ease, false, STAND_UP_S + 0.05);
    expect(ease.value).toBe(0);
  });

  it('turns around midway without a jump', () => {
    const ease = new SeatEase();
    run(ease, true, SIT_DOWN_S / 2);
    const before = ease.value;
    const after = ease.update(false, 1 / 60);
    // One frame at full speed (the curve is steepest here), not a jump.
    expect(Math.abs(after - before)).toBeLessThan(0.05);
    expect(after).toBeLessThan(before);
  });

  it('takes over a share set from elsewhere', () => {
    const ease = new SeatEase();
    ease.set(0.37);
    expect(ease.value).toBeCloseTo(0.37, 5);
    expect(sitCurve(-1)).toBe(0);
    expect(sitCurve(2)).toBe(1);
  });

  it('leans forward only on the way', () => {
    expect(sitLean(0)).toBe(0);
    expect(sitLean(1)).toBe(0);
    expect(sitLean(0.5)).toBeCloseTo(1);
  });
});
