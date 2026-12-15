import type { PlayStyle } from './types';

/**
 * The shell game at the desktop pet: a ball under one of three cups, the pet swaps the cups
 * around, you point at one. Fair play: the ball stays where it is. A more skilled temperament
 * swaps more often and faster, a bolder one adds a few swaps.
 */
export const CUPS = 3;

/** A swap of the cups standing at two positions. */
export type Swap = [number, number];

export interface ShellsPlan {
  swaps: Swap[];
  /** Duration of one swap (ms). */
  stepMs: number;
}

export function planShuffle(style: PlayStyle, random: () => number): ShellsPlan {
  const count = 4 + Math.round(style.skill * 6 + style.risk * 2 + random() * 2);
  const swaps: Swap[] = [];
  for (let i = 0; i < count; i++) {
    const a = Math.floor(random() * CUPS);
    const b = (a + 1 + Math.floor(random() * (CUPS - 1))) % CUPS;
    swaps.push([a, b]);
  }
  return { swaps, stepMs: Math.round(560 - style.skill * 280) };
}

/** `slots[cup]` = the position the cup stands at; the two cups at `a` and `b` trade places. */
export function applySwap(slots: number[], [a, b]: Swap): number[] {
  return slots.map((position) => (position === a ? b : position === b ? a : position));
}

/** Where every cup stands after the whole shuffle. */
export const afterShuffle = (slots: number[], swaps: Swap[]) => swaps.reduce(applySwap, slots);
