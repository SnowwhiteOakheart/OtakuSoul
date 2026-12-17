/**
 * One sandbox worker with its own queue: calls go one at a time; if one does not come back in
 * time, the worker is terminated and the next call starts a new one. The reply scripts and the
 * games each have their own, so a slow game AI never holds up a reply in the chat.
 */
import type { CallResult, ScriptResult } from './runner';
import type { SandboxRequest, SandboxResponse } from './worker';

type Answer = ScriptResult | CallResult;
type Request = SandboxRequest extends infer R ? (R extends unknown ? Omit<R, 'id'> : never) : never;

/** The first call also loads the WebAssembly module. */
const FIRST_LOAD_MS = 8000;
/** Margin over the script's own limit for messaging. */
const REPLY_MARGIN_MS = 1500;

export function sandboxClient() {
  let worker: Worker | null = null;
  let warm = false;
  let nextId = 1;
  const pending = new Map<number, { resolve: (result: Answer) => void; timer: ReturnType<typeof setTimeout> }>();
  let queue: Promise<unknown> = Promise.resolve();

  const stop = (error: string) => {
    worker?.terminate();
    worker = null;
    warm = false;
    for (const [id, waiting] of pending) {
      clearTimeout(waiting.timer);
      waiting.resolve({ ok: false, error });
      pending.delete(id);
    }
  };

  const start = (): Worker => {
    const created = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = (event: MessageEvent<SandboxResponse>) => {
      const { id, ...result } = event.data as SandboxResponse;
      const waiting = pending.get(id);
      if (!waiting) return;
      pending.delete(id);
      clearTimeout(waiting.timer);
      warm = true;
      waiting.resolve(result as Answer);
    };
    created.onerror = (event) => stop(event.message || 'script sandbox failed');
    return created;
  };

  const call = (request: Request, timeoutMs: number) =>
    new Promise<Answer>((resolve) => {
      try {
        worker ??= start();
      } catch (e) {
        // No workers here (tests without a browser): the call fails like a broken script.
        resolve({ ok: false, error: e instanceof Error ? e.message : String(e) });
        return;
      }
      const id = nextId++;
      const limit = timeoutMs + REPLY_MARGIN_MS + (warm ? 0 : FIRST_LOAD_MS);
      const timer = setTimeout(() => stop('script took too long'), limit);
      pending.set(id, { resolve, timer });
      worker.postMessage({ ...request, id } as SandboxRequest);
    });

  /** Queues one request; `timeoutMs` is the script's own limit. */
  return (request: Request, timeoutMs: number): Promise<Answer> => {
    const result = queue.then(() => call(request, timeoutMs));
    queue = result.catch(() => undefined);
    return result;
  };
}
