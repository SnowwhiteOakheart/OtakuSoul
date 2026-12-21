import type React from 'react';
import { emitTo } from '@tauri-apps/api/event';
import {
  Activity,
  AlarmClock,
  AppWindow,
  Box,
  Camera,
  Clipboard,
  Cookie,
  Crop,
  Crown,
  Download,
  Drama,
  Eye,
  Hand,
  Heart,
  ImageIcon,
  MessageCircle,
  Mic,
  Music,
  PanelLeftOpen,
  PersonStanding,
  Repeat,
  Settings2,
  Shuffle,
  Smile,
  Timer,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  FRAME_RATES,
  PET_FIGURES,
  PET_MOODS,
  PET_PICK_EMOTION_EVENT,
  PET_PRESETS,
  petFigurePath,
  petFigurePaths,
  type PetFigureKind,
  type PetPrefs,
  type PetState,
  type PetSize,
} from '../../../services/desktopPet';
import type { MotionPackItem } from '../../../types/generated/MotionPackItem';
import type { TranslationKey } from '../../../i18n';
import { danceLabel, type DanceClip } from '../../../utils/dances';
import { whenLabel, type PetAlarm } from '../petAlarms';
import { LIVELINESS } from './petTemperament';
import { PET_FOODS, type PetFood } from '../petFood';
import type { PetUnlock } from '../petUnlocks';
import type { PetLookTarget } from './usePetLook';
import type { PetLookTargets } from './usePetMenuContext';
import { minutesLeft, TIMER_PRESETS_MIN, type PetTimerState } from '../petTimer';

/** A menu longer than this is unusable; models with more parts show the first ones. */
export const MAX_MENU_PARTS = 30;
/** More dances than this do not fit the ring's arc; the settings card lists them all. */
export const MAX_RING_DANCES = 6;

const TITLE_CHARS = 28;
const shortTitle = (title: string) => (title.length > TITLE_CHARS ? `${title.slice(0, TITLE_CHARS - 1).trimEnd()}…` : title);

/** One entry of the pet's menu: a sector of the ring (with a sub arc) or a native menu item. */
export interface PetMenuItem {
  id: string;
  label: string;
  /** Drawn in the ring; without one, `glyph` (an emoji or a short text). */
  icon?: LucideIcon;
  glyph?: string;
  checked?: boolean;
  enabled?: boolean;
  /** Something that runs now (e.g. minutes left), shown on the sector. */
  badge?: string;
  action?: () => void;
  children?: PetMenuItem[];
}

export type PetSetting =
  | {
      kind: 'toggle';
      id: string;
      label: string;
      checked: boolean;
      enabled?: boolean;
      set: (on: boolean) => void;
    }
  | {
      kind: 'choice';
      id: string;
      label: string;
      value: string | number;
      options: { value: string | number; label: string; enabled?: boolean }[];
      set: (value: string | number) => void;
    };

export interface PetSettingGroup {
  id: string;
  title: string;
  items: PetSetting[];
}

/** Programs the pet steps back for: the last one in front to add, the ignored ones to allow again. */
export interface PetIgnoredApps {
  lastApp: string;
  ignored: string[];
  ignore: (name: string) => void;
  allow: (name: string) => void;
}

export interface PetParts {
  names: string[];
  hidden: string[];
  toggle: (name: string) => void;
  /** Downloaded accessories (hub) it can put on, those worn, and putting one on or off. */
  accessories: { id: string; name: string }[];
  worn: string[];
  toggleAccessory: (id: string) => void;
}

export interface PetDance {
  name: string;
  label: string;
  chosen: boolean;
  start: () => void;
}

export interface PetMenuModel {
  title: string;
  /** The ring's sectors (in the native menu the first items). */
  actions: PetMenuItem[];
  /** The switches; in the ring behind "More" (the settings card). */
  settings: PetSettingGroup[];
  apps: PetIgnoredApps;
  parts: PetParts;
  /** Every dance of the figure, to choose from (a single one needs no choice). */
  dances: PetDance[];
  openApp: () => void;
  hide: () => void;
}

export interface PetMenuArgs {
  pet: PetState | null;
  prefs: PetPrefs;
  statusOpen: boolean;
  canSit: boolean;
  currentHeight: number;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  tEmotion: (emotion: string) => string;
  openCompose: () => void;
  /** Talking with it by microphone right now (the main window listens). */
  talking: boolean;
  toggleTalk: () => void;
  pat: () => void;
  /** Rock-paper-scissors (not for the guest). */
  playRps?: () => void;
  /** The shell game at the pet. */
  playShells?: () => void;
  /** Hide and seek (only with the desktop physics). */
  playHide?: () => void;
  parts: string[];
  hiddenParts: string[];
  togglePart: (name: string) => void;
  accessories: { id: string; name: string }[];
  wornAccessories: string[];
  toggleAccessory: (id: string) => void;
  /** Takes off everything worn at once. */
  undress: () => void;
  /** What the bond brought this figure so far (none: no entry), the blossom worn, and doing one. */
  unlocks?: PetUnlock[];
  blossom?: boolean;
  playUnlock?: (unlock: PetUnlock) => void;
  /** The figure's dances (none: no entry), whether it dances now, and the one chosen (null: any). */
  dances: DanceClip[];
  dancing: boolean;
  danceChoice: string | null;
  startDance: (clip: DanceClip | null) => void;
  stopDance: () => void;
  peeking: boolean;
  startPeek: () => void;
  endPeek: () => void;
  feeding: boolean;
  /** The toy ball lies on the desktop. */
  ballOut: boolean;
  toggleBall: () => void;
  /** Its favourite food once the user found it out (marked with a heart). */
  favoriteFood?: PetFood['id'] | null;
  startFeeding: (food: PetFood) => void;
  stopFeeding: () => void;
  /** The running pomodoro. */
  timer: PetTimerState | null;
  /** The user's alarms, the next one first. */
  alarms: PetAlarm[];
  /** The app's language (times of day). */
  language: string;
  startTimer: (minutes: number) => void;
  startPomodoro: () => void;
  stopPomodoro: () => void;
  /** Opens the alarm card, from the ring and from the native menu. */
  openAlarms: () => void;
  /** Offered when the 3D figure lacks walking or sitting motions. */
  motionPack: MotionPackItem | null;
  loadMotionPack: (pack: MotionPackItem) => void;
  /** The program in front before the menu opened (the pet itself never counts). */
  lastApp: string;
  setStatusOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPrefs: React.Dispatch<React.SetStateAction<PetPrefs>>;
  resizeTo: (wanted: number) => void;
  /** What can be shown besides the whole screen (`null` window: none was in front yet). */
  lookTargets: PetLookTargets;
  look: (target: PetLookTarget) => void;
  readClipboard: () => void;
  /** Opens the settings card (ring only; the native menu shows the switches itself). */
  openSettings: () => void;
  openApp: () => void;
  hide: () => void;
}

/** A face for each mood in the ring (the label says it in words). */
const MOOD_GLYPHS: Record<(typeof PET_MOODS)[number], string> = {
  joy: '😊',
  love: '🥰',
  amusement: '😄',
  surprise: '😮',
  curiosity: '🤔',
  embarrassment: '😳',
  sadness: '😢',
  anger: '😠',
  neutral: '😐',
};

const SIZES: { key: PetSize; label: TranslationKey; glyph: string }[] = [
  { key: 'small', label: 'pet.sizeSmall', glyph: 'S' },
  { key: 'medium', label: 'pet.sizeMedium', glyph: 'M' },
  { key: 'large', label: 'pet.sizeLarge', glyph: 'L' },
];

const KIND_ICONS: Record<PetFigureKind, LucideIcon> = { '3d': Box, live2d: Drama, picture: ImageIcon };

/** The pet's on/off switches. */
type PetSwitch = { [K in keyof PetPrefs]: PetPrefs[K] extends boolean ? K : never }[keyof PetPrefs];

/** Time left for the ring's badge: minutes, from 100 on whole hours. */
const shortLeft = (ms: number) => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return minutes < 100 ? String(minutes) : `${Math.round(minutes / 60)}h`;
};

/** Builds the pet's whole menu once; the ring, the settings card and the native menu all show it. */
export function buildPetMenu(a: PetMenuArgs): PetMenuModel {
  const { t, prefs, pet } = a;
  const toggle = (key: PetSwitch, label: TranslationKey, enabled = true): PetSetting => ({
    kind: 'toggle',
    id: key,
    label: t(label),
    checked: !!prefs[key],
    enabled,
    set: (on) => a.setPrefs((p) => ({ ...p, [key]: on })),
  });

  const dances: PetDance[] =
    a.dances.length > 1
      ? a.dances.map((clip) => ({
          name: clip.name,
          label: danceLabel(clip.name),
          chosen: a.dancing && a.danceChoice === clip.name,
          start: () => a.startDance(clip),
        }))
      : [];
  const danceStop: PetMenuItem[] = a.dancing ? [{ id: 'dance-stop', label: t('pet.danceStop'), icon: X, action: a.stopDance }] : [];
  const danceItems: PetMenuItem[] =
    a.dances.length === 0
      ? []
      : dances.length === 0
        ? // One dance: nothing to choose.
          [
            a.dancing
              ? { id: 'dance', label: t('pet.danceStop'), icon: Music, checked: true, action: a.stopDance }
              : { id: 'dance', label: t('pet.dance'), icon: Music, action: () => a.startDance(a.dances[0]!) },
          ]
        : [
            {
              id: 'dance',
              label: t('pet.dance'),
              icon: Music,
              children: [
                { id: 'dance-any', label: t('pet.danceAny'), icon: Shuffle, checked: a.dancing && a.danceChoice === null, action: () => a.startDance(null) },
                ...dances.slice(0, MAX_RING_DANCES).map((dance, i) => ({
                  id: `dance-${dance.name}`,
                  label: dance.label,
                  glyph: String(i + 1),
                  checked: dance.chosen,
                  action: dance.start,
                })),
                ...(dances.length > MAX_RING_DANCES ? [{ id: 'dance-more', label: t('pet.danceMore'), icon: Settings2, action: a.openSettings }] : []),
                ...danceStop,
              ],
            },
          ];

  const paths = pet && petFigurePaths(pet);
  const kinds = PET_FIGURES.filter((kind) => paths?.[kind]);
  const shownKind = kinds.find((kind) => pet && paths?.[kind] === petFigurePath(pet, prefs));
  const showAs = (kind: PetFigureKind) =>
    pet && a.setPrefs((p) => ({ ...p, figures: { ...p.figures, [pet.characterId]: kind } }));

  const nextEnd = Math.min(a.timer?.endsAt ?? Infinity, a.alarms[0]?.at ?? Infinity);
  const actions: PetMenuItem[] = [
    { id: 'compose', label: t('pet.compose'), icon: MessageCircle, action: a.openCompose },
    { id: 'talk', label: t(a.talking ? 'pet.talkStop' : 'pet.talk'), icon: Mic, checked: a.talking, action: a.toggleTalk },
    { id: 'pat', label: t('pet.pat'), icon: Hand, action: a.pat },
    {
      id: 'ball',
      label: t(a.ballOut ? 'pet.ballAway' : 'pet.ballPlay'),
      glyph: '🏐',
      enabled: prefs.physics && prefs.idleActions,
      action: a.toggleBall,
    },
    ...(a.playRps ? [{ id: 'rps', label: t('pet.rps'), glyph: '✌️', action: a.playRps }] : []),
    ...(a.playShells ? [{ id: 'shells', label: t('pet.shells'), glyph: '🥤', action: a.playShells }] : []),
    ...(a.playHide ? [{ id: 'hide', label: t('pet.hide.menu'), glyph: '🙈', action: a.playHide }] : []),
    ...danceItems,
    ...(a.unlocks?.length
      ? [
          {
            id: 'together',
            label: t('pet.unlock.menu'),
            icon: Heart,
            children: a.unlocks.map((unlock) => ({
              id: `unlock-${unlock.id}`,
              label: t(`pet.unlock.${unlock.id}`),
              glyph: unlock.glyph,
              checked: unlock.id === 'blossom' ? !!a.blossom : undefined,
              action: () => a.playUnlock?.(unlock),
            })),
          },
        ]
      : []),
    {
      id: 'feed',
      label: t('pet.feed'),
      icon: Cookie,
      children: [
        ...PET_FOODS.map((food) => ({
          id: `feed-${food.id}`,
          label:
            food.id === a.favoriteFood
              ? t('pet.foodFavorite', { food: t(`pet.food.${food.id}` as TranslationKey) })
              : t(`pet.food.${food.id}` as TranslationKey),
          glyph: food.emoji,
          action: () => a.startFeeding(food),
        })),
        ...(a.feeding ? [{ id: 'feed-stop', label: t('pet.feedStop'), icon: X, action: a.stopFeeding }] : []),
      ],
    },
    {
      id: 'timer',
      label: a.timer
        ? t('pet.timerRunning', {
            phase: t(`pet.timerPhase.${a.timer.phase}` as TranslationKey),
            minutes: minutesLeft(a.timer, Date.now()),
          })
        : a.alarms[0]
          ? t('pet.alarmNext', { when: whenLabel(a.alarms[0].at, Date.now(), a.language) })
          : t('pet.timer'),
      icon: Timer,
      badge: nextEnd === Infinity ? undefined : shortLeft(nextEnd - Date.now()),
      children: [
        ...TIMER_PRESETS_MIN.map((minutes) => ({
          id: `timer-${minutes}`,
          label: t('pet.timerMinutes', { minutes }),
          glyph: String(minutes),
          action: () => a.startTimer(minutes),
        })),
        { id: 'pomodoro', label: t('pet.pomodoro'), icon: Repeat, action: a.startPomodoro },
        ...(a.timer ? [{ id: 'timer-stop', label: t('pet.timerStop'), icon: X, action: a.stopPomodoro }] : []),
        { id: 'alarms', label: t('pet.alarmNew'), icon: AlarmClock, action: a.openAlarms },
      ],
    },
    {
      id: 'mood',
      label: t('pet.mood'),
      icon: Smile,
      children: PET_MOODS.map((mood) => ({
        id: `mood-${mood}`,
        label: t('pet.moodPick', { mood: a.tEmotion(mood) }),
        glyph: MOOD_GLYPHS[mood],
        checked: pet?.emotion === mood,
        action: () => void emitTo('main', PET_PICK_EMOTION_EVENT, mood).catch(() => {}),
      })),
    },
    {
      id: 'look',
      label: t('pet.lookGroup'),
      icon: Eye,
      children: [
        { id: 'screen', label: t('pet.lookAtScreen'), icon: Camera, action: () => a.look('screen') },
        ...(a.lookTargets.window
          ? [{ id: 'window', label: t('pet.lookAtWindow', { title: shortTitle(a.lookTargets.window.title) }), icon: AppWindow, action: () => a.look('window') }]
          : []),
        ...(a.lookTargets.area ? [{ id: 'area', label: t('pet.lookAtArea'), icon: Crop, action: () => a.look('area') }] : []),
        { id: 'webcam', label: t('pet.lookAtMe'), icon: Video, action: () => a.look('webcam') },
        { id: 'clipboard', label: t('pet.readClipboard'), icon: Clipboard, action: a.readClipboard },
        {
          id: 'status',
          label: t(a.statusOpen ? 'pet.hideStatus' : 'pet.showStatus'),
          icon: Activity,
          checked: a.statusOpen,
          action: () => a.setStatusOpen((open) => !open),
        },
        a.peeking
          ? { id: 'peek', label: t('pet.peekEnd'), icon: PanelLeftOpen, checked: true, action: a.endPeek }
          : { id: 'peek', label: t('pet.peek'), icon: PanelLeftOpen, enabled: prefs.physics, action: a.startPeek },
      ],
    },
    {
      id: 'figure',
      label: t('pet.figureGroup'),
      icon: PersonStanding,
      children: [
        ...SIZES.map(({ key, label, glyph }) => ({
          id: `size-${key}`,
          label: `${t('pet.size')}: ${t(label)}`,
          glyph,
          checked: a.currentHeight === PET_PRESETS[key],
          action: () => a.resizeTo(PET_PRESETS[key]),
        })),
        // What it is shown as: only the kinds this character has.
        ...(kinds.length > 1
          ? kinds.map((kind) => ({
              id: `kind-${kind}`,
              label: t(`pet.figure.${kind}`),
              icon: KIND_ICONS[kind],
              checked: shownKind === kind,
              action: () => showAs(kind),
            }))
          : []),
        // The way to take a hat off again must not hide at the end of the settings.
        ...(a.accessories.length > 0
          ? [{ id: 'accessories', label: t('avatars.accessories'), icon: Crown, action: a.openSettings }]
          : []),
        ...(a.blossom || a.accessories.some(({ id }) => a.wornAccessories.includes(id))
          ? [{ id: 'undress', label: t('accessories.takeOffAll'), icon: X, action: a.undress }]
          : []),
        ...(a.motionPack
          ? [{ id: 'motions', label: t('pet.loadMotions'), icon: Download, action: () => a.loadMotionPack(a.motionPack!) }]
          : []),
      ],
    },
    { id: 'more', label: t('pet.more'), icon: Settings2, action: a.openSettings },
  ];

  const settings: PetSettingGroup[] = [
    {
      id: 'motion',
      title: t('pet.groupMotion'),
      items: [
        toggle('physics', 'pet.physics'),
        toggle('rideWindows', 'pet.rideWindows', prefs.physics),
        // Free, physical falls need the VRM figure's own poses.
        toggle('ragdoll', 'pet.ragdoll', a.canSit),
        toggle('idleActions', 'pet.idleActions'),
        {
          kind: 'choice',
          id: 'liveliness',
          label: t('pet.liveliness'),
          value: prefs.liveliness,
          options: LIVELINESS.map((value) => ({ value, label: t(`pet.liveliness.${value}`), enabled: prefs.idleActions })),
          set: (liveliness) => a.setPrefs((p) => ({ ...p, liveliness: liveliness as PetPrefs['liveliness'] })),
        },
        {
          kind: 'choice',
          id: 'pose',
          label: t('pet.pose'),
          value: prefs.pose,
          options: [
            { value: 'auto', label: t('pet.poseAuto') },
            { value: 'stand', label: t('pet.poseStand') },
            // Sitting on the ground needs a VRM figure (its own pose).
            { value: 'sit', label: t('pet.poseSit'), enabled: a.canSit },
          ],
          set: (pose) => a.setPrefs((p) => ({ ...p, pose: pose as PetPrefs['pose'] })),
        },
      ],
    },
    {
      id: 'reactions',
      title: t('pet.groupReactions'),
      items: [
        toggle('chatBubbles', 'pet.chatBubbles'),
        toggle('reactToDesktop', 'pet.reactToDesktop'),
        toggle('eventRemarks', 'pet.eventRemarks'),
        toggle('speakRemarks', 'pet.speakRemarks'),
        toggle('wakeWord', 'pet.wakeWord'),
        toggle('commentPrograms', 'pet.commentPrograms'),
        toggle('desktopLipSync', 'pet.desktopLipSync'),
      ],
    },
    {
      id: 'life',
      title: t('pet.groupLife'),
      items: [
        toggle('needs', 'pet.needsPref'),
        toggle('knocks', 'pet.knocks', prefs.idleActions),
        toggle('knockMemories', 'pet.knockMemories', prefs.idleActions && prefs.knocks && prefs.chatBubbles),
        {
          kind: 'choice',
          id: 'sounds',
          label: t('pet.sounds'),
          value: prefs.sounds === 0 ? '0' : prefs.sounds <= 25 ? '20' : prefs.sounds <= 60 ? '40' : '90',
          options: [
            { value: '0', label: t('pet.soundsOff') },
            { value: '20', label: t('pet.soundsSoft') },
            { value: '40', label: t('pet.soundsNormal') },
            { value: '90', label: t('pet.soundsLoud') },
          ],
          set: (sounds) => a.setPrefs((p) => ({ ...p, sounds: Number(sounds) })),
        },
        toggle('company', 'pet.company', prefs.physics && prefs.idleActions),
        toggle('guestChat', 'pet.guestChat'),
        toggle('innerLife', 'pet.innerLife', prefs.idleActions),
        toggle('thoughts', 'pet.thoughts', prefs.idleActions && prefs.innerLife && prefs.chatBubbles),
        toggle('habits', 'pet.habits'),
        toggle('breakReminder', 'pet.breakReminder'),
        toggle('focusMode', 'pet.focusMode'),
        toggle('chasePointer', 'pet.chasePointer', prefs.physics),
        toggle('props', 'pet.propsPref'),
        toggle('traces', 'pet.traces'),
        // The place for the weather is typed in the app's Desktop-Pet tab.
        toggle('weather', 'pet.weather', prefs.weatherCity.trim().length > 0),
        toggle('nudgeWindows', 'pet.nudgeWindows', prefs.physics),
      ],
    },
    {
      id: 'display',
      title: t('pet.groupDisplay'),
      items: [
        {
          kind: 'choice',
          id: 'frameRate',
          label: t('pet.frameRate'),
          value: prefs.frameRate,
          options: FRAME_RATES.map((fps) => ({ value: fps, label: t('pet.frameRateValue', { fps }) })),
          set: (fps) => a.setPrefs((p) => ({ ...p, frameRate: fps as PetPrefs['frameRate'] })),
        },
        toggle('batterySaver', 'pet.batterySaver'),
        toggle('quietAtNight', 'pet.quietAtNight'),
        toggle('hideInFullscreen', 'pet.hideInFullscreen'),
        toggle('ambientLight', 'pet.ambientLight'),
      ],
    },
  ];

  return {
    title: pet?.characterName ?? t('pet.title'),
    actions,
    settings,
    apps: {
      lastApp: a.lastApp,
      ignored: prefs.ignoredApps,
      ignore: (name) =>
        a.setPrefs((p) => (p.ignoredApps.includes(name) ? p : { ...p, ignoredApps: [...p.ignoredApps, name] })),
      allow: (name) => a.setPrefs((p) => ({ ...p, ignoredApps: p.ignoredApps.filter((app) => app !== name) })),
    },
    parts: {
      names: a.parts.slice(0, MAX_MENU_PARTS),
      hidden: a.hiddenParts,
      toggle: a.togglePart,
      accessories: a.accessories,
      worn: a.wornAccessories,
      toggleAccessory: a.toggleAccessory,
    },
    dances,
    openApp: a.openApp,
    hide: a.hide,
  };
}
