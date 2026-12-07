import type { ChatMessage, ContextUsage, PromptParts } from '../types';

/** The parts of the context, in the order the bar shows them. */
export const CONTEXT_PARTS = ['instructions', 'lore', 'core', 'recall', 'summary', 'history'] as const;
export type ContextPart = (typeof CONTEXT_PARTS)[number];

export interface ContextBreakdown {
  /** Tokens per part, summing to `usage.prompt_tokens` (rounded). */
  tokens: Record<ContextPart, number>;
  usage: ContextUsage;
}

/** An attached image counts like about this much text (the backend counts 1,000 tokens). */
const IMAGE_CHARS = 3_000;

/**
 * How the tokens of the last reply's context split up: the system and post-history messages by
 * what the backend measured for lorebook, memory core, recall and summary (the rest is the card
 * and the instructions), the kept chat messages as history. The counted total is shared out by
 * text length, so the parts are approximate while their sum is exact.
 */
export function contextBreakdown(
  messages: ChatMessage[],
  parts: PromptParts | undefined,
  usage: ContextUsage | null | undefined,
): ContextBreakdown | null {
  if (!usage || usage.prompt_tokens <= 0) return null;
  const length = (message: ChatMessage) => message.content.length + (message.attachments?.length ?? 0) * IMAGE_CHARS;
  let toDrop = usage.dropped_messages;
  let history = 0;
  let prompt = 0;
  for (const message of messages) {
    if (message.role === 'system') {
      prompt += length(message);
    } else if (toDrop > 0) {
      // The backend leaves out the oldest chat messages first.
      toDrop -= 1;
    } else {
      history += length(message);
    }
  }
  const measured = { lore: parts?.lore ?? 0, core: parts?.core ?? 0, recall: parts?.recall ?? 0, summary: parts?.summary ?? 0 };
  const partsSum = measured.lore + measured.core + measured.recall + measured.summary;
  // Never more than the system text holds (scripts may have shortened it).
  const scale = partsSum > prompt ? prompt / partsSum : 1;
  const chars: Record<ContextPart, number> = {
    instructions: Math.max(0, prompt - partsSum * scale),
    lore: measured.lore * scale,
    core: measured.core * scale,
    recall: measured.recall * scale,
    summary: measured.summary * scale,
    history,
  };
  const total = CONTEXT_PARTS.reduce((sum, part) => sum + chars[part], 0);
  if (total <= 0) return null;
  const tokens = Object.fromEntries(
    CONTEXT_PARTS.map((part) => [part, Math.round((chars[part] / total) * usage.prompt_tokens)]),
  ) as Record<ContextPart, number>;
  return { tokens, usage };
}
