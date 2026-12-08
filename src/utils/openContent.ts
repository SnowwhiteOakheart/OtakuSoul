import { useAppStore } from '../store/useAppStore';
import type { SearchHit } from '../types/generated/SearchHit';

/** Opens `chatId` of `charId` in the chat view (a toast about a message, a search hit). */
export async function openChat(charId: string, chatId: string) {
  const store = useAppStore.getState;
  const character = store().availableCharacters.find((c) => c.id === charId);
  if (!character) return;
  if (store().activeCharacter?.id !== charId) await store().selectCharacter(character);
  if (store().activeChatId !== chatId) await store().switchChatSession(chatId);
  store().setActiveTab('chat');
}

/**
 * Opens what a search hit points at (command palette): the chat at the message, the memory
 * drawer on the diary entry or the memories, or the story.
 */
export async function openSearchHit(hit: SearchHit, query: string) {
  const store = useAppStore.getState;
  if (hit.kind === 'chat') {
    await openChat(hit.owner_id, hit.chat_id);
    if (store().activeChatId === hit.chat_id) store().requestChatJump(hit.id);
    return;
  }
  if (hit.kind === 'stage') {
    await store().loadStageScene(hit.owner_id);
    store().setActiveTab('stage');
    return;
  }
  const character = store().availableCharacters.find((c) => c.id === hit.owner_id);
  if (!character) return;
  if (store().activeCharacter?.id !== character.id) await store().selectCharacter(character);
  // Hits come from the main line; a chat branched off with its own memory would show another.
  const open = store().chatSessions.find((s) => s.id === store().activeChatId);
  if (open?.memory_branch) {
    const main = store().chatSessions.find((s) => s.character_id === character.id && !s.memory_branch);
    if (main) await store().switchChatSession(main.id);
  }
  store().setMemoryCharacter(null);
  store().setActiveTab('chat');
  store().setMemoryFocus({ tab: hit.kind === 'diary' ? 'diary' : 'memories', id: hit.id, query });
  store().setMemoryDrawerOpen(true);
}
