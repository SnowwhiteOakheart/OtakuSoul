import type { Cell, GameDef, MoveEvent, PlayStyle } from './types';
import { WIN, depthFor, pickScored, searchMoves, type SearchSpec } from './search';

/**
 * Mühle (nine men's morris): first both place nine stones, then move them along the lines; with
 * only three left a player may jump anywhere. Three in a line (a mill) takes a stone of the other
 * (not from a mill, unless all are). Fewer than three stones or no move loses; 50 moves in a row
 * without a stone taken (after placing), or 300 in all, end in a draw.
 */
export const POINTS = 24;
export const STONES = 9;
export const QUIET_DRAW = 50;
export const MAX_PLIES = 300;

/** Where each point sits on a 7×7 grid (column, row), for drawing. */
export const POINT_XY: [number, number][] = [
  [0, 0], [3, 0], [6, 0], [1, 1], [3, 1], [5, 1], [2, 2], [3, 2], [4, 2],
  [0, 3], [1, 3], [2, 3], [4, 3], [5, 3], [6, 3],
  [2, 4], [3, 4], [4, 4], [1, 5], [3, 5], [5, 5], [0, 6], [3, 6], [6, 6],
];
export const NEIGHBOURS: number[][] = [
  [1, 9], [0, 2, 4], [1, 14], [4, 10], [1, 3, 5, 7], [4, 13], [7, 11], [4, 6, 8], [7, 12],
  [0, 10, 21], [3, 9, 11, 18], [6, 10, 15], [8, 13, 17], [5, 12, 14, 20], [2, 13, 23],
  [11, 16], [15, 17, 19], [12, 16], [10, 19], [16, 18, 20, 22], [13, 19], [9, 22], [19, 21, 23], [14, 22],
];
export const MILLS: number[][] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23],
  [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7], [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
];

export interface MuehleMove {
  /** null while placing. */
  from: number | null;
  to: number;
  /** The other's stone taken after closing a mill. */
  remove: number | null;
}

export interface MuehleState {
  board: Cell[];
  turn: number;
  /** Stones still to place, per player. */
  inHand: [number, number];
  /** Moves since a stone was last taken, once both have placed all. */
  quiet: number;
  plies: number;
  last: MuehleMove | null;
}

const stones = (board: Cell[], player: number) => board.filter((c) => c === player).length;
const inMill = (board: Cell[], point: number) => MILLS.some((m) => m.includes(point) && m.every((p) => board[p] === board[point]));
const closesMill = (board: Cell[], to: number) => MILLS.some((m) => m.includes(to) && m.every((p) => board[p] === board[to]));
const hand = (s: MuehleState, player: number) => s.inHand[player === 0 ? 0 : 1];

/** The other's stones that may be taken: not in a mill, unless all of them are. */
export function removable(board: Cell[], victim: number): number[] {
  const all = board.flatMap((c, i) => (c === victim ? [i] : []));
  const free = all.filter((p) => !inMill(board, p));
  return free.length ? free : all;
}

function steps(s: MuehleState): { from: number | null; to: number }[] {
  const me = s.turn;
  const empty = s.board.flatMap((c, i) => (c === null ? [i] : []));
  if (hand(s, me) > 0) return empty.map((to) => ({ from: null, to }));
  const own = s.board.flatMap((c, i) => (c === me ? [i] : []));
  if (own.length === 3) return own.flatMap((from) => empty.map((to) => ({ from, to })));
  return own.flatMap((from) => NEIGHBOURS[from]!.filter((to) => s.board[to] === null).map((to) => ({ from, to })));
}

/** Whether the game is over and who won (null = draw); undefined while it goes on. */
function outcome(s: MuehleState): number | null | undefined {
  const me = s.turn;
  if (hand(s, me) === 0 && stones(s.board, me) < 3) return 1 - me;
  if (steps(s).length === 0) return 1 - me;
  if (s.quiet >= QUIET_DRAW || s.plies >= MAX_PLIES) return null;
  return undefined;
}

function legal(s: MuehleState): MuehleMove[] {
  if (outcome(s) !== undefined) return [];
  const moves: MuehleMove[] = [];
  for (const { from, to } of steps(s)) {
    const board = s.board.slice();
    if (from !== null) board[from] = null;
    board[to] = s.turn;
    if (closesMill(board, to)) for (const remove of removable(board, 1 - s.turn)) moves.push({ from, to, remove });
    else moves.push({ from, to, remove: null });
  }
  return moves;
}

/** A legal move only (the user's clicks); the search plays its own moves unchecked. */
function apply(s: MuehleState, move: MuehleMove): MuehleState {
  const ok = legal(s).some((m) => m.from === move.from && m.to === move.to && m.remove === move.remove);
  return ok ? play(s, move) : s;
}

function play(s: MuehleState, move: MuehleMove): MuehleState {
  const board = s.board.slice();
  if (move.from !== null) board[move.from] = null;
  board[move.to] = s.turn;
  if (move.remove !== null) board[move.remove] = null;
  const inHand: [number, number] = [...s.inHand];
  if (move.from === null) inHand[s.turn === 0 ? 0 : 1] -= 1;
  const placing = inHand[0] > 0 || inHand[1] > 0;
  return {
    board,
    turn: 1 - s.turn,
    inHand,
    quiet: move.remove !== null || placing ? 0 : s.quiet + 1,
    plies: s.plies + 1,
    last: move,
  };
}

/** Two of a mill with the third point free: a mill in waiting. */
const openMills = (board: Cell[], player: number) =>
  MILLS.filter((m) => m.filter((p) => board[p] === player).length === 2 && m.some((p) => board[p] === null)).length;

const spec: SearchSpec<MuehleState, MuehleMove> = {
  moves: (s) => legal(s).sort((a, b) => Number(b.remove !== null) - Number(a.remove !== null)),
  play,
  terminal(s) {
    const end = outcome(s);
    if (end === undefined) return null;
    return end === null ? 0 : end === s.turn ? WIN : -WIN;
  },
  evaluate(s) {
    const me = s.turn;
    const material = stones(s.board, me) + hand(s, me) - stones(s.board, 1 - me) - hand(s, 1 - me);
    return material * 100 + (openMills(s.board, me) - openMills(s.board, 1 - me)) * 15 + steps(s).length;
  },
};

export const muehle: GameDef<MuehleState, MuehleMove> = {
  id: 'muehle',
  minPlayers: 2,
  maxPlayers: 2,
  init: () => ({ board: Array<Cell>(POINTS).fill(null), turn: 0, inHand: [STONES, STONES], quiet: 0, plies: 0, last: null }),
  current: (s) => s.turn,
  legalMoves: legal,
  apply,
  result(s) {
    const end = outcome(s);
    return end === undefined ? null : { winner: end };
  },
  describe(_before, move, after): MoveEvent {
    const end = muehle.result(after);
    if (end) return end.winner === null ? 'draw' : 'win';
    if (move.remove !== null) return 'strong';
    // The mover can close a mill with its next move.
    return openMills(after.board, 1 - after.turn) > openMills(_before.board, _before.turn) ? 'threat' : 'move';
  },
  chooseMove(state, style: PlayStyle, random) {
    const moves = legal(state);
    if (moves.length === 1) return moves[0]!;
    return pickScored(searchMoves(spec, state, depthFor(style.skill, 1, 4)), style, random, 60);
  },
};
