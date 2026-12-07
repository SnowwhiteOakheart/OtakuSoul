import type { CharacterProfile, ChatMessage, ChatRelation, ChatSession, GroupMember, StoredChatMessage } from '../types';
import { languageCode, localizeCard } from './cardI18n';

/** Separates the character from the branch in a memory id (as `BRANCH_MARK` in `memory/branches.rs`). */
export const BRANCH_MARK = '@branch-';

/**
 * The memory id of `charId` for `session`: a chat branched off with its own memory keeps the
 * memory of its own character under `<character>@branch-<id>`; guests keep their shared memory.
 */
export function memoryIdFor(charId: string, session?: Pick<ChatSession, 'character_id' | 'memory_branch'> | null): string {
  return session?.memory_branch && session.character_id === charId ? `${charId}${BRANCH_MARK}${session.memory_branch}` : charId;
}

/** The memory id the memory drawer shows (`memoryCharacter` in the open chat). */
export function memoryId(state: Parameters<typeof memoryCharacter>[0]): string | undefined {
  const character = memoryCharacter(state);
  return character ? memoryIdFor(character.id, state.chatSessions.find((s) => s.id === state.activeChatId)) : undefined;
}

/** Invited characters a chat can have besides its own (as `MAX_CHAT_GUESTS` in `memory/chats.rs`). */
export const MAX_CHAT_GUESTS = 4;

/** Replies one user message may set off in a group chat before it is the user's turn again. */
export const GROUP_MAX_REPLIES = 3;

/** "Auto": pause after the last line (and its voice) before the characters carry on. */
export const GROUP_AUTO_PAUSE_MS = 4_000;
/** "Auto": replies in a row without the user before the characters wait for them. */
export const GROUP_AUTO_MAX_REPLIES = 12;

/** Character replies since the user's last message. */
export function repliesSinceUser(stored: StoredChatMessage[]): number {
  let count = 0;
  for (let i = stored.length - 1; i >= 0 && stored[i]!.role !== 'user'; i -= 1) {
    if (stored[i]!.role === 'assistant') count += 1;
  }
  return count;
}

/** The guests of a chat that still exist in the library (removed cards drop out). */
export function chatGuests(session: ChatSession | undefined, characters: CharacterProfile[]): CharacterProfile[] {
  return (session?.members ?? [])
    .map((id) => characters.find((c) => c.id === id))
    .filter((c): c is CharacterProfile => !!c);
}

/** Everyone who can speak in a chat: its own character ('' as speaker ID) first, then the guests. */
export function chatSpeakers(
  host: CharacterProfile | null,
  session: ChatSession | undefined,
  characters: CharacterProfile[],
): { id: string; character: CharacterProfile }[] {
  if (!host) return [];
  return [{ id: '', character: host }, ...chatGuests(session, characters).map((character) => ({ id: character.id, character }))];
}

/** The card's name and a short description in the reply language. */
export function presentedAs(character: CharacterProfile, replyLanguage: string): GroupMember {
  const data = localizeCard(character.card.data, languageCode(replyLanguage));
  const description = (data.description || data.personality || '').replace(/\s+/g, ' ').trim();
  return { name: data.name || character.card.data.name, description: description.slice(0, 300), relation: '' };
}

/** The note on how two characters of a chat stand to each other ('' = none). */
export function relationBetween(relations: ChatRelation[] | undefined, a: string, b: string): string {
  return (relations ?? []).find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))?.note ?? '';
}

/**
 * What the character `viewerId` may read of a chat: a private whisper meant for someone else only
 * shows that something was whispered (as in Stage), never what. The one it was meant for sees it
 * marked as whispered to them. `nameOfCharacter` names a character by ID, `nameOfSpeaker` the
 * writer of a reply by speaker ID.
 */
export function privateView(
  stored: StoredChatMessage[],
  viewerId: string,
  names: { user: string; ofCharacter: (characterId: string) => string; ofSpeaker: (speakerId: string) => string },
): StoredChatMessage[] {
  return stored.map((m) => {
    if (!m.whisper_to) return m;
    if (m.whisper_to === viewerId) {
      return m.role === 'user' ? { ...m, content: `(whispers to you, only you hear it) ${m.content}` } : m;
    }
    const line = m.role === 'user'
      ? `(${names.user} whispers something to ${names.ofCharacter(m.whisper_to)} that you cannot hear.)`
      : `(${names.ofSpeaker(m.speaker_id ?? '')} whispers something to ${names.user} that you cannot hear.)`;
    return { ...m, content: line, thought: null, attachments: [], swipes: [] };
  });
}

/**
 * The history as one speaker of a group chat sees it: their own replies stay `assistant`, everyone
 * else's lines (the user's too) become `user` turns that start with the speaker's name, so the
 * model can tell the voices apart and does not continue someone else's line.
 */
export function groupHistory(
  stored: StoredChatMessage[],
  speakerId: string,
  nameOf: (speakerId: string) => string,
  userName: string,
): ChatMessage[] {
  return stored.map((m) => {
    const flat: ChatMessage = {
      role: m.role,
      content: m.content,
      thought: m.thought || undefined,
      attachments: m.attachments.length > 0 ? m.attachments : undefined,
    };
    if (m.role === 'system' || (m.role === 'assistant' && (m.speaker_id ?? '') === speakerId)) return flat;
    const name = m.role === 'user' ? userName : nameOf(m.speaker_id ?? '');
    return { ...flat, role: 'user', thought: undefined, content: `${name}: ${m.content}` };
  });
}

/**
 * Whose memory the memory drawer shows: the chosen guest while they are a guest of the open
 * chat, otherwise the active character (also after switching chats or characters).
 */
export function memoryCharacter(state: {
  memoryCharacterId: string | null;
  activeCharacter: CharacterProfile | null;
  activeChatId: string | null;
  chatSessions: ChatSession[];
  availableCharacters: CharacterProfile[];
}): CharacterProfile | null {
  const id = state.memoryCharacterId;
  if (id && state.activeCharacter && id !== state.activeCharacter.id) {
    const guest = chatGuests(state.chatSessions.find((s) => s.id === state.activeChatId), state.availableCharacters)
      .find((c) => c.id === id);
    if (guest) return guest;
  }
  return state.activeCharacter;
}
