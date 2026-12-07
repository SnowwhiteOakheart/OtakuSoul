import { describe, expect, it } from 'vitest';
import { CONTEXT_PARTS, contextBreakdown } from '../utils/contextParts';
import type { ChatMessage, ContextUsage } from '../types';

const usage = (patch: Partial<ContextUsage> = {}): ContextUsage => ({
  prompt_tokens: 1000, context_tokens: 8192, reserve_tokens: 2048, dropped_messages: 0, estimated: false, ...patch,
});
const msg = (role: ChatMessage['role'], content: string): ChatMessage => ({ role, content });
const sum = (tokens: Record<string, number>) => CONTEXT_PARTS.reduce((total, part) => total + tokens[part]!, 0);

describe('contextBreakdown', () => {
  it('splits the counted tokens by text length', () => {
    const messages = [msg('system', 'S'.repeat(600)), msg('user', 'U'.repeat(200)), msg('assistant', 'A'.repeat(200))];
    const result = contextBreakdown(messages, { lore: 100, core: 100, recall: 0, summary: 0 }, usage())!;
    expect(result.tokens.lore).toBe(100);
    expect(result.tokens.core).toBe(100);
    expect(result.tokens.instructions).toBe(400);
    expect(result.tokens.history).toBe(400);
    expect(Math.abs(sum(result.tokens) - 1000)).toBeLessThanOrEqual(CONTEXT_PARTS.length);
  });

  it('leaves out the oldest chat messages the backend dropped', () => {
    const messages = [msg('system', 'S'.repeat(500)), msg('user', 'old'.repeat(1000)), msg('user', 'N'.repeat(500))];
    const result = contextBreakdown(messages, undefined, usage({ dropped_messages: 1 }))!;
    expect(result.tokens.history).toBe(500);
    expect(result.tokens.instructions).toBe(500);
  });

  it('never gives the parts more than the system text holds', () => {
    const messages = [msg('system', 'S'.repeat(100)), msg('user', 'U'.repeat(100))];
    const result = contextBreakdown(messages, { lore: 300, core: 0, recall: 0, summary: 100 }, usage())!;
    expect(result.tokens.instructions).toBe(0);
    expect(result.tokens.lore + result.tokens.summary).toBe(500);
    expect(result.tokens.history).toBe(500);
  });

  it('needs a counted context', () => {
    expect(contextBreakdown([msg('user', 'x')], undefined, null)).toBeNull();
    expect(contextBreakdown([msg('user', 'x')], undefined, usage({ prompt_tokens: 0 }))).toBeNull();
  });
});
