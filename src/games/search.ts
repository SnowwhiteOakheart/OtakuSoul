import type { PlayStyle } from './types';

/**
 * Game-tree search shared by the board games: negamax with alpha-beta, deepened step by step
 * until the depth for the character's skill or the time budget is reached (the moves run on the
 * UI thread, so a big board must never freeze the window). The deepest finished step counts.
 */
export const WIN = 1_000_000;

export interface SearchSpec<S, M> {
  /** Moves of the side to move, best guesses first (better pruning); empty = game over. */
  moves(state: S): M[];
  play(state: S, move: M): S;
  /** Over: the value for the side to move (`-WIN` lost, `0` drawn, `WIN` won); else null. */
  terminal(state: S): number | null;
  /** A heuristic value for the side to move. */
  evaluate(state: S): number;
}

export interface Scored<M> {
  move: M;
  value: number;
}

class OutOfTime extends Error {}

/** Each move of the root with its value, best first. */
export function searchMoves<S, M>(spec: SearchSpec<S, M>, state: S, maxDepth: number, budgetMs = 250): Scored<M>[] {
  const deadline = performance.now() + budgetMs;
  const root = spec.moves(state);
  let nodes = 0;
  const negamax = (s: S, depth: number, alpha: number, beta: number): number => {
    if ((++nodes & 1023) === 0 && performance.now() > deadline) throw new OutOfTime();
    const over = spec.terminal(s);
    // Sooner wins (more depth left) count more, later losses less.
    if (over !== null) return over === 0 ? 0 : over + Math.sign(over) * depth;
    if (depth === 0) return spec.evaluate(s);
    const moves = spec.moves(s);
    if (moves.length === 0) return 0;
    let best = -Infinity;
    for (const move of moves) {
      const value = -negamax(spec.play(s, move), depth - 1, -beta, -alpha);
      if (value > best) best = value;
      if (value > alpha) alpha = value;
      if (alpha >= beta) break;
    }
    return best;
  };
  let finished: Scored<M>[] = root.map((move) => ({ move, value: -spec.evaluate(spec.play(state, move)) }));
  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      const scored = finished
        .map((s) => s.move)
        .map((move) => ({ move, value: -negamax(spec.play(state, move), depth - 1, -Infinity, Infinity) }));
      // Best first: the next, deeper step searches them first.
      finished = scored.sort((a, b) => b.value - a.value);
      if (finished[0] && Math.abs(finished[0].value) >= WIN / 2) break;
    } catch (e) {
      if (e instanceof OutOfTime) break;
      throw e;
    }
  }
  return finished.sort((a, b) => b.value - a.value);
}

/** Search depth for a skill of 0..1 between `min` and `max` plies. */
export const depthFor = (skill: number, min: number, max: number) => min + Math.round(Math.min(1, Math.max(0, skill)) * (max - min));

/**
 * The move a character plays: a forced win always; otherwise the weaker or bolder ones now and
 * then a near-best move (`unit` is what one "small" difference is worth in this game's values),
 * but never one that loses outright when something else does not.
 */
export function pickScored<M>(scored: Scored<M>[], style: PlayStyle, random: () => number, unit: number): M {
  if (scored.length === 0) throw new Error('Kein Zug möglich');
  const best = scored[0]!.value;
  if (best >= WIN / 2) return scored[0]!.move;
  const slack = unit * (0.2 + style.risk * 1.5 + (1 - style.skill) * 4);
  let choices = scored.filter((s) => s.value > -WIN / 2 && best - s.value <= slack);
  if (choices.length === 0) choices = [scored[0]!];
  return choices[Math.floor(random() * choices.length)]!.move;
}
