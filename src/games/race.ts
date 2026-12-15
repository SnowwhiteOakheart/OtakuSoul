import type { GameDef, MoveEvent, PlayStyle } from './types';

/**
 * A race board game for two to four: each player brings four pieces once round a track of 40
 * squares into their four goal squares. A 6 brings a piece out onto the start square and gives
 * another roll; landing on another player's piece sends it back out. Who has no piece on the
 * track gets three tries for a 6. Own pieces never share a square.
 */
export const TRACK = 40;
export const GOAL = 4;
export const PIECES = 4;
/** Where a piece is: -1 out, 0..39 squares walked from its start, 40..43 its goal squares. */
export const OUT = -1;

export type RaceMove = { kind: 'roll'; value: number } | { kind: 'move'; piece: number } | { kind: 'pass' };

export interface RaceState {
  players: number;
  /** Seat on the board (0..3) of each player: who starts where. */
  seats: number[];
  pieces: number[][];
  turn: number;
  /** The roll to move with, null before rolling. */
  roll: number | null;
  /** Tries left for a 6 while no piece is on the track. */
  tries: number;
  /** Who was sent back by the last move (for the comment), and who moved. */
  last: { player: number; piece: number; from: number; to: number; sent: { player: number; piece: number } | null } | null;
}

/** The track square (0..39 from seat 0's start) of a walked distance. */
export const square = (seat: number, walked: number) => (seat * (TRACK / 4) + walked) % TRACK;

const onTrack = (p: number) => p >= 0 && p < TRACK;
const triesFor = (pieces: number[]) => (pieces.some(onTrack) ? 1 : 3);

function targetOf(s: RaceState, piece: number): number | null {
  const roll = s.roll;
  if (roll === null) return null;
  const at = s.pieces[s.turn]![piece]!;
  const to = at === OUT ? (roll === 6 ? 0 : null) : at + roll;
  if (to === null || to >= TRACK + GOAL) return null;
  // Own pieces never share a square, and none jumps over another in the goal.
  const own = s.pieces[s.turn]!;
  if (own.some((p, i) => i !== piece && p === to)) return null;
  if (to >= TRACK && own.some((p, i) => i !== piece && p >= TRACK && p > Math.max(at, TRACK - 1) && p < to)) return null;
  return to;
}

function movable(s: RaceState): number[] {
  const all = [0, 1, 2, 3].filter((piece) => targetOf(s, piece) !== null);
  // A 6 must bring a piece out when one is waiting and the start is free.
  const out = all.filter((piece) => s.pieces[s.turn]![piece] === OUT);
  return out.length ? out : all;
}

const won = (pieces: number[]) => pieces.every((p) => p >= TRACK);

function next(s: RaceState, extra: boolean): Pick<RaceState, 'turn' | 'tries'> {
  if (extra) return { turn: s.turn, tries: triesFor(s.pieces[s.turn]!) };
  const turn = (s.turn + 1) % s.players;
  return { turn, tries: triesFor(s.pieces[turn]!) };
}

function apply(s: RaceState, move: RaceMove): RaceState {
  if (race.result(s)) return s;
  if (move.kind === 'roll') {
    if (s.roll !== null || move.value < 1 || move.value > 6) return s;
    return { ...s, roll: move.value };
  }
  if (s.roll === null) return s;
  if (move.kind === 'pass') {
    if (movable(s).length) return s;
    const tries = s.tries - 1;
    // Without a piece on the track: try again (up to three times).
    if (tries > 0 && s.roll !== 6) return { ...s, roll: null, tries, last: null };
    return { ...s, roll: null, ...next(s, false), last: null };
  }
  if (!movable(s).includes(move.piece)) return s;
  const to = targetOf(s, move.piece)!;
  const from = s.pieces[s.turn]![move.piece]!;
  const pieces = s.pieces.map((row) => row.slice());
  pieces[s.turn]![move.piece] = to;
  let sent: { player: number; piece: number } | null = null;
  if (to < TRACK) {
    const at = square(s.seats[s.turn]!, to);
    pieces.forEach((row, player) => {
      if (player === s.turn) return;
      row.forEach((p, piece) => {
        if (onTrack(p) && square(s.seats[player]!, p) === at) {
          row[piece] = OUT;
          sent = { player, piece };
        }
      });
    });
  }
  const after: RaceState = { ...s, pieces, roll: null, last: { player: s.turn, piece: move.piece, from, to, sent } };
  if (won(pieces[s.turn]!)) return after;
  return { ...after, ...next(after, s.roll === 6) };
}

/** Squares behind a track square where another player's piece could hit it with one roll. */
function danger(s: RaceState, player: number, walked: number): number {
  if (!onTrack(walked) || walked === 0) return 0;
  const at = square(s.seats[player]!, walked);
  let threats = 0;
  s.pieces.forEach((row, other) => {
    if (other === player) return;
    for (const p of row) {
      if (!onTrack(p)) continue;
      const gap = (at - square(s.seats[other]!, p) + TRACK) % TRACK;
      if (gap >= 1 && gap <= 6) threats++;
    }
  });
  return threats;
}

export const race: GameDef<RaceState, RaceMove> = {
  id: 'race',
  minPlayers: 2,
  maxPlayers: 4,
  init(players, _random, starter = 0) {
    // Two players sit opposite each other.
    const seats = players === 2 ? [0, 2] : Array.from({ length: players }, (_x, i) => i);
    const pieces = Array.from({ length: players }, () => Array<number>(PIECES).fill(OUT));
    return { players, seats, pieces, turn: starter % players, roll: null, tries: 3, last: null };
  },
  current: (s) => s.turn,
  legalMoves(s) {
    if (race.result(s)) return [];
    if (s.roll === null) return [1, 2, 3, 4, 5, 6].map((value) => ({ kind: 'roll', value }));
    const pieces = movable(s);
    return pieces.length ? pieces.map((piece) => ({ kind: 'move', piece })) : [{ kind: 'pass' }];
  },
  apply,
  result(s) {
    const winner = s.pieces.findIndex(won);
    return winner >= 0 ? { winner } : null;
  },
  describe(_before, _move, after): MoveEvent {
    if (race.result(after)) return 'win';
    return after.last?.sent ? 'strong' : 'move';
  },
  chooseMove(s, style: PlayStyle, random) {
    if (s.roll === null) return { kind: 'roll', value: 1 + Math.floor(random() * 6) };
    const pieces = movable(s);
    if (pieces.length === 0) return { kind: 'pass' };
    const me = s.turn;
    const scored = pieces.map((piece) => {
      const from = s.pieces[me]![piece]!;
      const to = targetOf(s, piece)!;
      const trial = apply(s, { kind: 'move', piece });
      let value = (to - Math.max(from, 0)) / 4;
      if (trial.last?.sent) value += 12 + style.risk * 10;
      if (from === OUT) value += 8;
      if (to >= TRACK) value += 10;
      value -= (danger(trial, me, to) - danger(s, me, from)) * (4 + (1 - style.risk) * 6);
      value += (random() - 0.5) * (1 - style.skill) * 20;
      return { piece, value };
    });
    scored.sort((a, b) => b.value - a.value);
    return { kind: 'move', piece: scored[0]!.piece };
  },
};

/** Whom the last move sent back (the comment's other side). */
export const raceVictim = (after: RaceState) => after.last?.sent?.player ?? null;
