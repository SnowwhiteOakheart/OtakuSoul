import { describe, expect, it } from 'vitest';
import { FLEET, SIZE, battleship, knowledge, placeFleet, type BattleshipState } from '../games/battleship';
import { MAEXCHEN, VALUES, chanceAtLeast, maexchen, rank, valueOf, type MaexchenState } from '../games/maexchen';
import { chooseHand, outcome, predict, type Hand } from '../games/rps';
import { seededRandom } from '../games/types';

const strong = { skill: 1, risk: 0.1 };

describe('battleship', () => {
  it('places the whole fleet in straight lines without touching', () => {
    const fleet = placeFleet(seededRandom(7));
    expect(fleet.map((s) => s.cells.length)).toEqual(FLEET);
    const cells = fleet.flatMap((s) => s.cells);
    expect(new Set(cells).size).toBe(cells.length);
    for (const ship of fleet) {
      const rows = new Set(ship.cells.map((c) => Math.floor(c / SIZE)));
      const cols = new Set(ship.cells.map((c) => c % SIZE));
      expect(rows.size === 1 || cols.size === 1).toBe(true);
    }
    for (const a of fleet)
      for (const b of fleet)
        if (a !== b)
          for (const x of a.cells)
            for (const y of b.cells)
              expect(Math.max(Math.abs(Math.floor(x / SIZE) - Math.floor(y / SIZE)), Math.abs((x % SIZE) - (y % SIZE)))).toBeGreaterThan(1);
  });

  it('alternates shots, reports hits and sinks, and ends when a fleet is gone', () => {
    let state = battleship.init(2, seededRandom(1));
    const target = state.fleets[1][4]!.cells; // a ship of two
    state = battleship.apply(state, target[0]!);
    expect(state.last).toMatchObject({ player: 0, hit: true, sunk: null });
    expect(state.turn).toBe(1);
    const miss = battleship.legalMoves(state).find((c) => !state.fleets[0].some((s) => s.cells.includes(c)))!;
    state = battleship.apply(state, miss);
    const before = state;
    state = battleship.apply(state, target[1]!);
    expect(battleship.describe(before, target[1]!, state)).toBe('sunk');
    // Firing the rest of the fleet wins.
    for (const cell of state.fleets[1].flatMap((s) => s.cells)) {
      if (state.winner !== null) break;
      if (state.turn === 1) state = battleship.apply(state, battleship.legalMoves(state)[0]!);
      if (!state.shots[0].includes(cell)) state = battleship.apply(state, cell);
    }
    expect(battleship.result(state)).toEqual({ winner: 0 });
  });

  it('the game AI never sees ships it has not hit', () => {
    const a = battleship.init(2, seededRandom(3));
    const b: BattleshipState = { ...a, fleets: [placeFleet(seededRandom(99)), a.fleets[1]] };
    // Same knowledge (no shots yet), different hidden fleets: the same choice.
    const turnA = { ...a, turn: 1 };
    const turnB = { ...b, turn: 1 };
    expect(battleship.chooseMove(turnA, strong, seededRandom(5))).toBe(battleship.chooseMove(turnB, strong, seededRandom(5)));
    expect(knowledge(turnA, 1).hits.size).toBe(0);
  });

  it('a skilled character sinks a ship once it has hit it', () => {
    let state: BattleshipState = { ...battleship.init(2, seededRandom(11)), turn: 1 };
    const ship = state.fleets[0][0]!.cells; // the ship of four
    state = { ...state, shots: [[], [ship[1]!]], turn: 1 };
    const random = seededRandom(2);
    for (let i = 0; i < 8 && !knowledge(state, 1).sunkCells.has(ship[0]!); i++) {
      state = battleship.apply(state, battleship.chooseMove(state, strong, random));
      state = { ...state, turn: 1 };
    }
    expect(knowledge(state, 1).sunkCells.has(ship[0]!)).toBe(true);
  });
});

describe('maexchen', () => {
  it('orders the values: plain, doubles, Mäxchen', () => {
    expect(valueOf(1, 2)).toBe(MAEXCHEN);
    expect(valueOf(3, 5)).toBe(53);
    expect(rank(65)).toBeLessThan(rank(11));
    expect(rank(66)).toBeLessThan(rank(MAEXCHEN));
    expect(VALUES).toHaveLength(21);
    expect(chanceAtLeast(31)).toBeCloseTo(1);
    expect(chanceAtLeast(MAEXCHEN)).toBeCloseTo(2 / 36);
  });

  it('a caught bluff costs the caller, a true call the doubter', () => {
    let s: MaexchenState = maexchen.init(2);
    s = maexchen.apply(s, { kind: 'roll', dice: [3, 1] });
    s = maexchen.apply(s, { kind: 'call', value: 55 });
    expect(s).toMatchObject({ turn: 1, phase: 'react' });
    const lie = maexchen.apply(s, { kind: 'doubt' });
    expect(maexchen.describe(s, { kind: 'doubt' }, lie)).toBe('caught');
    expect(lie.lives).toEqual([2, 3]);
    expect(lie.turn).toBe(0);

    let t: MaexchenState = maexchen.init(2);
    t = maexchen.apply(t, { kind: 'roll', dice: [6, 6] });
    t = maexchen.apply(t, { kind: 'call', value: 55 });
    const truth = maexchen.apply(t, { kind: 'doubt' });
    expect(maexchen.describe(t, { kind: 'doubt' }, truth)).toBe('honest');
    expect(truth.lives).toEqual([3, 2]);
  });

  it('calls must rise, Mäxchen can only be doubted, the last one in wins', () => {
    let s: MaexchenState = maexchen.init(3);
    s = maexchen.apply(s, { kind: 'roll', dice: [1, 2] });
    expect(maexchen.apply(s, { kind: 'call', value: 31 }).call?.value).toBe(31);
    s = maexchen.apply(s, { kind: 'call', value: MAEXCHEN });
    expect(maexchen.legalMoves(s)).toEqual([{ kind: 'doubt' }]);
    expect(maexchen.apply(s, { kind: 'roll', dice: [4, 4] })).toBe(s);
    s = { ...s, lives: [1, 1, 0] };
    const end = maexchen.apply(s, { kind: 'doubt' });
    expect(end.winner).toBe(0);
    expect(maexchen.describe(s, { kind: 'doubt' }, end)).toBe('win');
  });

  it('the game AI plays legal moves through a whole game', () => {
    const random = seededRandom(42);
    let s: MaexchenState = maexchen.init(4);
    for (let i = 0; i < 2000 && s.winner === null; i++) {
      const move = maexchen.chooseMove(s, { skill: random(), risk: random() }, random);
      const next = maexchen.apply(s, move);
      expect(next).not.toBe(s);
      s = next;
    }
    expect(s.winner).not.toBeNull();
  });

  it('doubts unlikely calls and believes likely ones', () => {
    const at = (value: number): MaexchenState => ({ ...maexchen.init(2), phase: 'react', turn: 1, call: { player: 0, value, actual: 31 } });
    const random = seededRandom(1);
    expect(maexchen.chooseMove(at(65), strong, random).kind).toBe('doubt');
    expect(maexchen.chooseMove(at(32), strong, random).kind).toBe('roll');
  });
});

describe('rock-paper-scissors', () => {
  it('knows who wins', () => {
    expect(outcome('rock', 'scissors')).toBe(1);
    expect(outcome('rock', 'paper')).toBe(-1);
    expect(outcome('paper', 'paper')).toBe(0);
  });

  it('learns a habit and plays against it', () => {
    const habit: Hand[] = ['rock', 'paper', 'rock', 'paper', 'rock', 'paper', 'rock'];
    expect(predict(habit)).toBe('paper');
    const random = seededRandom(9);
    const picks = Array.from({ length: 50 }, () => chooseHand(habit, strong, random));
    expect(picks.filter((h) => h === 'scissors').length).toBeGreaterThan(35);
    expect(predict(['rock'])).toBeNull();
  });
});
