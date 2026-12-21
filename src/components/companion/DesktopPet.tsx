import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { PetFigure } from '../avatar/avatarStage';
import { JUMP_CROUCH_S, KICK_HIT_S } from '../avatar/handTimeline';
import { openGuestMenu } from './pet/PetMenu';
import { PET_FOODS } from './petFood';
import type { PetEvent } from '../../types/generated/PetEvent';
import { useAppStore, useStoreFields } from '../../store/useAppStore';
import { useTranslation, type TranslationKey } from '../../i18n';
import { Ear, Mic } from 'lucide-react';
import type { PetTalkState } from '../../services/petConversation';
import { api } from '../../services/api';
import { errorMessage } from '../../utils/errors';
import { NOTIFICATION_OPEN_CHAT_EVENT } from '../../services/notifications';
import { audioPlayer } from '../../services/audioPlayer';
import {
  clearActiveSpeechTimeline,
  setActiveSpeechTimeline,
  SILENT_VISEMES,
  visemesFromDesktopLevel,
} from '../../services/lipSync';
import { petCharacter, type PetCharacter } from './pet/petCard';
import { PetBubble } from './PetBubble';
import { splitSmileys } from './petSmileys';
import {
  bubbleMs,
  bubbleText,
  eyeLine,
  headZoneEnd,
  isNightHour,
  NEUTRAL_DRIVE,
  PetBehavior,
  type BubbleSide,
  type Gaze,
  type PetDrive,
  type PetBubbleCue,
  type TouchZone,
  type TouchReaction,
} from './petBehavior';
import type { GestureRequest, LoopRole } from '../../utils/avatarGestures';
import { danceMs, type DanceClip, type Dancer, type DanceRequest } from '../../utils/dances';
import type { MotionPackItem } from '../../types/generated/MotionPackItem';
import { DEFAULT_PET_FRAMING, PET_FEET_SHARE, petFigureTop, type PetFraming } from '../../services/avatarViewState';
import {
  loadPetFraming,
  loadPetModelHeight,
  loadPetPrefs,
  PET_AUDIO_EVENT,
  PET_BEAT_EVENT,
  PET_COME_EVENT,
  PET_CURSOR_EVENT,
  PET_DESKTOP_AUDIO_EVENT,
  PET_LABEL,
  GUEST_LABEL,
  PET_TEST_HANG_EVENT,
  PET_FRAMING_EVENT,
  PET_HELLO_EVENT,
  PET_MOTIONS_EVENT,
  PET_MUSIC_EVENT,
  PET_PLATFORMS_EVENT,
  PET_PREFS_EVENT,
  PET_GUEST_READY_EVENT,
  PET_READY_EVENT,
  IS_GUEST_PET,
  PET_RESIZE_EVENT,
  PET_SAY_EVENT,
  PET_GAME_LINE_EVENT,
  PET_LINE_EVENT,
  type PetLine,
  PET_REMARK_EVENT,
  PET_SCREEN_EVENT,
  PET_GUEST_SEND_EVENT,
  PET_SEND_EVENT,
  PET_TALK_EVENT,
  PET_WAKE_EVENT,
  PET_TALK_STATE_EVENT,
  PET_SENTENCE_EVENT,
  PET_STATE_EVENT,
  isPet3dModel,
  petFigurePath,
  petWindowSize,
  listenOwn,
  loadHiddenParts,
  savePetPrefs,
  watchOnBattery,
  type PetAudioFrame,
  type PetTalkUpdate,
  type PetCursor,
  type PetFramingChange,
  type PetPrefs,
  type PetSay,
  type PetRemark,
  type PetScreen,
  type PetSentence,
  type PetState,
  type PetTestHang,
} from '../../services/desktopPet';
import { type Platform } from './petPhysics';
import {
  BEHAVIOR_TICK_MS,
  BUBBLE_AFTER_VOICE_MS,
  BUBBLE_MS,
  PROACTIVE_BUBBLE_MS,
  REMARK_GAP_MS,
  PEEK_MS,
  GUEST_ASK_MS,
  FLOOR_SIT_DROP,
  SIT_DROP,
  STATUS_POLL_MS,
  clamp,
  seatDrop,
} from './pet/petConstants';
import { PetComposeForm } from './pet/PetComposeForm';
import { PetRpsPanel } from './pet/PetRpsPanel';
import { PetRpsInvite } from './pet/PetRpsInvite';
import { PetShellsPanel } from './pet/PetShellsPanel';
import { usePetHide } from './pet/usePetHide';
import { PetStatusCard } from './pet/PetStatusCard';
import { openPetContextMenu } from './pet/PetMenu';
import { buildPetMenu, type PetMenuArgs, type PetMenuItem } from './pet/petMenuModel';
import { PetFigureCanvas } from './pet/PetFigureCanvas';
import { usePetWindowPhysics } from './pet/usePetWindowPhysics';
import { usePetDance } from './pet/usePetDance';
import { usePetPeer } from './pet/usePetPeer';
import { usePetBall } from './pet/usePetBall';
import { usePetLook } from './pet/usePetLook';
import { PetLookBadge } from './pet/PetLookBadge';
import { usePetSounds } from './pet/usePetSounds';
import { usePetLife } from './pet/usePetLife';
import { usePetFeeding } from './pet/usePetFeeding';
import { usePetSurroundings } from './pet/usePetSurroundings';
import { usePetGame } from './pet/usePetGame';
import { usePetMenuWindow } from './pet/usePetMenuWindow';
import { usePetAlarm } from './pet/usePetAlarm';
import { wearAccessories } from '../avatar/wornAccessories';
import { unlocksFor, type FigureCan, type PetUnlock } from './petUnlocks';
import { touchLine } from './pet/touchLines';
import { PetProps } from './pet/PetProps';
import { closeAfterHang } from './pet/petHangWindow';
import { PetMenuLayer } from './pet/PetMenuLayer';
import { PetFootprints, stepFootprints, type PetFootprint } from './pet/petFootprints';
import { PetFoodLayer } from './pet/PetFoodLayer';
import { applyTestHang } from './pet/petTestHang';
import { usePetFrame } from './pet/usePetFrame';
import { usePetFootDrag } from './pet/usePetFootDrag';
import { usePetPointer } from './pet/usePetPointer';
import { usePetMenuContext } from './pet/usePetMenuContext';
import { PetAttention } from './pet/petAttention';

/** Pointer flitting past faster than this (logical px/s) may start a chase. */
const CHASE_SPEED = 1800;
/** At least this long between two chases (ms). */
const CHASE_GAP_MS = 40_000;

/**
 * The desktop pet window (`index.html?pet=true`): the active avatar on a transparent window.
 * Clicks go through everywhere except on the figure and the pet's own panels; pressing and
 * moving drags the window, a click pats, right click opens the menu.
 */
/** Badge colour of the microphone conversation: listening, thinking, speaking. */
const TALK_TONE: Record<PetTalkState, string> = {
  off: '',
  error: '',
  waiting: '',
  listening: 'ring-1 ring-emerald-300',
  thinking: 'ring-1 ring-amber-300',
  speaking: 'ring-1 ring-sky-300',
};

/** Its palm on the pane: window heights from the middle and below the top of the head, and how near counts. */
const PALM_SPOT = { x: -0.1, below: 0.11, reach: 0.07 };
/** The pointer resting right before its face this long (ms) makes it shy. */
const STARED_MS = 3500;
/** The same reaction to a touch is said out loud at most this often (ms). */
const TOUCH_VOICE_GAP_MS = 8000;
/** Desktop sound levels (`pet:audio-level`, 0…1): quiet below, then this loud at once startles it. */
const LOUD_FROM_QUIET = { quiet: 0.05, loud: 0.4, withinMs: 400 };

/**
 * Where a window's top edge is, seen from the pet (gaze -1…1): over to its side, up when it is
 * above. Physical pixels, like the scan.
 */
function glanceToward(platform: Platform): { x: number; y: number } {
  const scale = window.devicePixelRatio || 1;
  const midX = (window.screenX + window.innerWidth / 2) * scale;
  const eyesY = (window.screenY + window.innerHeight * 0.25) * scale;
  const dx = (platform.left + platform.right) / 2 - midX;
  const dy = eyesY - platform.y;
  const span = window.innerHeight * scale * 2;
  const clampOne = (v: number) => Math.max(-0.85, Math.min(0.85, v));
  return { x: clampOne(dx / span), y: clampOne(dy / span) * 0.6 };
}

export const DesktopPet: React.FC = () => {
  const { t, tEmotion, tOptional, currentLanguage } = useTranslation();
  const { companionState, fetchCompanionState, applyHormoneInteraction: storeHormone, requestToolCall, toggleDesktopPet } =
    useStoreFields('companionState', 'fetchCompanionState', 'applyHormoneInteraction', 'requestToolCall', 'toggleDesktopPet');
  /** The guest is only decoration: touching it changes nothing about the companion. */
  const applyHormoneInteraction = useCallback(
    async (type: string) => {
      if (!IS_GUEST_PET) await storeHormone(type);
    },
    [storeHormone],
  );
  const [pet, setPet] = useState<PetState | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [gesture, setGesture] = useState<GestureRequest | null>(null);
  /** The dances the shown figure has, and the one the user asked for. */
  // Only the VRM viewer can pose the figure sitting on the ground; it reports so once loaded.
  const [sitModel, setSitModel] = useState<string | null>(null);
  /** It has a head bone: something can be put on it. */
  const [headed, setHeaded] = useState(false);
  const [figureDances, setFigureDances] = useState<{ model: string; list: DanceClip[] }>({ model: '', list: [] });
  const [dance, setDance] = useState<DanceRequest | null>(null);
  const dancerRef = useRef<Dancer | null>(null);
  const [dancing, setDancing] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  /** Quick chat: a small input on the pet that writes into the active chat. */
  const [composeOpen, setComposeOpen] = useState(false);
  /** Rock-paper-scissors panel (B17). */
  /** The little game open at the pet, if any. */
  const [petGame, setPetGame] = useState<'rps' | 'shells' | null>(null);
  /** It asked for a round of rock-paper-scissors and waits for the answer. */
  const [rpsAsk, setRpsAsk] = useState<'invite' | 'comeback' | null>(null);
  /** The shell game is played on the ground (the figure could sit down for it). */
  const [shellsOnFloor, setShellsOnFloor] = useState(false);
  /** Talking by microphone (state from the main window, which listens). */
  const [talk, setTalk] = useState<PetTalkState>('off');
  const talking = talk !== 'off' && talk !== 'error' && talk !== 'waiting' && !IS_GUEST_PET;
  /** The conversation state for the render loop (where it looks while listening or thinking). */
  const talkRef = useRef<PetTalkState>('off');
  useEffect(() => {
    talkRef.current = talking ? talk : 'off';
  }, [talk, talking]);
  const [draft, setDraft] = useState('');
  const [bubble, setBubble] = useState<{ text: string; ms: number; chat: PetSay['chat'] | null } | null>(null);
  /** Where the bubble leans (towards the screen's middle near an edge). */
  const [bubbleSideNow, setBubbleSideNow] = useState<BubbleSide>('center');
  const [prefs, setPrefs] = useState<PetPrefs>(loadPetPrefs);
  const [behavior] = useState(() => new PetBehavior(performance.now()));
  /** Where it looks while the behaviour leaves the gaze free (not a stare at the pointer). */
  const [attention] = useState(() => new PetAttention());
  /** The windows of the last scan (ids), to notice a new one, and their edges. */
  const knownWindows = useRef<Set<string> | null>(null);
  const lastPlatforms = useRef<Platform[]>([]);
  /** When the desktop was last quiet (a loud sound right after startles it). */
  const quietAt = useRef(Number.NEGATIVE_INFINITY);
  const { mode, faceOverride, hop, loop, turn, seat, seatPose, hang, recover, eat, hands, fx, build, seatRef, sittingRef, applyFrame } =
    usePetFrame();
  /** Face of the sentence the voice is reading right now. */
  const [sentenceFace, setSentenceFace] = useState<string | null>(null);
  const sentenceTimer = useRef<number | null>(null);
  /** Face a game with the pet asks for (over the voice's, for the moment of a round). */
  const [gameFace, setGameFace] = useState<string | null>(null);
  const gameFaceTimer = useRef<number | null>(null);
  /** Where the head ends (share of the window) and the window's height, for the props. */
  const [headLine, setHeadLine] = useState(0.34);
  const [winHeight, setWinHeight] = useState(() => window.innerHeight);
  /** Footprints on the floor (global x, physical px) while it walks. */
  const [prints, setPrints] = useState<PetFootprint[]>([]);
  /** The window's width before it widened for hanging (logical px); null when it has its own width. */
  const widenedFrom = useRef<number | null>(null);
  // Its 3D model unless the user chose another kind; a character without any shows the note.
  const modelPath = pet ? petFigurePath(pet, prefs) : '';
  /** The shown model, whose size a resize remembers. */
  const modelRef = useRef(modelPath);
  /** Live framing overrides broadcast by the avatar manager while the model stays shown. */
  const [framingOverride, setFramingOverride] = useState<{ modelPath: string; framing: PetFraming } | null>(null);
  const framing = useMemo(
    () =>
      framingOverride?.modelPath === modelPath
        ? framingOverride.framing
        : modelPath
          ? loadPetFraming(modelPath)
          : DEFAULT_PET_FRAMING,
    [framingOverride, modelPath],
  );
  /** The shown model's framing synced for imperative callbacks (`onStage`). */
  const framingRef = useRef<PetFraming>(framing);
  const figureRef = useRef<HTMLDivElement>(null);
  /** Where the pointer would have the figure look; the behaviour may look elsewhere. */
  const pointerGaze = useRef<Gaze>({ x: 0, y: 0 });
  const gazeOverride = useRef<Gaze | null>(null);
  const speakingRef = useRef(false);
  const mouthOpen = useRef(false);
  const desktopLipActive = useRef(false);
  const prefsRef = useRef(prefs);
  /** Fullscreen window or lock screen in front: the pet steps back (not drawn, no clicks, no moves). */
  const [screen, setScreen] = useState<PetScreen>({ fullscreen: false, locked: false, focus: 0, ignored: false, summoned: false });
  // The shortcut turns stepping back around there (called into the game, or sent away from it).
  const stepsBack = screen.ignored || (screen.fullscreen && prefs.hideInFullscreen);
  // The shortcut's wish only counts while a game or ignored program is in front (it outlasts a
  // short look away, so the pet is back with it at once).
  const inFront = screen.fullscreen || screen.ignored;
  const away = screen.locked || (inFront && stepsBack !== screen.summoned);
  const awayRef = useRef(away);
  /** The pointer was on the figure's pixels at the last look (not on an empty part of the window). */
  const onFigureRef = useRef(false);
  /** Last word from the backend whether clicks may go through (false: Wayland session). */
  const throughRef = useRef(true);
  const stageRef = useRef<PetFigure | null>(null);
  const ignoreRef = useRef<boolean | null>(null);
  /** Pressed on the pet: click-through stays off until released. */
  const holdRef = useRef(false);
  /** Peeking in from a screen side (-1 left, 1 right, 0 not). */
  const peekRef = useRef<-1 | 0 | 1>(0);
  const [peeking, setPeeking] = useState(false);
  const lastRemarkAt = useRef(Number.NEGATIVE_INFINITY);
  const bubbleTimer = useRef<number | null>(null);
  /** A letter (a message from the character) is carried until then. */
  const letterTimer = useRef<number | null>(null);
  /** The pointer's last global position and time, and when it last started a chase. */
  const chaseRef = useRef<{ x: number; y: number; t: number; lastChase: number }>({ x: 0, y: 0, t: 0, lastChase: Number.NEGATIVE_INFINITY });
  const localGestureId = useRef(0);

  const {
    syncWindow,
    beginDrag,
    settleDrag,
    trackWindowMoved,
    recordCursorMove,
    setPlatforms,
    setWalkDirection,
    place,
    setPeer,
    setSpot,
    setFeeling,
    wayDown,
    readBubbleSide,
    currentHeight,
    holdWindow,
    floorBelow,
    isDragging,
    nearestWall,
    startJump,
    scout,
    walkTo,
    leapTo,
    comeHere,
    kickSupport,
    windowAt,
    resizeTo,
  } = usePetWindowPhysics({
    behavior,
    prefsRef,
    awayRef,
    stageRef,
    figureRef,
    seatRef,
    modelRef,
    peekRef,
  });

  // Hanging and getting up are over: the window goes back to its own width (the physics re-reads it).
  useEffect(() => {
    const width = widenedFrom.current;
    if (width === null || hang || recover || mode === 'dragged' || mode === 'falling') return;
    widenedFrom.current = null;
    void closeAfterHang(width)
      .catch(() => {})
      .finally(() => void syncWindow().catch(() => {}));
  }, [hang, recover, mode, syncWindow]);

  /**
   * Where the head ends in the window now: where a VRM figure's head is drawn as posed (a sitting
   * motion of other figures is drawn lower still); otherwise the standing head, lowered by the seat.
   */
  const headEnd = useCallback(() => {
    const posed = stageRef.current?.headNow?.();
    if (posed) return posed.y + (sittingRef.current ? SIT_DROP : 0);
    return headZoneEnd(stageRef.current?.headLine() ?? null, sittingRef.current ? SIT_DROP : seatDrop(seatRef.current));
  }, [sittingRef, seatRef]);
  /**
   * Where the mouth is sideways (share of the width): turned to its side when it sits, the mouth
   * is in front of the face, not over the head's middle.
   */
  const headSide = useCallback(() => {
    const stage = stageRef.current;
    return stage?.mouthNow?.()?.x ?? stage?.headNow?.()?.x ?? 0.5;
  }, []);

  const setIgnore = useCallback((ignore: boolean) => {
    if (ignore && holdRef.current) return;
    if (ignoreRef.current === ignore) return;
    ignoreRef.current = ignore;
    // Visible to tests: whether clicks go through to the desktop right now.
    document.documentElement.dataset.petClickThrough = String(ignore);
    void getCurrentWindow().setIgnoreCursorEvents(ignore).catch(() => {});
  }, []);

  /** The last bubble's text as written. */
  const bubbleRef = useRef('');
  /** A long bubble (a message, the timer) stays until then, also when its voice ends before. */
  const bubbleKeep = useRef(0);
  const say = useCallback((text: string, ms = BUBBLE_MS, chat: PetSay['chat'] | null = null) => {
    bubbleRef.current = text;
    bubbleKeep.current = ms >= PROACTIVE_BUBBLE_MS ? performance.now() + ms : 0;
    setBubble({ text, ms, chat });
    if (bubbleTimer.current !== null) window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  /** Something it says by itself in passing (greeting, thought, wish): never over a line that must be read. */
  const sayInPassing = useCallback(
    (text: string, ms?: number) => {
      if (performance.now() >= bubbleKeep.current) say(text, ms);
    },
    [say],
  );

  const showGameFace = useCallback((face: string | null, ms = 3000) => {
    if (gameFaceTimer.current !== null) window.clearTimeout(gameFaceTimer.current);
    gameFaceTimer.current = null;
    setGameFace(face);
    if (face) gameFaceTimer.current = window.setTimeout(() => setGameFace(null), ms);
  }, []);

  const speakGameLine = useCallback((text: string) => {
    if (!IS_GUEST_PET) void emitTo('main', PET_GAME_LINE_EVENT, text).catch(() => {});
  }, []);

  /** A fixed line whose bubble is already up, out loud; a touch not in focus or over a game. */
  const speakLine = useCallback(
    (text: string, kind: PetLine['kind']) => {
      // What the user set themselves is said in focus and during a game too.
      if (IS_GUEST_PET || (behavior.quiet && kind !== 'timer') || !prefsRef.current.speakRemarks) return;
      void emitTo('main', PET_LINE_EVENT, { text, kind } satisfies PetLine).catch(() => {});
    },
    [behavior],
  );
  const speakTimer = useCallback((text: string) => speakLine(text, 'timer'), [speakLine]);

  const playLocalGesture = useCallback((role: GestureRequest['role']) => {
    // Negative ids never meet the main window's counter.
    localGestureId.current -= 1;
    setGesture({ role, id: localGestureId.current });
  }, []);

  const { overlay, spread, overlayRef, spreadRef, isClosing, closeMenu, resizePet, openRadial, openCard, backToRing } =
    usePetMenuWindow({ behavior, holdWindow, resizeTo, syncWindow, awayRef, away });
  /** The left button's last state, to see a new click outside the menu. */
  const lastButton = useRef<boolean | null>(null);

  /** Remembers the window's own width when it widens for hanging (restored after the hang). */
  const rememberWidth = useCallback((width: number) => {
    if (widenedFrom.current === null) widenedFrom.current = width;
  }, []);
  const { startFootDrag, followPointer } = usePetFootDrag({
    behavior,
    stageRef,
    framingRef,
    floorBelow,
    isDragging,
    onWidened: rememberWidth,
  });

  useEffect(() => {
    prefsRef.current = prefs;
    behavior.setIdleActions(prefs.idleActions);
    behavior.setPose(prefs.pose);
    stageRef.current?.setFrameRate(prefs.frameRate);
    behavior.setPhysics(prefs.physics);
    behavior.setKicks(prefs.physics && prefs.nudgeWindows);
    behavior.setRagdoll(prefs.ragdoll);
    if (prefs.physics) void syncWindow().catch(() => {});
    // The guest only reads the switches; saving or announcing them is the pet's job.
    if (IS_GUEST_PET) return;
    savePetPrefs(prefs);
    void api.setPetIgnoredApps(prefs.ignoredApps).catch(() => {});
    // The Desktop-Pet tab shows the same switches.
    void emitTo('main', PET_PREFS_EVENT, prefs).catch(() => {});
    void emitTo(GUEST_LABEL, PET_PREFS_EVENT, prefs).catch(() => {});
  }, [behavior, prefs, syncWindow]);

  // The cue texts follow the language without restarting the behaviour timer.
  /** Asks the main window for a model line about an event (switch on, not while talking, with a pause between). */
  const askRemark = useCallback((event: PetEvent, now: number) => {
    if (IS_GUEST_PET || !prefsRef.current.eventRemarks || !prefsRef.current.chatBubbles || speakingRef.current || behavior.focused) return;
    if (now - lastRemarkAt.current < REMARK_GAP_MS) return;
    lastRemarkAt.current = now;
    void emitTo('main', PET_REMARK_EVENT, { event } satisfies PetRemark).catch(() => {});
  }, [behavior]);
  // `t` is a new function on every render; effects and callbacks that only need the current texts read it here.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  });
  // Who it is (fixed per character) and how lively the user wants it: its own plans and pace.
  const characterKey = pet ? pet.characterId || pet.characterName : '';
  // Every state message brings a new object; only another character is a change.
  const character = JSON.stringify(pet?.character ?? petCharacter(characterKey, null));
  const { nature, tastes } = useMemo(() => JSON.parse(character) as PetCharacter, [character]);
  useEffect(() => {
    behavior.setNature(nature, prefs.liveliness);
  }, [behavior, nature, prefs.liveliness]);
  const figureCan: FigureCan = { vrm: !!modelPath && sitModel === modelPath, head: headed };
  /** Bond, needs, greetings, the break reminder, the night and the weather (see `usePetLife`). */
  const life = usePetLife({
    behavior,
    prefs,
    characterKey,
    nature,
    tastes,
    place,
    setSpot,
    setFeeling,
    away,
    say: sayInPassing,
    tRef,
    speakingRef,
    figure: !modelPath || figureDances.model !== modelPath ? null : figureCan,
    stillSays: (text) => bubbleRef.current === text,
    canTell: () => performance.now() >= bubbleKeep.current && !petGame && !composeOpen && !rpsAsk && !overlayRef.current,
    // Only with nothing else open in front of it (the menu, a game, the status, typing).
    invite: (kind) => {
      if (IS_GUEST_PET || !pet || petGame || composeOpen || statusOpen || rpsAsk || overlayRef.current) return false;
      setRpsAsk(kind);
      return true;
    },
  });
  const lifeRef = useRef(life);
  useEffect(() => {
    lifeRef.current = life;
  });
  const { soundFrame, playSound } = usePetSounds(behavior, prefsRef);
  /** Its bubble could not be seen now (menu open, hiding, a reply being written): an alarm waits for that. */
  const alarmHeldRef = useRef(false);
  const { pomodoro, alarms, rung, runPomodoro, stopPomodoro, setAlarm, removeAlarm } = usePetAlarm({
    behavior,
    say,
    speak: speakTimer,
    playSound,
    awayRef,
    heldRef: alarmHeldRef,
    lifeRef,
    tRef,
    language: currentLanguage,
  });
  // Focus mode: in a pomodoro's work phase it sits down with a book and keeps quiet.
  const focus = !IS_GUEST_PET && prefs.focusMode && pomodoro?.phase === 'work';
  useEffect(() => {
    behavior.setFocus(focus, performance.now());
  }, [behavior, focus]);
  const ballWords = useCallback(
    () => (Math.random() < 0.5 ? tRef.current((['pet.ballBack1', 'pet.ballBack2', 'pet.ballBack3'] as const)[Math.floor(Math.random() * 3)]!) : null),
    [tRef],
  );
  const { ballOut, toggleBall, ballTick, onBallCue } = usePetBall({ behavior, place, wayDown, say, fetched: ballWords });
  usePetDance({ behavior, prefsRef, awayRef, dancerRef });
  const onPeerCue = usePetPeer({ behavior, nature, prefsRef, awayRef, place, setPeer });
  usePetSurroundings({ behavior, prefs, screen, stageRef, awayRef, speakingRef, prefsRef });
  usePetGame({ behavior, screen, away, prefsRef, speakingRef, say });
  // The guest asks the main window for its figure until it has one (an answer sent while it was
  // still loading is lost; asking again is cheap, the main window sends the figure each time).
  const hasFigure = pet !== null;
  useEffect(() => {
    if (!IS_GUEST_PET || hasFigure) return undefined;
    const ask = window.setInterval(() => void emitTo('main', PET_GUEST_READY_EVENT).catch(() => {}), GUEST_ASK_MS);
    return () => window.clearInterval(ask);
  }, [hasFigure]);
  /** Peeking: walks to the nearer screen side and slides half out of view until clicked, dragged or `PEEK_MS`. */
  const endPeek = useCallback(() => {
    if (peekRef.current === 0) return;
    peekRef.current = 0;
    setPeeking(false);
    behavior.setPeeking(false);
  }, [behavior]);
  const startPeek = useCallback(() => {
    const wall = nearestWall();
    if (!wall || !prefsRef.current.physics) return;
    behavior.setPeeking(true);
    if (!behavior.come(performance.now(), wall)) {
      behavior.setPeeking(false);
      return;
    }
    peekRef.current = wall;
    setPeeking(true);
  }, [behavior, nearestWall]);
  useEffect(() => {
    if (!peeking) return undefined;
    const timer = window.setTimeout(endPeek, PEEK_MS);
    return () => window.clearTimeout(timer);
  }, [peeking, endPeek]);
  const { isFeeding, feedView, meal, startFeeding, stopFeeding, eatFood, hasFood, feedPointer } = usePetFeeding({
    behavior,
    say,
    lifeRef,
    tRef,
    headEnd,
    headSide,
    applyHormoneInteraction,
    hang,
  });
  const cueTexts = useRef<Record<PetBubbleCue, string[]>>({
    doze: [],
    wake: [],
    scrape: [],
    upsideDown: [],
    hungry: [],
    bored: [],
    breath: [],
    nose: [],
    palm: [],
    palmMet: [],
    stretch: [],
    dizzy: [],
    splat: [],
    elegant: [],
    dangle: [],
    caught: [],
    climbed: [],
    knock: [],
    kick: [],
    tea: [],
    teaOver: [],
  });
  useEffect(() => {
    cueTexts.current = {
      doze: [t('pet.doze')],
      wake: [t('pet.wake')],
      scrape: [t('pet.scrape1'), t('pet.scrape2'), t('pet.scrape3'), t('pet.scrape4'), t('pet.scrape5')],
      upsideDown: [t('pet.upsideDown1'), t('pet.upsideDown2'), t('pet.upsideDown3')],
      hungry: [t('pet.hungry1'), t('pet.hungry2'), t('pet.hungry3')],
      bored: [t('pet.bored1'), t('pet.bored2'), t('pet.bored3')],
      breath: [t('pet.breath1'), t('pet.breath2')],
      nose: [t('pet.nose1'), t('pet.nose2')],
      palm: [t('pet.palm1'), t('pet.palm2')],
      palmMet: [t('pet.palmMet1'), t('pet.palmMet2')],
      stretch: [t('pet.stretch1'), t('pet.stretch2')],
      dizzy: [t('pet.dizzy1'), t('pet.dizzy2'), t('pet.dizzy3')],
      splat: [t('pet.splat1'), t('pet.splat2')],
      elegant: [t('pet.elegant1'), t('pet.elegant2')],
      dangle: [t('pet.dangle1'), t('pet.dangle2'), t('pet.dangle3')],
      caught: [t('pet.caught1'), t('pet.caught2')],
      climbed: [t('pet.climbed1'), t('pet.climbed2')],
      knock: [t('pet.knock1'), t('pet.knock2'), t('pet.knock3'), t('pet.knock4')],
      kick: [t('pet.kick1'), t('pet.kick2')],
      tea: [t('pet.tea1'), t('pet.tea2')],
      teaOver: [t('pet.teaOver1'), t('pet.teaOver2')],
    };
  });

  /** Window in front at the last screen report (0: none), to notice a switch. */
  const focusRef = useRef(0);

  // Power-saving on battery: no random actions, and at rest only ~12 FPS.
  const [onBattery, setOnBattery] = useState(false);
  const savingRef = useRef(false);
  useEffect(() => watchOnBattery(setOnBattery), []);
  useEffect(() => {
    savingRef.current = prefs.batterySaver && onBattery;
    behavior.setSaving(savingRef.current);
  }, [behavior, prefs.batterySaver, onBattery]);
  useEffect(() => {
    if (!prefs.desktopLipSync && desktopLipActive.current) {
      desktopLipActive.current = false;
      if (!speakingRef.current && !mouthOpen.current) {
        audioPlayer.feedRemoteFrame(0, null);
      }
    }
  }, [prefs.desktopLipSync]);

  // Hormones steer the idle behaviour only while the companion simulates them.
  const driveRef = useRef<PetDrive>(NEUTRAL_DRIVE);
  const driveHormones = companionState?.settings.enable_neurohormones ? companionState.hormones : null;
  useEffect(() => {
    driveRef.current = driveHormones
      ? { ...NEUTRAL_DRIVE, fatigue: driveHormones.fatigue, dopamine: driveHormones.dopamine, cortisol: driveHormones.cortisol }
      : NEUTRAL_DRIVE;
  }, [driveHormones]);

  // Behaviour: time-driven state machine (petBehavior.ts) turned into gaze, face, mouth and hops.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = performance.now();
      settleDrag(now);
      if (awayRef.current) return;
      behavior.setDrive({ ...driveRef.current, night: isNightHour(new Date().getHours()) });
      const { frame, cues } = behavior.tick(now);
      applyFrame(frame);
      soundFrame(frame, now);
      lifeRef.current.settled(frame.mode);
      // The choice lasts as long as the dancing.
      setDancing(behavior.wantsDance);
      if (behavior.danceOver(now)) setDance(null);
      ballTick(now);
      const headNow = headEnd();
      setHeaded(!!stageRef.current?.headNow?.());
      setHeadLine((was) => (Math.abs(was - headNow) < 0.004 ? was : headNow));
      setWinHeight((was) => (was === window.innerHeight ? was : window.innerHeight));
      // Footprints behind it while it walks on the floor (they stay where they were left).
      const walkingNow = frame.walk !== 0 && frame.mode === 'walking' && prefsRef.current.traces;
      const placedNow = windowAt();
      setPrints((was) => stepFootprints(was, placedNow, now, walkingNow, window.innerWidth));
      setWalkDirection(frame.walk * frame.pace);
      gazeOverride.current = frame.gaze;
      const stage = stageRef.current;
      stage?.setTurn(frame.turn);
      stage?.setSaver(savingRef.current && (frame.mode === 'idle' || frame.mode === 'dozing'));
      stage?.setActivity?.(
        speakingRef.current ||
          frame.loop === 'dance' ||
          (frame.mode !== 'idle' && frame.mode !== 'sitting' && frame.mode !== 'dozing'),
      );
      // Stared at: the pointer has rested right before its face a while.
      if (attention.restingNear(now, pointerGaze.current, STARED_MS)) behavior.stared(now);
      if (stage) {
        // In a conversation by microphone it looks at the user while listening and up to one
        // side while it thinks about the answer (the eyes drift a little, as when recalling).
        const conversation = talkRef.current;
        const gaze =
          frame.gaze ??
          (conversation === 'thinking'
            ? { x: 0.3 + 0.06 * Math.sin(now / 900), y: 0.32 + 0.04 * Math.sin(now / 1300) }
            : attention.gaze(now, {
                pointer: pointerGaze.current,
                talking: frame.mode === 'talking' || conversation === 'listening' || conversation === 'speaking',
              }));
        stage.mouse.x = gaze.x;
        stage.mouse.y = gaze.y;
        stage.lids.closed = frame.lids;
      }
      // A yawn opens the mouth through the same path as a voice, but never over a real one.
      if (!speakingRef.current && (frame.mouth > 0.02 || mouthOpen.current)) {
        mouthOpen.current = frame.mouth > 0.02;
        audioPlayer.feedRemoteFrame(frame.mouth, mouthOpen.current ? { ...SILENT_VISEMES, aa: frame.mouth } : null);
      }
      for (const cue of cues) {
        lifeRef.current.minded(cue);
        if (cue.kind === 'gesture') playLocalGesture(cue.role);
        // A VRM crouches first and leaves the ground at the end of it (`handTimeline.ts`).
        else if (cue.kind === 'jump') {
          if (behavior.canHang) window.setTimeout(() => startJump(performance.now()), JUMP_CROUCH_S * 1000);
          else startJump(now);
        }
        else if (cue.kind === 'event') askRemark(cue.event, now);
        // Its plans: what is possible on the desktop, walking there, jumping on or off a window.
        else if (cue.kind === 'plan') scout(cue.plan, now);
        else if (cue.kind === 'walkTo') walkTo(cue.x, now);
        else if (cue.kind === 'leap') {
          const { target } = cue;
          if (behavior.canHang) window.setTimeout(() => leapTo(target, performance.now()), JUMP_CROUCH_S * 1000);
          else leapTo(target, now);
        }
        else if (cue.kind === 'sync' || cue.kind === 'socialOver') onPeerCue(cue);
        else if (cue.kind === 'take' || cue.kind === 'give') onBallCue(cue);
        else if (cue.kind === 'visit') void comeHere('walk');
        // The window moves when the stamping foot comes down.
        else if (cue.kind === 'kick') {
          const direction = cue.direction;
          window.setTimeout(() => void kickSupport(direction), behavior.canHang ? KICK_HIT_S * 1000 : 0);
        }
        else if (cue.kind === 'play') lifeRef.current.care('play');
        else if (cue.kind === 'bubble') {
          const lines = cueTexts.current[cue.text];
          const line = lines[Math.floor(Math.random() * lines.length)];
          // The guest only decorates: it keeps quiet; in focus it reads quietly.
          if (line && !IS_GUEST_PET && !behavior.focused) say(line);
        }
      }
    }, BEHAVIOR_TICK_MS);
    return () => window.clearInterval(timer);
  }, [behavior, attention, say, playLocalGesture, startJump, scout, walkTo, leapTo, settleDrag, setWalkDirection, onPeerCue, askRemark, comeHere, kickSupport, headEnd, windowAt, applyFrame, soundFrame, ballTick, onBallCue]);

  // State, voice and pointer from the main window and the backend.
  useEffect(() => {
    let isSubscribed = true;
    void useAppStore.getState().refreshLanguages().catch(() => {});
    const unlisteners = [
      listenOwn<PetState>(PET_STATE_EVENT, ({ payload }) => {
        if (!isSubscribed) return;
        // The pictures come only when they changed.
        setPet((current) => (payload.pictures === undefined ? { ...payload, pictures: current?.pictures ?? null } : payload));
        if (payload.gesture) setGesture(payload.gesture);
        const store = useAppStore.getState();
        if (payload.appLanguage && payload.appLanguage !== store.appLanguage) store.setAppLanguage(payload.appLanguage);
        if (payload.theme && payload.theme !== store.theme) store.setTheme(payload.theme);
        if (payload.colorMode !== store.colorMode) store.setColorMode(payload.colorMode);
        if (payload.uiStyle && payload.uiStyle !== store.uiStyle) store.setUiStyle(payload.uiStyle);
      }),
      listenOwn<PetAudioFrame>(PET_AUDIO_EVENT, ({ payload }) => {
        const speaking = payload.visemes !== null;
        if (speaking) desktopLipActive.current = false;
        audioPlayer.feedRemoteFrame(payload.amplitude, payload.visemes);
        if (speaking !== speakingRef.current) {
          speakingRef.current = speaking;
          mouthOpen.current = false;
          behavior.setSpeaking(speaking);
          setIsSpeaking(speaking);
          // The bubble of the reply stays a moment after the voice ends.
          if (!speaking) {
            clearActiveSpeechTimeline();
            if (bubbleTimer.current !== null) {
              window.clearTimeout(bubbleTimer.current);
              const rest = Math.max(BUBBLE_AFTER_VOICE_MS, bubbleKeep.current - performance.now());
              bubbleTimer.current = window.setTimeout(() => setBubble(null), rest);
            }
          }
        }
      }),
      listenOwn<PetSentence>(PET_SENTENCE_EVENT, ({ payload }) => {
        // Shown a little longer than spoken, so a short sentence can be read.
        const ms = Math.max(1500, payload.ms + 600);
        setActiveSpeechTimeline(payload.text, Math.max(400, payload.ms));
        behavior.say(performance.now(), ms);
        // A fixed line's own bubble is already up, as written (with its actions); it only stays longer.
        const own = bubbleText(bubbleRef.current) === payload.text;
        if (own ? bubbleKeep.current < performance.now() + ms : prefsRef.current.chatBubbles) say(own ? bubbleRef.current : payload.text, ms);
        setSentenceFace(payload.expression);
        if (sentenceTimer.current !== null) window.clearTimeout(sentenceTimer.current);
        sentenceTimer.current = window.setTimeout(() => setSentenceFace(null), ms);
      }),
      // Talking by microphone: where it is (the badge), and why it cannot.
      listenOwn<PetTalkUpdate>(PET_TALK_STATE_EVENT, ({ payload }) => {
        setTalk(payload.state);
        if (payload.state === 'error') {
          const text = t('pet.talkFailed', { error: payload.error ?? '' });
          say(text, bubbleMs(text));
        }
      }),
      listenOwn<PetSay>(PET_SAY_EVENT, ({ payload }) => {
        if (!prefsRef.current.chatBubbles || !payload.text) return;
        const now = performance.now();
        const chat = payload.chat ?? null;
        if (chat) {
          // A message of their own stays longer, so the click on it can still be made.
          const ms = Math.max(bubbleMs(payload.text), PROACTIVE_BUBBLE_MS);
          setActiveSpeechTimeline(payload.text, Math.min(ms, 4500), now);
          behavior.announce(now);
          say(payload.text, ms, chat);
          // It brings the message over like a letter, held out until it is read or the bubble goes.
          behavior.setCarry(true);
          if (letterTimer.current !== null) window.clearTimeout(letterTimer.current);
          letterTimer.current = window.setTimeout(() => {
            letterTimer.current = null;
            behavior.setCarry(false);
          }, ms);
          void comeHere('walk');
          return;
        }
        const ms = bubbleMs(payload.text);
        setActiveSpeechTimeline(payload.text, ms, now);
        behavior.say(now, ms);
        say(payload.text, ms);
      }),
      listenOwn<Platform[]>(PET_PLATFORMS_EVENT, ({ payload }) => {
        setPlatforms(payload);
        // A window that was not there before: it glances over (only once the list is known).
        const before = knownWindows.current;
        knownWindows.current = new Set(payload.map((p) => p.id));
        lastPlatforms.current = payload;
        if (before === null || !prefsRef.current.reactToDesktop || speakingRef.current) return;
        const fresh = payload.find((p) => !before.has(p.id));
        if (fresh) behavior.windowSwitched(performance.now(), glanceToward(fresh));
      }),
      listenOwn(PET_HELLO_EVENT, () => {
        void emitTo('main', IS_GUEST_PET ? PET_GUEST_READY_EVENT : PET_READY_EVENT).catch(() => {});
        if (!IS_GUEST_PET) void emitTo('main', PET_WAKE_EVENT, prefsRef.current.wakeWord && !awayRef.current).catch(() => {});
      }),
      listenOwn<PetScreen>(PET_SCREEN_EVENT, ({ payload }) => {
        setScreen(payload);
        // Another window in front (not the pet, not the shell): glance after it.
        const switched = payload.focus !== 0 && focusRef.current !== 0 && payload.focus !== focusRef.current;
        focusRef.current = payload.focus;
        if (switched && prefsRef.current.reactToDesktop && !speakingRef.current) {
          // Windows report their handle as hex (`desktop_windows.rs`); elsewhere it is not found.
          const front = lastPlatforms.current.find((p) => p.id === payload.focus.toString(16));
          behavior.windowSwitched(performance.now(), front ? glanceToward(front) : null);
        }
      }),
      listenOwn<boolean>(PET_MUSIC_EVENT, ({ payload }) => {
        behavior.setMusic(payload && prefsRef.current.reactToDesktop);
      }),
      listenOwn(PET_BEAT_EVENT, () => {
        if (!speakingRef.current) behavior.beat(performance.now());
      }),
      listenOwn<number>(PET_DESKTOP_AUDIO_EVENT, ({ payload }) => {
        if (typeof payload !== 'number' || !Number.isFinite(payload)) return;
        // A sudden loud sound out of quiet (not its own voice): it jumps. The level is an envelope
        // that rises over a few reports, so "sudden" is loud within a moment after the last quiet.
        const heardAt = performance.now();
        if (payload < LOUD_FROM_QUIET.quiet) quietAt.current = heardAt;
        else if (
          payload > LOUD_FROM_QUIET.loud &&
          heardAt - quietAt.current < LOUD_FROM_QUIET.withinMs &&
          prefsRef.current.reactToDesktop &&
          !speakingRef.current
        ) {
          quietAt.current = Number.NEGATIVE_INFINITY;
          behavior.startle(heardAt);
        }
        if (IS_GUEST_PET || !prefsRef.current.desktopLipSync || speakingRef.current || mouthOpen.current) return;
        if (payload < 0.02) {
          if (desktopLipActive.current) {
            desktopLipActive.current = false;
            audioPlayer.feedRemoteFrame(0, null);
          }
          return;
        }
        desktopLipActive.current = true;
        audioPlayer.feedRemoteFrame(payload, visemesFromDesktopLevel(payload));
      }),
      listenOwn<PetPrefs>(PET_PREFS_EVENT, ({ payload }) => {
        // Whatever the sender leaves out stays as it is.
        setPrefs((current) => {
          const next = { ...current, ...payload };
          return JSON.stringify(current) === JSON.stringify(next) ? current : next;
        });
      }),
      // Adjusted in the avatar manager: the shown model takes it at once.
      listenOwn<PetFramingChange>(PET_FRAMING_EVENT, ({ payload }) => {
        if (payload.modelPath !== modelRef.current) return;
        setFramingOverride({ modelPath: payload.modelPath, framing: payload.framing });
        framingRef.current = payload.framing;
        stageRef.current?.setFraming(payload.framing);
      }),
      listenOwn<number>(PET_RESIZE_EVENT, ({ payload }) => {
        if (typeof payload === 'number') void resizePet(payload);
      }),
      listenOwn(PET_COME_EVENT, () => {
        void comeHere();
      }),
      // Pose checks (`e2e/local-pet-pose.mjs`): lift by a grip or let go, without a real drag.
      // Only in the test window that shows the pet interface; the real pet windows never hear it.
      listen<PetTestHang>(PET_TEST_HANG_EVENT, ({ payload }) => {
        if (getCurrentWindow().label === PET_LABEL || getCurrentWindow().label === GUEST_LABEL) return;
        applyTestHang(payload, behavior, () => stageRef.current, framingRef.current);
      }),
      listenOwn<PetCursor>(PET_CURSOR_EVENT, ({ payload: { x, y, inside, button, through, gx, gy, t: polledAt } }) => {
        throughRef.current = through !== false;
        recordCursorMove(gx, gy, button, polledAt);
        // Held by a foot, the window follows the pointer until the button is let go.
        if (followPointer(gx, gy, button)) lifeRef.current.pointerMoved();
        // The pointer flits past nearby: now and then it chases it (a game; more often when bored).
        const chase = chaseRef.current;
        const dt = (polledAt - chase.t) / 1000;
        const placedNow = windowAt();
        const flitting = dt > 0 && dt < 0.2 && placedNow ? Math.hypot(gx - chase.x, gy - chase.y) / dt / placedNow.scale : 0;
        // Flitting right past its face: it flinches back (personal space; also without the chase).
        if (flitting > CHASE_SPEED && inside && button !== true && y < (headEnd() + 0.08) * window.innerHeight && !overlayRef.current) {
          behavior.dodge(performance.now());
        }
        if (dt > 0 && dt < 0.2 && placedNow && prefsRef.current.chasePointer && prefsRef.current.physics && !hasFood()) {
          const speed = flitting;
          const { innerWidth: w, innerHeight: h } = window;
          const near =
            Math.abs(gx - (placedNow.x + (w * placedNow.scale) / 2)) < w * 3 * placedNow.scale &&
            gy > placedNow.y - h * 0.5 * placedNow.scale &&
            gy < placedNow.y + h * 1.2 * placedNow.scale;
          const at = performance.now();
          if (speed > CHASE_SPEED && near && !inside && at - chase.lastChase > CHASE_GAP_MS && !overlayRef.current) {
            chase.lastChase = at;
            if (Math.random() < 0.35 + lifeRef.current.boredom * 0.4) void comeHere('chase');
          }
        }
        chase.x = gx;
        chase.y = gy;
        chase.t = polledAt;
        // A new click anywhere but on the menu closes it (clicks outside never reach this window).
        const clicked = button === true && lastButton.current !== true;
        lastButton.current = button;
        if (clicked && overlayRef.current && !(inside && document.elementFromPoint(x, y)?.closest('[data-pet-solid]'))) {
          void closeMenu();
        }
        const stage = stageRef.current;
        const { innerWidth: w, innerHeight: h } = window;
        behavior.pointer(performance.now());
        // Feeding: the food follows the pointer; at the mouth for a moment, it is eaten.
        feedPointer(x, y, inside, awayRef.current);
        // Its palm on the pane: the pointer there is the user's hand.
        if (inside && behavior.palmWaits(performance.now())) {
          const palm = { x: w / 2 + PALM_SPOT.x * h, y: (petFigureTop(framingRef.current) + PALM_SPOT.below) * h };
          if (Math.hypot(x - palm.x, y - palm.y) < PALM_SPOT.reach * h) {
            behavior.palmMet(performance.now());
            lifeRef.current.care('holdHand');
          }
        }
        // The figure looks after the pointer, also elsewhere on the desktop.
        const eyes = eyeLine(headEnd()) * h;
        pointerGaze.current = { x: clamp((x - w / 2) / (w / 2)), y: clamp(-(y - eyes) / (h / 2)) };
        const seenAt = performance.now();
        const perHeight = h * (window.devicePixelRatio || 1);
        attention.see(seenAt, pointerGaze.current, { x: gx / perHeight, y: gy / perHeight });
        if (stage && !gazeOverride.current) {
          const gaze = attention.gaze(seenAt, { pointer: pointerGaze.current, talking: speakingRef.current });
          stage.mouse.x = gaze.x;
          stage.mouse.y = gaze.y;
        }
        if (awayRef.current) {
          setIgnore(true);
          return;
        }
        // Without a reliable pointer the pet could not be grabbed again after letting clicks through.
        if (through === false) setIgnore(false);
        onFigureRef.current = onFigureRef.current && inside;
        if (through === false && (!inside || !stage)) return;
        if (!inside) {
          setIgnore(true);
          return;
        }
        if (document.elementFromPoint(x, y)?.closest('[data-pet-solid]')) {
          setIgnore(false);
          return;
        }
        if (!stage) {
          setIgnore(true);
          return;
        }
        // Sitting draws the figure lower than the window: probe where it really is. While the
        // menu widened the window, the figure keeps its own width in the middle.
        const held = spreadRef.current;
        const shift = held ? (w - held.baseWidth) / 2 : 0;
        stage.probe(x - shift, sittingRef.current ? y - h * SIT_DROP : y, (hit) => {
          onFigureRef.current = hit;
          if (through !== false) setIgnore(!hit);
        });
      }),
    ];
    void Promise.all(unlisteners).then(() => {
      if (isSubscribed) void emitTo('main', IS_GUEST_PET ? PET_GUEST_READY_EVENT : PET_READY_EVENT).catch(() => {});
    });
    const stopMoved = getCurrentWindow().onMoved(({ payload }) => {
      trackWindowMoved(performance.now(), payload.x, payload.y);
    });
    return () => {
      isSubscribed = false;
      for (const unlisten of unlisteners) void unlisten.then((stop) => stop());
      void stopMoved.then((stop) => stop());
      if (bubbleTimer.current !== null) window.clearTimeout(bubbleTimer.current);
      if (sentenceTimer.current !== null) window.clearTimeout(sentenceTimer.current);
      if (letterTimer.current !== null) window.clearTimeout(letterTimer.current);
    };
  }, [
    setIgnore,
    behavior,
    attention,
    say,
    comeHere,
    resizePet,
    headEnd,
    recordCursorMove,
    setPlatforms,
    trackWindowMoved,
    hasFood,
    feedPointer,
    closeMenu,
    overlayRef,
    spreadRef,
    isDragging,
    followPointer,
    windowAt,
    sittingRef,
  ]);

  // A new bubble leans away from the nearer screen edge (where the figure stands right now).
  useEffect(() => {
    if (!bubble) return undefined;
    let live = true;
    // Without physics the position is not followed all the time: read it once.
    void readBubbleSide().then((side) => {
      if (live && side) setBubbleSideNow(side);
    });
    return () => {
      live = false;
    };
  }, [bubble, readBubbleSide]);

  // While a reply is written in the main window, the bubble shows typing dots; the reply replaces them.
  const thinking = !!pet?.thinking;
  // Smileys go beside the head; the bubble keeps the words (none left: no bubble).
  const spoken = useMemo(() => splitSmileys(bubble?.text ?? ''), [bubble]);
  const shownBubble = thinking && prefs.chatBubbles ? '…' : spoken.text || null;

  /** An alarm's words show over a card or a game. */
  const ringing = !!bubble && bubble.text === rung;

  const openBubbleChat = () => {
    const chat = bubble?.chat;
    if (!chat) return;
    bubbleKeep.current = 0;
    setBubble(null);
    behavior.setCarry(false);
    void emitTo('main', NOTIFICATION_OPEN_CHAT_EVENT, chat).catch(() => {});
    void api.showMainWindow().catch(() => {});
  };

  // The shell game closed (or another opened): it gets up from the ground again.
  useEffect(() => {
    if (petGame !== 'shells') {
      behavior.setFloorGame(false);
      behavior.glanceAtGame(null);
    }
  }, [behavior, petGame]);

  const openPetGame = (game: 'rps' | 'shells') => {
    setRpsAsk(null);
    behavior.dropDance();
    // The shell game on the ground where the figure can sit there; otherwise in the panel.
    setShellsOnFloor(behavior.setFloorGame(game === 'shells'));
    setStatusOpen(false);
    setComposeOpen(false);
    setPetGame(game);
  };

  const openCompose = () => {
    setStatusOpen(false);
    setPetGame(null);
    setComposeOpen(true);
    // The pet window opens without focus; typing needs it.
    void getCurrentWindow().setFocus().catch(() => {});
  };

  const sendDraft = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    setComposeOpen(false);
    behavior.say(performance.now(), BUBBLE_MS);
    // The guest has a conversation of its own; the companion's goes into the active chat.
    void emitTo('main', IS_GUEST_PET ? PET_GUEST_SEND_EVENT : PET_SEND_EVENT, { text } satisfies PetSay).catch(() => {});
  };

  useEffect(() => {
    if (!statusOpen) return undefined;
    void fetchCompanionState();
    const timer = window.setInterval(() => void fetchCompanionState(), STATUS_POLL_MS);
    return () => window.clearInterval(timer);
  }, [statusOpen, fetchCompanionState]);

  const lastTouchLine = useRef<{ took: TouchReaction | null; at: number }>({ took: null, at: 0 });
  const pat = async (zone: TouchZone = 'head', side: -1 | 1 = 1) => {
    const took = behavior.pat(performance.now(), zone, side);
    if (!IS_GUEST_PET) {
      const line = touchLine(took, t);
      say(line.text);
      // Stroked on and on it does not repeat itself out loud; another reaction is heard at once.
      const now = performance.now();
      if (lastTouchLine.current.took !== took || now - lastTouchLine.current.at > TOUCH_VOICE_GAP_MS) {
        lastTouchLine.current = { took, at: now };
        speakLine(line.spoken, 'touch');
      }
    }
    // Pokes it minds are no play (and no bond points).
    if (took !== 'annoyed' && took !== 'sulk') life.care(zone === 'head' ? 'pat' : 'play');
    await applyHormoneInteraction(zone === 'head' ? 'headpat' : 'poke');
  };

  const { looking, look, readClipboard } = usePetLook({
    say,
    t,
    requestToolCall,
    countdownSeconds: companionState?.settings.countdown_seconds ?? 25,
  });

  /** Loads the motion pack offered in the menu; the main window reads the motions again. */
  const loadMotionPack = async (pack: MotionPackItem) => {
    say(t('pet.motionsLoading'));
    try {
      await api.downloadMotionPack(pack.id);
      await emitTo('main', PET_MOTIONS_EVENT);
      say(t('pet.motionsLoaded'));
    } catch (e) {
      say(t('pet.motionsFailed', { error: errorMessage(e) }));
    }
  };

  const { menuContext, loadMenuContext, togglePart, hiddenParts, toggleAccessory, undress, wornAccessories } = usePetMenuContext({
    blossom: life.bond.blossom && !IS_GUEST_PET,
    modelPath,
    motions: pet && isPet3dModel(modelPath) ? (pet.motions ?? []) : null,
    language: currentLanguage,
    stageRef,
    currentHeight,
  });

  /** Runs `then` once the menu has given the window back (resizing, walking and feeding need it). */
  const afterMenu = (then: () => void) => void closeMenu().then(then);

  /** The native menu: for the guest, with Shift+right click, and where the ring has no room. */
  const openNativeMenu = async () => {
    if (IS_GUEST_PET) {
      await openGuestMenu({
        t,
        currentHeight: currentHeight(),
        resizeTo,
        startFeeding,
        stopFeeding,
        feeding: isFeeding,
        parts: stageRef.current?.listParts?.() ?? [],
        hiddenParts,
        togglePart,
        compose: openCompose,
        stopDance: behavior.wantsDance && dances.length > 0 ? () => behavior.stopDance(performance.now()) : undefined,
        dismiss: () => void api.togglePetGuest(false),
      });
      return;
    }
    await closeMenu();
    const context = await loadMenuContext();
    const model = buildPetMenu({
      ...menuArgs,
      currentHeight: context.height,
      parts: context.parts,
      accessories: context.accessories,
      motionPack: context.motionPack,
      lastApp: context.lastApp,
      lookTargets: context.lookTargets,
    });
    await openPetContextMenu(model, t);
  };

  /** A ring entry: "More" and the accessories turn the ring into the card; anything else closes the ring first. */
  const runMenuItem = (item: PetMenuItem) => {
    if (item.id === 'more' || item.id === 'accessories' || item.id === 'dance-more' || item.id === 'alarms') item.action?.();
    else void closeMenu().then(() => item.action?.());
  };

  const onMenuRequest = (e: React.MouseEvent) => {
    e.preventDefault();
    if (IS_GUEST_PET || e.shiftKey) {
      void openNativeMenu();
    } else if (overlayRef.current) {
      void closeMenu();
    } else if (!isClosing()) {
      void openRadial(loadMenuContext, () => void openNativeMenu());
    }
  };

  // Hide and seek: it hides behind a window, a click on what peeks out finds it.
  const hideGame = usePetHide({
    behavior,
    characterId: pet?.characterId ?? '',
    nature,
    holdWindow,
    syncWindow,
    say,
    speak: speakGameLine,
    showFace: showGameFace,
    playGesture: playLocalGesture,
    away,
    t,
  });
  useEffect(() => {
    alarmHeldRef.current = overlay !== null || hideGame.vanished || thinking;
  }, [overlay, hideGame.vanished, thinking]);

  const { onPointerDown, onPointerMove, onPointerUp } = usePetPointer({
    behavior,
    t,
    say,
    care: (kind) => lifeRef.current.care(kind),
    applyHormoneInteraction,
    pat,
    headEnd,
    stageRef,
    framingRef,
    sittingRef,
    seatRef,
    menuOpen: () => !!spreadRef.current,
    closeMenu,
    seek: hideGame.seek,
    onFigure: () => onFigureRef.current,
    noHand: () => hideGame.phase !== 'off',
    peeking: () => peekRef.current !== 0,
    endPeek,
    beginDrag,
    hasFood,
    eatFood,
    setHeld: (held) => {
      holdRef.current = held;
    },
    onWidened: rememberWidth,
    startFootDrag,
  });

  // The hang is over (landed, standing again): the foot's place goes back to the hang's own.
  useEffect(() => {
    if (!hang) stageRef.current?.setHangHold?.(null);
  }, [hang]);

  const onStage = useCallback((stage: PetFigure | null) => {
    stageRef.current = stage;
    stage?.setPaused(awayRef.current);
    stage?.setFraming(framingRef.current);
    stage?.setFrameRate(prefsRef.current.frameRate);
    if (modelRef.current) {
      stage?.setHiddenParts?.(loadHiddenParts(modelRef.current));
      void wearAccessories(stage, modelRef.current);
    }
  }, []);

  useEffect(() => {
    awayRef.current = away;
    stageRef.current?.setPaused(away);
    if (away) {
      setIgnore(true);
    } else {
      // Without a reliable pointer no cursor event may come to make it grabbable again.
      if (!throughRef.current) setIgnore(false);
      // Back from fullscreen or the lock screen: where it stands may have changed meanwhile.
      void syncWindow().catch(() => {});
    }
  }, [away, setIgnore, syncWindow]);

  // The microphone is only open while the pet can show it: for the wake word, and a conversation
  // ends when the pet steps back (a fullscreen window, the lock screen).
  useEffect(() => {
    if (!IS_GUEST_PET) void emitTo('main', PET_WAKE_EVENT, prefs.wakeWord && !away).catch(() => {});
  }, [prefs.wakeWord, away]);
  useEffect(() => {
    if (away && talkRef.current !== 'off') void emitTo('main', PET_TALK_EVENT, false).catch(() => {});
  }, [away]);

  const onLoops = useCallback(
    (available: Record<LoopRole, boolean>, dancer: Dancer) => {
      behavior.setSitMotion(available.sit);
      dancerRef.current = dancer;
      setFigureDances({ model: modelPath, list: dancer.dances });
    },
    [behavior, modelPath],
  );
  const canSit = !!modelPath && sitModel === modelPath;
  const onFloorSit = useCallback(
    // Said of the model this link was made for: the viewer before may still report while the next
    // one is being fetched (React keeps it hidden until then).
    (available: boolean) => setSitModel((was) => (available ? modelPath : was === modelPath ? null : was)),
    [modelPath],
  );
  const petLink = useMemo(() => ({ onStage, onLoops, onFloorSit }), [onStage, onLoops, onFloorSit]);

  // Another figure: it sits on the ground again only when its viewer says it can.
  useEffect(() => {
    behavior.setFloorSit(canSit);
  }, [behavior, canSit]);
  // Each model comes back in the size it last had, with its own framing.
  useEffect(() => {
    modelRef.current = modelPath;
    framingRef.current = framing;
    stageRef.current?.setFraming(framing);
  }, [framing, modelPath]);
  useEffect(() => {
    const remembered = modelPath ? loadPetModelHeight(modelPath) : undefined;
    if (remembered !== undefined) void resizePet(remembered);
  }, [modelPath, resizePet]);

  const dances = figureDances.model === modelPath ? figureDances.list : [];
  const startDance = (clip: DanceClip | null) => {
    if (!behavior.dance(performance.now(), danceMs(clip))) return;
    setDance((was) => ({ clip: clip?.name ?? null, id: (was?.id ?? 0) + 1 }));
  };

  const playUnlock = (unlock: PetUnlock) => {
    if (unlock.id === 'blossom') life.wearBlossom(!life.bond.blossom);
    else if (!behavior.treat(performance.now(), unlock.id)) say(t('pet.unlock.notNow'));
  };

  /** Everything the menu shows and does (the ring builds its model from it while it is open). */
  const menuArgs: PetMenuArgs = {
    pet,
    prefs,
    statusOpen,
    canSit,
    currentHeight: menuContext.height,
    t,
    tEmotion,
    openCompose: () => afterMenu(openCompose),
    talking,
    toggleTalk: () => afterMenu(() => void emitTo('main', PET_TALK_EVENT, !talking).catch(() => {})),
    pat: () => afterMenu(() => void pat()),
    ...(IS_GUEST_PET || !pet ? {} : { playRps: () => afterMenu(() => openPetGame('rps')), playShells: () => afterMenu(() => openPetGame('shells')), playHide: prefs.physics ? () => afterMenu(() => { behavior.dropDance(); hideGame.start(); }) : undefined }),
    parts: menuContext.parts,
    hiddenParts,
    togglePart: (name) => togglePart(name),
    accessories: menuContext.accessories,
    wornAccessories,
    toggleAccessory: (id) => toggleAccessory(id),
    undress: () => {
      undress();
      if (life.bond.blossom) life.wearBlossom(false);
    },
    unlocks: IS_GUEST_PET ? [] : unlocksFor(life.bond.points, figureCan),
    blossom: life.bond.blossom,
    playUnlock: (unlock) => afterMenu(() => playUnlock(unlock)),
    // Reading in focus or beside a game it would not.
    dances: focus || screen.fullscreen ? [] : dances,
    dancing: dancing && dances.length > 0,
    danceChoice: dance?.clip ?? null,
    startDance: (clip) => afterMenu(() => startDance(clip)),
    stopDance: () => afterMenu(() => behavior.stopDance(performance.now())),
    peeking,
    startPeek: () => afterMenu(startPeek),
    endPeek: () => afterMenu(endPeek),
    feeding: isFeeding,
    favoriteFood: life.favorite,
    ballOut,
    toggleBall: () => afterMenu(() => toggleBall(!ballOut)),
    startFeeding: (food) => afterMenu(() => startFeeding(food)),
    stopFeeding: () => afterMenu(stopFeeding),
    timer: pomodoro,
    alarms,
    language: currentLanguage,
    startTimer: (minutes) => afterMenu(() => setAlarm({ minutes }, '')),
    startPomodoro: () => afterMenu(runPomodoro),
    stopPomodoro: () => afterMenu(stopPomodoro),
    openAlarms: () => void openCard('alarms'),
    motionPack: menuContext.motionPack,
    loadMotionPack: (pack) => afterMenu(() => void loadMotionPack(pack)),
    lastApp: menuContext.lastApp,
    setStatusOpen: (open) => afterMenu(() => setStatusOpen(open)),
    setPrefs,
    resizeTo: (height) => void resizePet(height),
    lookTargets: menuContext.lookTargets,
    look: (target) => afterMenu(() => void look(target)),
    readClipboard: () => afterMenu(() => void readClipboard()),
    openSettings: () => void openCard('settings'),
    openApp: () => afterMenu(() => void api.showMainWindow().catch(() => {})),
    hide: () =>
      afterMenu(() => {
        // A wave goodbye before it goes.
        behavior.farewell(performance.now());
        say(t(Math.random() < 0.5 ? 'pet.farewell1' : 'pet.farewell2'), 2000);
        window.setTimeout(() => void toggleDesktopPet(false), 1400);
      }),
  };
  const favoriteGlyph = PET_FOODS.find((food) => food.id === life.favorite)?.emoji ?? '🍙';
  const upright = !hang && mode !== 'dragged' && mode !== 'falling';
  const propsLayer = pet && modelPath && (
    <PetProps
      // Getting up after a hard landing it sits on the ground (the stars circle lower).
      headTop={petFigureTop(framing) + (recover && recover.kind !== 'feet' ? FLOOR_SIT_DROP : seatDrop(seat))}
      headEnd={headLine}
      feetLine={1 - PET_FEET_SHARE - framing.lift}
      height={winHeight}
      fx={fx}
      hands={upright ? hands : null}
      turn={turn}
      build={upright ? build : null}
      nightCap={prefs.props && life.night && upright && !recover}
      sky={prefs.props && upright ? life.sky : null}
      onEdge={seat === 'edge'}
      holds={canSit}
      foodGlyph={favoriteGlyph}
      smileys={!thinking && !statusOpen && !composeOpen && !overlay ? spoken.smileys : []}
      smileysKey={bubble?.text ?? ''}
    />
  );

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden select-none font-sans text-slate-100 ${away || hideGame.vanished ? 'invisible' : ''}`}
      data-desktop-pet
      data-pet-hiding={hideGame.phase === 'off' ? undefined : hideGame.phase}
      data-pet-away={away || undefined}
      data-pet-mode={mode}
      onContextMenu={onMenuRequest}
      // Without click-through (Wayland) the empty parts get clicks too: they close the menu.
      onPointerDown={(e) => {
        if (e.button === 0 && overlayRef.current && e.target === e.currentTarget) void closeMenu();
      }}
    >
      {/* While the menu widened the window, the figure keeps its own width in the middle. */}
      <div
        className="absolute inset-y-0"
        style={spread ? { left: '50%', width: spread.baseWidth, marginLeft: -spread.baseWidth / 2 } : { left: 0, right: 0 }}
      >
      <PetFigureCanvas
        pet={pet}
        modelPath={modelPath}
        mode={mode}
        loop={loop}
        dance={dance}
        seat={seat}
        seatPose={seatPose}
        hang={hang}
        recover={recover}
        eat={eat}
        hands={hands}
        overlay={propsLayer}
        hop={hop}
        lift={framing.lift}
        isSpeaking={isSpeaking || mode === 'talking'}
        faceOverride={faceOverride}
        sentenceFace={gameFace ?? sentenceFace}
        gesture={gesture}
        petLink={petLink}
        figureRef={figureRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        noLive2dLabel={t('pet.live2dCore')}
        noModelLabel={t('pet.noModel')}
      />
      </div>

      <PetFootprints prints={prints} feetShare={1 - PET_FEET_SHARE - framing.lift} />
      <PetFoodLayer meal={hang ? null : meal} feedView={feedView} />

      {shownBubble && (ringing || (!statusOpen && !composeOpen && !petGame && !rpsAsk)) && !overlay && (
        <PetBubble
          text={shownBubble}
          front={ringing}
          ms={bubble && shownBubble === spoken.text ? bubble.ms : 0}
          side={bubbleSideNow}
          width={petWindowSize(winHeight).width}
          // Sitting draws the figure lower: more room above the head.
          room={petFigureTop(framing) + (loop === 'sit' ? SIT_DROP : seatDrop(seat))}
          title={t('pet.compose')}
          onClick={bubble?.chat ? openBubbleChat : openCompose}
        />
      )}

      {talking && !overlay && (
        <div
          className={`pointer-events-none absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-xs text-white ${TALK_TONE[talk]}`}
          data-talk-state={talk}
          role="status"
        >
          <Mic className="h-3.5 w-3.5" aria-hidden />
          <span>{t(`pet.talkState.${talk}` as TranslationKey)}</span>
        </div>
      )}

      {talk === 'waiting' && !IS_GUEST_PET && (
        <div
          className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/50 p-1.5 text-white/90"
          data-talk-state="waiting"
          role="img"
          aria-label={t('pet.talkState.waiting')}
        >
          <Ear className="h-3.5 w-3.5" aria-hidden />
        </div>
      )}

      {looking && <PetLookBadge target={looking} below={(talking && !overlay) || talk === 'waiting'} t={t} />}

      {composeOpen && !overlay && (
        <PetComposeForm
          characterName={pet?.characterName ?? ''}
          draft={draft}
          thinking={thinking}
          onDraftChange={setDraft}
          onSubmit={sendDraft}
          onClose={() => setComposeOpen(false)}
          t={t}
        />
      )}

      {rpsAsk && !petGame && !overlay && pet && (
        <PetRpsInvite
          kind={rpsAsk}
          speak={speakGameLine}
          onAnswer={(answer) => {
            life.answerInvite(answer);
            if (answer === 'yes') openPetGame('rps');
            else setRpsAsk(null);
          }}
          t={t}
        />
      )}
      {petGame === 'rps' && !overlay && pet && (
        <PetRpsPanel
          characterId={pet.characterId}
          characterName={pet.characterName ?? ''}
          nature={nature}
          rivalry={life.bond.rps}
          saveRivalry={life.saveRps}
          playGesture={playLocalGesture}
          showFace={showGameFace}
          speak={speakGameLine}
          showHand={(shape) => behavior.setGameHands(shape ? { kind: 'rps', shape } : null, performance.now())}
          onClose={() => setPetGame(null)}
          t={t}
        />
      )}
      {petGame === 'shells' && !overlay && pet && (
        <PetShellsPanel
          characterId={pet.characterId}
          characterName={pet.characterName ?? ''}
          nature={nature}
          playGesture={playLocalGesture}
          showFace={showGameFace}
          speak={speakGameLine}
          shuffleHands={(pace, floor) => behavior.setGameHands(pace ? { kind: 'shuffle', pace, floor } : null, performance.now())}
          glanceAt={(slot) => behavior.glanceAtGame(slot === null ? null : { x: (slot - 1) * 0.35, y: shellsOnFloor ? -0.75 : -0.45 })}
          floor={shellsOnFloor ? { headTop: petFigureTop(framing), feetLine: 1 - PET_FEET_SHARE - framing.lift, height: winHeight } : null}
          onClose={() => {
            behavior.glanceAtGame(null);
            setPetGame(null);
          }}
          t={t}
        />
      )}

      {statusOpen && !overlay && (
        <PetStatusCard
          characterName={pet?.characterName}
          emotion={pet?.emotion ?? 'neutral'}
          bubble={bubble?.text ?? null}
          nature={nature}
          hormones={companionState?.hormones}
          bond={IS_GUEST_PET ? null : { can: figureCan, points: life.bond.points, days: life.bond.days, hunger: life.hunger, boredom: life.boredom, habits: life.bond.habits, urges: life.urges, thought: life.thought, last: life.bond.mind.moments.at(-1) ?? null }}
          onClose={() => setStatusOpen(false)}
          onCompose={openCompose}
          onPat={() => void pat()}
          onLook={() => void look()}
          onReadClipboard={() => void readClipboard()}
          t={t}
          tEmotion={tEmotion}
          tOptional={tOptional}
        />
      )}

      {overlay && spread && (
        <PetMenuLayer
          overlay={overlay}
          spread={spread}
          args={menuArgs}
          alarmCard={{ alarms, pomodoro, language: currentLanguage, onSet: setAlarm, onRemove: removeAlarm, onStopPomodoro: stopPomodoro }}
          t={t}
          onRun={runMenuItem}
          onBack={backToRing}
          onClose={() => void closeMenu()}
        />
      )}
    </div>
  );
};

