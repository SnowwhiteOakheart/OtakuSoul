import { describe, expect, it } from 'vitest';
import type { Cell, PlayStyle } from '../games/types';
import { seededRandom } from '../games/types';
import { PASS, SIZE as RSIZE, count, flipsFor, placesFor, reversi, type ReversiState } from '../games/reversi';
import { SIZE as GSIZE, candidates, gomoku } from '../games/gomoku';
import { MILLS, NEIGHBOURS, muehle, removable } from '../games/muehle';
import { SIZE as DSIZE, dame, type DameState, type Piece } from '../games/dame';
import { BONUS, CATEGORIES, dice, scoreFor, total } from '../games/dice';
import { OUT, TRACK, race, square, type RaceState } from '../games/race';
import { afterShuffle, applySwap, GROUND_LIFT, placeMotion, planShuffle, swapMotion, SWAP_CARRY_END, SWAP_REACH } from '../games/shells';

const strong: PlayStyle = { skill: 1, risk: 0 };
const weak: PlayStyle = { skill: 0, risk: 1 };

/** Plays a whole game with the game AI on both sides; returns the end state and the plies. */
function selfPlay<S, M>(def: { init: (n: number, r?: () => number) => S; result: (s: S) => unknown; chooseMove: (s: S, p: PlayStyle, r: () => number) => M; apply: (s: S, m: M) => S }, style: PlayStyle, seed: number, cap = 600) {
  const random = seededRandom(seed);
  let state = def.init(2, random);
  let plies = 0;
  while (!def.result(state) && plies < cap) {
    const next = def.apply(state, def.chooseMove(state, style, random));
    expect(next).not.toBe(state);
    state = next;
    plies++;
  }
  return { state, plies };
}

describe('Reversi', () => {
  it('starts with four stones and four places to set', () => {
    const s = reversi.init(2);
    expect(count(s.board, 0)).toBe(2);
    expect(placesFor(s.board, 0)).toHaveLength(4);
  });

  it('turns the enclosed stones', () => {
    const s = reversi.init(2);
    const cell = placesFor(s.board, 0)[0]!;
    const next = reversi.apply(s, cell);
    expect(next.flipped).toHaveLength(1);
    expect(count(next.board, 0)).toBe(4);
    expect(flipsFor(next.board, cell, 1)).toEqual([]);
  });

  it('makes a player without a place pass, and only then', () => {
    // Player 0 has nothing to enclose, player 1 does.
    const board = Array<Cell>(RSIZE * RSIZE).fill(null);
    board[0] = 1;
    board[1] = 0;
    board[63] = 0;
    const s: ReversiState = { board, turn: 0, last: null, flipped: [] };
    expect(reversi.legalMoves(s)).toEqual([PASS]);
    const passed = reversi.apply(s, PASS);
    expect(passed.turn).toBe(1);
    expect(reversi.legalMoves(passed)).toContain(2);
    // Passing with a place to set does nothing.
    expect(reversi.apply(passed, PASS)).toBe(passed);
  });

  it('plays a whole game to the end', () => {
    const { state } = selfPlay(reversi, { skill: 0.4, risk: 0.5 }, 3);
    expect(reversi.result(state)).not.toBeNull();
  });
});

describe('Gomoku', () => {
  it('wins with five in a row and blocks four', () => {
    const board = Array<Cell>(GSIZE * GSIZE).fill(null);
    for (let c = 3; c < 7; c++) board[7 * GSIZE + c] = 1;
    board[0] = 0;
    board[1] = 0;
    board[2] = 0;
    const s = { board, turn: 1, last: 0, line: null };
    const win = gomoku.chooseMove(s, weak, seededRandom(1));
    const after = gomoku.apply(s, win);
    expect(gomoku.result(after)).toEqual({ winner: 1 });
    // The other side, to move, closes one end of the four.
    const block = gomoku.chooseMove({ ...s, turn: 0 }, strong, seededRandom(2));
    expect([7 * GSIZE + 2, 7 * GSIZE + 7]).toContain(block);
  });

  it('looks only near the stones and starts in the centre', () => {
    const s = gomoku.init(2);
    expect(gomoku.chooseMove(s, strong, seededRandom(1))).toBe(7 * GSIZE + 7);
    const one = gomoku.apply(s, 7 * GSIZE + 7);
    expect(candidates(one.board, 1).length).toBe(24);
  });

  it('answers within the time budget even when strong', () => {
    const random = seededRandom(5);
    let s = gomoku.init(2);
    // Twelve stones, both sides blocking (no early five).
    for (let i = 0; i < 12; i++) s = gomoku.apply(s, gomoku.chooseMove(s, { skill: 0.6, risk: 0 }, random));
    expect(gomoku.result(s)).toBeNull();
    const started = performance.now();
    gomoku.chooseMove(s, strong, random);
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe('Mühle', () => {
  it('has a symmetric board', () => {
    NEIGHBOURS.forEach((list, p) => list.forEach((q) => expect(NEIGHBOURS[q]).toContain(p)));
    expect(MILLS).toHaveLength(16);
  });

  it('takes a stone after a mill, never from a mill while others are free', () => {
    // 0 has 0 and 1, 1 has the mill 21-22-23 and a loose stone on 9.
    const board = Array<Cell>(24).fill(null);
    board[0] = 0;
    board[1] = 0;
    for (const p of [21, 22, 23, 9]) board[p] = 1;
    const s = { ...muehle.init(2), board, inHand: [7, 5] as [number, number] };
    // Only the loose stone may go; with all of them in mills, any one may.
    expect(removable(board, 1)).toEqual([9]);
    expect(removable(board.map((c, i) => (i === 9 ? null : c)), 1)).toEqual([21, 22, 23]);
    // Closing 0-1-2 must take the loose 9, not one of the mill.
    const moves = muehle.legalMoves(s).filter((m) => m.to === 2);
    expect(moves.map((m) => m.remove)).toEqual([9]);
    const after = muehle.apply(s, moves[0]!);
    expect(after.board[9]).toBeNull();
    expect(muehle.describe(s, moves[0]!, after)).toBe('strong');
  });

  it('ends every game, by a win or the draw rule', () => {
    const { state, plies } = selfPlay(muehle, { skill: 0.3, risk: 0.5 }, 11, 400);
    expect(muehle.result(state)).not.toBeNull();
    expect(plies).toBeLessThanOrEqual(300);
  });
});

describe('Dame', () => {
  const empty = (): Piece[] => Array(DSIZE * DSIZE).fill(null);
  const at = (row: number, col: number) => row * DSIZE + col;

  it('starts with twelve pieces each on the dark squares', () => {
    const s = dame.init(2);
    expect(s.board.filter((p) => p?.owner === 0)).toHaveLength(12);
    expect(dame.legalMoves(s)).toHaveLength(7);
  });

  it('makes capturing a must and goes on jumping', () => {
    const board = empty();
    board[at(6, 1)] = { owner: 0, king: false };
    board[at(5, 2)] = { owner: 1, king: false };
    board[at(3, 4)] = { owner: 1, king: false };
    board[at(7, 6)] = { owner: 0, king: false };
    const s: DameState = { board, turn: 0, quiet: 0, plies: 0, last: null };
    const moves = dame.legalMoves(s);
    expect(moves).toHaveLength(1);
    expect(moves[0]!.path).toEqual([at(4, 3), at(2, 5)]);
    const after = dame.apply(s, moves[0]!);
    expect(after.board.filter((p) => p?.owner === 1)).toHaveLength(0);
    expect(dame.result(after)).toEqual({ winner: 0 });
  });

  it('crowns on the far row and lets a king fly', () => {
    const board = empty();
    board[at(1, 2)] = { owner: 0, king: false };
    board[at(2, 7)] = { owner: 1, king: false };
    const s: DameState = { board, turn: 0, quiet: 0, plies: 0, last: null };
    const move = dame.legalMoves(s).find((m) => m.path[0] === at(0, 1))!;
    const crowned = dame.apply(s, move);
    expect(crowned.board[at(0, 1)]).toEqual({ owner: 0, king: true });
    expect(dame.describe(s, move, crowned)).toBe('strong');
    const king: DameState = { ...crowned, turn: 0 };
    expect(dame.legalMoves(king).filter((m) => m.from === at(0, 1)).map((m) => m.path[0])).toContain(at(6, 7));
  });

  it('plays a whole game to an end', () => {
    const { state } = selfPlay(dame, { skill: 0.3, risk: 0.5 }, 7, 400);
    expect(dame.result(state)).not.toBeNull();
  });
});

describe('Fünf Würfel', () => {
  it('scores the boxes', () => {
    expect(scoreFor([3, 3, 3, 5, 5], 'fullHouse')).toBe(25);
    expect(scoreFor([3, 3, 3, 5, 5], 'threes')).toBe(9);
    expect(scoreFor([1, 2, 3, 4, 6], 'smallStraight')).toBe(30);
    expect(scoreFor([1, 2, 3, 4, 6], 'largeStraight')).toBe(0);
    expect(scoreFor([2, 3, 4, 5, 6], 'largeStraight')).toBe(40);
    expect(scoreFor([4, 4, 4, 4, 4], 'fiveKind')).toBe(50);
    expect(scoreFor([4, 4, 4, 4, 1], 'fourKind')).toBe(17);
    expect(scoreFor([4, 4, 2, 2, 1], 'threeKind')).toBe(0);
  });

  it('adds the bonus from 63 in the upper boxes', () => {
    const row = [3, 6, 9, 12, 15, 18, 0, 0, 0, 0, 0, 0, 0];
    expect(total(row)).toBe(63 + BONUS);
  });

  it('allows three rolls, then a box, and passes on', () => {
    let s = dice.init(3, undefined, 1);
    expect(s.turn).toBe(1);
    expect(dice.legalMoves(s)).toEqual([{ kind: 'roll', held: s.held, values: s.dice }]);
    for (let i = 0; i < 3; i++) s = dice.apply(s, { kind: 'roll', held: [true, false, false, false, false], values: [6, 6, 6, 6, 6] });
    expect(s.rollsLeft).toBe(0);
    // The first roll used all five dice; the held one stayed after that.
    expect(s.dice).toEqual([6, 6, 6, 6, 6]);
    expect(dice.apply(s, { kind: 'roll', held: [], values: [1, 1, 1, 1, 1] })).toBe(s);
    const scored = dice.apply(s, { kind: 'score', category: 'fiveKind' });
    expect(scored.card[1]![CATEGORIES.indexOf('fiveKind')]).toBe(50);
    expect(scored.turn).toBe(2);
    expect(dice.describe(s, { kind: 'score', category: 'fiveKind' }, scored)).toBe('strong');
  });

  it('plays a whole game of four with the game AI', () => {
    const random = seededRandom(9);
    let s = dice.init(4);
    let steps = 0;
    while (!dice.result(s) && steps < 4 * 13 * 4) {
      s = dice.apply(s, dice.chooseMove(s, { skill: 0.5, risk: 0.5 }, random));
      steps++;
    }
    expect(dice.result(s)).not.toBeNull();
    expect(s.card.every((row) => row.every((v) => v !== null))).toBe(true);
  });
});

describe('Wettlauf', () => {
  const state = (pieces: number[][], roll: number | null, turn = 0): RaceState => ({
    players: pieces.length,
    seats: pieces.length === 2 ? [0, 2] : pieces.map((_p, i) => i),
    pieces,
    turn,
    roll,
    tries: 1,
    last: null,
  });

  it('needs a 6 to come out and gives three tries without a piece on the track', () => {
    let s = race.init(2);
    expect(s.tries).toBe(3);
    s = race.apply(s, { kind: 'roll', value: 3 });
    expect(race.legalMoves(s)).toEqual([{ kind: 'pass' }]);
    s = race.apply(s, { kind: 'pass' });
    expect(s.turn).toBe(0);
    expect(s.tries).toBe(2);
    s = race.apply(s, { kind: 'roll', value: 6 });
    s = race.apply(s, { kind: 'move', piece: 0 });
    expect(s.pieces[0]![0]).toBe(0);
    // A 6 gives another roll.
    expect(s.turn).toBe(0);
  });

  it('sends a piece it lands on back out', () => {
    // Player 1 sits opposite (seat 2): its square 0 is the track's square 20.
    const s = state([[17, OUT, OUT, OUT], [0, OUT, OUT, OUT]], 3);
    expect(square(0, 20)).toBe(square(2, 0));
    const after = race.apply(s, { kind: 'move', piece: 0 });
    expect(after.pieces[1]![0]).toBe(OUT);
    expect(race.describe(s, { kind: 'move', piece: 0 }, after)).toBe('strong');
    expect(after.turn).toBe(1);
  });

  it('never lets own pieces share a square or overshoot the goal', () => {
    const s = state([[10, 13, TRACK + 2, OUT], [OUT, OUT, OUT, OUT]], 3);
    const moves = race.legalMoves(s).map((m) => (m.kind === 'move' ? m.piece : -1));
    // 10 → 13 is taken by the own piece, 42 → 45 would overshoot.
    expect(moves).toEqual([1]);
  });

  it('plays a whole game of four with the game AI', () => {
    const random = seededRandom(4);
    let s = race.init(4);
    let steps = 0;
    while (!race.result(s) && steps < 20_000) {
      s = race.apply(s, race.chooseMove(s, { skill: 0.5, risk: 0.5 }, random));
      steps++;
    }
    expect(race.result(s)).not.toBeNull();
  });
});

describe('Hütchenspiel', () => {
  it('keeps every cup on its own place while shuffling', () => {
    const plan = planShuffle({ skill: 1, risk: 1 }, seededRandom(3));
    expect(plan.swaps.length).toBeGreaterThanOrEqual(10);
    const end = afterShuffle([0, 1, 2], plan.swaps);
    expect([...end].sort()).toEqual([0, 1, 2]);
    expect(applySwap([0, 1, 2], [0, 2])).toEqual([2, 1, 0]);
  });

  it('shuffles faster and more for a skilled temperament', () => {
    const quick = planShuffle({ skill: 1, risk: 0 }, () => 0.5);
    const slow = planShuffle({ skill: 0, risk: 0 }, () => 0.5);
    expect(quick.stepMs).toBeLessThan(slow.stepMs);
    expect(quick.swaps.length).toBeGreaterThan(slow.swaps.length);
  });

  it('puts the ball under its cup by hand, the other hand lifting the cup', () => {
    const shown = placeMotion(2, 0);
    // Held up in the hand nearest the cup (the second one for the right cup).
    expect(shown.ball).toEqual(shown.hands[1]);
    expect(shown.cupUp).toBe(0);
    const down = placeMotion(2, 0.65);
    expect(down.hands[1]).toMatchObject({ x: 2, lift: GROUND_LIFT });
    expect(down.ball).toMatchObject({ x: 2, depth: 0 });
    expect(down.cupUp).toBe(1);
    expect(down.hands[0].x).toBeGreaterThan(1);
    const done = placeMotion(0, 1);
    expect(done.ball).toBeNull();
    expect(done.cupUp).toBe(0);
    expect(done.hands.map((h) => [h.x, h.lift])).toEqual([[0, 0.5], [2, 0.5]]);
  });

  it('on the ground only swaps cups side by side', () => {
    const plan = planShuffle({ skill: 1, risk: 1 }, seededRandom(5), true);
    for (const [a, b] of plan.swaps) expect(Math.abs(a - b)).toBe(1);
  });

  it('moves cups and hands on one path: reach, carry past each other, back to rest', () => {
    const still = swapMotion(null, 0.5);
    expect(still.cups.map((c) => c.x)).toEqual([0, 1, 2]);
    expect(still.hands.map((h) => h.x)).toEqual([0, 2]);
    // Reached: the hands are on the two cups, which have not moved yet.
    const reached = swapMotion([1, 2], SWAP_REACH);
    expect(reached.cups[1]).toEqual({ x: 1, depth: 0 });
    expect(reached.hands[0]).toMatchObject({ x: 1, lift: 0 });
    expect(reached.hands[1]).toMatchObject({ x: 2, lift: 0 });
    // Halfway the left cup passes in front, the right one behind; the hands hold them.
    const half = swapMotion([2, 1], (SWAP_REACH + SWAP_CARRY_END) / 2);
    expect(half.cups[1]!.x).toBeCloseTo(1.5);
    expect(half.cups[1]!.depth).toBeGreaterThan(0);
    expect(half.cups[2]!.depth).toBeLessThan(0);
    expect(half.hands[0]).toMatchObject({ ...half.cups[1], lift: 0 });
    expect(half.hands[1]).toMatchObject({ ...half.cups[2], lift: 0 });
    // Carried: swapped places; at the end the hands are back at rest.
    expect(swapMotion([1, 2], SWAP_CARRY_END).cups.map((c) => c.x)).toEqual([0, 2, 1]);
    expect(swapMotion([1, 2], 1).hands.map((h) => [h.x, h.lift])).toEqual([[0, 0.5], [2, 0.5]]);
    expect(swapMotion([1, 2], 1).cups[0]).toEqual({ x: 0, depth: 0 });
  });
});
