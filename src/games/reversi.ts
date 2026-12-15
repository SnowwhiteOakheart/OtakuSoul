import type { Cell, GameDef, MoveEvent, PlayStyle } from './types';
import { WIN, depthFor, pickScored, searchMoves, type SearchSpec } from './search';

/**
 * Reversi on 8×8: a stone must enclose a line of the other's stones, which turn over. Who cannot
 * move passes (`PASS`); when neither can, the one with more stones wins.
 */
export const SIZE = 8;
export const PASS = -1;

export interface ReversiState {
  board: Cell[];
  turn: number;
  last: number | null;
  /** Stones turned by the last move. */
  flipped: number[];
}

const DIRS: [number, number][] = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
];
const CORNERS = [0, 7, 56, 63];

/** The stones a stone of `player` on `cell` would turn. */
export function flipsFor(board: Cell[], cell: number, player: number): number[] {
  if (board[cell] !== null) return [];
  const row = Math.floor(cell / SIZE);
  const col = cell % SIZE;
  const out: number[] = [];
  for (const [dr, dc] of DIRS) {
    const line: number[] = [];
    let r = row + dr;
    let c = col + dc;
    while (r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[r * SIZE + c] === 1 - player) {
      line.push(r * SIZE + c);
      r += dr;
      c += dc;
    }
    if (line.length && r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[r * SIZE + c] === player) out.push(...line);
  }
  return out;
}

export const placesFor = (board: Cell[], player: number) =>
  Array.from({ length: SIZE * SIZE }, (_x, i) => i).filter((cell) => flipsFor(board, cell, player).length > 0);

export const count = (board: Cell[], player: number) => board.filter((c) => c === player).length;

const over = (board: Cell[]) => placesFor(board, 0).length === 0 && placesFor(board, 1).length === 0;

/** Classic square weights: corners are gold, the squares next to them dangerous. */
const WEIGHTS = [
  100, -20, 10, 5, 5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
  10, -2, 1, 1, 1, 1, -2, 10,
  5, -2, 1, 0, 0, 1, -2, 5,
  5, -2, 1, 0, 0, 1, -2, 5,
  10, -2, 1, 1, 1, 1, -2, 10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10, 5, 5, 10, -20, 100,
];

function evaluateFor(board: Cell[], player: number): number {
  let value = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === player) value += WEIGHTS[i]!;
    else if (board[i] === 1 - player) value -= WEIGHTS[i]!;
  }
  const mobility = placesFor(board, player).length - placesFor(board, 1 - player).length;
  return value + mobility * 5;
}

function apply(state: ReversiState, move: number): ReversiState {
  if (move === PASS) {
    if (placesFor(state.board, state.turn).length > 0) return state;
    return { board: state.board, turn: 1 - state.turn, last: null, flipped: [] };
  }
  const flipped = flipsFor(state.board, move, state.turn);
  if (flipped.length === 0) return state;
  const board = state.board.slice();
  board[move] = state.turn;
  for (const cell of flipped) board[cell] = state.turn;
  return { board, turn: 1 - state.turn, last: move, flipped };
}

function legal(state: ReversiState): number[] {
  if (over(state.board)) return [];
  const places = placesFor(state.board, state.turn);
  return places.length ? places : [PASS];
}

const spec: SearchSpec<ReversiState, number> = {
  moves: (s) => legal(s).sort((a, b) => (WEIGHTS[b] ?? 0) - (WEIGHTS[a] ?? 0)),
  play: apply,
  terminal(s) {
    if (!over(s.board)) return null;
    const diff = count(s.board, s.turn) - count(s.board, 1 - s.turn);
    return diff === 0 ? 0 : diff > 0 ? WIN : -WIN;
  },
  evaluate: (s) => evaluateFor(s.board, s.turn),
};

export const reversi: GameDef<ReversiState, number> = {
  id: 'reversi',
  minPlayers: 2,
  maxPlayers: 2,
  init() {
    const board = Array<Cell>(SIZE * SIZE).fill(null);
    board[27] = 1;
    board[28] = 0;
    board[35] = 0;
    board[36] = 1;
    return { board, turn: 0, last: null, flipped: [] };
  },
  current: (s) => s.turn,
  legalMoves: legal,
  apply,
  result(s) {
    if (!over(s.board)) return null;
    const a = count(s.board, 0);
    const b = count(s.board, 1);
    return { winner: a === b ? null : a > b ? 0 : 1 };
  },
  describe(_before, move, after): MoveEvent {
    const end = reversi.result(after);
    if (end) return end.winner === null ? 'draw' : 'win';
    // A corner, or many stones at once.
    if (move !== PASS && (CORNERS.includes(move) || after.flipped.length >= 5)) return 'strong';
    return 'move';
  },
  chooseMove(state, style: PlayStyle, random) {
    const moves = legal(state);
    if (moves.length === 1) return moves[0]!;
    // Even a weak player takes a corner it is offered, most of the time.
    const corner = moves.find((m) => CORNERS.includes(m));
    if (corner !== undefined && random() < 0.5 + style.skill / 2) return corner;
    return pickScored(searchMoves(spec, state, depthFor(style.skill, 1, 5)), style, random, 25);
  },
};
