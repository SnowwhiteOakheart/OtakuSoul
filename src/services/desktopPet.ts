import type { HandPoseKind } from '../components/avatar/handTimeline';
import type { PetCharacter } from '../components/companion/pet/petCard';
import type { PetTalkState } from './petConversation';
import { LIVELINESS, type Liveliness } from '../components/companion/pet/petTemperament';
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { AvatarMotion } from '../types';
import { bubbleText } from '../components/companion/petBehavior';
import { DEFAULT_PET_FRAMING, PET_LIFT_RANGE, PET_ZOOM_RANGE, type PetFraming } from './avatarViewState';
import type { GestureRequest } from '../utils/avatarGestures';
import type { Visemes } from './lipSync';
import type { ColorModePreference, UiStyle } from './theme';
import type { PetEvent } from '../types/generated/PetEvent';

/**
 * Desktop pet: the active avatar in its own transparent window (`desktop_pet.rs`). The window
 * has its own JavaScript and store, so the main window sends it what to show.
 */
export const PET_LABEL = 'desktop_pet';
/** The guest pet's window: a second, decorative figure next to the pet. */
export const GUEST_LABEL = 'desktop_pet_guest';
/** Guest → main: the guest's webview listens, send it its figure. */
export const PET_GUEST_READY_EVENT = 'pet:guest-ready';
/** Backend → main: the guest window opened (true) or closed (false). */
export const PET_GUEST_VISIBILITY_EVENT = 'pet:guest-visibility';
/** Pet ↔ guest pet: where each of them stands (`PeerReport`), and their scenes together (`SocialMessage`). */
export const PET_PEER_EVENT = 'pet:peer';
export const PET_SOCIAL_EVENT = 'pet:social';
/** Pet → guest: what it dances and since when, so that the guest joins in (`usePetDance.ts`). */
export const PET_DANCE_EVENT = 'pet:dance';
/** The toy ball's window, and the events between it and the pet (`BallNews`, `BallOrder`). */
export const BALL_LABEL = 'pet_ball';
export const PET_BALL_EVENT = 'pet:ball';
export const PET_BALL_ORDER_EVENT = 'pet:ball-order';
/** The window over the monitor on which the user marks what the pet shall look at. */
export const PICKER_LABEL = 'pet_picker';
/** Backend → pet: the marked part (`PetArea`), `null` when cancelled. */
export const PET_PICKED_EVENT = 'pet:picked';
/** Main → pet: the look at the screen is over (answered, failed or dropped). */
export const PET_LOOKED_EVENT = 'pet:looked';
/** This webview is the area picker (`index.html?pet=true&picker=true`). */
export const IS_PET_PICKER = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('picker') === 'true';
/** This webview is the toy ball (`index.html?pet=true&ball=true`). */
export const IS_PET_BALL = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ball') === 'true';
/** This webview is the guest pet (`?guest=true`): it keeps its own place and size and touches no shared state. */
export const IS_GUEST_PET = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('guest') === 'true';

/** Main → pet: figure, model, mood and the interface settings the pet's texts follow. */
export const PET_STATE_EVENT = 'pet:state';
/** Main → pet: voice level and mouth shapes while the main window plays a voice. */
export const PET_AUDIO_EVENT = 'pet:audio';
/** Main → pet: the main window (re)started and asks the pet to report. */
export const PET_HELLO_EVENT = 'pet:hello';
/** Pet → main: the pet is there and wants the current state. */
export const PET_READY_EVENT = 'pet:ready';
/** Pet → main: a mood was picked in the pet's menu. */
export const PET_PICK_EMOTION_EVENT = 'pet:pick-emotion';
/** Backend → main: the pet window was opened, hidden or closed. */
export const PET_VISIBILITY_EVENT = 'pet:visibility';
/** Backend → pet: global pointer position relative to the pet window. */
export const PET_CURSOR_EVENT = 'pet:cursor';
/** Backend → main: tray menu or global shortcut asks to show or hide the pet. */
export const PET_TOGGLE_EVENT = 'pet:toggle';
/** Backend → pet: "Komm her" from the tray (menu or double click); the figure comes to the pointer. */
export const PET_COME_EVENT = 'pet:come';
/**
 * Test → pet interface in a test window (`?pet=true`, not the real pet): lift it by a grip
 * (`grip`, `at` as a `HangPoint`) or let it go (no `grip`). Pose checks without a real drag.
 */
export const PET_TEST_HANG_EVENT = 'pet:test-hang';
export interface PetTestHang {
  grip?: 'shoulder' | 'hip' | 'feet';
  at?: { x: number; y: number };
  /** Instead: the window "moves" sideways at this speed (window heights/s, + right) for `ms`. */
  move?: number;
  ms?: number;
  /** Instead: it stands on a window edge (sits there as `edge`) or not; the test window does not sink. */
  onEdge?: boolean;
  /** Instead: it stamps on the window it stands on (`kick`), or leaves the ground as in a jump and lands (`air`). */
  kick?: boolean;
  air?: boolean;
  /** Instead: it caught a window's edge and hangs, then pulls itself up (`true`), or is up (`false`). */
  ledge?: boolean;
  /** Instead: it knocks on the screen. */
  knock?: boolean;
  /** Instead: something on the pane (breath and a heart, the nose, the palm). */
  pane?: 'breath' | 'nose' | 'palm';
  /** Instead: a pose of the hands as the behaviour would start it (everyday poses, `handTimeline.ts`). */
  hands?: HandPoseKind;
  side?: 'left' | 'right';
  /** Instead: something the bond brought (`petUnlocks.ts`). */
  treat?: 'bow' | 'heart' | 'ourDance' | 'tea';
}

/** Backend → pet: a fullscreen window or the lock screen is in front (Windows only). */
export const PET_SCREEN_EVENT = 'pet:screen';

export interface PetScreen {
  fullscreen: boolean;
  locked: boolean;
  /** Handle of the window in front (0: none or the pet itself); only a change counts. */
  focus: number;
  /** The program in front is on the ignore list (the pet steps back like in fullscreen). */
  ignored: boolean;
  /**
   * The user pressed the pet's shortcut over that fullscreen window or ignored program: it shows
   * itself there after all (or, shown there anyway, goes away). Forgotten once neither is in front.
   */
  summoned: boolean;
}

/** Backend → pet: music starts or stops playing on the computer (payload boolean; Windows only). */
export const PET_MUSIC_EVENT = 'pet:music';
/** Backend → pet: a beat of that music. */
export const PET_BEAT_EVENT = 'pet:beat';
/** Backend → pet: smoothed system output loudness (`0…1`) for live desktop lip-sync (Windows only). */
export const PET_DESKTOP_AUDIO_EVENT = 'pet:audio-level';

/** Backend → pet: walkable top edges of the other windows (Windows only). */
export const PET_PLATFORMS_EVENT = 'pet:platforms';
/** Main → pet: a sentence of the reply starts playing (bubble and face in time with the voice). */
export const PET_SENTENCE_EVENT = 'pet:sentence';

export interface PetSentence {
  text: string;
  /** How long it plays (ms). */
  ms: number;
  /** VRM expression of this sentence; null when unknown. */
  expression: string | null;
}

/** Pet → main: the user wrote something in the pet's quick chat (sent to the active chat). */
export const PET_SEND_EVENT = 'pet:send';
/** Guest pet → main: the user said this to the guest (`PetSay`); the answer comes back as `pet:say` to the guest only. */
export const PET_GUEST_SEND_EVENT = 'pet:guest-send';

/** Pet → main: start (`true`) or end (`false`) talking with the figure by microphone. */
export const PET_TALK_EVENT = 'pet:talk';

/** Main → pet: where the spoken conversation is (`error` with the reason). */
export const PET_TALK_STATE_EVENT = 'pet:talk-state';

/** Pet → main: whether to listen for the wake word (switched on, and the pet visible to show it). */
export const PET_WAKE_EVENT = 'pet:wake';

/** Backend → main: the talk shortcut was pressed; with what is in front of the desktop. */
export const PET_TALK_KEY_EVENT = 'pet:talk-key';

export interface PetTalkKey {
  fullscreen: boolean;
  ignored: boolean;
}

export interface PetTalkUpdate {
  state: PetTalkState;
  error?: string;
}

/** Main → pet: a new chat reply of the figure, for the speech bubble. */
export const PET_SAY_EVENT = 'pet:say';

export interface PetSay {
  text: string;
  /**
   * A message the character wrote on their own: the pet greets, keeps the bubble longer and a
   * click on it opens that chat.
   */
  chat?: { charId: string; chatId: string };
}

/**
 * Pet → main: a fixed line to say out loud with the pet's own bubble already there (payload
 * `PetLine`): stroked or poked, or its timer ended. Main drops a touch's line when something else
 * is being said and lets the timer's wait for it (`services/petLines.ts`).
 */
export const PET_LINE_EVENT = 'pet:line';

export interface PetLine {
  /** The text, with its mood as `[emotion: …]` at the end (never shown or read). */
  text: string;
  kind: 'touch' | 'timer';
}

/**
 * Pet → main: a fixed line of a game with the pet (a round's result; payload the text), read in
 * the character's voice where it has one. The bubble then follows the voice; without a voice the
 * game's own panel shows the line.
 */
export const PET_GAME_LINE_EVENT = 'pet:game-line';

/** Pet → main: something happened to the figure it may comment on (payload `PetRemark`); main asks the model. */
export const PET_REMARK_EVENT = 'pet:remark';

export interface PetRemark {
  event: PetEvent;
  /** What the event is about (the program's file name for `program` and the games; `window` or `area` for `screen`). */
  detail?: string;
  /** Minutes played (`gameLong`, `gameOver`). */
  minutes?: number;
  /** The approved screenshot's tool call (`screen`); the picture itself stays in the backend. */
  screen?: string;
  /**
   * Over a game: a local model that is not running is not started for it (it would take the
   * game's graphics memory); a fixed line comes instead.
   */
  quiet?: boolean;
}

/** Colours of the desktop beside the pet window (from the backend). */
export interface PetAmbient {
  left: [number, number, number];
  right: [number, number, number];
}

/** Moves `from` towards `to` by `k` (0…1) per channel: the lights follow the desktop gently. */
export function smoothColor(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  k: number,
): [number, number, number] {
  return [0, 1, 2].map((i) => Math.round(from[i]! + (to[i]! - from[i]!) * k)) as [number, number, number];
}

/** Both ways: the pet's switches changed (its menu or the Desktop-Pet tab); payload `PetPrefs`. */
/** The weather at the place chosen for the pet (`pet_weather`; `modules::pet_weather::PetWeather`). */
export interface PetWeather {
  sky: 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';
  /** °C. */
  temperature: number;
  place: string;
}

export const PET_PREFS_EVENT = 'pet:prefs';
/** Main → pet: a model's framing changed in the avatar manager; payload `PetFramingChange`. */
export const PET_FRAMING_EVENT = 'pet:framing';

export interface PetFramingChange {
  modelPath: string;
  framing: PetFraming;
}
/**
 * Main → pet: the Desktop-Pet tab picked a size; pet → main: the pet's size changed. Payload
 * the window height (logical px).
 */
export const PET_RESIZE_EVENT = 'pet:resize';
/** Pet → main window: motions were loaded (the main window reads them again and sends them on). */
export const PET_MOTIONS_EVENT = 'pet:motions';

export interface PetState {
  characterName: string;
  /** The figure's id (its speaking portrait, if set up). */
  characterId: string;
  /** Who it is as a pet, by its card (`petCard.ts`). */
  character: PetCharacter;
  /**
   * The figure's 3D model (VRM, glTF or MMD; "" if none). The pet shows this one unless the user
   * chose another kind for the character (`petFigurePath`).
   */
  modelPath: string;
  /** Its Live2D model ("" if none). */
  live2dPath: string;
  /** Its pictures by mood (null: none). Left out when unchanged since the last state (they may be large). */
  pictures?: PetPictures | null;
  /** The extra portrait of the current mood (blush, …), if the feeling has one. */
  portrait?: string;
  /** GoEmotions name (shown in the status panel). */
  emotion: string;
  /** VRM expression behind it (drives the face). */
  expression: string;
  motions: AvatarMotion[];
  gesture: GestureRequest | null;
  appLanguage: string;
  theme: string;
  colorMode: ColorModePreference;
  uiStyle: UiStyle;
  /** A reply is being written in the main window. */
  thinking: boolean;
}

/** What a character's picture can show: one for each mood it has, and the one for all others. */
export interface PetPictures {
  base: string;
  moods: Record<string, string>;
}

export interface PetAudioFrame {
  amplitude: number;
  /** Null once the voice stopped. */
  visemes: Visemes | null;
}

export interface PetCursor {
  x: number;
  y: number;
  inside: boolean;
  /** Left mouse button held (Windows, Linux over X11; null elsewhere): its release ends a drag at once. */
  button: boolean | null;
  /**
   * Clicks may go through the window's empty parts. False in a Wayland session: the global
   * position stands still over other programs there, so the window stays clickable as a whole.
   */
  through: boolean;
  /** Global pointer position (physical px) and the backend's time of reading it (ms). */
  gx: number;
  gy: number;
  t: number;
}

/** Quick picks of the pet's size (menu); in between, Ctrl+wheel and the tab's slider. */
export type PetSize = 'small' | 'medium' | 'large';

/**
 * The pet's size is its window height (logical px); the width follows, tall since the pet
 * shows the whole figure.
 */
export const PET_PRESETS: Record<PetSize, number> = { small: 320, medium: 440, large: 580 };
export const PET_HEIGHT_MIN = 220;
export const PET_HEIGHT_MAX = 900;
const PET_ASPECT = 300 / 440;

export const clampPetHeight = (height: number) =>
  Math.round(Math.min(PET_HEIGHT_MAX, Math.max(PET_HEIGHT_MIN, height)));

/** Logical window size for a pet height. */
export const petWindowSize = (height: number) => {
  const clamped = clampPetHeight(height);
  return { width: Math.round(clamped * PET_ASPECT), height: clamped };
};

/** Where the pet stood (physical screen pixels) and how tall it is, shared by both windows. */
export interface PetPlacement {
  x?: number;
  y?: number;
  height: number;
}

const placementKey = (guest: boolean) => (guest ? 'otakusoul.desktopPetGuest' : 'otakusoul.desktopPet');

export function loadPetPlacement(guest = IS_GUEST_PET): PetPlacement {
  try {
    const stored = JSON.parse(localStorage.getItem(placementKey(guest)) ?? 'null') as
      | (Partial<PetPlacement> & { size?: string })
      | null;
    // Before the free size: one of three steps.
    const legacy = stored?.size && stored.size in PET_PRESETS ? PET_PRESETS[stored.size as PetSize] : undefined;
    const height = typeof stored?.height === 'number' ? clampPetHeight(stored.height) : (legacy ?? PET_PRESETS.medium);
    const x = typeof stored?.x === 'number' ? stored.x : undefined;
    const y = typeof stored?.y === 'number' ? stored.y : undefined;
    return { x, y, height };
  } catch {
    return { height: PET_PRESETS.medium };
  }
}

const MODEL_HEIGHTS_KEY = IS_GUEST_PET ? 'otakusoul.desktopPetGuestModelHeights' : 'otakusoul.desktopPetModelHeights';
/** Remembered heights per model; the oldest go beyond this many. */
const MODEL_HEIGHTS_MAX = 100;

function loadModelHeights(): Record<string, number> {
  try {
    const stored = JSON.parse(localStorage.getItem(MODEL_HEIGHTS_KEY) ?? 'null') as unknown;
    return stored && typeof stored === 'object' ? (stored as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** The height the pet last had with this model, if any. */
export function loadPetModelHeight(modelPath: string): number | undefined {
  const height = loadModelHeights()[modelPath];
  return typeof height === 'number' ? clampPetHeight(height) : undefined;
}

export function savePetModelHeight(modelPath: string, height: number) {
  if (!modelPath) return;
  try {
    const heights = loadModelHeights();
    delete heights[modelPath];
    heights[modelPath] = clampPetHeight(height);
    // Insertion order: the first keys are the longest unused.
    const keys = Object.keys(heights);
    for (const key of keys.slice(0, Math.max(0, keys.length - MODEL_HEIGHTS_MAX))) delete heights[key];
    localStorage.setItem(MODEL_HEIGHTS_KEY, JSON.stringify(heights));
  } catch {
    // Only a convenience: the pet then keeps its current size for this model.
  }
}

export function savePetPlacement(change: Partial<PetPlacement>, guest = IS_GUEST_PET) {
  try {
    localStorage.setItem(placementKey(guest), JSON.stringify({ ...loadPetPlacement(guest), ...change }));
  } catch {
    // Only a convenience: the pet then opens at its default place.
  }
}

/** Earlier versions reopened the pet at start when it was open last; that marker is dropped. */
export function forgetLegacyPetOpen() {
  try {
    localStorage.removeItem('otakusoul.desktopPetOpen');
  } catch {
    // Nothing to forget without storage.
  }
}

/** The pet's own switches (its menu), kept in the shared webview storage. */
export interface PetPrefs {
  /** Random idle actions (look around, yawn, hop …). */
  idleActions: boolean;
  /** How much it does by itself: pauses between two things, and how often it makes plans. */
  liveliness: Liveliness;
  /** New chat replies as speech bubble. */
  chatBubbles: boolean;
  /** Gravity, screen edges and walking along the floor. */
  physics: boolean;
  /** On a window that gets moved, move along instead of falling off (off by default). */
  rideWindows: boolean;
  /** Step back while a game, video or presentation fills the screen. */
  hideInFullscreen: boolean;
  /** On battery the figure rests: no random actions, ~12 FPS while it stands still. */
  batterySaver: boolean;
  /** The voice is quieter at night (23–6 h) while the pet is open. */
  quietAtNight: boolean;
  /** Glances at a window switch and nods along to music (local signals only, nothing read). */
  reactToDesktop: boolean;
  /** Frames per second the figure is drawn with: smoother at 60, lighter on the GPU at 20. */
  frameRate: PetFrameRate;
  /** Posture chosen in the menu: by itself (stands, walks, sits now and then), standing or sitting. */
  pose: PetPose;
  /** Open the pet whenever the app starts (off by default: the pet only shows when switched on). */
  openAtStart: boolean;
  /** Now and then a short line of the model about what happened to it (thrown, landed, woken, sat); off by default (costs a request). */
  eventRemarks: boolean;
  /** Its own lines (remarks, greetings, game lines) in the character's voice too, where it has one. */
  speakRemarks: boolean;
  /** Now and then a model line about the program the user has been in for a while (sends only its file name to the model; off by default). */
  commentPrograms: boolean;
  /** The figure's lights take the colours of the desktop beside it (Windows; only two averages are read, nothing kept). */
  ambientLight: boolean;
  /** Mirrors live desktop output loudness into lip-sync while the pet itself is not speaking (Windows). */
  desktopLipSync: boolean;
  /** Programs (file names, e.g. `game.exe`) the pet steps back for while they are in front. */
  ignoredApps: string[];
  /** Hunger and boredom: now and then it hints at a meal or a game (never sad, nothing lost). */
  needs: boolean;
  /** Unnoticed for long while the user is there, it knocks on the screen from inside. */
  knocks: boolean;
  /** With a guest pet there, the two meet, chat, sit together and play tag. */
  company: boolean;
  /** Knocking, it asks about something the user told it (one request to the model; off by default). */
  knockMemories: boolean;
  /** The talk with the guest pet is kept in a chat of the guest's character. */
  guestChat: boolean;
  /** Learns its favourite place, when the user comes and what they do together; off: forgets it. */
  habits: boolean;
  /** Needs and memories of its own that decide what it does next; off: forgets them. */
  innerLife: boolean;
  /** Now and then a thought bubble says why it does what it does. */
  thoughts: boolean;
  /** How loud its small noises are (knocking, steps, landing, chewing), 0 … 100; 0 = none. */
  sounds: number;
  /** After long uninterrupted work it stretches and suggests a break (only how long, not what is typed). */
  breakReminder: boolean;
  /** During a pomodoro's work phase it sits down with a book and keeps quiet. */
  focusMode: boolean;
  /** It chases the pointer now and then when it flits past. */
  chasePointer: boolean;
  /** Night cap at night, umbrella in the rain (with the weather). */
  props: boolean;
  /** Footprints while it walks and sandcastles while it sits. */
  traces: boolean;
  /** Shows the weather of `weatherCity` (asks a weather service with only that place; off by default). */
  weather: boolean;
  weatherCity: string;
  /** May give the window it stands on a little kick, moving it (off by default; Windows). */
  nudgeWindows: boolean;
  /** Falls as a ragdoll (free, physical limbs) before getting up (VRM figures; off by default). */
  ragdoll: boolean;
  /** Listens for its name and begins a conversation then (local speech recognition only; off by default). */
  wakeWord: boolean;
  /** Own wake word; empty = the character's name. */
  wakePhrase: string;
  /** What a character is shown as, by its id (not listed: its 3D model). */
  figures: Record<string, PetFigureKind>;
}

export type PetPose = 'auto' | 'stand' | 'sit';
export const PET_POSES: PetPose[] = ['auto', 'stand', 'sit'];

export type PetFrameRate = 20 | 30 | 60;
export const FRAME_RATES: PetFrameRate[] = [20, 30, 60];

/** A real 3D figure (VRM, glTF, MMD). */
export const isPet3dModel = (path: string) => /\.(vrm|glb|gltf|pmx|pmd)$/i.test(path) || path.startsWith('vroid:');
export const isLive2dPath = (path: string) => /\.model3?\.json$/i.test(path);
/** A picture has no model file: its "path" is a marker that still keys size and framing. */
const PICTURE_PREFIX = 'portrait:';
export const isPicturePath = (path: string) => path.startsWith(PICTURE_PREFIX);

/** What a character can be as a pet; 3D is the full pet, the flat ones stand, look and talk. */
export type PetFigureKind = '3d' | 'live2d' | 'picture';
export const PET_FIGURES: PetFigureKind[] = ['3d', 'live2d', 'picture'];
type PetFigures = Pick<PetState, 'characterId' | 'modelPath' | 'live2dPath' | 'pictures'>;

/** The "model path" of each kind this character has ('' if it lacks it). */
export const petFigurePaths = (state: PetFigures): Record<PetFigureKind, string> => ({
  '3d': isPet3dModel(state.modelPath) ? state.modelPath : '',
  live2d: isLive2dPath(state.live2dPath ?? '') ? state.live2dPath : '',
  picture: state.pictures ? `${PICTURE_PREFIX}${state.characterId}` : '',
});

/** The figure the pet shows: the kind chosen for this character, else the first one it has. */
export function petFigurePath(state: PetFigures, prefs: Pick<PetPrefs, 'figures'>): string {
  const paths = petFigurePaths(state);
  return paths[prefs.figures[state.characterId] ?? '3d'] || paths['3d'] || paths.live2d || paths.picture;
}

/** The picture for a face the pet makes itself, else for the mood, else the usual one. */
export function petPicture(pictures: PetPictures, faces: (string | null | undefined)[]): string {
  const face = faces.find((name) => name && pictures.moods[name]);
  return face ? pictures.moods[face]! : pictures.base;
}

const PREFS_KEY = 'otakusoul.desktopPetPrefs';
const DEFAULT_PREFS: PetPrefs = {
  idleActions: true,
  liveliness: 'normal',
  chatBubbles: true,
  physics: true,
  rideWindows: false,
  hideInFullscreen: true,
  batterySaver: true,
  quietAtNight: true,
  reactToDesktop: true,
  frameRate: 30,
  pose: 'auto',
  openAtStart: false,
  eventRemarks: false,
  speakRemarks: true,
  commentPrograms: false,
  ambientLight: false,
  desktopLipSync: false,
  ignoredApps: [],
  needs: true,
  knocks: true,
  company: true,
  knockMemories: false,
  guestChat: true,
  habits: true,
  innerLife: true,
  thoughts: true,
  sounds: 40,
  breakReminder: true,
  focusMode: true,
  chasePointer: true,
  props: true,
  traces: true,
  weather: false,
  weatherCity: '',
  nudgeWindows: false,
  ragdoll: false,
  wakeWord: false,
  wakePhrase: '',
  figures: {},
};

interface BatteryManagerLike extends EventTarget {
  charging: boolean;
}

/**
 * Calls `onChange(true)` while the device runs on battery (and `false` on mains power); stays
 * silent where the browser has no battery API (desktops, Firefox, Safari). Returns the stop function.
 */
export function watchOnBattery(onChange: (onBattery: boolean) => void): () => void {
  let stopped = false;
  let battery: BatteryManagerLike | null = null;
  const report = () => battery && !stopped && onChange(!battery.charging);
  void (navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> })
    .getBattery?.()
    .then((manager) => {
      battery = manager;
      manager.addEventListener('chargingchange', report);
      report();
    })
    .catch(() => {});
  return () => {
    stopped = true;
    battery?.removeEventListener('chargingchange', report);
  };
}

export function loadPetPrefs(): PetPrefs {
  try {
    const stored = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<PetPrefs> | null;
    return {
      idleActions: typeof stored?.idleActions === 'boolean' ? stored.idleActions : DEFAULT_PREFS.idleActions,
      liveliness: LIVELINESS.includes(stored?.liveliness as Liveliness) ? stored!.liveliness! : DEFAULT_PREFS.liveliness,
      chatBubbles: typeof stored?.chatBubbles === 'boolean' ? stored.chatBubbles : DEFAULT_PREFS.chatBubbles,
      physics: typeof stored?.physics === 'boolean' ? stored.physics : DEFAULT_PREFS.physics,
      rideWindows: typeof stored?.rideWindows === 'boolean' ? stored.rideWindows : DEFAULT_PREFS.rideWindows,
      hideInFullscreen:
        typeof stored?.hideInFullscreen === 'boolean' ? stored.hideInFullscreen : DEFAULT_PREFS.hideInFullscreen,
      batterySaver: typeof stored?.batterySaver === 'boolean' ? stored.batterySaver : DEFAULT_PREFS.batterySaver,
      quietAtNight: typeof stored?.quietAtNight === 'boolean' ? stored.quietAtNight : DEFAULT_PREFS.quietAtNight,
      reactToDesktop: typeof stored?.reactToDesktop === 'boolean' ? stored.reactToDesktop : DEFAULT_PREFS.reactToDesktop,
      frameRate: FRAME_RATES.includes(stored?.frameRate as PetFrameRate) ? stored!.frameRate! : DEFAULT_PREFS.frameRate,
      pose: PET_POSES.includes(stored?.pose as PetPose) ? stored!.pose! : DEFAULT_PREFS.pose,
      openAtStart: typeof stored?.openAtStart === 'boolean' ? stored.openAtStart : DEFAULT_PREFS.openAtStart,
      eventRemarks: typeof stored?.eventRemarks === 'boolean' ? stored.eventRemarks : DEFAULT_PREFS.eventRemarks,
      speakRemarks: typeof stored?.speakRemarks === 'boolean' ? stored.speakRemarks : DEFAULT_PREFS.speakRemarks,
      commentPrograms: typeof stored?.commentPrograms === 'boolean' ? stored.commentPrograms : DEFAULT_PREFS.commentPrograms,
      ambientLight: typeof stored?.ambientLight === 'boolean' ? stored.ambientLight : DEFAULT_PREFS.ambientLight,
      desktopLipSync: typeof stored?.desktopLipSync === 'boolean' ? stored.desktopLipSync : DEFAULT_PREFS.desktopLipSync,
      ignoredApps: Array.isArray(stored?.ignoredApps)
        ? stored.ignoredApps.filter((a): a is string => typeof a === 'string' && a.length > 0 && a.length <= 128).slice(0, 64)
        : [],
      needs: typeof stored?.needs === 'boolean' ? stored.needs : DEFAULT_PREFS.needs,
      knocks: typeof stored?.knocks === 'boolean' ? stored.knocks : DEFAULT_PREFS.knocks,
      habits: typeof stored?.habits === 'boolean' ? stored.habits : DEFAULT_PREFS.habits,
      innerLife: typeof stored?.innerLife === 'boolean' ? stored.innerLife : DEFAULT_PREFS.innerLife,
      thoughts: typeof stored?.thoughts === 'boolean' ? stored.thoughts : DEFAULT_PREFS.thoughts,
      sounds: typeof stored?.sounds === 'number' ? Math.min(100, Math.max(0, stored.sounds)) : DEFAULT_PREFS.sounds,
      knockMemories: typeof stored?.knockMemories === 'boolean' ? stored.knockMemories : DEFAULT_PREFS.knockMemories,
      guestChat: typeof stored?.guestChat === 'boolean' ? stored.guestChat : DEFAULT_PREFS.guestChat,
      company: typeof stored?.company === 'boolean' ? stored.company : DEFAULT_PREFS.company,
      breakReminder: typeof stored?.breakReminder === 'boolean' ? stored.breakReminder : DEFAULT_PREFS.breakReminder,
      focusMode: typeof stored?.focusMode === 'boolean' ? stored.focusMode : DEFAULT_PREFS.focusMode,
      chasePointer: typeof stored?.chasePointer === 'boolean' ? stored.chasePointer : DEFAULT_PREFS.chasePointer,
      props: typeof stored?.props === 'boolean' ? stored.props : DEFAULT_PREFS.props,
      traces: typeof stored?.traces === 'boolean' ? stored.traces : DEFAULT_PREFS.traces,
      weather: typeof stored?.weather === 'boolean' ? stored.weather : DEFAULT_PREFS.weather,
      weatherCity: typeof stored?.weatherCity === 'string' ? stored.weatherCity.slice(0, 80) : DEFAULT_PREFS.weatherCity,
      nudgeWindows: typeof stored?.nudgeWindows === 'boolean' ? stored.nudgeWindows : DEFAULT_PREFS.nudgeWindows,
      ragdoll: typeof stored?.ragdoll === 'boolean' ? stored.ragdoll : DEFAULT_PREFS.ragdoll,
      wakeWord: typeof stored?.wakeWord === 'boolean' ? stored.wakeWord : DEFAULT_PREFS.wakeWord,
      wakePhrase: typeof stored?.wakePhrase === 'string' ? stored.wakePhrase.slice(0, 60) : DEFAULT_PREFS.wakePhrase,
      figures: Object.fromEntries(
        Object.entries(stored?.figures ?? {}).filter((entry): entry is [string, PetFigureKind] => PET_FIGURES.includes(entry[1])),
      ),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/** Whether the pet's switches were ever saved (it was open once, or the user changed some). */
export function petIsSetUp(): boolean {
  try {
    return localStorage.getItem(PREFS_KEY) !== null;
  } catch {
    return true;
  }
}

export function savePetPrefs(prefs: PetPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Only a convenience: the defaults apply next time.
  }
}

const FRAMING_KEY = 'otakusoul.desktopPetFraming';

function loadFramings(): Record<string, PetFraming> {
  try {
    const stored = JSON.parse(localStorage.getItem(FRAMING_KEY) ?? 'null') as unknown;
    return stored && typeof stored === 'object' ? (stored as Record<string, PetFraming>) : {};
  } catch {
    return {};
  }
}

const clampTo = ([min, max]: [number, number], value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** The pet's framing of this model (avatar manager), or the default one. */
export function loadPetFraming(modelPath: string): PetFraming {
  const stored = loadFramings()[modelPath];
  return {
    zoom: clampTo(PET_ZOOM_RANGE, stored?.zoom, DEFAULT_PET_FRAMING.zoom),
    lift: clampTo(PET_LIFT_RANGE, stored?.lift, DEFAULT_PET_FRAMING.lift),
  };
}

/** Saves a model's framing; the default one is not kept. */
export function savePetFraming(modelPath: string, framing: PetFraming) {
  if (!modelPath) return;
  try {
    const framings = loadFramings();
    if (framing.zoom === DEFAULT_PET_FRAMING.zoom && framing.lift === DEFAULT_PET_FRAMING.lift) delete framings[modelPath];
    else framings[modelPath] = framing;
    localStorage.setItem(FRAMING_KEY, JSON.stringify(framings));
  } catch {
    // Only a convenience: the pet then shows the model with the default framing.
  }
}

/** Is this webview the pet window (`index.html?pet=true`)? */
export const isPetWindow = () =>
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('pet') === 'true';

/** Moods offered in the pet's menu (GoEmotions names). */
export const PET_MOODS = ['joy', 'love', 'amusement', 'surprise', 'curiosity', 'embarrassment', 'sadness', 'anger', 'neutral'] as const;

/** The pet's global shortcuts: show and hide it, talk with it. */
export type PetShortcutKey = 'toggle' | 'talk';

/** One of the pet's global shortcuts as the backend reports it. */
export interface PetShortcut {
  shortcut: string;
  default: string;
  /** False when another program holds the combination. */
  registered: boolean;
}

type KeyLike = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>;

const MODIFIER_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)$/;
const NAMED_KEYS = /^(Space|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Insert|Delete|F([1-9]|1\d|2[0-4]))$/;

/**
 * The key combination of a key press as a shortcut string (`Control+Alt+KeyP` style as the
 * global-shortcut plugin reads it). Null while only modifiers are held, no modifier besides
 * Shift is held (that would swallow normal typing) or the key cannot be a shortcut.
 */
export function acceleratorFromKey(event: KeyLike): string | null {
  if (MODIFIER_CODES.test(event.code)) return null;
  if (!event.ctrlKey && !event.altKey && !event.metaKey) return null;
  const letter = /^Key([A-Z])$/.exec(event.code)?.[1] ?? /^Digit(\d)$/.exec(event.code)?.[1];
  const key = letter ?? (NAMED_KEYS.test(event.code) ? event.code : null);
  if (!key) return null;
  const parts = [event.ctrlKey && 'Control', event.altKey && 'Alt', event.shiftKey && 'Shift', event.metaKey && 'Super'];
  return [...parts.filter(Boolean), key].join('+');
}

/** A shortcut string for display ("Ctrl+Alt+Shift+P"). */
export function formatAccelerator(accelerator: string, mac = /Mac/i.test(navigator.platform)): string {
  return accelerator
    .replace(/CommandOrControl|CmdOrCtrl/gi, mac ? 'Cmd' : 'Ctrl')
    .replace(/Control/g, 'Ctrl')
    .replace(/(Super|Meta)/g, mac ? 'Cmd' : 'Win')
    .replace(/Alt/g, mac ? 'Option' : 'Alt');
}

/**
 * A message the character wrote on their own, announced by the open desktop pet: it greets and
 * shows the text in its bubble (a click opens the chat). False when no pet is open or it has
 * its bubbles off, so the caller knows only a notification reaches the user.
 */
export async function announceOnPet(content: string, chat: NonNullable<PetSay['chat']>): Promise<boolean> {
  const { useAppStore } = await import('../store/useAppStore');
  if (!useAppStore.getState().companionState?.overlay_active || !loadPetPrefs().chatBubbles) return false;
  const text = bubbleText(content);
  if (!text) return false;
  return emitTo(PET_LABEL, PET_SAY_EVENT, { text, chat } satisfies PetSay).then(
    () => true,
    () => false,
  );
}

const PARTS_KEY = 'otakusoul.desktopPetHiddenParts';
const ACCESSORIES_KEY = 'otakusoul.desktopPetAccessories';

/** The mesh names the user hid for each model (clothes, accessories). */
function loadAllHiddenParts(): Record<string, string[]> {
  return loadPerModel(PARTS_KEY);
}

/** A list of names per model path, as stored under `key`. */
function loadPerModel(key: string): Record<string, string[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object') return {};
    return Object.fromEntries(
      Object.entries(raw as Record<string, unknown>).map(([model, names]) => [
        model,
        Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string').slice(0, 200) : [],
      ]),
    );
  } catch {
    return {};
  }
}

export function loadHiddenParts(model: string): string[] {
  return loadAllHiddenParts()[model] ?? [];
}

export function saveHiddenParts(model: string, names: string[]) {
  savePerModel(PARTS_KEY, model, names);
}

function savePerModel(key: string, model: string, names: string[]) {
  try {
    const all = loadPerModel(key);
    if (names.length > 0) all[model] = names;
    else delete all[model];
    localStorage.setItem(key, JSON.stringify(all));
  } catch {
    // Only a convenience: the parts show again (the accessories come off) next time.
  }
}

/** The accessories (hub ids) the model wears as the desktop pet. */
export function loadWornAccessories(model: string): string[] {
  return loadPerModel(ACCESSORIES_KEY)[model] ?? [];
}

const ACCESSORIES_EVENT = 'otakusoul-accessories';
const FIT_KEY = 'otakusoul.desktopPetAccessoryFit';

/**
 * How an accessory sits on one figure, in head units (1 = head bone to top of head): `lift` up,
 * `forward` towards the face, `size` as a factor. Nothing stored: as modelled.
 */
export interface AccessoryFit {
  lift: number;
  forward: number;
  size: number;
}

export const DEFAULT_FIT: AccessoryFit = { lift: 0, forward: 0, size: 1 };

/** What the user may set (a hat on tall hair, glasses on a small head). */
export const FIT_LIMITS = {
  lift: [-1, 1.5],
  forward: [-0.6, 0.6],
  size: [0.5, 2],
} as const satisfies Record<keyof AccessoryFit, readonly [number, number]>;

const clampFit = (value: unknown, key: keyof AccessoryFit): number => {
  const [low, high] = FIT_LIMITS[key];
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : DEFAULT_FIT[key];
};

/** A stored fit, checked; anything odd falls back to the default. */
export function sanitizeFit(raw: unknown): AccessoryFit {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { lift: clampFit(value.lift, 'lift'), forward: clampFit(value.forward, 'forward'), size: clampFit(value.size, 'size') };
}

const sameFit = (a: AccessoryFit, b: AccessoryFit) => a.lift === b.lift && a.forward === b.forward && a.size === b.size;

function loadAllFits(): Record<string, Record<string, unknown>> {
  try {
    const raw = JSON.parse(localStorage.getItem(FIT_KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' ? (raw as Record<string, Record<string, unknown>>) : {};
  } catch {
    return {};
  }
}

/** How the accessory `id` sits on the model (the default when never adjusted). */
export function loadAccessoryFit(model: string, id: string): AccessoryFit {
  return sanitizeFit(loadAllFits()[model]?.[id]);
}

/** Stores how the accessory `id` sits on the model; the default removes the entry. */
export function saveAccessoryFit(model: string, id: string, fit: AccessoryFit) {
  try {
    const all = loadAllFits();
    const perModel = { ...(all[model] ?? {}) };
    const clean = sanitizeFit(fit);
    if (sameFit(clean, DEFAULT_FIT)) delete perModel[id];
    else perModel[id] = clean;
    if (Object.keys(perModel).length > 0) all[model] = perModel;
    else delete all[model];
    localStorage.setItem(FIT_KEY, JSON.stringify(all));
  } catch {
    // Only a convenience: it sits as modelled next time.
  }
  window.dispatchEvent(new CustomEvent<string>(ACCESSORIES_EVENT, { detail: model }));
}

export function saveWornAccessories(model: string, ids: string[]) {
  savePerModel(ACCESSORIES_KEY, model, ids);
  // `storage` only reaches the other windows; this one hears it from here.
  window.dispatchEvent(new CustomEvent<string>(ACCESSORIES_EVENT, { detail: model }));
}

/** The accessory's file is gone: every figure takes it off. */
export function takeOffEverywhere(id: string) {
  for (const [model, ids] of Object.entries(loadPerModel(ACCESSORIES_KEY))) {
    if (ids.includes(id)) saveWornAccessories(model, ids.filter((worn) => worn !== id));
  }
}

/**
 * Calls `listener` when what a model wears (or how it sits) changes, here or in another window (the model, or
 * `undefined` when it is not known which). Returns the function that stops listening.
 */
export function onWornAccessoriesChange(listener: (model: string | undefined) => void): () => void {
  const here = (event: Event) => listener((event as CustomEvent<string>).detail);
  const elsewhere = (event: StorageEvent) => {
    if (event.key === ACCESSORIES_KEY || event.key === FIT_KEY || event.key === null) listener(undefined);
  };
  window.addEventListener(ACCESSORIES_EVENT, here);
  window.addEventListener('storage', elsewhere);
  return () => {
    window.removeEventListener(ACCESSORIES_EVENT, here);
    window.removeEventListener('storage', elsewhere);
  };
}

/** `names` with `name` added or removed. */
export const toggledPart = (names: readonly string[], name: string): string[] =>
  names.includes(name) ? names.filter((n) => n !== name) : [...names, name];

const GUEST_KEY = 'otakusoul.desktopPetGuestCharacter';
const guestListeners = new Set<() => void>();

/** Guest choice: the invited character of the open group chat, shown and hidden with it. */
export const GUEST_FROM_GROUP = '@group';

/** The id of the character shown as guest pet ('' = none chosen, or `GUEST_FROM_GROUP`). */
export function loadGuestCharacter(): string {
  try {
    return localStorage.getItem(GUEST_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveGuestCharacter(id: string) {
  try {
    if (id) localStorage.setItem(GUEST_KEY, id);
    else localStorage.removeItem(GUEST_KEY);
  } catch {
    // Only a convenience: the choice is lost at the next start.
  }
  for (const listener of guestListeners) listener();
}

/** Calls `listener` whenever the guest character changes; returns the stop function. */
export function onGuestCharacterChange(listener: () => void): () => void {
  guestListeners.add(listener);
  return () => guestListeners.delete(listener);
}

/**
 * Listens to events addressed to this pet window only. A listener without target also hears what
 * is sent to other windows (Tauri hands every `emit_to` to the untargeted listeners of all
 * webviews), so with two pets each would take the other's state, cursor and music. The target is
 * the window's own label.
 */
export const listenOwn = <T>(event: string, handler: (event: { payload: T }) => void) => {
  let label: string | undefined;
  try {
    label = getCurrentWindow().label;
  } catch {
    // Outside a Tauri window (unit tests): no target.
  }
  // Only the real pet windows are scoped: a test window showing the pet interface (label `main`) is
  // fed by plain `emit`, which labelled listeners do not hear.
  const scoped = label === PET_LABEL || label === GUEST_LABEL || label === BALL_LABEL || label === PICKER_LABEL;
  return listen<T>(event, handler, scoped ? { target: label } : undefined);
};
