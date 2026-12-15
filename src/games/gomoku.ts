import type { Cell, GameDef, MoveEvent, PlayStyle } from './types';
import { WIN, depthFor, pickScored, searchMoves, type SearchSpec } from './search';

/**
 * Gomoku (five in a row) on 15×15, free style: five or more in a line win. The game AI looks only
 * at cells near stones and at the most promising of those (`candidates`), so even a deep look
 * stays fast on the big board.
 */
export const SIZE = 15;
const CENTER = 7 * SIZE + 7;
/** At most this many candidate cells per position in the search. */
const BEAM = 10;

export interface GomokuState {
  board: Cell[];
  turn: number;
  last: number | null;
  line: number[] | null;
}

const DIRS: [number, number][] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];
const inside = (r: number, c: number) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

/** The longest line through `cell` for its owner (five or more = won). */
function lineThrough(board: Cell[], cell: number): number[] {
  const player = board[cell];
  if (player === null || player === undefined) return [];
  const row = Math.floor(cell / SIZE);
  const col = cell % SIZE;
  let best: number[] = [];
  for (const [dr, dc] of DIRS) {
    const line = [cell];
    for (const sign of [1, -1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (inside(r, c) && board[r * SIZE + c] === player) {
        line.push(r * SIZE + c);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (line.length > best.length) best = line;
  }
  return best;
}

/**
 * How good a stone of `player` on the empty `cell` would be: per direction the run it makes and
 * how many of its ends stay open (open four ≫ four ≫ open three …).
 */
function cellValue(board: Cell[], cell: number, player: number): number {
  const row = Math.floor(cell / SIZE);
  const col = cell % SIZE;
  let value = 0;
  for (const [dr, dc] of DIRS) {
    let run = 1;
    let open = 0;
    for (const sign of [1, -1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (inside(r, c) && board[r * SIZE + c] === player) {
        run++;
        r += dr * sign;
        c += dc * sign;
      }
      if (inside(r, c) && board[r * SIZE + c] === null) open++;
    }
    if (run >= 5) value += 100_000;
    else if (run === 4) value += open === 2 ? 10_000 : open === 1 ? 1_000 : 0;
    else if (run === 3) value += open === 2 ? 1_000 : open === 1 ? 100 : 0;
    else if (run === 2) value += open === 2 ? 100 : open === 1 ? 10 : 0;
    else value += open;
  }
  return value;
}

/** Empty cells within two of a stone, the most promising (attack or defence) first. */
export function candidates(board: Cell[], player: number, limit = Infinity): number[] {
  const near = new Set<number>();
  for (let i = 0; i < board.length; i++) {
    if (board[i] === null) continue;
    const row = Math.floor(i / SIZE);
    const col = i % SIZE;
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const r = row + dr;
        const c = col + dc;
        if (inside(r, c) && board[r * SIZE + c] === null) near.add(r * SIZE + c);
      }
    }
  }
  if (near.size === 0) return board[CENTER] === null ? [CENTER] : [];
  return [...near]
    .map((cell) => ({ cell, v: cellValue(board, cell, player) + cellValue(board, cell, 1 - player) * 0.9 }))
    .sort((a, b) => b.v - a.v)
    .slice(0, limit)
    .map((x) => x.cell);
}

function apply(state: GomokuState, cell: number): GomokuState {
  if (state.line || state.board[cell] !== null) return state;
  const board = state.board.slice();
  board[cell] = state.turn;
  const line = lineThrough(board, cell);
  return { board, turn: 1 - state.turn, last: cell, line: line.length >= 5 ? line : null };
}

/** Cells where `player` would win at once. */
const winsFor = (board: Cell[], player: number) => candidates(board, player).filter((c) => cellValue(board, c, player) >= 100_000);

const spec: SearchSpec<GomokuState, number> = {
  moves: (s) => (s.line ? [] : candidates(s.board, s.turn, BEAM)),
  play: apply,
  // The previous mover made five: the side to move lost.
  terminal: (s) => (s.line ? -WIN : s.board.every((c) => c !== null) ? 0 : null),
  evaluate(s) {
    // The best the side to move can make next, against the best the other could.
    const mine = candidates(s.board, s.turn, 6).map((c) => cellValue(s.board, c, s.turn));
    const theirs = candidates(s.board, 1 - s.turn, 6).map((c) => cellValue(s.board, c, 1 - s.turn));
    return Math.max(0, ...mine) - 0.8 * Math.max(0, ...theirs);
  },
};

export const gomoku: GameDef<GomokuState, number> = {
  id: 'gomoku',
  minPlayers: 2,
  maxPlayers: 2,
  init: () => ({ board: Array<Cell>(SIZE * SIZE).fill(null), turn: 0, last: null, line: null }),
  current: (s) => s.turn,
  legalMoves: (s) => (s.line ? [] : s.board.flatMap((c, i) => (c === null ? [i] : []))),
  apply,
  result(s) {
    if (s.line && s.last !== null) return { winner: s.board[s.last] ?? null };
    return s.board.every((c) => c !== null) ? { winner: null } : null;
  },
  describe(before, cell, after): MoveEvent {
    if (after.line) return 'win';
    if (after.board.every((c) => c !== null)) return 'draw';
    const mover = before.turn;
    if (winsFor(after.board, mover).length > 0) return 'threat';
    return winsFor(before.board, 1 - mover).includes(cell) ? 'block' : 'move';
  },
  chooseMove(state, style: PlayStyle, random) {
    const me = state.turn;
    const wins = winsFor(state.board, me);
    if (wins.length) return wins[0]!;
    const threats = winsFor(state.board, 1 - me);
    if (threats.length && random() < 0.6 + style.skill * 0.4) return threats[0]!;
    if (state.last === null && state.board[CENTER] === null) return CENTER;
    return pickScored(searchMoves(spec, state, depthFor(style.skill, 1, 4)), style, random, 400);
  },
};
