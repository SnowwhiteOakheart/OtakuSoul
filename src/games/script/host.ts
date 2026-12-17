/**
 * Own mini-games as JavaScript (B17, step 2): the game script runs in the QuickJS sandbox, one
 * fresh runtime per call, with the whole state handed in and out as JSON. The app adds a small
 * prelude (`host.random`, a game-tree search for games without their own AI) and one entry that
 * dispatches the call. Everything that comes back is checked in `validate.ts`.
 */
import type { CallLimits } from '../../services/scriptSandbox/runner';

export const GAME_LIMITS: CallLimits = {
  codeChars: 100_000,
  jsonChars: 300_000,
  memoryBytes: 64 * 1024 * 1024,
  stackBytes: 1024 * 1024,
  timeoutMs: 1500,
};

/** Time the built-in search may use (well under `GAME_LIMITS.timeoutMs`). */
export const SEARCH_BUDGET_MS = 400;

/**
 * Loaded after the game script, so the script cannot replace it. `host.random` is seeded by the
 * app for every call (repeatable in tests). `__search` is minimax with alpha-beta from the
 * mover's view, deepened step by step until the depth for the skill or the time is used up; it
 * then picks like the built-in games (`search.ts` `pickScored`).
 */
export const PRELUDE = `
var __seedState = 0;
function __reseed(seed) { __seedState = seed >>> 0; }
var host = {
  random: function () {
    __seedState = (__seedState + 0x6d2b79f5) >>> 0;
    var t = __seedState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  },
};
var __WIN = 1000000;
var __OUT = { out: true };
function __search(g, state, style) {
  var me = g.current(state);
  var skill = Math.max(0, Math.min(1, Number(style && style.skill) || 0));
  var risk = Math.max(0, Math.min(1, Number(style && style.risk) || 0));
  var deepest = g.depth > 0 ? Math.min(12, g.depth | 0) : 6;
  var maxDepth = 1 + Math.round(skill * (deepest - 1));
  var deadline = Date.now() + ${SEARCH_BUDGET_MS};
  var nodes = 0;
  function value(s, depth, alpha, beta) {
    if ((++nodes & 127) === 0 && Date.now() > deadline) throw __OUT;
    var r = g.result(s);
    if (r) return r.winner === null || r.winner === undefined ? 0 : r.winner === me ? __WIN + depth : -__WIN - depth;
    if (depth === 0) return typeof g.evaluate === 'function' ? Number(g.evaluate(s, me)) || 0 : 0;
    var moves = g.legalMoves(s);
    if (!moves.length) return 0;
    var maxing = g.current(s) === me;
    var best = maxing ? -Infinity : Infinity;
    for (var i = 0; i < moves.length; i++) {
      var v = value(g.apply(s, moves[i]), depth - 1, alpha, beta);
      if (maxing) { if (v > best) best = v; if (v > alpha) alpha = v; }
      else { if (v < best) best = v; if (v < beta) beta = v; }
      if (alpha >= beta) break;
    }
    return best;
  }
  var root = g.legalMoves(state);
  var scored = root.map(function (m) { return { move: m, value: 0 }; });
  for (var depth = 1; depth <= maxDepth; depth++) {
    try {
      var next = scored.map(function (s) { return { move: s.move, value: value(g.apply(state, s.move), depth - 1, -Infinity, Infinity) }; });
      next.sort(function (a, b) { return b.value - a.value; });
      scored = next;
      if (scored.length && Math.abs(scored[0].value) >= __WIN / 2) break;
    } catch (e) {
      if (e === __OUT) break;
      throw e;
    }
  }
  if (!scored.length) return null;
  var best = scored[0].value;
  if (best >= __WIN / 2) return scored[0].move;
  var unit = g.unit > 0 ? Number(g.unit) : 10;
  var slack = unit * (0.2 + risk * 1.5 + (1 - skill) * 4);
  var choices = scored.filter(function (s) { return s.value > -__WIN / 2 && best - s.value <= slack; });
  if (!choices.length) choices = [scored[0]];
  return choices[Math.floor(host.random() * choices.length)].move;
}
`;

/** Evaluated last: reads `__input`, calls the game, gives back JSON. */
export const ENTRY = `
(function () {
  var req = JSON.parse(__input);
  var g = globalThis.game;
  if (!g || typeof g !== 'object') throw new Error('the script defines no object "game"');
  __reseed(req.seed);
  function snap(state, event) {
    var r = g.result(state);
    var out = { state: state, result: r || null, event: event || null, view: g.view(state) };
    if (!r) { out.current = g.current(state); out.legal = g.legalMoves(state); }
    return out;
  }
  var out;
  if (req.op === 'meta') out = { id: g.id, name: g.name, hint: g.hint, players: g.players };
  else if (req.op === 'init') out = snap(g.init(2));
  else if (req.op === 'play') {
    var after = g.apply(req.state, req.move);
    out = snap(after, typeof g.describe === 'function' ? g.describe(req.state, req.move, after) : null);
  } else if (req.op === 'ai') {
    out = { move: typeof g.chooseMove === 'function' ? g.chooseMove(req.state, req.style) : __search(g, req.state, req.style) };
  } else throw new Error('unknown call ' + req.op);
  return JSON.stringify(out === undefined ? null : out);
})()
`;

export type GameCall =
  | { op: 'meta' }
  | { op: 'init' }
  | { op: 'play'; state: unknown; move: unknown }
  | { op: 'ai'; state: unknown; style: { skill: number; risk: number } };

/** A seed for one call. */
export const newSeed = () => Math.floor(Math.random() * 2 ** 32);
