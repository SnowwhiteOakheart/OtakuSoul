import { describe, expect, it } from 'vitest';
import { seededRandom } from '../games/types';
import { FIGURE_SPAN, chooseHidingPlace, hidingPlaces, peekShare, sidePlan, type HidingSpot } from '../games/hide';

const area = { x: 0, y: 0, width: 1920, height: 1040 };
const size = { width: 400, height: 500 };
const feet = 0.1;
const spot = (id: string, left: number, top: number, right: number, bottom: number, order: number): HidingSpot => ({ id, left, top, right, bottom, order });
const figureLeft = (x: number) => x + FIGURE_SPAN.left * size.width;
const figureRight = (x: number) => x + FIGURE_SPAN.right * size.width;

describe('hide and seek at the pet', () => {
  it('peeks out beside a window edge by the share its skill allows', () => {
    const share = 0.25;
    const places = hidingPlaces([spot('a', 600, 200, 1300, 900, 0)], [area], size, feet, share);
    expect(places).toHaveLength(2);
    const right = places.find((p) => p.side === 1)!;
    const figure = figureRight(right.x) - figureLeft(right.x);
    // A quarter of the figure is right of the window's right edge, the rest behind it.
    expect((figureRight(right.x) - 1300) / figure).toBeCloseTo(share, 5);
    const left = places.find((p) => p.side === -1)!;
    expect((600 - figureLeft(left.x)) / figure).toBeCloseTo(share, 5);
    // Feet on the window's lower edge.
    expect(right.y + size.height * (1 - feet)).toBeCloseTo(900, 0);
  });

  it('skips windows too short, slices off the screen and slices covered by a window in front', () => {
    expect(hidingPlaces([spot('low', 600, 700, 1300, 900, 0)], [area], size, feet, 0.25)).toEqual([]);
    // Right at the screen's left edge: only the right side is possible.
    expect(hidingPlaces([spot('edge', 0, 200, 700, 900, 0)], [area], size, feet, 0.25).map((p) => p.side)).toEqual([1]);
    // A window in front covers the right edge's slice.
    const front = spot('front', 1250, 100, 1700, 1000, 0);
    const places = hidingPlaces([front, spot('b', 600, 200, 1300, 900, 1)], [area], size, feet, 0.25);
    expect(places.filter((p) => p.behind === 'b').map((p) => p.side)).toEqual([-1]);
  });

  it('a better player shows less of itself', () => {
    expect(peekShare({ skill: 1, risk: 0 })).toBeLessThan(peekShare({ skill: 0, risk: 0 }));
    expect(peekShare({ skill: 0, risk: 1 })).toBeLessThanOrEqual(0.4);
    expect(peekShare({ skill: 1, risk: 0 })).toBeGreaterThanOrEqual(0.15);
  });

  it('does not hide behind the same window twice in a row, and uses the screen side without windows', () => {
    const spots = [spot('a', 300, 200, 900, 900, 0), spot('b', 1000, 200, 1600, 900, 1)];
    const random = seededRandom(3);
    for (let i = 0; i < 10; i++) expect(chooseHidingPlace(spots, [area], size, feet, { skill: 0.5, risk: 0 }, random, 'a')!.behind).toBe('b');
    const side = chooseHidingPlace([], [area], size, feet, { skill: 0.5, risk: 0 }, random)!;
    expect(side.behind).toBeNull();
    const plan = sidePlan(area, size, feet, 0.25, 1);
    // At the right screen edge a quarter of the figure is still on screen.
    expect((area.width - figureLeft(plan.x)) / (FIGURE_SPAN.right - FIGURE_SPAN.left) / size.width).toBeCloseTo(0.25, 5);
    expect(chooseHidingPlace([], [], size, feet, { skill: 0.5, risk: 0 }, random)).toBeNull();
  });

});
