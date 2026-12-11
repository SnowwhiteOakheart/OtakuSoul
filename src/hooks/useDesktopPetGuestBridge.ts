import { useEffect } from 'react';
import { emitTo, listen } from '@tauri-apps/api/event';
import { useAppStore } from '../store/useAppStore';
import { api } from '../services/api';
import { llmTarget } from '../store/helpers';
import { translate } from '../i18n';
import { errorMessage } from '../utils/errors';
import { languageCode, localizeCard } from '../utils/cardI18n';
import type { GuestLine } from '../types/generated/GuestLine';
import { AUDIO_FRAME_MS, petModels } from './useDesktopPetBridge';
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
  loadGuestCharacter,
  onGuestCharacterChange,
  PET_GUEST_READY_EVENT,
  PET_GUEST_VISIBILITY_EVENT,
  PET_STATE_EVENT,
  type PetState,
} from '../services/desktopPet';

type StoreState = ReturnType<typeof useAppStore.getState>;

/** Lines kept per guest character for its next answers (this session only, nothing stored). */
const GUEST_HISTORY_LINES = 8;
const guestHistory = new Map<string, GuestLine[]>();
/** How long a guest waits for the chat to finish its own reply before answering anyway. */
const CHAT_BUSY_WAIT_MS = 90_000;

const chatIdle = async () => {
  const until = Date.now() + CHAT_BUSY_WAIT_MS;
  while (useAppStore.getState().isGenerating && Date.now() < until) {
    await new Promise((resolve) => window.setTimeout(resolve, 500));
  }
};

/**
 * The guest character's answer to `text`: one bounded request beside the chat (no tokens, the
 * active chat and its character stay untouched), with what was said to this guest before.
 */
export async function guestReply(characterId: string, text: string): Promise<string> {
  await chatIdle();
  await useAppStore.getState().ensureLocalAi();
  const s = useAppStore.getState();
  const character = s.availableCharacters.find((c) => c.id === characterId);
  if (!character) throw new Error(translate('pet.guestGone'));
  const card = localizeCard(character.card.data, languageCode(s.replyLanguage));
  const history = guestHistory.get(characterId) ?? [];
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
    characterId: character.id,
    // The chat's own model choice belongs to the active character, not to the guest.
    ...petModels({ ...s, activeCharacter: character, activeVrmPath: '' }),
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
    // While the guest thinks about an answer (the bubble with dots).
    let thinking = false;

    const send = (force = false) => {
      if (!open) return;
      const calm = guestState(useAppStore.getState(), loadGuestCharacter());
      if (!calm) return;
      const state = { ...calm, thinking };
      const key = JSON.stringify(state);
      if (!force && key === lastKey) return;
      lastKey = key;
      void emitTo(GUEST_LABEL, PET_STATE_EVENT, state).catch(() => {});
    };

    const unsubscribeStore = useAppStore.subscribe((s, prev) => {
      if (
        s.availableCharacters !== prev.availableCharacters ||
        s.scannedVrms !== prev.scannedVrms ||
        s.avatarMotions !== prev.avatarMotions ||
        s.appLanguage !== prev.appLanguage ||
        s.theme !== prev.theme ||
        s.colorMode !== prev.colorMode ||
        s.uiStyle !== prev.uiStyle
      ) {
        send();
      }
    });
    const stopChoice = onGuestCharacterChange(() => send(true));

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
        const characterId = loadGuestCharacter();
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
      unsubscribeStore();
      stopChoice();
      stopFrames();
      stopSentences();
      for (const unlisten of unlisteners) void unlisten.then((stop) => stop());
    };
  }, [enabled]);
}
