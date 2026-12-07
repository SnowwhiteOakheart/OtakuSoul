import { describe, expect, it } from 'vitest';
import { groupHistory, privateView, relationBetween } from '../utils/groupChat';
import type { StoredChatMessage } from '../types';

const msg = (id: string, role: StoredChatMessage['role'], content: string, extra: Partial<StoredChatMessage> = {}): StoredChatMessage => ({
  id, chat_id: 'c', role, content, thought: null, order_index: 0, swipe_index: 0, swipes: [], created_at: 0, attachments: [], ...extra,
});
const names = {
  user: 'Kai',
  ofCharacter: (id: string) => ({ ayu: 'Ayu', sora: 'Sora' })[id] ?? 'someone',
  ofSpeaker: (id: string) => (id === 'sora' ? 'Sora' : 'Ayu'),
};
const chat = [
  msg('1', 'user', 'Hallo zusammen'),
  msg('2', 'user', 'GEHEIM', { whisper_to: 'sora' }),
  msg('3', 'assistant', 'LEISE_ANTWORT', { speaker_id: 'sora', whisper_to: 'sora', thought: 'denkt nach' }),
];

describe('privateView', () => {
  it('keeps a whisper from everyone but the one it was meant for', () => {
    const host = privateView(chat, 'ayu', names);
    const text = JSON.stringify(host);
    expect(text).not.toContain('GEHEIM');
    expect(text).not.toContain('LEISE_ANTWORT');
    expect(text).not.toContain('denkt nach');
    expect(host[1]!.content).toBe('(Kai whispers something to Sora that you cannot hear.)');
    expect(host[2]!.content).toBe('(Sora whispers something to Kai that you cannot hear.)');
    expect(host[0]).toBe(chat[0]);
  });

  it('shows the target what was whispered, marked as private', () => {
    const sora = privateView(chat, 'sora', names);
    expect(sora[1]!.content).toBe('(whispers to you, only you hear it) GEHEIM');
    expect(sora[2]!.content).toBe('LEISE_ANTWORT');
    const flat = groupHistory(sora, 'sora', names.ofSpeaker, 'Kai');
    expect(flat[2]).toMatchObject({ role: 'assistant', content: 'LEISE_ANTWORT' });
  });
});

describe('relationBetween', () => {
  it('finds a note in either order', () => {
    const relations = [{ a: 'ayu', b: 'sora', note: 'Rivalen' }];
    expect(relationBetween(relations, 'sora', 'ayu')).toBe('Rivalen');
    expect(relationBetween(relations, 'ayu', 'shiro')).toBe('');
    expect(relationBetween(undefined, 'ayu', 'sora')).toBe('');
  });
});
