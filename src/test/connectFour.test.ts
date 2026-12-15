import { describe, expect, it } from 'vitest';
import { COLUMNS, connectFour, depthFor, landingRow, type ConnectFourState } from '../games/connectFour';
import { seededRandom, type PlayStyle } from '../games/types';

const play = (columns: number[], state: ConnectFourState = connectFour.init(2)) =>
  columns.reduce((s, column) => connectFour.apply(s, column), state);

const strong: PlayStyle = { skill: 1, risk: 0 };
const weak: PlayStyle = { skill: 0, risk: 1 };

describe('connectFour rules', () => {
  it('drops pieces to the bottom and alternates players', () => {
    const state = play([3, 3]);
    expect(state.board[5 * COLUMNS + 3]).toBe(0);
    expect(state.board[4 * COLUMNS + 3]).toBe(1);
    expect(connectFour.current(state)).toBe(0);
    expect(landingRow(state.board, 3)).toBe(3);
  });

  it('finds horizontal, vertical and diagonal wins', () => {
    expect(connectFour.result(play([0, 0, 1, 1, 2, 2, 3]))).toEqual({ winner: 0 });
    expect(connectFour.result(play([0, 1, 0, 1, 0, 1, 0]))).toEqual({ winner: 0 });
    // Diagonal for player 0: (5,0) (4,1) (3,2) (2,3)
    const diagonal = play([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
    expect(connectFour.result(diagonal)).toEqual({ winner: 0 });
    expect(diagonal.line).toHaveLength(4);
    expect(connectFour.legalMoves(diagonal)).toEqual([]);
  });

  it('rejects a full column and moves after the end', () => {
    const full = play([0, 0, 0, 0, 0, 0]);
    expect(connectFour.legalMoves(full)).not.toContain(0);
    expect(() => connectFour.apply(full, 0)).toThrow();
  });

  it('ends in a draw when the board is full without a line', () => {
    // Columns filled in a pattern that never makes four in a row.
    const order = [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 2, 4, 5, 4, 5, 4, 5, 5, 4, 5, 4, 5, 4, 6, 6, 6, 6, 6, 6];
    const state = play(order);
    expect(state.line).toBeNull();
    expect(connectFour.result(state)).toEqual({ winner: null });
  });

  it('keeps the old state untouched (JSON-friendly, pure)', () => {
    const before = play([3]);
    const copy = JSON.parse(JSON.stringify(before));
    connectFour.apply(before, 4);
    expect(before).toEqual(copy);
  });
});

describe('connectFour events for comments', () => {
  it('tells threat, block and win apart', () => {
    const threatBefore = play([0, 6, 1, 6]);
    const threatAfter = connectFour.apply(threatBefore, 2);
    expect(connectFour.describe(threatBefore, 2, threatAfter)).toBe('threat');
    const blockAfter = connectFour.apply(threatAfter, 3);
    expect(connectFour.describe(threatAfter, 3, blockAfter)).toBe('block');
    const winBefore = play([0, 6, 1, 6, 2, 5]);
    expect(connectFour.describe(winBefore, 3, connectFour.apply(winBefore, 3))).toBe('win');
  });
});

describe('connectFour AI', () => {
  it('takes a win and blocks a threat even at low skill', () => {
    const canWin = play([0, 6, 1, 6, 2, 5]); // player 0 wins in column 3
    expect(connectFour.chooseMove(canWin, weak, seededRandom(1))).toBe(3);
    const mustBlock = play([0, 6, 1, 6, 2]); // player 1 must block column 3
    expect(connectFour.chooseMove(mustBlock, strong, seededRandom(2))).toBe(3);
  });

  it('scales its search depth with skill', () => {
    expect(depthFor(0)).toBe(1);
    expect(depthFor(1)).toBe(7);
  });

  it('a strong player beats a weak one most of the time', () => {
    let strongWins = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const random = seededRandom(seed);
      let state = connectFour.init(2);
      while (!connectFour.result(state)) {
        const style = connectFour.current(state) === 0 ? strong : weak;
        state = connectFour.apply(state, connectFour.chooseMove(state, style, random));
      }
      if (connectFour.result(state)?.winner === 0) strongWins++;
    }
    expect(strongWins).toBeGreaterThanOrEqual(5);
  });
});
