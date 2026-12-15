import type { GameDef, GameResult, MoveEvent, PlayStyle } from './types';

/**
 * Battleship for two: each player has a fleet on an 8×8 sea and fires at the other's in turns;
 * who sinks the whole fleet first wins. Hidden information: the game AI sees only what its shots
 * revealed (hit, miss, sunk ships), never where the user's ships lie (`knowledge`).
 */
export const SIZE = 8;
/** Ship lengths: one of four, two of three, two of two (14 cells of 64). */
export const FLEET = [4, 3, 3, 2, 2];

export interface Ship {
  /** Cell indices `row * SIZE + column`, in a straight line. */
  cells: number[];
}

export interface Shot {
  player: number;
  cell: number;
  hit: boolean;
  /** The ship this shot sank, if any. */
  sunk: Ship | null;
}

export interface BattleshipState {
  /** The fleet of each player. */
  fleets: [Ship[], Ship[]];
  /** Cells each player fired at on the other's sea. */
  shots: [number[], number[]];
  turn: number;
  last: Shot | null;
  winner: number | null;
}

type Player = 0 | 1;
const other = (player: number): Player => (player === 0 ? 1 : 0);
const asPlayer = (player: number): Player => (player === 0 ? 0 : 1);

/** All straight placements of a ship of `length` (cells), horizontal and vertical. */
function placements(length: number): number[][] {
  const out: number[][] = [];
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if (col + length <= SIZE) out.push(Array.from({ length }, (_x, i) => row * SIZE + col + i));
      if (row + length <= SIZE) out.push(Array.from({ length }, (_x, i) => (row + i) * SIZE + col));
    }
  }
  return out;
}
const PLACEMENTS = new Map(FLEET.map((length) => [length, placements(length)]));
const neighbours = (cell: number) => {
  const row = Math.floor(cell / SIZE);
  const col = cell % SIZE;
  const out: number[] = [];
  if (row > 0) out.push(cell - SIZE);
  if (row < SIZE - 1) out.push(cell + SIZE);
  if (col > 0) out.push(cell - 1);
  if (col < SIZE - 1) out.push(cell + 1);
  return out;
};

/** A random fleet; ships do not touch, not even at the corners (easier to read). */
export function placeFleet(random: () => number): Ship[] {
  for (;;) {
    const blocked = new Set<number>();
    const fleet: Ship[] = [];
    for (const length of FLEET) {
      const free = PLACEMENTS.get(length)!.filter((cells) => cells.every((c) => !blocked.has(c)));
      if (free.length === 0) break;
      const cells = free[Math.floor(random() * free.length)]!;
      fleet.push({ cells });
      for (const cell of cells) {
        const row = Math.floor(cell / SIZE);
        const col = cell % SIZE;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const r = row + dr;
            const c = col + dc;
            if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) blocked.add(r * SIZE + c);
          }
        }
      }
    }
    if (fleet.length === FLEET.length) return fleet;
  }
}

/** Whether every cell of `ship` was fired at by the other player. */
const isSunk = (ship: Ship, shotsAtIt: number[]) => ship.cells.every((c) => shotsAtIt.includes(c));

/** What `player` knows of the other's sea from its own shots: nothing more. */
export function knowledge(state: BattleshipState, player: number) {
  const fleet = state.fleets[other(player)];
  const shots = state.shots[asPlayer(player)];
  const sunkShips = fleet.filter((ship) => isSunk(ship, shots));
  const sunkCells = new Set(sunkShips.flatMap((ship) => ship.cells));
  const hits = new Set<number>();
  const misses = new Set<number>();
  for (const cell of shots) (fleet.some((ship) => ship.cells.includes(cell)) ? hits : misses).add(cell);
  // Lengths still afloat: the fleet minus the lengths of the sunk ships.
  const remaining = [...FLEET];
  for (const ship of sunkShips) remaining.splice(remaining.indexOf(ship.cells.length), 1);
  return { hits, misses, sunkCells, remaining, openHits: [...hits].filter((c) => !sunkCells.has(c)) };
}

/**
 * How likely each unknown cell holds a ship, counted over all placements of the ships still
 * afloat that fit what is known. With hits not yet sunk, only placements through them count
 * (and weigh more the more of them they cover).
 */
export function shipDensity(state: BattleshipState, player: number): number[] {
  const { misses, sunkCells, remaining, openHits } = knowledge(state, player);
  const shot = new Set(state.shots[asPlayer(player)]);
  const open = new Set(openHits);
  const density = new Array<number>(SIZE * SIZE).fill(0);
  for (const length of remaining) {
    for (const cells of PLACEMENTS.get(length)!) {
      if (cells.some((c) => misses.has(c) || sunkCells.has(c))) continue;
      const covered = cells.filter((c) => open.has(c)).length;
      if (open.size > 0 && covered === 0) continue;
      const weight = open.size > 0 ? 1 + covered * 20 : 1;
      for (const cell of cells) if (!shot.has(cell)) density[cell]! += weight;
    }
  }
  return density;
}

export const battleship: GameDef<BattleshipState, number> & {
  /** Gives the player new ships (only before the first shot). */
  reshuffle(state: BattleshipState, player: number, random: () => number): BattleshipState;
} = {
  id: 'battleship',
  minPlayers: 2,
  maxPlayers: 2,

  init(_players, random = Math.random) {
    return { fleets: [placeFleet(random), placeFleet(random)], shots: [[], []], turn: 0, last: null, winner: null };
  },

  reshuffle(state, player, random) {
    if (state.shots[0].length || state.shots[1].length) return state;
    const fleets: [Ship[], Ship[]] = [...state.fleets];
    fleets[asPlayer(player)] = placeFleet(random);
    return { ...state, fleets };
  },

  current: (state) => state.turn,

  legalMoves(state) {
    if (state.winner !== null) return [];
    const shot = new Set(state.shots[asPlayer(state.turn)]);
    return Array.from({ length: SIZE * SIZE }, (_x, i) => i).filter((c) => !shot.has(c));
  },

  apply(state, cell) {
    const player = asPlayer(state.turn);
    if (state.winner !== null || state.shots[player].includes(cell)) return state;
    const shots: [number[], number[]] = [[...state.shots[0]], [...state.shots[1]]];
    shots[player].push(cell);
    const fleet = state.fleets[other(player)];
    const ship = fleet.find((s) => s.cells.includes(cell)) ?? null;
    const sunk = ship && isSunk(ship, shots[player]) ? ship : null;
    const won = fleet.every((s) => isSunk(s, shots[player]));
    return {
      fleets: state.fleets,
      shots,
      turn: won ? player : other(player),
      last: { player, cell, hit: !!ship, sunk },
      winner: won ? player : null,
    };
  },

  result: (state): GameResult | null => (state.winner === null ? null : { winner: state.winner }),

  describe(_before, _cell, after): MoveEvent {
    if (after.winner !== null) return 'win';
    if (after.last?.sunk) return 'sunk';
    if (after.last?.hit) return 'hit';
    return 'move';
  },

  /**
   * Skilled players fire where the most placements still fit; the others now and then just at
   * a random cell (around a fresh hit, or on the chequer pattern a ship cannot slip through).
   */
  chooseMove(state, style: PlayStyle, random) {
    const player = state.turn;
    const legal = battleship.legalMoves(state);
    const { openHits } = knowledge(state, player);
    const pick = (cells: number[]) => cells[Math.floor(random() * cells.length)]!;
    if (random() < 0.35 + style.skill * 0.65) {
      const density = shipDensity(state, player);
      const best = Math.max(...legal.map((c) => density[c]!));
      if (best > 0) return pick(legal.filter((c) => density[c] === best));
    }
    if (openHits.length) {
      const around = [...new Set(openHits.flatMap(neighbours))].filter((c) => legal.includes(c));
      if (around.length) return pick(around);
    }
    const chequer = legal.filter((c) => (Math.floor(c / SIZE) + (c % SIZE)) % 2 === 0);
    return pick(style.skill > 0.3 && chequer.length ? chequer : legal);
  },
};
