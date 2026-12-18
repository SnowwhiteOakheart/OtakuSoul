import { api } from '../../services/api';
import type { ToolExecutionResult } from '../../types';

/**
 * Waits for the user's answer to a tool call (and its execution); `null` when nobody answered
 * within the countdown of `seconds`, or when `gone` says nobody waits for it any more.
 */
export async function toolAnswer(id: string, seconds: number, gone: () => boolean = () => false): Promise<ToolExecutionResult | null> {
  const until = performance.now() + (seconds + 10) * 1000;
  while (performance.now() < until && !gone()) {
    const state = await api.getCompanionState().catch(() => null);
    // Between the answer and the finished picture the call is in neither list: keep waiting.
    const done = state?.tool_history.find((result) => result.call_id === id);
    if (done) return done;
    await new Promise((resolve) => window.setTimeout(resolve, 500));
  }
  return null;
}
