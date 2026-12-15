import type { GameDef, GameResult, MoveEvent, PlayStyle } from './types';

/**
 * Mäxchen (Mia), the dice bluffing game, for two to six: each rolls two dice in secret and calls
 * a value that must beat the call before (lying allowed). The next one believes it and rolls
 * on, or doubts it: a lie costs the caller a life, a true call the doubter. Who has no lives left
 * is out; the last one in wins. Whether a character lies is decided here, never by the model.
 */
export const LIVES = 3;

/** All values from lowest to highest: plain rolls (higher die first), doubles, then Mäxchen (21). */
export const VALUES = [31, 32, 41, 42, 43, 51, 52, 53, 54, 61, 62, 63, 64, 65, 11, 22, 33, 44, 55, 66, 21];
export const MAEXCHEN = 21;

export const rank = (value: number) => VALUES.indexOf(value);
/** Two dice as a value: the higher die first, doubles as they are, 1 and 2 as Mäxchen. */
export function valueOf(a: number, b: number): number {
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  return high === 2 && low === 1 ? MAEXCHEN : high * 10 + low;
}
/** The chance of rolling exactly `value` (doubles 1/36, everything else 2/36). */
export const chanceOf = (value: number) => (value % 11 === 0 ? 1 : 2) / 36;
/** The chance a fair roll is at least as high as `value`. */
export const chanceAtLeast = (value: number) => VALUES.slice(rank(value)).reduce((sum, v) => sum + chanceOf(v), 0);

export type MaexchenMove =
  | { kind: 'roll'; dice: [number, number] }
  | { kind: 'call'; value: number }
  | { kind: 'doubt' };

export interface Reveal {
  caller: number;
  doubter: number;
  called: number;
  actual: number;
  /** The call was lower in truth (a bluff caught). */
  lied: boolean;
  loser: number;
}

export interface MaexchenState {
  lives: number[];
  turn: number;
  /** `roll`: roll first; `call`: rolled, call a value; `react`: believe (roll) or doubt the call. */
  phase: 'roll' | 'call' | 'react';
  /** The current player's own roll (hidden from the others), while calling. */
  dice: [number, number] | null;
  /** The call standing and what lay under the cup. */
  call: { player: number; value: number; actual: number } | null;
  /** The last doubt, for the table to show. */
  reveal: Reveal | null;
  winner: number | null;
}

const alive = (state: MaexchenState, player: number) => state.lives[player]! > 0;
function nextAlive(state: MaexchenState, from: number): number {
  const n = state.lives.length;
  for (let step = 1; step <= n; step++) {
    const p = (from + step) % n;
    if (alive(state, p)) return p;
  }
  return from;
}

export const rollDice = (random: () => number): [number, number] => [1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)];

/** The values one may call now: above the standing call. */
export function callable(state: MaexchenState): number[] {
  const floor = state.call ? rank(state.call.value) + 1 : 0;
  return VALUES.slice(floor);
}

export const maexchen: GameDef<MaexchenState, MaexchenMove> = {
  id: 'maexchen',
  minPlayers: 2,
  maxPlayers: 6,

  init(players) {
    return { lives: new Array(players).fill(LIVES), turn: 0, phase: 'roll', dice: null, call: null, reveal: null, winner: null };
  },

  current: (state) => state.turn,

  legalMoves(state): MaexchenMove[] {
    if (state.winner !== null) return [];
    if (state.phase === 'call') return callable(state).map((value) => ({ kind: 'call', value }));
    if (state.phase === 'react') {
      // Nothing beats Mäxchen: it can only be doubted.
      return state.call?.value === MAEXCHEN ? [{ kind: 'doubt' }] : [{ kind: 'doubt' }, { kind: 'roll', dice: [0, 0] }];
    }
    return [{ kind: 'roll', dice: [0, 0] }];
  },

  apply(state, move) {
    if (state.winner !== null) return state;
    if (move.kind === 'roll') {
      if (state.phase === 'call' || (state.phase === 'react' && state.call?.value === MAEXCHEN)) return state;
      return { ...state, phase: 'call', dice: move.dice };
    }
    if (move.kind === 'call') {
      if (state.phase !== 'call' || !state.dice || !callable(state).includes(move.value)) return state;
      return {
        ...state,
        phase: 'react',
        turn: nextAlive(state, state.turn),
        dice: null,
        call: { player: state.turn, value: move.value, actual: valueOf(...state.dice) },
      };
    }
    // Doubt: lift the cup.
    if (state.phase !== 'react' || !state.call) return state;
    const { player: caller, value: called, actual } = state.call;
    const lied = rank(actual) < rank(called);
    const loser = lied ? caller : state.turn;
    const lives = state.lives.map((n, p) => (p === loser ? n - 1 : n));
    const after: MaexchenState = {
      lives,
      turn: state.turn,
      phase: 'roll',
      dice: null,
      call: null,
      reveal: { caller, doubter: state.turn, called, actual, lied, loser },
      winner: null,
    };
    const left = lives.map((_n, p) => p).filter((p) => lives[p]! > 0);
    if (left.length === 1) return { ...after, winner: left[0]!, turn: left[0]! };
    // The loser starts the next round, or the one after if out.
    return { ...after, turn: lives[loser]! > 0 ? loser : nextAlive(after, loser) };
  },

  result: (state): GameResult | null => (state.winner === null ? null : { winner: state.winner }),

  describe(_before, move, after): MoveEvent {
    if (after.winner !== null) return 'win';
    if (move.kind === 'call' && move.value === MAEXCHEN) return 'maexchen';
    if (move.kind === 'doubt' && after.reveal) return after.reveal.lied ? 'caught' : 'honest';
    return 'move';
  },

  /**
   * Doubt when the call is unlikely to be true (the bolder believe more), else roll on. Call the
   * truth when it beats the standing call, now and then a little more; otherwise lie, the
   * careful just above the call, the bold higher up.
   */
  chooseMove(state, style: PlayStyle, random) {
    if (state.phase === 'roll') return { kind: 'roll', dice: rollDice(random) };
    if (state.phase === 'react') {
      const call = state.call!;
      if (call.value === MAEXCHEN) return { kind: 'doubt' };
      // The chance the call is true, and that rolling on leaves something honest to call.
      const believable = chanceAtLeast(call.value);
      const canBeat = callable(state).length ? chanceAtLeast(callable(state)[0]!) : 0;
      const doubtBelow = 0.35 + 0.25 * (1 - style.risk) - 0.15 * canBeat;
      const noise = (random() - 0.5) * (1 - style.skill) * 0.5;
      return believable + noise < doubtBelow ? { kind: 'doubt' } : { kind: 'roll', dice: rollDice(random) };
    }
    const options = callable(state);
    const truth = valueOf(...state.dice!);
    if (options.includes(truth)) {
      const i = options.indexOf(truth);
      // A small push up keeps the next one guessing.
      if (random() < style.risk * 0.3 && i + 1 < options.length && truth !== MAEXCHEN) return { kind: 'call', value: options[i + 1]! };
      return { kind: 'call', value: truth };
    }
    const reach = 1 + Math.floor(random() * (1 + style.risk * 3 + (1 - style.skill) * 2));
    return { kind: 'call', value: options[Math.min(options.length - 1, reach - 1)]! };
  },
};
