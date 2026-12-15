import type { GameMoment } from '../types/generated/GameMoment';

/**
 * Mini-games played with the characters (Roadmap B17). A game is pure code: rules, board, winner
 * and the moves of the characters come from here, never from the language model. The model only
 * comments on what happened (see `gameEvents`).
 *
 * The interface is kept small and JSON-friendly on purpose: later, games from the hub run in the
 * script sandbox behind the same shape, so a state must survive `JSON.stringify` and moves are
 * plain values.
 */

/** How a character plays, derived from its temperament (0..1 each). */
export interface PlayStyle {
  /** Search depth / care. 0 = plays almost at random, 1 = as well as the game AI can. */
  skill: number;
  /** Willingness to take a worse but bolder move. */
  risk: number;
}

/** One cell of a board as the UI draws it: empty or a piece of a player (index into players). */
export type Cell = number | null;

/**
 * What happened with a move, for the character's comment (see `GameMoment` in
 * `modules/game_remark.rs`): e.g. `threat` the mover threatens to win next turn, `block` the
 * mover stopped a threat, `hit`/`sunk` in Battleship, `caught`/`honest`/`maexchen` in Mäxchen.
 */
export type MoveEvent = Exclude<GameMoment, 'start'>;

export interface GameResult {
  /** Index of the winning player, or `null` for a draw. */
  winner: number | null;
}

export interface GameDef<State, Move> {
  /** Stable id, also the i18n prefix `games.<id>.*`. */
  id: string;
  minPlayers: number;
  maxPlayers: number;
  /**
   * A new game; `random` (returns [0, 1)) for games that deal, shuffle or place; `starter` the
   * player who begins (group games pass it on from round to round; default 0).
   */
  init(players: number, random?: () => number, starter?: number): State;
  /** Whose turn it is (player index). */
  current(state: State): number;
  legalMoves(state: State): Move[];
  /** A new state; the old one stays untouched. */
  apply(state: State, move: Move): State;
  /** Set once the game is over. */
  result(state: State): GameResult | null;
  /** What the move just played meant, for the comment (`before` is the state it was played on). */
  describe(before: State, move: Move, after: State): MoveEvent;
  /** The game AI: picks a move for the current player. `random` returns [0, 1). */
  chooseMove(state: State, style: PlayStyle, random: () => number): Move;
}

/** Small seeded generator (mulberry32) so tests and replays are repeatable. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
