import type { GameDef, MoveEvent, PlayStyle } from './types';
import { WIN, depthFor, pickScored, searchMoves, type SearchSpec } from './search';

/**
 * Dame (draughts) on the dark squares of 8×8, with these rules (shown in the card): stones move
 * one square diagonally forwards and capture forwards and backwards; capturing is a must and a
 * capture goes on as long as it can; a stone reaching the far row becomes a king, which moves and
 * captures any distance along a diagonal. No stones or no move loses; 40 moves without a capture
 * or a stone moving, or 300 in all, end in a draw.
 */
export const SIZE = 8;
export const QUIET_DRAW = 40;
export const MAX_PLIES = 300;

/** A square: empty, or a piece (`owner` 0 starts at the bottom and moves up). */
export type Piece = { owner: number; king: boolean } | null;

export interface DameMove {
  from: number;
  /** The squares landed on, the last is where the piece stays. */
  path: number[];
  captured: number[];
}

export interface DameState {
  board: Piece[];
  turn: number;
  quiet: number;
  plies: number;
  last: DameMove | null;
}

const DIAGONALS: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];
const inside = (r: number, c: number) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
export const isDark = (cell: number) => (Math.floor(cell / SIZE) + (cell % SIZE)) % 2 === 1;
const forward = (owner: number) => (owner === 0 ? -1 : 1);
const lastRow = (owner: number) => (owner === 0 ? 0 : SIZE - 1);

/** All capture paths of the piece on `from` (each as long as it goes). */
function captures(start: Piece[], from: number, piece: NonNullable<Piece>): DameMove[] {
  const out: DameMove[] = [];
  // The piece leaves its square for the jumps (it may pass it again).
  const board = start.slice();
  board[from] = null;
  const walk = (at: number, path: number[], taken: number[]) => {
    const row = Math.floor(at / SIZE);
    const col = at % SIZE;
    let extended = false;
    for (const [dr, dc] of DIAGONALS) {
      let r = row + dr;
      let c = col + dc;
      // A king looks along the whole diagonal for the first piece.
      if (piece.king) {
        while (inside(r, c) && board[r * SIZE + c] === null) {
          r += dr;
          c += dc;
        }
      }
      if (!inside(r, c)) continue;
      const over = r * SIZE + c;
      const target = board[over];
      if (!target || target.owner === piece.owner || taken.includes(over)) continue;
      let lr = r + dr;
      let lc = c + dc;
      while (inside(lr, lc) && board[lr * SIZE + lc] === null) {
        const land = lr * SIZE + lc;
        extended = true;
        walk(land, [...path, land], [...taken, over]);
        if (!piece.king) break;
        lr += dr;
        lc += dc;
      }
    }
    if (!extended && taken.length) out.push({ from, path, captured: taken });
  };
  walk(from, [], []);
  return out;
}

function quietMoves(board: Piece[], from: number, piece: NonNullable<Piece>): DameMove[] {
  const out: DameMove[] = [];
  const row = Math.floor(from / SIZE);
  const col = from % SIZE;
  for (const [dr, dc] of DIAGONALS) {
    if (!piece.king && dr !== forward(piece.owner)) continue;
    let r = row + dr;
    let c = col + dc;
    while (inside(r, c) && board[r * SIZE + c] === null) {
      out.push({ from, path: [r * SIZE + c], captured: [] });
      if (!piece.king) break;
      r += dr;
      c += dc;
    }
  }
  return out;
}

function legal(s: DameState): DameMove[] {
  if (s.quiet >= QUIET_DRAW || s.plies >= MAX_PLIES) return [];
  const own = s.board.flatMap((p, i) => (p && p.owner === s.turn ? [i] : []));
  const takes = own.flatMap((from) => captures(s.board, from, s.board[from]!));
  if (takes.length) return takes;
  return own.flatMap((from) => quietMoves(s.board, from, s.board[from]!));
}

function play(s: DameState, move: DameMove): DameState {
  const board = s.board.slice();
  const piece = board[move.from]!;
  board[move.from] = null;
  for (const cell of move.captured) board[cell] = null;
  const to = move.path.at(-1)!;
  const crowned = !piece.king && Math.floor(to / SIZE) === lastRow(piece.owner);
  board[to] = { owner: piece.owner, king: piece.king || crowned };
  const progress = move.captured.length > 0 || !piece.king;
  return { board, turn: 1 - s.turn, quiet: progress ? 0 : s.quiet + 1, plies: s.plies + 1, last: move };
}

const same = (a: DameMove, b: DameMove) =>
  a.from === b.from && a.path.length === b.path.length && a.path.every((p, i) => p === b.path[i]);

function apply(s: DameState, move: DameMove): DameState {
  return legal(s).some((m) => same(m, move)) ? play(s, move) : s;
}

/** null = drawn, else the winner; undefined while it goes on. */
function outcome(s: DameState): number | null | undefined {
  if (legal(s).length > 0) return undefined;
  if (s.quiet >= QUIET_DRAW || s.plies >= MAX_PLIES) return null;
  return 1 - s.turn;
}

function material(board: Piece[], player: number): number {
  let value = 0;
  board.forEach((p, i) => {
    if (!p) return;
    const row = Math.floor(i / SIZE);
    const advance = p.owner === 0 ? SIZE - 1 - row : row;
    const worth = p.king ? 300 : 100 + advance * 4;
    value += p.owner === player ? worth : -worth;
  });
  return value;
}

const spec: SearchSpec<DameState, DameMove> = {
  moves: (s) => legal(s).sort((a, b) => b.captured.length - a.captured.length),
  play,
  terminal(s) {
    const end = outcome(s);
    if (end === undefined) return null;
    return end === null ? 0 : end === s.turn ? WIN : -WIN;
  },
  evaluate: (s) => material(s.board, s.turn),
};

export const dame: GameDef<DameState, DameMove> = {
  id: 'dame',
  minPlayers: 2,
  maxPlayers: 2,
  init() {
    const board: Piece[] = Array(SIZE * SIZE).fill(null);
    for (let cell = 0; cell < SIZE * SIZE; cell++) {
      if (!isDark(cell)) continue;
      const row = Math.floor(cell / SIZE);
      if (row < 3) board[cell] = { owner: 1, king: false };
      else if (row > 4) board[cell] = { owner: 0, king: false };
    }
    return { board, turn: 0, quiet: 0, plies: 0, last: null };
  },
  current: (s) => s.turn,
  legalMoves: legal,
  apply,
  result(s) {
    const end = outcome(s);
    return end === undefined ? null : { winner: end };
  },
  describe(before, move, after): MoveEvent {
    const end = dame.result(after);
    if (end) return end.winner === null ? 'draw' : 'win';
    const crowned = !before.board[move.from]!.king && after.board[move.path.at(-1)!]!.king;
    if (move.captured.length > 0 || crowned) return 'strong';
    return 'move';
  },
  chooseMove(state, style: PlayStyle, random) {
    const moves = legal(state);
    if (moves.length === 1) return moves[0]!;
    return pickScored(searchMoves(spec, state, depthFor(style.skill, 1, 6)), style, random, 60);
  },
};
