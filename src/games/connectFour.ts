import type { Cell, GameDef, MoveEvent, PlayStyle } from './types';

/** Connect Four on the classic 7 × 6 board. A move is the column (0..6). */
export const COLUMNS = 7;
export const ROWS = 6;

export interface ConnectFourState {
  /** Row-major, row 0 at the top: `board[row * COLUMNS + column]`. */
  board: Cell[];
  /** Player to move (0 or 1). */
  turn: number;
  /** Winning cells once someone has four in a row. */
  line: number[] | null;
  /** Index of the last placed cell, for the drop animation and highlighting. */
  last: number | null;
}

const at = (row: number, column: number) => row * COLUMNS + column;

/** All lines of four on the board, as cell indices (computed once). */
const LINES: number[][] = (() => {
  const lines: number[][] = [];
  const directions: [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      for (const [dr, dc] of directions) {
        const endRow = row + 3 * dr;
        const endColumn = column + 3 * dc;
        if (endRow < 0 || endRow >= ROWS || endColumn < 0 || endColumn >= COLUMNS) continue;
        lines.push([0, 1, 2, 3].map((i) => at(row + i * dr, column + i * dc)));
      }
    }
  }
  return lines;
})();

/** The row a piece dropped into `column` lands in, or -1 when the column is full. */
export function landingRow(board: Cell[], column: number): number {
  for (let row = ROWS - 1; row >= 0; row--) {
    if (board[at(row, column)] === null) return row;
  }
  return -1;
}

function winningLine(board: Cell[]): number[] | null {
  for (const line of LINES) {
    const first = board[line[0]!];
    if (first !== null && line.every((cell) => board[cell] === first)) return line;
  }
  return null;
}

function legal(board: Cell[]): number[] {
  const moves: number[] = [];
  for (let column = 0; column < COLUMNS; column++) if (board[column] === null) moves.push(column);
  return moves;
}

function drop(state: ConnectFourState, column: number): ConnectFourState {
  const row = landingRow(state.board, column);
  if (row < 0 || state.line) throw new Error(`Zug in Spalte ${column} nicht möglich`);
  const board = state.board.slice();
  const cell = at(row, column);
  board[cell] = state.turn;
  return { board, turn: 1 - state.turn, line: winningLine(board), last: cell };
}

/** Columns in which `player` would win at once. */
function winningColumns(board: Cell[], player: number): number[] {
  return legal(board).filter((column) => {
    const row = landingRow(board, column);
    const next = board.slice();
    next[at(row, column)] = player;
    return winningLine(next) !== null;
  });
}

/** Board value for player 0 (positive = good for 0): open lines weighted by how full they are. */
function evaluate(board: Cell[]): number {
  const weight = [0, 1, 4, 32];
  let score = 0;
  for (const line of LINES) {
    let mine = 0;
    let theirs = 0;
    for (const cell of line) {
      if (board[cell] === 0) mine++;
      else if (board[cell] === 1) theirs++;
    }
    if (mine > 0 && theirs === 0) score += weight[mine]!;
    else if (theirs > 0 && mine === 0) score -= weight[theirs]!;
  }
  // The centre column takes part in the most lines.
  for (let row = 0; row < ROWS; row++) {
    const cell = board[at(row, 3)];
    if (cell === 0) score += 2;
    else if (cell === 1) score -= 2;
  }
  return score;
}

const WIN = 100_000;
/** Search columns from the centre outwards: better pruning, more natural play. */
const ORDER = [3, 2, 4, 1, 5, 0, 6];

function negamax(board: Cell[], player: number, depth: number, alpha: number, beta: number): number {
  const won = winningLine(board);
  if (won) return -(WIN + depth); // the previous mover won
  const moves = ORDER.filter((column) => board[column] === null);
  if (moves.length === 0) return 0;
  if (depth === 0) return player === 0 ? evaluate(board) : -evaluate(board);
  let best = -Infinity;
  for (const column of moves) {
    const next = board.slice();
    next[at(landingRow(board, column), column)] = player;
    const value = -negamax(next, 1 - player, depth - 1, -beta, -alpha);
    if (value > best) best = value;
    if (value > alpha) alpha = value;
    if (alpha >= beta) break;
  }
  return best;
}

/** Search depth for a skill of 0..1: 1 ply (random-ish) up to 7 plies. */
export function depthFor(skill: number): number {
  return 1 + Math.round(Math.min(1, Math.max(0, skill)) * 6);
}

export const connectFour: GameDef<ConnectFourState, number> = {
  id: 'connectFour',
  minPlayers: 2,
  maxPlayers: 2,
  init: () => ({ board: Array<Cell>(COLUMNS * ROWS).fill(null), turn: 0, line: null, last: null }),
  current: (state) => state.turn,
  legalMoves: (state) => (state.line ? [] : legal(state.board)),
  apply: drop,
  result(state) {
    if (state.line && state.last !== null) return { winner: state.board[state.last] ?? null };
    return legal(state.board).length === 0 ? { winner: null } : null;
  },
  describe(before, column, after): MoveEvent {
    if (after.line) return 'win';
    if (legal(after.board).length === 0) return 'draw';
    const mover = before.turn;
    const blocked = winningColumns(before.board, 1 - mover).includes(column);
    if (winningColumns(after.board, mover).length > 0) return 'threat';
    return blocked ? 'block' : 'move';
  },
  chooseMove(state, style: PlayStyle, random) {
    const moves = legal(state.board);
    if (moves.length === 1) return moves[0]!;
    const me = state.turn;
    // Even a weak player takes a win and, mostly, sees a threat in front of it.
    const wins = winningColumns(state.board, me);
    if (wins.length) return wins[0]!;
    const threats = winningColumns(state.board, 1 - me);
    if (threats.length && random() < 0.5 + style.skill / 2) return threats[0]!;

    const depth = depthFor(style.skill);
    const scored = ORDER.filter((column) => moves.includes(column)).map((column) => {
      const next = state.board.slice();
      next[at(landingRow(state.board, column), column)] = me;
      return { column, value: -negamax(next, 1 - me, depth - 1, -Infinity, Infinity) };
    });
    scored.sort((a, b) => b.value - a.value);
    const best = scored[0]!.value;
    let choices: typeof scored;
    if (best >= WIN / 2) {
      // A forced win: never throw it away.
      choices = scored.filter((s) => s.value === best);
    } else {
      // Risky or weak players sometimes pick a near-best move instead of the best one, but
      // never walk into a loss they can see.
      const slack = 2 + style.risk * 24 + (1 - style.skill) * 40;
      choices = scored.filter((s) => s.value > -WIN / 2 && best - s.value <= slack);
      if (choices.length === 0) choices = [scored[0]!];
    }
    return choices[Math.floor(random() * choices.length)]!.column;
  },
};
