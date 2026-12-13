import { describe, expect, it } from 'vitest';
import { pickRecall } from '../components/companion/pet/petRecall';
import type { EpisodicMemory } from '../types/generated/EpisodicMemory';
import type { IntentionEntry } from '../types/generated/IntentionEntry';

const NOW = 1_800_000_000;
const plan = (id: number, dueIn: number, over: Partial<IntentionEntry> = {}) =>
  ({ id, title: `Termin ${id}`, details: '', initiator: 'user', time_basis: 'real', status: 'pending', due_at: NOW + dueIn, due_has_time: true, ...over }) as IntentionEntry;
const memory = (id: number, over: Partial<EpisodicMemory> = {}) =>
  ({ id, category: 'fact', content: `Fakt ${id}`, significance: 3, needs_review: false, ...over }) as EpisodicMemory;

describe('petRecall', () => {
  it('asks about what is over before what is to come, and before small talk', () => {
    const plans = [plan(1, 3600), plan(2, -5 * 3600, { status: 'expired' })];
    expect(pickRecall(plans, [memory(1)], [], NOW)).toMatchObject({ key: 'i2-past', when: 'past' });
    expect(pickRecall(plans, [memory(1)], ['i2-past'], NOW)).toMatchObject({ key: 'i1-soon', when: 'soon' });
    expect(pickRecall(plans, [memory(1)], ['i2-past', 'i1-soon'], NOW)).toMatchObject({ key: 'm1', when: 'told' });
  });
  it('leaves out the story, its own plans, secrets and what is long over', () => {
    const plans = [plan(1, 3600, { time_basis: 'story' }), plan(2, 3600, { initiator: 'character' }), plan(3, -30 * 86_400)];
    expect(pickRecall(plans, [memory(1, { category: 'secret' }), memory(2, { significance: 1 })], [], NOW)).toBeNull();
  });
});
