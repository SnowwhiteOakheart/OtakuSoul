import type { GameDef, MoveEvent, PlayStyle } from './types';

/**
 * A five-dice scoring game for two to five players: up to three rolls a turn (holding any dice
 * in between), then the roll goes into one free box of the score card. After 13 rounds the
 * highest total wins; 63 or more in the upper boxes earn a bonus of 35.
 */
export const DICE = 5;
export const ROLLS = 3;
export const BONUS_AT = 63;
export const BONUS = 35;

export const CATEGORIES = [
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
  'threeKind',
  'fourKind',
  'fullHouse',
  'smallStraight',
  'largeStraight',
  'fiveKind',
  'chance',
] as const;
export type Category = (typeof CATEGORIES)[number];
const UPPER = 6;

export type DiceMove = { kind: 'roll'; held: boolean[]; values: number[] } | { kind: 'score'; category: Category };

export interface DiceState {
  players: number;
  /** Per player the box values (null = still free), in the order of `CATEGORIES`. */
  card: (number | null)[][];
  turn: number;
  dice: number[];
  held: boolean[];
  rollsLeft: number;
  /** The last box filled: who, which, how much. */
  last: { player: number; category: Category; points: number } | null;
}

const sum = (dice: number[]) => dice.reduce((a, b) => a + b, 0);
const counts = (dice: number[]) => {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) c[d]!++;
  return c;
};
const hasRun = (dice: number[], length: number) => {
  const c = counts(dice);
  for (let start = 1; start + length - 1 <= 6; start++) {
    let ok = true;
    for (let v = start; v < start + length; v++) if (!c[v]) ok = false;
    if (ok) return true;
  }
  return false;
};

/** What `dice` would score in `category`. */
export function scoreFor(dice: number[], category: Category): number {
  const index = CATEGORIES.indexOf(category);
  if (index < UPPER) return dice.filter((d) => d === index + 1).reduce((a, b) => a + b, 0);
  const c = counts(dice);
  const most = Math.max(...c);
  switch (category) {
    case 'threeKind':
      return most >= 3 ? sum(dice) : 0;
    case 'fourKind':
      return most >= 4 ? sum(dice) : 0;
    case 'fullHouse':
      return (c.includes(3) && c.includes(2)) || most === 5 ? 25 : 0;
    case 'smallStraight':
      return hasRun(dice, 4) ? 30 : 0;
    case 'largeStraight':
      return hasRun(dice, 5) ? 40 : 0;
    case 'fiveKind':
      return most === 5 ? 50 : 0;
    default:
      return sum(dice);
  }
}

export const upperSum = (row: (number | null)[]) => row.slice(0, UPPER).reduce<number>((a, b) => a + (b ?? 0), 0);
export const total = (row: (number | null)[]) =>
  row.reduce<number>((a, b) => a + (b ?? 0), 0) + (upperSum(row) >= BONUS_AT ? BONUS : 0);
const finished = (s: DiceState) => s.card.every((row) => row.every((v) => v !== null));

/** Fresh dice values for the dice not held. */
export function rollValues(held: boolean[], dice: number[], random: () => number): number[] {
  return dice.map((d, i) => (held[i] ? d : 1 + Math.floor(random() * 6)));
}

function apply(s: DiceState, move: DiceMove): DiceState {
  if (finished(s)) return s;
  if (move.kind === 'roll') {
    if (s.rollsLeft === 0) return s;
    // The first roll of a turn uses all five dice.
    const held = s.rollsLeft === ROLLS ? Array<boolean>(DICE).fill(false) : move.held;
    const dice = move.values.map((v, i) => (held[i] ? s.dice[i]! : v));
    return { ...s, dice, held, rollsLeft: s.rollsLeft - 1 };
  }
  const index = CATEGORIES.indexOf(move.category);
  if (s.rollsLeft === ROLLS || index < 0 || s.card[s.turn]![index] !== null) return s;
  const points = scoreFor(s.dice, move.category);
  const card = s.card.map((row, p) => (p === s.turn ? row.map((v, i) => (i === index ? points : v)) : row));
  return {
    ...s,
    card,
    turn: (s.turn + 1) % s.players,
    held: Array<boolean>(DICE).fill(false),
    rollsLeft: ROLLS,
    last: { player: s.turn, category: move.category, points },
  };
}

/** What a box is worth on average, so the AI does not burn a good box on a poor roll. */
const PAR: Record<Category, number> = {
  ones: 2,
  twos: 5,
  threes: 8,
  fours: 11,
  fives: 14,
  sixes: 17,
  threeKind: 20,
  fourKind: 12,
  fullHouse: 20,
  smallStraight: 25,
  largeStraight: 28,
  fiveKind: 14,
  chance: 22,
};

function boxValue(row: (number | null)[], dice: number[], category: Category): number {
  const points = scoreFor(dice, category);
  const index = CATEGORIES.indexOf(category);
  let value = points - PAR[category];
  // The upper boxes: three of a face keeps the bonus in reach.
  if (index < UPPER) {
    const needed = (index + 1) * 3;
    if (points >= needed && upperSum(row) < BONUS_AT) value += 6;
  }
  return value;
}

function bestBox(row: (number | null)[], dice: number[]): { category: Category; value: number } {
  let best: { category: Category; value: number } | null = null;
  CATEGORIES.forEach((category, i) => {
    if (row[i] !== null) return;
    const value = boxValue(row, dice, category);
    if (!best || value > best.value) best = { category, value };
  });
  return best!;
}

export const dice: GameDef<DiceState, DiceMove> = {
  id: 'dice',
  minPlayers: 2,
  maxPlayers: 5,
  init: (players, _random, starter = 0) => ({
    players,
    card: Array.from({ length: players }, () => Array<number | null>(CATEGORIES.length).fill(null)),
    turn: starter % players,
    dice: [1, 2, 3, 4, 5],
    held: Array<boolean>(DICE).fill(false),
    rollsLeft: ROLLS,
    last: null,
  }),
  current: (s) => s.turn,
  legalMoves(s) {
    if (finished(s)) return [];
    const moves: DiceMove[] = [];
    if (s.rollsLeft > 0) moves.push({ kind: 'roll', held: s.held, values: s.dice });
    if (s.rollsLeft < ROLLS)
      CATEGORIES.forEach((category, i) => {
        if (s.card[s.turn]![i] === null) moves.push({ kind: 'score', category });
      });
    return moves;
  },
  apply,
  result(s) {
    if (!finished(s)) return null;
    const totals = s.card.map(total);
    const top = Math.max(...totals);
    const best = totals.flatMap((t, p) => (t === top ? [p] : []));
    return { winner: best.length === 1 ? best[0]! : null };
  },
  describe(_before, move, after): MoveEvent {
    const end = dice.result(after);
    if (end) return end.winner === null ? 'draw' : 'win';
    if (move.kind === 'score' && after.last) {
      const { category, points } = after.last;
      if (['fullHouse', 'smallStraight', 'largeStraight', 'fiveKind'].includes(category) && points > 0) return 'strong';
      if ((category === 'threeKind' || category === 'fourKind' || category === 'chance') && points >= 25) return 'strong';
    }
    return 'move';
  },
  chooseMove(s, style: PlayStyle, random) {
    const row = s.card[s.turn]!;
    if (s.rollsLeft === ROLLS) return { kind: 'roll', held: s.held, values: rollValues(s.held, s.dice, random) };
    const now = bestBox(row, s.dice);
    if (s.rollsLeft === 0) return { kind: 'score', category: now.category };
    // Try every way of holding dice, a few rolls each; more tries the better the player.
    const samples = 6 + Math.round(style.skill * 24);
    let bestHold = s.held;
    let bestValue = -Infinity;
    for (let mask = 0; mask < 1 << DICE; mask++) {
      const held = Array.from({ length: DICE }, (_x, i) => ((mask >> i) & 1) === 1);
      let value = 0;
      for (let n = 0; n < samples; n++) value += bestBox(row, rollValues(held, s.dice, random)).value;
      value /= samples;
      if (value > bestValue) {
        bestValue = value;
        bestHold = held;
      }
    }
    // Careful players keep a good roll; bold ones roll on for more.
    const keep = now.value >= bestValue - style.risk * 6 + (1 - style.skill) * 2;
    if (keep && now.value > 0) return { kind: 'score', category: now.category };
    return { kind: 'roll', held: bestHold, values: rollValues(bestHold, s.dice, random) };
  },
};
