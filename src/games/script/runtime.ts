/**
 * Calls into a game script (B17, step 2) through its own sandbox worker, so a slow game AI never
 * holds up the reply scripts of the chat. Every answer is checked before the app uses it.
 */
import { sandboxClient } from '../../services/scriptSandbox/client';
import type { CallResult } from '../../services/scriptSandbox/runner';
import { ENTRY, GAME_LIMITS, PRELUDE, newSeed, type GameCall } from './host';
import { checkAiMove, checkMeta, checkSnapshot, type ScriptMeta, type ScriptSnapshot } from './validate';

export type GameAnswer<T> = { ok: true; value: T } | { ok: false; error: string };

/** Sends one call; swappable in tests (they run QuickJS directly, without a worker). */
export type GameTransport = (code: string, input: string) => Promise<CallResult>;

let send: ReturnType<typeof sandboxClient> | null = null;
const workerTransport: GameTransport = async (code, input) => {
  send ??= sandboxClient();
  return (await send({ kind: 'call', code, prelude: PRELUDE, entry: ENTRY, input, limits: GAME_LIMITS }, GAME_LIMITS.timeoutMs)) as CallResult;
};
let transport: GameTransport = workerTransport;

export function setGameTransport(next: GameTransport | null): void {
  transport = next ?? workerTransport;
}

async function call(code: string, request: GameCall, seed = newSeed()): Promise<GameAnswer<unknown>> {
  let input: string;
  try {
    input = JSON.stringify({ ...request, seed });
  } catch {
    return { ok: false, error: 'state is not JSON' };
  }
  const result = await transport(code, input);
  if (!result.ok) return result;
  try {
    return { ok: true, value: JSON.parse(result.json) };
  } catch {
    return { ok: false, error: 'the game gave back no JSON' };
  }
}

const then =
  <T>(check: (raw: unknown) => GameAnswer<T>) =>
  (answer: GameAnswer<unknown>): GameAnswer<T> =>
    answer.ok ? check(answer.value) : answer;

export const readMeta = (code: string): Promise<GameAnswer<ScriptMeta>> => call(code, { op: 'meta' }).then(then(checkMeta));

export const startGame = (code: string, seed?: number): Promise<GameAnswer<ScriptSnapshot>> =>
  call(code, { op: 'init' }, seed).then(then(checkSnapshot));

/** Plays `legal[move]` of `snapshot`. */
export const playMove = (code: string, snapshot: ScriptSnapshot, move: number, seed?: number): Promise<GameAnswer<ScriptSnapshot>> =>
  call(code, { op: 'play', state: snapshot.state, move: snapshot.legal[move] }, seed).then(then(checkSnapshot));

/**
 * The move the character picks, as an index into `snapshot.legal`. A broken or illegal answer
 * of the game AI falls back to a random legal move, so the game always goes on.
 */
export async function aiMove(code: string, snapshot: ScriptSnapshot, style: { skill: number; risk: number }, seed?: number): Promise<number> {
  const answer = await call(code, { op: 'ai', state: snapshot.state, style }, seed);
  const index = answer.ok ? checkAiMove(answer.value, snapshot.legal) : null;
  return index ?? Math.floor(Math.random() * snapshot.legal.length);
}
