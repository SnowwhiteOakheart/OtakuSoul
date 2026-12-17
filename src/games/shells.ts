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

/**
 * `neighbours`: only cups standing side by side trade places (on the ground, where the hands
 * carry them past each other: across the middle cup they would collide).
 */
export function planShuffle(style: PlayStyle, random: () => number, neighbours = false): ShellsPlan {
  const count = 4 + Math.round(style.skill * 6 + style.risk * 2 + random() * 2);
  const swaps: Swap[] = [];
  for (let i = 0; i < count; i++) {
    if (neighbours) {
      const a = Math.min(CUPS - 2, Math.floor(random() * (CUPS - 1)));
      swaps.push(random() < 0.5 ? [a, a + 1] : [a + 1, a]);
      continue;
    }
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

/**
 * Shuffling on the ground (the figure sits behind the cups): one swap over its whole time. The
 * hands reach from their rest over the outer cups to the two cups (`REACH`), carry them past
 * each other (the one going right in front, the other behind) and go back to rest. Cups and
 * hands use this one path, so they move together. Positions in slots (0 left … 2 right as the
 * user sees it), depth towards the user (+) or away (-), lift above the cup's top.
 */
export const SWAP_REACH = 0.22;
export const SWAP_CARRY_END = 0.8;
/** How far a carried cup swings out towards or away from the user (slots). */
const SWAP_DEPTH = 0.45;

export interface FloorSpot {
  x: number;
  depth: number;
}
export interface HandSpot extends FloorSpot {
  lift: number;
}
export interface SwapMotion {
  /** Where each slot's cup is now (by the slot it started from). */
  cups: FloorSpot[];
  /** The hand on the user's left (the figure's right) and the one on the user's right. */
  hands: [HandSpot, HandSpot];
}

const ease = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
const rest = (): [HandSpot, HandSpot] => [
  { x: 0, depth: 0, lift: 0.5 },
  { x: CUPS - 1, depth: 0, lift: 0.5 },
];

export function swapMotion(swap: Swap | null, progress: number): SwapMotion {
  const cups: FloorSpot[] = Array.from({ length: CUPS }, (_, x) => ({ x, depth: 0 }));
  if (!swap || swap[0] === swap[1]) return { cups, hands: rest() };
  const [low, high] = swap[0] < swap[1] ? swap : [swap[1], swap[0]];
  const carry = ease((progress - SWAP_REACH) / (SWAP_CARRY_END - SWAP_REACH));
  const swing = Math.sin(Math.PI * carry) * SWAP_DEPTH;
  // The left cup goes right in front, the right one left behind.
  cups[low] = { x: low + (high - low) * carry, depth: swing };
  cups[high] = { x: high - (high - low) * carry, depth: -swing };
  const [left, right] = rest();
  const holds = [cups[low]!, cups[high]!];
  const hands = [left, right].map((home, i): HandSpot => {
    const cup = holds[i]!;
    if (progress < SWAP_REACH) {
      const k = ease(progress / SWAP_REACH);
      return { x: home.x + (cup.x - home.x) * k, depth: home.depth + (cup.depth - home.depth) * k, lift: home.lift * (1 - k) };
    }
    if (progress <= SWAP_CARRY_END) return { ...cup, lift: 0 };
    const k = ease((progress - SWAP_CARRY_END) / (1 - SWAP_CARRY_END));
    return { x: cup.x + (home.x - cup.x) * k, depth: cup.depth + (home.depth - cup.depth) * k, lift: home.lift * k };
  }) as [HandSpot, HandSpot];
  return { cups, hands };
}

/**
 * The cups on the ground, in heights of the standing figure: apart from slot to slot, in front of
 * the hips, how far a swing towards the user goes, and a cup's height. The 3D hands and the cups
 * drawn over the figure share these, so the hands land on the cups.
 */
export const FLOOR_CUPS = { gap: 0.13, front: 0.2, depth: 0.09, height: 0.075 } as const;
