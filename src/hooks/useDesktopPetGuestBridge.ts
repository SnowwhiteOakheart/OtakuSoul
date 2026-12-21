import { petCharacter } from '../components/companion/pet/petCard';
import { useEffect } from 'react';
import { emitTo, listen } from '@tauri-apps/api/event';
import { useAppStore } from '../store/useAppStore';
import { api } from '../services/api';
import { llmTarget } from '../store/helpers';
import { translate } from '../i18n';
import { errorMessage } from '../utils/errors';
import { languageCode, localizeCard } from '../utils/cardI18n';
import { visibleSessions } from '../store/slices/chat/helpers';
import { characterLive2d } from '../components/avatars/avatarMatch';
import { chatGuests } from '../utils/groupChat';
import type { GuestLine } from '../types/generated/GuestLine';
import { AUDIO_FRAME_MS, petFigures, PictureSaver } from './useDesktopPetBridge';
import { audioPlayer } from '../services/audioPlayer';
import { streamingTts } from '../services/streamingTts';
import { loadCharacterVoiceConfig } from '../services/characterVoice';
import { setVoiceToGuest, voiceIsGuests } from '../services/petVoiceRoute';
import { bubbleText } from '../components/companion/petBehavior';
import {
  GUEST_LABEL,
  PET_AUDIO_EVENT,
  PET_GUEST_SEND_EVENT,
  PET_SAY_EVENT,
  PET_SENTENCE_EVENT,
  loadPetPrefs,
  type PetAudioFrame,
  type PetSay,
  type PetSentence,
  GUEST_FROM_GROUP,
  loadGuestCharacter,
  loadPetPlacement,
  petWindowSize,
  PET_VISIBILITY_EVENT,
  onGuestCharacterChange,
  PET_GUEST_READY_EVENT,
  PET_GUEST_VISIBILITY_EVENT,
  PET_STATE_EVENT,
  type PetState,
} from '../services/desktopPet';

type StoreState = ReturnType<typeof useAppStore.getState>;

/** Lines a guest character takes along for its next answer (from its chat, or kept for this session only). */
const GUEST_HISTORY_LINES = 8;
const guestHistory = new Map<string, GuestLine[]>();
/** How long a guest waits for the chat to finish its own reply before answering anyway. */
const CHAT_BUSY_WAIT_MS = 90_000;
/** A change of the open group chat settles this long before the guest comes or goes. */
const FOLLOW_MS = 1200;

/** The character that visits: the chosen one, or the first guest of the open group chat ('' = nobody). */
export function resolveGuest(s: Pick<StoreState, 'chatSessions' | 'activeChatId' | 'availableCharacters'>, choice = loadGuestCharacter()): string {
  if (choice !== GUEST_FROM_GROUP) return choice;
  return chatGuests(s.chatSessions.find((session) => session.id === s.activeChatId), s.availableCharacters)[0]?.id ?? '';
}

/** The storing of the last exchange (the bubble does not wait for it). */
let keeping: Promise<void> = Promise.resolve();

const GUEST_CHAT_KEY = 'otakusoul.desktopPetGuestChat';

/** The chat that keeps the talk with this guest, if there is one (it may have been deleted). */
async function guestChat(characterId: string): Promise<string | null> {
  const id = localStorage.getItem(`${GUEST_CHAT_KEY}.${characterId}`);
  return id && (await api.getChatSession(id)) ? id : null;
}

/** What was said to this guest before, oldest first. */
async function guestLines(characterId: string): Promise<GuestLine[]> {
  if (!loadPetPrefs().guestChat) return guestHistory.get(characterId) ?? [];
  const chat = await guestChat(characterId);
  if (!chat) return guestHistory.get(characterId) ?? [];
  return (await api.getChatMessages(chat))
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .slice(-GUEST_HISTORY_LINES)
    .map((m) => ({ from_user: m.role === 'user', text: m.content }));
}

/** Keeps the exchange in the guest's chat; a chat of that character shown right now shows it too. */
async function keepTalk(characterId: string, text: string, answer: string) {
  let chat = await guestChat(characterId);
  if (!chat) {
    chat = (await api.createChatSession(characterId, translate('pet.guestChatTitle'))).id;
    localStorage.setItem(`${GUEST_CHAT_KEY}.${characterId}`, chat);
  }
  await api.addChatMessage(chat, 'user', text);
  await api.addChatMessage(chat, 'assistant', answer);
  const s = useAppStore.getState();
  if (s.activeCharacter?.id !== characterId) return;
  if (s.activeChatId === chat) {
    if (!s.isGenerating) await s.switchChatSession(chat);
    return;
  }
  const sessions = visibleSessions(await api.listChatSessions(characterId));
  if (useAppStore.getState().activeCharacter?.id === characterId) useAppStore.setState({ chatSessions: sessions });
}

const chatIdle = async () => {
  const until = Date.now() + CHAT_BUSY_WAIT_MS;
  while (useAppStore.getState().isGenerating && Date.now() < until) {
    await new Promise((resolve) => window.setTimeout(resolve, 500));
  }
};

/**
 * The guest character's answer to `text`: one bounded request beside the chat (no tokens, the
 * active chat and its character stay untouched), with what was said to this guest before. Kept in a
 * chat of the guest's own (`PetPrefs.guestChat`).
 */
export async function guestReply(characterId: string, text: string): Promise<string> {
  await chatIdle();
  // The last exchange is stored first, it belongs to the history.
  await keeping;
  await useAppStore.getState().ensureLocalAi();
  const s = useAppStore.getState();
  const character = s.availableCharacters.find((c) => c.id === characterId);
  if (!character) throw new Error(translate('pet.guestGone'));
  const card = localizeCard(character.card.data, languageCode(s.replyLanguage));
  const history = await guestLines(characterId).catch(() => guestHistory.get(characterId) ?? []);
  const answer = await api.petGuestChat({
    char_name: card.name || character.card.data.name,
    char_description: card.description ?? '',
    char_personality: card.personality ?? '',
    user_name: s.activePersona.name,
    history,
    text,
    language: s.replyLanguage,
    ...llmTarget(s),
  });
  guestHistory.set(
    characterId,
    [...history, { from_user: true, text }, { from_user: false, text: answer }].slice(-GUEST_HISTORY_LINES),
  );
  // The answer counts, also when it could not be kept.
  if (loadPetPrefs().guestChat) {
    keeping = keepTalk(characterId, text, answer).catch((e: unknown) => console.error('Failed to keep the guest talk:', e));
  }
  return answer;
}

/**
 * The figure of the guest pet: another character than the chat's, calm (no mood, no gestures, never
 * "thinking"). Null when no character is chosen or it is gone.
 */
export function guestState(s: StoreState, characterId: string): PetState | null {
  const character = s.availableCharacters.find((c) => c.id === characterId);
  if (!character) return null;
  return {
    characterName: character.card.data.name,
    character: petCharacter(character.id, character.card.data),
    // The chat's own model choice belongs to the active character, not to the guest.
    ...petFigures({ ...s, activeCharacter: character, activeVrmPath: '', activeLive2dPath: '' }),
    // Without a Live2D model of its own it would get the first one there is.
    ...(!characterLive2d(character) && { live2dPath: '' }),
    emotion: 'neutral',
    expression: 'neutral',
    motions: s.avatarMotions,
    gesture: null,
    appLanguage: s.appLanguage,
    theme: s.theme,
    colorMode: s.colorMode,
    uiStyle: s.uiStyle,
    thinking: false,
  };
}

/**
 * Reads the guest's answer in the guest character's own voice, when the pet reads answers aloud
 * and the character has a voice. Meanwhile sentences and mouth frames go to the guest's window
 * (`setVoiceToGuest`); what the companion still says is waited for first. False when it was not
 * spoken (then the caller shows the answer as a bubble).
 */
async function speakAsGuest(characterId: string, text: string): Promise<boolean> {
  if (!loadPetPrefs().speakRemarks) return false;
  const voice = await loadCharacterVoiceConfig(characterId, useAppStore.getState().availableCharacters).catch(() => null);
  if (!voice || voice.engine === 'disabled') return false;
  await streamingTts.waitForIdle();
  setVoiceToGuest(true);
  try {
    streamingTts.begin(voice);
    streamingTts.flush(text, voice);
    await streamingTts.waitForIdle();
  } finally {
    setVoiceToGuest(false);
  }
  return true;
}

/**
 * Main window side of the guest pet: while its window is open it gets the chosen character's
 * figure (again when the lists of models or the choice change). What the user says to the guest
 * gets the guest character's own short answer (`guestReply`); the companion's state and the
 * active chat stay untouched.
 */
export function useDesktopPetGuestBridge(enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    let open = false;
    let lastKey = '';
    const pictures = new PictureSaver();
    // While the guest thinks about an answer (the bubble with dots).
    let thinking = false;

    const send = (force = false) => {
      if (!open) return;
      const s = useAppStore.getState();
      const calm = guestState(s, resolveGuest(s));
      if (!calm) return;
      const state = { ...calm, thinking };
      const { payload, key, fresh } = pictures.pack(state, force);
      if (!fresh && key === lastKey) return;
      lastKey = key;
      void emitTo(GUEST_LABEL, PET_STATE_EVENT, payload).catch(() => {});
    };

    // From the group chat: the guest comes when its chat opens and leaves with it. Only a change
    // moves the window, so one sent away by hand stays away.
    let petOpen = !!useAppStore.getState().companionState?.overlay_active;
    let followed = '';
    let followTimer: number | undefined;
    const follow = () => {
      window.clearTimeout(followTimer);
      // Switching chats empties the list for a moment.
      followTimer = window.setTimeout(() => {
        if (loadGuestCharacter() !== GUEST_FROM_GROUP) {
          followed = '';
          return;
        }
        const id = petOpen ? resolveGuest(useAppStore.getState()) : '';
        if (id === followed) return;
        followed = id;
        if (!id) {
          if (open) void api.togglePetGuest(false).catch(() => {});
          return;
        }
        if (open) return send(true);
        const placement = loadPetPlacement(true);
        void api.togglePetGuest(true, { x: placement.x, y: placement.y, ...petWindowSize(placement.height) }).catch(() => {});
      }, FOLLOW_MS);
    };
    follow();

    const unsubscribeStore = useAppStore.subscribe((s, prev) => {
      if (s.companionState?.overlay_active !== prev.companionState?.overlay_active) {
        petOpen = !!s.companionState?.overlay_active;
        follow();
      }
      if (s.chatSessions !== prev.chatSessions || s.activeChatId !== prev.activeChatId || s.availableCharacters !== prev.availableCharacters) follow();
      if (
        s.availableCharacters !== prev.availableCharacters ||
        s.scannedVrms !== prev.scannedVrms ||
        s.scannedLive2ds !== prev.scannedLive2ds ||
        s.avatarMotions !== prev.avatarMotions ||
        s.appLanguage !== prev.appLanguage ||
        s.theme !== prev.theme ||
        s.colorMode !== prev.colorMode ||
        s.uiStyle !== prev.uiStyle
      ) {
        send();
      }
    });
    const stopChoice = onGuestCharacterChange(() => {
      send(true);
      follow();
    });

    // While the guest reads its answer: its mouth and its bubble, sentence by sentence.
    let lastFrameAt = 0;
    let voiced = false;
    const stopFrames = audioPlayer.onAudioFrame((amplitude, visemes) => {
      if (!open || (!voiceIsGuests() && !voiced)) return;
      const playing = audioPlayer.isPlaying() && voiceIsGuests();
      const now = performance.now();
      // The last silent frame always goes, or the guest's mouth would stay open.
      if (playing && now - lastFrameAt < AUDIO_FRAME_MS) return;
      if (!playing && !voiced) return;
      lastFrameAt = now;
      voiced = playing;
      const frame: PetAudioFrame = { amplitude: playing ? amplitude : 0, visemes: playing ? visemes : null };
      void emitTo(GUEST_LABEL, PET_AUDIO_EVENT, frame).catch(() => {});
    });
    const stopSentences = streamingTts.onSentence((sentence, ms) => {
      if (!open || !voiceIsGuests()) return;
      const text = bubbleText(sentence);
      if (text) void emitTo(GUEST_LABEL, PET_SENTENCE_EVENT, { text, ms, expression: null } satisfies PetSentence).catch(() => {});
    });
    const unlisteners = [
      listen<boolean>(PET_VISIBILITY_EVENT, ({ payload }) => {
        petOpen = payload;
        follow();
      }),
      listen<boolean>(PET_GUEST_VISIBILITY_EVENT, ({ payload }) => {
        open = payload;
        if (!payload) lastKey = '';
      }),
      listen(PET_GUEST_READY_EVENT, () => {
        open = true;
        send(true);
      }),
      // Said to the guest: its own short conversation, answered only to the guest's window.
      listen<PetSay>(PET_GUEST_SEND_EVENT, ({ payload }) => {
        const characterId = resolveGuest(useAppStore.getState());
        const text = payload.text.trim();
        if (!text || !characterId || thinking) return;
        const answer = (reply: string) => {
          if (open) void emitTo(GUEST_LABEL, PET_SAY_EVENT, { text: reply } satisfies PetSay).catch(() => {});
        };
        const done = () => {
          thinking = false;
          send(true);
        };
        thinking = true;
        send(true);
        guestReply(characterId, text)
          .then(
            async (reply) => {
              done();
              // Spoken, the bubble follows the voice sentence by sentence; otherwise it shows at once.
              const spoken = open && (await speakAsGuest(characterId, reply).catch(() => false));
              if (!spoken) answer(reply);
            },
            (e: unknown) => {
              done();
              answer(translate('pet.sendFailed', { error: errorMessage(e) }));
            },
          );
      }),
    ];
    return () => {
      window.clearTimeout(followTimer);
      unsubscribeStore();
      stopChoice();
      stopFrames();
      stopSentences();
      for (const unlisten of unlisteners) void unlisten.then((stop) => stop());
    };
  }, [enabled]);
}
