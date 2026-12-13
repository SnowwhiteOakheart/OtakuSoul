import { describe, expect, it } from 'vitest';
import { care, emptyBond, parseBond } from '../components/companion/petBond';
import { arrived, emptyHabits, expecting, favoriteSpot, favoriteThing, parseHabits, punctuality, spotUsed, usualArrival } from '../components/companion/petHabits';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 5, day, hour, minute).getTime();

describe('petHabits', () => {
  it('finds its favourite place and lets an old one go', () => {
    let habits = spotUsed(emptyHabits(), 0.82, 2);
    expect(favoriteSpot(habits)).toBeNull();
    for (let i = 0; i < 4; i++) habits = spotUsed(habits, 0.82, 2);
    expect(favoriteSpot(habits)).toBeCloseTo(0.85);
    for (let i = 0; i < 12; i++) habits = spotUsed(habits, 0, 2);
    expect(favoriteSpot(habits)).toBeCloseTo(0.05);
  });

  it('learns when the user comes, waits then and notices other times', () => {
    let habits = emptyHabits();
    for (const [day, minute] of [[1, 30], [2, 35], [3, 20], [4, 40]] as const) habits = arrived(habits, at(day, 8, minute));
    expect(expecting(habits, at(5, 8, 15))).toBe(true);
    expect(expecting(habits, at(5, 14))).toBe(false);
    expect(punctuality(habits, at(5, 8, 30))).toBe('usual');
    expect(punctuality(habits, at(5, 11))).toBe('late');
    expect(punctuality(habits, at(5, 6))).toBe('early');
  });

  it('has no usual time when the days differ, and copes with midnight', () => {
    expect(usualArrival({ ...emptyHabits(), arrivals: [60, 400, 800, 1200] })).toBeNull();
    expect(punctuality({ ...emptyHabits(), arrivals: [1430, 5, 1435, 10] }, at(5, 0, 1))).toBe('usual');
  });

  it('knows what they mostly do, and stays with the bond', () => {
    let bond = emptyBond();
    for (let i = 0; i < 9; i++) bond = care(bond, 'pat', at(1, 9)).state;
    expect(favoriteThing(bond.habits)).toBe('pat');
    expect(parseBond(JSON.stringify(bond)).habits).toEqual(bond.habits);
    expect(parseHabits({ spots: [1], arrivals: ['x', 5000, 30] })).toEqual({ ...emptyHabits(), arrivals: [30] });
  });
});
