import { petCharacter } from '../components/companion/pet/petCard';
import { voiceIsGuests } from '../services/petVoiceRoute';
import { useEffect } from 'react';
import { spokenSoFar, spokenWords } from '../utils/talkMode';
import { emitTo, listen } from '@tauri-apps/api/event';
import { useAppStore } from '../store/useAppStore';
import { audioPlayer } from '../services/audioPlayer';
import { streamingTts } from '../services/streamingTts';
import { PetConversation } from '../services/petConversation';
import { PetLineSpeaker } from '../services/petLines';
import { PetWakeListener } from '../services/petWake';
import { microphoneOpen, onMicrophoneChange } from '../services/voiceCapture';
import { wakeWordsFor } from '../utils/wakeWord';
import { allFixedLines } from '../components/companion/pet/touchLines';
import { api } from '../services/api';
import { getPortraitExpressions, resolveCharacterImageSource } from '../utils/characterPortraits';
import type { CharacterProfile } from '../types';
import { manualEmotion, resolveLive2dPath, resolveVrmPath } from '../components/avatars/avatarMatch';
import { APP_DEFAULT_COMPANION_NAME } from '../constants/branding';
import {
  PET_AUDIO_EVENT,
  PET_GAME_LINE_EVENT,
  PET_HELLO_EVENT,
  PET_LINE_EVENT,
  PET_LABEL,
  PET_MOTIONS_EVENT,
  PET_PICK_EMOTION_EVENT,
  PET_READY_EVENT,
  PET_LOOKED_EVENT,
  PET_REMARK_EVENT,
  PET_SAY_EVENT,
  PET_SEND_EVENT,
  PET_TALK_EVENT,
  PET_TALK_KEY_EVENT,
  PET_TALK_STATE_EVENT,
  PET_WAKE_EVENT,
  PET_SENTENCE_EVENT,
  PET_STATE_EVENT,
  PET_TOGGLE_EVENT,
  PET_VISIBILITY_EVENT,
  isPet3dModel,
  forgetLegacyPetOpen,
  loadPetPrefs,
  type PetAudioFrame,
  type PetLine,
  type PetPictures,
  type PetRemark,
  type PetSay,
  type PetSentence,
  type PetTalkKey,
  type PetTalkUpdate,
  type PetState,
} from '../services/desktopPet';
import { alarmWords, putBack, takeStoredDue } from '../components/companion/petAlarms';
import { bubbleText } from '../components/companion/petBehavior';
import { gameLine } from '../components/companion/pet/gameLines';
import { loadAsked, pickRecall, saveAsked } from '../components/companion/pet/petRecall';
import { memoryIdFor } from '../utils/groupChat';
import { watchNewReplies } from './replyWatcher';
import { translate } from '../i18n';
import { notify } from '../services/notifications';
import { toast } from '../components/ui/feedback';
import { isNightHour, NIGHT_VOLUME } from '../utils/dayTime';
import { errorMessage } from '../utils/errors';
import { llmTarget } from '../store/helpers';
import { languageCode, localizeCard } from '../utils/cardI18n';

const KNOCK_LINES = ['pet.knock1', 'pet.knock2', 'pet.knock3', 'pet.knock4'] as const;

/** Something the user told this character, to ask about now. */
async function recallFor(charId: string, userName: string) {
  const [intentions, overview] = await Promise.all([
    api.getIntentions(charId, userName, true),
    api.getCognitiveOverview(charId, userName),
  ]);
  return pickRecall(intentions, overview.recent_memories, loadAsked(charId), Date.now() / 1000);
}

/**
 * Says `text` to the character as face to face (`talk`): into the active chat, a short spoken
 * reply. The chat view reads replies aloud itself while it is open with auto voice; otherwise
 * the pet's voice switch decides and the finished reply is read here.
 */
export async function talkToPet(text: string, options: { speak?: boolean; stale?: () => boolean } = {}): Promise<void> {
  const start = useAppStore.getState();
  const before = start.storedMessages.at(-1)?.id;
  const voice = start.activeVoiceConfig;
  const chatReads = () => {
    const s = useAppStore.getState();
    return s.activeTab === 'chat' && s.autoTtsEnabled;
  };
  const speaks = !chatReads() && (options.speak || loadPetPrefs().speakRemarks) && !!voice && voice.engine !== 'disabled';
  // Sentence by sentence while she still writes: the first one plays before the reply is done.
  let streamed = '';
  let raw = '';
  let started = false;
  const say = (words: string) => {
    if (!voice || !words) return;
    if (!started) streamingTts.begin(voice);
    started = true;
    streamingTts.push(`${words} `, voice);
  };
  const stopTokens = speaks
    ? await api.onLlmToken((token) => {
        const s = useAppStore.getState();
        if (options.stale?.() || chatReads() || !s.isGenerating || s.generationId !== token.generation_id) return;
        raw += token.text;
        const ready = spokenSoFar(raw);
        if (!ready.startsWith(streamed) || ready.length <= streamed.length) return;
        say(ready.slice(streamed.length).trim());
        streamed = ready;
      })
    : null;
  try {
    await useAppStore.getState().sendMessage(text, [], undefined, undefined, undefined, { talk: true });
  } finally {
    stopTokens?.();
  }
  // Talked over meanwhile (microphone): the cut reply is not read.
  if (options.stale?.() || !speaks || chatReads()) return;
  // Only a reply to this message (a send that did not go out leaves an older one last).
  const reply = useAppStore.getState().storedMessages.at(-1);
  if (reply?.role !== 'assistant' || reply.id === before || !reply.content.trim()) {
    if (started) streamingTts.flush();
    return;
  }
  // The rest of the stored reply (actions out, a cut-off end trimmed).
  const final = spokenWords(reply.content);
  if (final.startsWith(streamed)) say(final.slice(streamed.length).trim());
  else if (!started) say(final);
  if (started) streamingTts.flush();
}

/** Voice frames to the pet at most this often (mouth shapes are smoothed there). */
export const AUDIO_FRAME_MS = 33;

/** With the pet closed the main window rings; a pet that is just opening does it itself (ms). */
const ALARM_START_GRACE_MS = 20_000;
const ALARM_LATE_MS = 5000;
/** A pet opened by the talk shortcut later than this no longer opens the microphone (ms). */
const TALK_OPEN_MS = 20_000;

type StoreState = ReturnType<typeof useAppStore.getState>;

/** The figure's 3D model (VRM, glTF, MMD) for the pet and the streaming overlay ('' if none). */
export function petModels(
  s: Pick<StoreState, 'activeCharacter' | 'scannedVrms' | 'activeVrmPath'>,
): Pick<PetState, 'modelPath'> {
  const vrmPath = resolveVrmPath(s.activeCharacter, s.scannedVrms, s.activeVrmPath);
  return { modelPath: isPet3dModel(vrmPath) ? vrmPath : '' };
}

/** The character's pictures for the pet, each mood's own where the card has one. */
export function petPictures(character: CharacterProfile | null): PetPictures | null {
  if (!character) return null;
  const moods: Record<string, string> = {};
  for (const [mood, picture] of Object.entries(getPortraitExpressions(character))) {
    const url = resolveCharacterImageSource(picture, character.source_path);
    if (url) moods[mood] = url;
  }
  const base = moods.neutral ?? character.avatar_data_url;
  return base ? { base, moods } : null;
}

type FigureStore = Pick<StoreState, 'activeCharacter' | 'scannedVrms' | 'activeVrmPath' | 'scannedLive2ds' | 'activeLive2dPath'>;

/** Everything the character can be as a pet (also for the Desktop-Pet tab's preview). */
export const petFigures = (s: FigureStore) => ({
  ...petModels(s),
  characterId: s.activeCharacter?.id ?? '',
  live2dPath: resolveLive2dPath(s.activeCharacter, s.scannedLive2ds, s.activeLive2dPath),
  pictures: petPictures(s.activeCharacter),
});

/** Leaves the pictures out of a state while they are the ones already sent. */
export class PictureSaver {
  private sent: string | null = null;

  /** The state to send and the key that says whether anything in it is new. */
  pack(state: PetState, force: boolean): { payload: PetState; key: string; fresh: boolean } {
    const { pictures, ...rest } = state;
    const now = JSON.stringify(pictures ?? null);
    const fresh = force || now !== this.sent;
    this.sent = now;
    return { payload: fresh ? { ...rest, pictures: pictures ?? null } : rest, key: JSON.stringify(rest), fresh };
  }
}

function petState(s: StoreState): PetState {
  return {
    characterName: s.activeCharacter?.card.data.name || APP_DEFAULT_COMPANION_NAME,
    character: petCharacter(s.activeCharacter?.id ?? '', s.activeCharacter?.card.data),
    ...petFigures(s),
    portrait: s.currentEmotion.portrait,
    emotion: s.currentEmotion.emotion,
    expression: s.currentEmotion.vrm_expression,
    motions: s.avatarMotions,
    gesture: s.avatarGesture,
    appLanguage: s.appLanguage,
    theme: s.theme,
    colorMode: s.colorMode,
    uiStyle: s.uiStyle,
    thinking: s.isGenerating,
  };
}

/**
 * Main window side of the desktop pet: while the pet window is open it gets the active figure,
 * mood, gestures and the voice's mouth shapes; moods picked in the pet's menu come back here.
 */
export function useDesktopPetBridge(enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    let isSubscribed = true;
    let open = false;
    let lastSent = '';
    const pictures = new PictureSaver();
    let staleGestureId: number | null = null;
    const send = (force = false) => {
      if (!open) return;
      const state = petState(useAppStore.getState());
      // A gesture plays once: a freshly opened pet does not repeat the one from before.
      if (force) staleGestureId = state.gesture?.id ?? null;
      const { payload, key, fresh } = pictures.pack({ ...state, gesture: state.gesture?.id === staleGestureId ? null : state.gesture }, force);
      if (!fresh && key === lastSent) return;
      lastSent = key;
      void emitTo(PET_LABEL, PET_STATE_EVENT, payload).catch(() => {});
    };

    const stopReplies = watchNewReplies((text) => {
      if (open) void emitTo(PET_LABEL, PET_SAY_EVENT, { text } satisfies PetSay).catch(() => {});
    });

    const unsubscribeStore = useAppStore.subscribe((s, prev) => {
      if (
        s.activeCharacter !== prev.activeCharacter ||
        s.scannedVrms !== prev.scannedVrms ||
        s.activeVrmPath !== prev.activeVrmPath ||
        s.scannedLive2ds !== prev.scannedLive2ds ||
        s.activeLive2dPath !== prev.activeLive2dPath ||
        s.currentEmotion !== prev.currentEmotion ||
        s.avatarMotions !== prev.avatarMotions ||
        s.avatarGesture !== prev.avatarGesture ||
        s.appLanguage !== prev.appLanguage ||
        s.theme !== prev.theme ||
        s.colorMode !== prev.colorMode ||
        s.uiStyle !== prev.uiStyle ||
        s.isGenerating !== prev.isGenerating ||
        s.localeRevision !== prev.localeRevision
      ) {
        send();
      }
      // Other speech recognition or microphone: the wake word listens with it.
      const sttChanged =
        s.activeVoiceConfig !== prev.activeVoiceConfig &&
        JSON.stringify(s.activeVoiceConfig?.stt) !== JSON.stringify(prev.activeVoiceConfig?.stt);
      if (sttChanged) wake.restart();
      else if (s.isGenerating !== prev.isGenerating) wake.sync();
    });

    let lastFrameAt = 0;
    let voiced = false;
    const stopFrames = audioPlayer.onAudioFrame((amplitude, visemes) => {
      // The guest reads its own answer: its window gets the mouth (useDesktopPetGuestBridge).
      if (!open || voiceIsGuests()) return;
      const playing = audioPlayer.isPlaying();
      const now = performance.now();
      // The last silent frame always goes, or the pet's mouth would stay open.
      if (playing && now - lastFrameAt < AUDIO_FRAME_MS) return;
      if (!playing && !voiced) return;
      lastFrameAt = now;
      voiced = playing;
      const frame: PetAudioFrame = { amplitude, visemes: playing ? visemes : null };
      void emitTo(PET_LABEL, PET_AUDIO_EVENT, frame).catch(() => {});
    });

    // Sentence by sentence while the voice reads a reply: the bubble and the face follow it.
    const stopSentences = streamingTts.onSentence((sentence, ms) => {
      if (!open || voiceIsGuests()) return;
      const text = bubbleText(sentence);
      if (!text) return;
      void api
        .classifyTextEmotion(sentence)
        .then((result) => result.vrm_expression || null)
        .catch(() => null)
        .then((expression) => emitTo(PET_LABEL, PET_SENTENCE_EVENT, { text, ms, expression } satisfies PetSentence))
        .catch(() => {});
    });

    // The pet's voice is quieter at night while it is open (its switch in the menu and the tab).
    audioPlayer.setGainAdjust(() => (open && loadPetPrefs().quietAtNight && isNightHour(new Date().getHours()) ? NIGHT_VOLUME : 1));

    // Talking with the figure by microphone (switched on in the pet's menu); its state goes to the pet.
    const conversation = new PetConversation({
      config: () => useAppStore.getState().activeVoiceConfig,
      send: (text, stale) => talkToPet(text, { speak: true, stale }),
      abort: () => useAppStore.getState().abortGeneration(),
      isGenerating: () => useAppStore.getState().isGenerating,
      interrupted: async (heard) => {
        const s = useAppStore.getState();
        if (s.activeChatId) await s.markReplyInterrupted(s.activeChatId, heard);
      },
      onState: (state, error) => {
        tellTalk({ state, error });
        wake.sync();
        // The wake word may be listening again already (the microphone was free a moment before).
        if (!conversation.running && wake.listening) tellTalk({ state: 'waiting' });
      },
    });
    const tellTalk = (update: PetTalkUpdate) => void emitTo(PET_LABEL, PET_TALK_STATE_EVENT, update).catch(() => {});
    const talkState = () => (conversation.running ? conversation.current : wake.listening ? 'waiting' : 'off');
    const startTalk = (request?: string) => {
      if (conversation.running) return;
      if (microphoneOpen()) tellTalk({ state: 'error', error: translate('pet.micBusy') });
      else void conversation.start(request);
    };

    // Called by its name (switched on in the menu or the tab) it begins the conversation itself.
    let wakeAsked = false;
    const wake = new PetWakeListener({
      config: () => useAppStore.getState().activeVoiceConfig,
      wanted: () => open && wakeAsked,
      busy: () => conversation.running || microphoneOpen() || useAppStore.getState().isGenerating,
      sounding: () => streamingTts.isBusy() || audioPlayer.isPlaying(),
      words: () => {
        const s = useAppStore.getState();
        const card = s.activeCharacter?.card.data;
        const names = card ? [localizeCard(card, languageCode(s.replyLanguage)).name, card.name] : [APP_DEFAULT_COMPANION_NAME];
        return wakeWordsFor(names, loadPetPrefs().wakePhrase);
      },
      onCalled: (request) => {
        startTalk(request);
        if (!request) void emitTo(PET_LABEL, PET_SAY_EVENT, { text: translate('voice.wake.armed') } satisfies PetSay).catch(() => {});
      },
      onListening: () => {
        if (!conversation.running) tellTalk({ state: talkState() });
      },
      onError: (error) => tellTalk({ state: 'error', error }),
    });
    const stopMicrophone = onMicrophoneChange(() => wake.sync());
    const onDevices = () => wake.restart();
    navigator.mediaDevices?.addEventListener?.('devicechange', onDevices);
    /** The talk shortcut opened the pet: the conversation begins once it is there. */
    let talkWhenReadyUntil = 0;

    // Its fixed lines (touched, the timer is over) in the character's voice.
    const lines = new PetLineSpeaker({
      voice: () => {
        const voice = useAppStore.getState().activeVoiceConfig;
        return open && loadPetPrefs().speakRemarks && voice && voice.engine !== 'disabled' ? voice : null;
      },
      taken: () =>
        useAppStore.getState().isGenerating || voiceIsGuests() || conversation.running || microphoneOpen() || streamingTts.isBusy(),
      mayLoad: async () => {
        if (useAppStore.getState().selectedBackend !== 'local') return true;
        await useAppStore.getState().fetchServerStatus();
        return useAppStore.getState().serverStatus.state !== 'running';
      },
      lines: () => allFixedLines(translate).map(({ spoken }) => spoken),
    });
    const stopPlayback = audioPlayer.onPlaybackState((state) => {
      if (open && state === 'idle') lines.prepareSoon();
    });

    const unlisteners: Promise<() => void>[] = [
      listen<PetLine>(PET_LINE_EVENT, (event) => void lines.say(event.payload)),
      listen<boolean>(PET_VISIBILITY_EVENT, (event) => {
        open = event.payload;
        if (open) send(true);
        // Hidden or closed: the microphone goes off.
        else {
          wakeAsked = false;
          if (conversation.running) void conversation.stop();
        }
        wake.sync();
      }),
      listen<boolean>(PET_TALK_EVENT, (event) => {
        if (event.payload) startTalk();
        else void conversation.stop();
      }),
      listen<boolean>(PET_WAKE_EVENT, (event) => {
        wakeAsked = event.payload;
        wake.sync();
      }),
      // The talk shortcut: begins the conversation (opening the pet, or calling it over the
      // fullscreen window it stepped back from) and ends it again.
      listen<PetTalkKey>(PET_TALK_KEY_EVENT, async ({ payload }) => {
        if (conversation.running) return void conversation.stop();
        if (payload.fullscreen || payload.ignored) {
          // Shown there = the wish equals whether it would step back (`away` in the pet).
          await api.summonPet(payload.ignored || loadPetPrefs().hideInFullscreen).catch(() => {});
        }
        if (open) return startTalk();
        talkWhenReadyUntil = performance.now() + TALK_OPEN_MS;
        await useAppStore.getState().toggleDesktopPet(true);
      }),
      listen(PET_READY_EVENT, () => {
        open = true;
        send(true);
        // A pet window that opened again shows the conversation still going.
        if (talkState() !== 'off') tellTalk({ state: talkState() });
        if (performance.now() < talkWhenReadyUntil) startTalk();
        talkWhenReadyUntil = 0;
        wake.sync();
      }),
      listen<string>(PET_PICK_EMOTION_EVENT, (event) => {
        useAppStore.getState().setCurrentEmotion(manualEmotion(event.payload));
      }),
      // The pet's quick chat: into the active chat, as if said to her face to face (short spoken
      // reply, no actions); the reply comes back as bubble and, with a voice, out loud.
      listen<PetSay>(PET_SEND_EVENT, (event) => {
        talkToPet(event.payload.text)
          .catch((e: unknown) => {
            const text = translate('pet.sendFailed', { error: errorMessage(e) });
            void emitTo(PET_LABEL, PET_SAY_EVENT, { text } satisfies PetSay).catch(() => {});
          });
      }),
      // A line of a game with the pet (rock-paper-scissors): out loud like a remark, never asking
      // the model; not over a reply being written or the guest's voice.
      listen<string>(PET_GAME_LINE_EVENT, (event) => {
        const text = event.payload;
        const state = useAppStore.getState();
        const voice = state.activeVoiceConfig;
        if (!open || !text || state.isGenerating || voiceIsGuests() || !loadPetPrefs().speakRemarks) return;
        if (!voice || voice.engine === 'disabled') return;
        streamingTts.begin(voice);
        streamingTts.flush(text, voice);
      }),
      // Motions loaded from the pet's menu: read them again (the pet gets them with the next state).
      // What happened to the pet (thrown, landed, woken, sat, a game, a look at the screen): one
      // short line of the character.
      listen<PetRemark>(PET_REMARK_EVENT, (event) => {
        const state = useAppStore.getState();
        const char = state.activeCharacter;
        const { event: kind, minutes, quiet, screen } = event.payload;
        // The pet shows that it sees the screen until this says it is over.
        const looked = () => {
          if (kind === 'screen') void emitTo(PET_LABEL, PET_LOOKED_EVENT).catch(() => {});
        };
        if (!open || !char || (state.isGenerating && kind !== 'memory')) {
          looked();
          return;
        }
        // Spoken in the character's voice where it has one (beside a game it only shows the line);
        // the bubble then follows the voice sentence by sentence (`onSentence`).
        const say = (text: string) => {
          if (!open || !text) return;
          const voice = useAppStore.getState().activeVoiceConfig;
          if (!quiet && loadPetPrefs().speakRemarks && voice && voice.engine !== 'disabled') {
            streamingTts.begin(voice);
            streamingTts.flush(text, voice);
            return;
          }
          void emitTo(PET_LABEL, PET_SAY_EVENT, { text } satisfies PetSay).catch(() => {});
        };
        // A game line the model does not word: a fixed one (no line for other events). The knock's
        // is only shown, as without the question (the chat may be reading a reply aloud).
        const fixed = () => {
          if (kind === 'memory') {
            const text = translate(KNOCK_LINES[Math.floor(Math.random() * KNOCK_LINES.length)]!);
            if (open) void emitTo(PET_LABEL, PET_SAY_EVENT, { text } satisfies PetSay).catch(() => {});
            return;
          }
          say(gameLine(kind, minutes) ?? '');
        };
        // Beside a game a local model is not started (it would take the game's graphics memory).
        // Nor for a knock nobody asked for.
        const allowed = async () => {
          if (kind === 'memory' && state.isGenerating) return false;
          if ((!quiet && kind !== 'memory') || state.selectedBackend !== 'local') return true;
          await useAppStore.getState().fetchServerStatus();
          return useAppStore.getState().serverStatus.state === 'running';
        };
        void allowed()
          .then(async (ok) => {
            if (!ok) return null;
            await useAppStore.getState().ensureLocalAi();
            const s = useAppStore.getState();
            // The pet's own character, not a guest picked in the memory drawer.
            const memory = memoryIdFor(char.id, s.chatSessions.find((session) => session.id === s.activeChatId));
            const recall = kind === 'memory' ? await recallFor(memory, s.activePersona.name) : null;
            if (kind === 'memory' && !recall) return null;
            const remark = await api.petRemark({
              event: kind,
              detail: recall?.text ?? event.payload.detail ?? null,
              when: recall?.when,
              minutes,
              screen_call: screen,
              char_name: localizeCard(char.card.data, languageCode(s.replyLanguage)).name || char.card.data.name,
              char_description: char.card.data.description ?? '',
              user_name: s.activePersona.name,
              language: s.replyLanguage,
              ...llmTarget(s),
            });
            // Asked only once it was really worded.
            if (recall && remark) saveAsked(memory, recall.key);
            return remark;
          })
          .then((text) => {
            if (text === null) fixed();
            else say(text);
          })
          .catch((e: unknown) => {
            // A look at the screen that failed says why (above all: the model cannot see images).
            if (kind !== 'screen') return fixed();
            const text = translate('pet.screenFailed', { error: errorMessage(e) });
            if (open) void emitTo(PET_LABEL, PET_SAY_EVENT, { text } satisfies PetSay).catch(() => {});
          })
          .finally(looked);
      }),
      listen(PET_MOTIONS_EVENT, () => {
        void useAppStore.getState().refreshAvatarMotions();
      }),
      // Tray menu and global shortcut.
      listen(PET_TOGGLE_EVENT, () => {
        void useAppStore.getState().toggleDesktopPet(!open);
      }),
    ];

    const startedAt = Date.now();
    /** Alarms no notification could be shown for: they wait for the pet, not tried again. */
    const untold = new Set<string>();
    const alarmTimer = window.setInterval(() => {
      const now = Date.now();
      if (open || now - startedAt < ALARM_START_GRACE_MS) return;
      const due = takeStoredDue(now - ALARM_LATE_MS, ({ id, at }) => untold.has(`${id}@${at}`));
      if (!due) return;
      const words = alarmWords(due, now, translate, useAppStore.getState().appLanguage);
      void notify(translate('pet.alarmYours'), words).then((told) => {
        if (told) return;
        untold.add(`${due.id}@${due.at}`);
        putBack(due);
        toast.info(`${translate('pet.alarmYours')}: ${words}`);
      });
    }, 5000);

    // Open at start only when the user switched "open at start" on; after the settings, so the
    // right model is known.
    let reopened = false;
    forgetLegacyPetOpen();
    const reopen = () => {
      if (reopened || !useAppStore.getState().settingsLoaded) return;
      reopened = true;
      if (loadPetPrefs().openAtStart && !open) void useAppStore.getState().toggleDesktopPet(true);
    };
    const stopReopen = useAppStore.subscribe((s) => {
      if (s.settingsLoaded) reopen();
    });
    reopen();
    // A pet that was open before this window (re)loaded reports back.
    void Promise.all(unlisteners).then(() => {
      if (isSubscribed) void emitTo(PET_LABEL, PET_HELLO_EVENT).catch(() => {});
    });

    return () => {
      isSubscribed = false;
      window.clearInterval(alarmTimer);
      unsubscribeStore();
      stopMicrophone();
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDevices);
      open = false;
      wake.sync();
      stopReplies();
      stopReopen();
      stopSentences();
      stopPlayback();
      lines.close();
      stopFrames();
      audioPlayer.setGainAdjust(() => 1);
      if (conversation.running) void conversation.stop();
      for (const unlisten of unlisteners) void unlisten.then((stop) => stop());
    };
  }, [enabled]);
}
