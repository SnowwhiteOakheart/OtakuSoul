/**
 * User scripts (C9) for the chat: JavaScript rules run in a worker with QuickJS/WebAssembly
 * (`worker.ts`, `runner.ts`, queue in `client.ts`). The worker starts only when a script rule
 * runs. A failed script never changes the text: the caller keeps the original.
 */
import { SCRIPT_LIMITS, type ScriptInfo, type ScriptResult } from './runner';
import { sandboxClient } from './client';

export type { ScriptInfo, ScriptResult } from './runner';

const send = sandboxClient();

/** Runs `code`'s `transform(text, info)` in the sandbox. */
export function runUserScript(code: string, text: string, info: ScriptInfo): Promise<ScriptResult> {
  return send({ kind: 'transform', code, text, info }, SCRIPT_LIMITS.timeoutMs) as Promise<ScriptResult>;
}
