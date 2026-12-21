import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { emitTo } from '@tauri-apps/api/event';
import type { TranslationKey } from '../../../i18n';
import { api } from '../../../services/api';
import { IS_GUEST_PET, PET_REMARK_EVENT, type PetPrefs, type PetRemark, type PetWeather } from '../../../services/desktopPet';
import { isNightHour } from '../../../utils/dayTime';
import type { PetBehavior, PetCue, PetMode } from '../petBehavior';
import {
  bondLevel,
  dayOf,
  care as careFor,
  eatMeal,
  emptyBond,
  knownFavorite,
  type Tastes,
  loadBond,
  parseBond,
  NEED_HINT,
  NEED_HINT_GAP_MS,
  needs,
  saveBond,
  storedBond,
  visit,
  type BondCare,
  type PetBondState,
  type Taste,
} from '../petBond';
import { PET_UNLOCKS, untold, type FigureCan, type UnlockId } from '../petUnlocks';
import type { PetFood } from '../petFood';
import { drift, ease, emptyMind, feelingAt, lived, OWN_DOING, thoughtWords, type MomentKind, type PetMind, type Urges } from './petMind';
import { knockGap, type Nature } from './petTemperament';
import { emptyHabits, expecting, favoriteSpot, favoriteThing, punctuality, spotUsed } from '../petHabits';
import { greetingFor, loadSeen, Presence, saveSeen, type Greeting } from '../petPresence';
import { answered, wantsToAsk, type RpsRivalry } from '../../../games/rpsMood';

type Translate = (key: TranslationKey, vars?: Record<string, string | number>) => string;

/** Needs, presence and the night are looked at this often (ms). */
const LIFE_TICK_MS = 30_000;
/** The input stamp (Windows) is read this often (ms). */
const INPUT_POLL_MS = 15_000;
/** The weather is asked again after this long (ms). */
const WEATHER_MS = 30 * 60_000;
/** Pointer moves count as activity at most this often (ms). */
const POINTER_ACTIVE_MS = 5000;
/** Its needs are written down at least this often (ms); moments at once. */
const MIND_SAVE_MS = 5 * 60_000;
/** The user moved something this recently (ms): news of the bond will be seen. */
const SEEN_MS = 60_000;
/** News of the bond count as told once they stood this long (ms); they come this long after other words. */
const READ_MS = 5000;
const AFTER_WORDS_MS = 2500;
/** From this level on a new day begins with the big heart instead of a bow. */
const HEART_LEVEL = PET_UNLOCKS.find((unlock) => unlock.id === 'heart')!.level;
/** A thought bubble comes at most this often (ms, random within). */
const THOUGHT_GAP_MS: [number, number] = [6 * 60_000, 14 * 60_000];

/** What this care is to it. */
const CARE_MOMENT: Record<BondCare, MomentKind | null> = {
  pat: 'petted',
  holdHand: 'petted',
  feed: 'fed',
  favorite: 'fed',
  highFive: 'played',
  play: 'played',
  pomodoro: null,
};

const GREETING_KEYS: Record<Greeting, TranslationKey[]> = {
  morning: ['pet.greetMorning1', 'pet.greetMorning2'],
  longAway: ['pet.greetLongAway'],
  newDay: ['pet.greetNewDay'],
  back: ['pet.greetBack1', 'pet.greetBack2'],
};

const PUNCTUAL_KEYS: Record<'usual' | 'early' | 'late', TranslationKey[]> = {
  usual: ['pet.greetUsual1', 'pet.greetUsual2'],
  early: ['pet.greetEarly'],
  late: ['pet.greetLate'],
};

interface UsePetLifeArgs {
  behavior: PetBehavior;
  prefs: PetPrefs;
  /** The character the pet shows ('' until known): the bond is kept per character. */
  characterKey: string;
  /** Where it stands on its ground (null while the physics rests), and the favourite place for its plans. */
  place: () => { x: number; support: string | null; span: [number, number] } | null;
  setSpot: (share: number | null) => void;
  /** What places on the ground mean to it, for its plans. */
  setFeeling: (of: ((share: number) => number) | null) => void;
  /** How soon it feels forgotten depends on its nature. */
  /** Who it is and what it likes to eat, by its card (`petCard.ts`). */
  nature: Nature;
  tastes: Tastes;
  away: boolean;
  say: (text: string, ms?: number) => void;
  tRef: React.RefObject<Translate>;
  speakingRef: React.RefObject<boolean>;
  /**
   * It wants to play rock-paper-scissors (or comes back after sulking): asks the user; false
   * when that cannot show now (another panel open).
   */
  /** What the shown figure allows (null: still loading, nothing is announced yet). */
  figure?: FigureCan | null;
  /** Whether a line of its own would be seen now (no menu or panel over it). */
  canTell?: () => boolean;
  /** Whether this line is still the last one it said (nothing took its place). */
  stillSays?: (text: string) => boolean;
  invite?: (kind: 'invite' | 'comeback') => boolean;
}

export interface PetLife {
  bond: PetBondState;
  /** Hunger and boredom now (0…1), as of the last look. */
  hunger: number;
  boredom: number;
  /** Its needs (null while its inner life is off or not begun), and what it thinks right now. */
  urges: Urges | null;
  thought: TranslationKey | null;
  /** Something it did by itself or that happened to it. */
  minded: (cue: PetCue) => void;
  night: boolean;
  sky: PetWeather['sky'] | null;
  favorite: PetFood['id'] | null;
  /** Care given (pat, high five …): bond points, and a level up is celebrated. */
  care: (kind: BondCare) => void;
  /** A meal eaten: how it went down (for the words after it). */
  meal: (food: PetFood['id']) => Taste;
  /** Its mode each tick: put down somewhere, it remembers the place. */
  settled: (mode: PetMode) => void;
  /** The pointer moved (counts as the user being here, also where no input stamp is read). */
  pointerMoved: () => void;
  /** Rock-paper-scissors kept in the bond; `played` a finished match (counts as play together). */
  saveRps: (rps: RpsRivalry, played: boolean) => void;
  /** The user's answer to its invitation ('none': it stopped waiting). */
  answerInvite: (answer: 'yes' | 'no' | 'none') => void;
  /** A meal pays the snack owed for a lost match: true when it did. */
  settleDebt: () => boolean;
  /** Puts the blossom on or off. */
  wearBlossom: (on: boolean) => void;
}

/**
 * The pet's everyday life with the user: the bond (per character, `petBond.ts`), hints at
 * hunger and boredom, greetings (a new day, back after a while), the break reminder after long
 * uninterrupted work (`petPresence.ts`), the night and, when switched on, the weather. The guest
 * pet only decorates: it keeps no bond and asks for no weather.
 */
export function usePetLife({ behavior, prefs, characterKey, nature, tastes, place, setSpot, setFeeling, away, say, tRef, speakingRef, invite, figure = null, canTell, stillSays }: UsePetLifeArgs): PetLife {
  const [bond, setBond] = useState<PetBondState>(emptyBond);
  const bondRef = useRef(bond);
  const keyRef = useRef('');
  const [view, setView] = useState(() => ({ hunger: 0, boredom: 0, urges: null as Urges | null, night: isNightHour(new Date().getHours()) }));
  const [thought, setThought] = useState<TranslationKey | null>(null);
  const nextThoughtAt = useRef(0);
  const mindSavedAt = useRef(0);
  const natureRef = useRef(nature);
  const tastesRef = useRef(tastes);
  useEffect(() => {
    natureRef.current = nature;
    tastesRef.current = tastes;
  }, [nature, tastes]);
  const [sky, setSky] = useState<PetWeather['sky'] | null>(null);
  const presence = useRef<Presence | null>(null);
  /** When this visit began (boredom counts from it) and when the next hint may come. */
  const sinceRef = useRef(0);
  const nextHintAt = useRef(0);
  /** When it was last noticed beyond the bond's times (a talk, its own knock), and its patience from then on (ms). */
  const noticedAt = useRef(0);
  const patience = useRef<number | null>(null);
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);
  const inviteRef = useRef(invite);
  useEffect(() => {
    inviteRef.current = invite;
  });
  const showing = useRef({ figure, canTell, stillSays, away });
  useEffect(() => {
    showing.current = { figure, canTell, stillSays, away };
  });
  /** A line about the bond is up right now. */
  const telling = useRef(false);
  /** The bond in the database is known (until then its cache may be behind). */
  const synced = useRef(false);
  /** When the input stamp last changed: it only asks to play while the user pauses a moment. */
  const inputAt = useRef(0);
  useEffect(() => {
    patience.current = null;
  }, [nature, prefs.liveliness]);
  const lastPointerActive = useRef(0);
  /** The day it waited for the user. */
  const waited = useRef('');
  const held = useRef(false);

  const store = useCallback(
    (given: PetBondState) => {
      // Switched off it forgets its habits.
      const { habits, innerLife } = prefsRef.current;
      const next = { ...given, ...(!habits && { habits: emptyHabits() }), ...(!innerLife && { mind: emptyMind() }) };
      bondRef.current = next;
      setSpot(favoriteSpot(next.habits));
      setBond(next);
      behavior.setAffection(bondLevel(next.points));
      if (keyRef.current) {
        saveBond(keyRef.current, next);
        // The database copy goes into backups and device sync.
        void api.savePetBond(keyRef.current, JSON.stringify(next)).catch(() => {});
      }
    },
    [behavior, setSpot],
  );

  /** `bond` with this place meaning more to it (2: put there, 1: something nice happened there). */
  const here = useCallback(
    (state: PetBondState, weight: number): PetBondState => {
      const at = place();
      if (!at || at.support !== null || at.span[1] - at.span[0] < 1) return state;
      return { ...state, habits: spotUsed(state.habits, (at.x - at.span[0]) / (at.span[1] - at.span[0]), weight) };
    },
    [place],
  );

  /** Its needs as of now; they steer what it does next. Writes them down now and then. */
  const feel = useCallback(
    (now: number): Urges | null => {
      if (!keyRef.current || !prefsRef.current.innerLife) {
        // Switched off: forgotten (once).
        if (keyRef.current && bondRef.current.mind.at > 0) store(bondRef.current);
        setFeeling(null);
        behavior.setUrges(null);
        return null;
      }
      const mind = drift(bondRef.current.mind, now, natureRef.current, behavior.resting);
      bondRef.current = { ...bondRef.current, mind };
      if (now - mindSavedAt.current >= MIND_SAVE_MS) {
        mindSavedAt.current = now;
        store(bondRef.current);
      }
      const urges: Urges = { ...mind.drives, hunger: needs(bondRef.current, now, sinceRef.current || now).hunger };
      behavior.setUrges(urges);
      setFeeling((share) => feelingAt(bondRef.current.mind, share, Date.now(), natureRef.current));
      setView((was) => ({ ...was, urges }));
      return urges;
    },
    [behavior, setFeeling, store],
  );

  /** `bond` after it lived through this here (no change while its inner life is off). */
  const went = useCallback(
    (state: PetBondState, kind: MomentKind | null): PetBondState => {
      if (!kind || !prefsRef.current.innerLife) return state;
      const at = place();
      const share = at && at.support === null && at.span[1] - at.span[0] >= 1 ? (at.x - at.span[0]) / (at.span[1] - at.span[0]) : null;
      return { ...state, mind: lived(state.mind, kind, Date.now(), share) };
    },
    [place],
  );

  const minded = useCallback(
    (cue: PetCue) => {
      if (IS_GUEST_PET || !keyRef.current || !prefsRef.current.innerLife) return;
      const now = Date.now();
      const keep = (kind: MomentKind) => {
        store(went(bondRef.current, kind));
        feel(now);
      };
      const eased = (by: Parameters<typeof ease>[1]) => {
        const mind: PetMind = ease(bondRef.current.mind, by);
        bondRef.current = { ...bondRef.current, mind };
        feel(now);
      };
      if (cue.kind === 'fell') keep(cue.thrown ? 'thrown' : 'fell');
      else if (cue.kind === 'give' && cue.home) keep('played');
      else if (cue.kind === 'socialOver' && !behavior.brokeOff) keep('friend');
      else if (cue.kind === 'planOver' && cue.plan === 'explore') keep('explored');
      else if (cue.kind === 'planOver') eased(OWN_DOING[cue.plan] ?? {});
      else if (cue.kind === 'thought') {
        const { key, felt } = thoughtWords(cue.thought);
        setThought(key);
        // Plans count once they are done.
        if (cue.thought.what === 'jump' || cue.thought.what === 'visit') eased(OWN_DOING[cue.thought.what] ?? {});
        const { thoughts, chatBubbles } = prefsRef.current;
        if (!felt || !thoughts || !chatBubbles || speakingRef.current || behavior.quiet || now < nextThoughtAt.current) return;
        const [min, max] = THOUGHT_GAP_MS;
        nextThoughtAt.current = now + min + Math.random() * (max - min);
        say(`💭 ${tRef.current(key)}`, 5000);
      }
    },
    [behavior, feel, say, speakingRef, store, tRef, went],
  );

  /**
   * Tells once what the bond brought (`petUnlocks.ts`) and shows it. When it could not be seen now
   * (speaking, in focus, a panel open, the figure still loading) or something took its place before
   * it could be read, it is told again later: false until it has been said.
   * `rose`: the level has just been reached. Someone who already was far on gets one line for all.
   */
  const tellUnlocks = useCallback(
    (rose = false): boolean => {
      const { figure: kind, canTell: seen, away: hidden } = showing.current;
      if (!keyRef.current || !synced.current || !kind || hidden || speakingRef.current || behavior.quiet || (seen && !seen()) || telling.current) return false;
      const state = bondRef.current;
      const fresh = untold(state, kind);
      if (!fresh) return true;
      const level = bondLevel(state.points);
      // Nothing this figure could show, and no level just reached: no word about it.
      if (fresh.length === 0 && !rose) {
        store({ ...state, announced: level });
        return true;
      }
      const tr = tRef.current;
      const names = fresh.map((unlock) => tr(`pet.unlock.${unlock.id}`));
      const single = level === state.announced + 1;
      const news = names.length === 0 ? '' : single ? tr('pet.unlock.new', { name: names[0]! }) : tr('pet.unlock.catchUp', { names: names.join(', ') });
      const line = [rose && tr('pet.bondUp', { level }), news].filter(Boolean).join(' ');
      behavior.levelUp(performance.now());
      say(line, news ? 10_000 : 6000);
      telling.current = true;
      const teller = keyRef.current;
      window.setTimeout(() => {
        telling.current = false;
        if (keyRef.current !== teller || showing.current.stillSays?.(line) === false) return;
        store({ ...bondRef.current, announced: Math.max(bondRef.current.announced, level) });
      }, READ_MS);
      const shown: UnlockId | undefined = single ? fresh[0]?.id : undefined;
      if (shown === 'blossom') store({ ...state, blossom: true });
      // It shows its new gesture once; tea waits until the user has time for it.
      if (shown === 'bow' || shown === 'heart' || shown === 'ourDance') window.setTimeout(() => behavior.treat(performance.now(), shown), 2600);
      return true;
    },
    [behavior, say, speakingRef, store, tRef],
  );
  /** A level has just been reached: told once the words (and voice) of what led to it are over. */
  const celebrateLevel = useCallback(
    (level: number | null) => {
      if (level === null) return;
      const attempt = (left: number) =>
        window.setTimeout(() => {
          if (!tellUnlocks(true) && left > 0) attempt(left - 1);
        }, AFTER_WORDS_MS);
      attempt(5);
    },
    [tellUnlocks],
  );

  /** The user is (back) here after `gap` ms: a new day counts, and it greets fitting to it. */
  const welcome = useCallback(
    (gap: number) => {
      if (IS_GUEST_PET || !keyRef.current) return;
      const now = Date.now();
      const timing = prefsRef.current.habits ? punctuality(bondRef.current.habits, now) : null;
      const visited = visit(bondRef.current, now);
      if (visited.newDay) store(visited.state);
      const greeting = greetingFor(visited.newDay, visited.away, gap, new Date(now).getHours());
      if (greeting && !speakingRef.current) {
        const level = bondLevel(visited.state.points);
        behavior.greet(performance.now(), level >= 3);
        // On a new day it notices when the user comes as usual, early or late.
        const keys = visited.newDay && greeting !== 'longAway' && timing ? PUNCTUAL_KEYS[timing] : GREETING_KEYS[greeting];
        const key = keys[Math.floor(Math.random() * keys.length)]!;
        say(tRef.current(key, { days: greeting === 'longAway' ? visited.away : visited.state.days }), 7000);
      }
      if (visited.newDay) window.setTimeout(() => favoriteSpot(bondRef.current.habits) !== null && behavior.settle(), 12_000);
      // A level reached by the new day shows after the greeting.
      if (visited.levelUp !== null) window.setTimeout(() => celebrateLevel(visited.levelUp), 2500);
      // On a new day friends get a bow with it, the closest ones the big heart.
      else if (visited.newDay && greeting && visited.state.announced >= 1) {
        const dear = visited.state.announced >= HEART_LEVEL ? 'heart' : 'bow';
        window.setTimeout(() => !speakingRef.current && behavior.treat(performance.now(), dear), 3000);
      }
    },
    [behavior, celebrateLevel, say, speakingRef, store, tRef],
  );

  // Another character: its own bond (loaded after the render; a new day greets).
  useEffect(() => {
    if (IS_GUEST_PET || !characterKey || keyRef.current === characterKey) return undefined;
    let live = true;
    void Promise.resolve().then(() => {
      if (!live) return;
      const first = keyRef.current === '';
      keyRef.current = characterKey;
      synced.current = false;
      const loaded = loadBond(characterKey);
      bondRef.current = loaded;
      setBond(loaded);
      setSpot(prefsRef.current.habits ? favoriteSpot(loaded.habits) : null);
      behavior.setAffection(bondLevel(loaded.points));
      // The database is the source (backups, other devices); a bond only this window knew
      // (before it was stored there) moves in once.
      void api
        .getPetBond(characterKey)
        .then((saved) => {
          if (!live || keyRef.current !== characterKey) return;
          synced.current = true;
          if (saved === null) {
            const local = storedBond(characterKey);
            if (local) void api.savePetBond(characterKey, local).catch(() => {});
            return;
          }
          const stored = parseBond(saved);
          // What this window has told already is not told again.
          const fromDb = { ...stored, announced: Math.max(stored.announced, loaded.announced) };
          saveBond(characterKey, fromDb);
          bondRef.current = fromDb;
          setBond(fromDb);
          setSpot(prefsRef.current.habits ? favoriteSpot(fromDb.habits) : null);
          behavior.setAffection(bondLevel(fromDb.points));
        })
        .catch(() => {});
      const now = Date.now();
      sinceRef.current = now;
      presence.current ??= new Presence(now);
      nextHintAt.current = now + NEED_HINT_GAP_MS[0];
      nextThoughtAt.current = now + 60_000;
      mindSavedAt.current = now;
      setThought(null);
      // Opening the pet greets (the first character only; switching figures is no arrival).
      if (first) {
        const seen = loadSeen();
        window.setTimeout(() => welcome(seen ? now - seen : Number.POSITIVE_INFINITY), 1800);
      }
    });
    return () => {
      live = false;
    };
  }, [behavior, characterKey, setSpot, welcome]);

  // Back from the lock screen (or a fullscreen game) after a while: greeted like a return.
  const awaySince = useRef<number | null>(null);
  useEffect(() => {
    if (away) {
      awaySince.current ??= Date.now();
      return;
    }
    const since = awaySince.current;
    awaySince.current = null;
    if (since === null) return;
    const gap = Date.now() - since;
    presence.current?.active(Date.now());
    window.setTimeout(() => welcome(gap), 1200);
  }, [away, welcome]);

  /** Activity seen: maybe a return to greet. */
  const sawActivity = useCallback(() => {
    const tracker = presence.current;
    if (!tracker || IS_GUEST_PET) return;
    const gap = tracker.active(Date.now());
    if (gap !== null) welcome(gap);
  }, [welcome]);

  const pointerMoved = useCallback(() => {
    const now = Date.now();
    if (now - lastPointerActive.current < POINTER_ACTIVE_MS) return;
    lastPointerActive.current = now;
    sawActivity();
  }, [sawActivity]);

  // Keys and mouse (Windows, and Linux with the session's idle time: only that there was input, never what).
  useEffect(() => {
    if (IS_GUEST_PET) return undefined;
    let last: number | null = null;
    const poll = window.setInterval(() => {
      void api
        .petInputStamp()
        .then((stamp) => {
          if (stamp === null) return;
          // The first stamp is a start: until it changes the user only counts as pausing from here.
          if (inputAt.current === 0) inputAt.current = Date.now();
          if (stamp === last) return;
          const first = last === null;
          inputAt.current = Date.now();
          last = stamp;
          if (!first) sawActivity();
          // Input while the pointer rested: typing – the figure keeps quieter meanwhile.
          if (!first && Date.now() - lastPointerActive.current > INPUT_POLL_MS) behavior.userBusy(performance.now());
        })
        .catch(() => {});
    }, INPUT_POLL_MS);
    return () => window.clearInterval(poll);
  }, [sawActivity, behavior]);

  // Every half minute: needs, hints, the break reminder, the night; and remembering the user was here.
  useEffect(() => {
    if (IS_GUEST_PET) return undefined;
    const look = () => {
      const now = Date.now();
      const night = isNightHour(new Date(now).getHours());
      const urges = feel(now);
      const basic = needs(bondRef.current, now, sinceRef.current || now);
      // With an inner life its wish to play is the boredom it hints at.
      const current = urges ? { ...basic, boredom: urges.play } : basic;
      setView((was) =>
        was.night === night && Math.abs(was.hunger - current.hunger) < 0.01 && Math.abs(was.boredom - current.boredom) < 0.01
          ? was
          : { ...was, ...current, night },
      );
      const live = prefsRef.current;
      behavior.setTraces(live.traces, live.needs ? current.boredom : 0);
      if (away) return;
      const tracker = presence.current;
      // Only with someone there to see it.
      if (now - Math.max(lastPointerActive.current, inputAt.current) < SEEN_MS) tellUnlocks();
      if (tracker && tracker.workedFor(now) > 0) saveSeen(now);
      // Around the time the user usually comes it waits at its favourite place (once a day).
      if (tracker && tracker.workedFor(now) === 0 && live.habits && bondRef.current.day !== dayOf(now) && waited.current !== dayOf(now)) {
        const known = bondRef.current.habits;
        if (expecting(known, now) && favoriteSpot(known) !== null && behavior.settle()) waited.current = dayOf(now);
      }
      // Long at work without a pause: a stretch and a hint (not while it reads with the user).
      if (tracker && live.breakReminder && !behavior.focused && tracker.breakDue(now)) {
        if (!speakingRef.current && behavior.stretch(performance.now())) {
          window.setTimeout(() => say(tRef.current('pet.breakHint'), 8000), 1600);
        } else {
          tracker.postpone(now);
        }
      }
      // Unnoticed for long while the user is there: it knocks on the screen (a talk counts as attention).
      if (speakingRef.current) noticedAt.current = now;
      patience.current ??= knockGap(nature, live.liveliness);
      const noticed = Math.max(sinceRef.current || now, noticedAt.current, bondRef.current.lastPlayAt, bondRef.current.lastMealAt);
      if (live.knocks && keyRef.current && now - noticed >= patience.current && tracker && tracker.workedFor(now) > 0) {
        // Not always a knock: sometimes something else on the pane.
        const pane = Math.random() < 0.4 ? (['breath', 'nose', 'palm'] as const)[Math.floor(Math.random() * 3)]! : null;
        // With something to ask, the main window words it (or sends the fixed line).
        const asks = live.knockMemories && live.chatBubbles;
        const shown = !!pane && behavior.pane(performance.now(), pane);
        if (shown || behavior.knock(performance.now(), asks)) {
          if (asks && !shown) void emitTo('main', PET_REMARK_EVENT, { event: 'memory' } satisfies PetRemark).catch(() => {});
          noticedAt.current = now;
          patience.current = null;
          return;
        }
      }
      // It wants to play and the user pauses a moment: it asks for a game (or, after sulking,
      // comes back by itself). Not while busy with the user, and only every so often.
      const rival = bondRef.current.rps;
      const paused = now - inputAt.current >= INPUT_POLL_MS;
      const asks =
        keyRef.current && live.needs && now >= nextHintAt.current && !speakingRef.current && !behavior.focused && paused && tracker && tracker.workedFor(now) > 0
          ? wantsToAsk(rival, current.boredom, natureRef.current, now)
          : null;
      if (asks && inviteRef.current?.(asks)) {
        behavior.hint(performance.now(), 'boredom', true);
        store({ ...bondRef.current, rps: { ...rival, askedAt: now, sulked: false } });
        const [min, max] = NEED_HINT_GAP_MS;
        nextHintAt.current = now + min + Math.random() * (max - min);
        return;
      }
      // Hungry or bored now and then: a hint, never more.
      if (!live.needs || !keyRef.current || now < nextHintAt.current || speakingRef.current) return;
      const need = current.hunger >= NEED_HINT ? 'hunger' : current.boredom >= NEED_HINT && tracker && tracker.workedFor(now) > 0 ? 'boredom' : null;
      if (!need) return;
      // What they mostly do together, it asks for by name.
      const wish = need === 'boredom' && live.habits && Math.random() < 0.6 ? favoriteThing(bondRef.current.habits) : null;
      if (behavior.hint(performance.now(), need, !!wish)) {
        if (wish) say(tRef.current(`pet.wish.${wish}`), 6000);
        const [min, max] = NEED_HINT_GAP_MS;
        nextHintAt.current = now + min + Math.random() * (max - min);
      }
    };
    const timer = window.setInterval(look, LIFE_TICK_MS);
    return () => window.clearInterval(timer);
  }, [away, behavior, feel, say, speakingRef, tRef, nature, store, tellUnlocks]);

  // The weather, only when switched on with a place (only that place goes to the weather service).
  const city = prefs.weather ? prefs.weatherCity.trim() : '';
  useEffect(() => {
    if (IS_GUEST_PET || !city) {
      void Promise.resolve().then(() => setSky(null));
      return undefined;
    }
    let live = true;
    const ask = () =>
      void api
        .petWeather(city)
        .then((weather) => live && setSky(weather.sky))
        .catch(() => live && setSky(null));
    // Typed in the tab letter by letter: asks only once the place stays a moment.
    const first = window.setTimeout(ask, 1500);
    const timer = window.setInterval(ask, WEATHER_MS);
    return () => {
      live = false;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [city]);

  const care = useCallback(
    (kind: BondCare) => {
      if (IS_GUEST_PET || !keyRef.current) return;
      const { state, levelUp } = careFor(bondRef.current, kind, Date.now());
      store(went(here(state, 1), CARE_MOMENT[kind]));
      feel(Date.now());
      celebrateLevel(levelUp);
    },
    [celebrateLevel, feel, here, store, went],
  );

  const meal = useCallback(
    (food: PetFood['id']): Taste => {
      if (IS_GUEST_PET || !keyRef.current) return 'fine';
      const { state, taste, levelUp } = eatMeal(bondRef.current, tastesRef.current, food, Date.now());
      store(went(here(state, 1), 'fed'));
      feel(Date.now());
      // After the meal's words.
      if (levelUp !== null) window.setTimeout(() => celebrateLevel(levelUp), 5000);
      return taste;
    },
    [celebrateLevel, feel, here, store, went],
  );

  const settled = useCallback(
    (mode: PetMode) => {
      if (mode === 'dragged') held.current = true;
      else if (held.current && mode !== 'falling') {
        held.current = false;
        if (!IS_GUEST_PET && keyRef.current && prefsRef.current.habits) store(here(bondRef.current, 2));
      }
    },
    [here, store],
  );

  const saveRps = useCallback(
    (rps: RpsRivalry, played: boolean) => {
      if (IS_GUEST_PET || !keyRef.current) return;
      const next = { ...bondRef.current, rps };
      if (!played) return store(next);
      // A match together is play: bond points and a good moment, with the rivalry kept.
      bondRef.current = next;
      care('play');
    },
    [care, store],
  );
  const answerInvite = useCallback(
    (answer: 'yes' | 'no' | 'none') => {
      if (IS_GUEST_PET || !keyRef.current) return;
      store({ ...bondRef.current, rps: answered(bondRef.current.rps, answer, Date.now()) });
    },
    [store],
  );
  const settleDebt = useCallback(() => {
    if (IS_GUEST_PET || !keyRef.current || !bondRef.current.rps.owed) return false;
    store({ ...bondRef.current, rps: { ...bondRef.current.rps, owed: false } });
    return true;
  }, [store]);

  const wearBlossom = useCallback(
    (on: boolean) => {
      if (!IS_GUEST_PET && keyRef.current) store({ ...bondRef.current, blossom: on });
    },
    [store],
  );

  return {
    bond,
    hunger: view.hunger,
    boredom: view.boredom,
    urges: prefs.innerLife ? view.urges : null,
    thought: prefs.innerLife ? thought : null,
    minded,
    night: view.night,
    sky,
    favorite: characterKey ? knownFavorite(bond, tastes) : null,
    care,
    meal,
    settled,
    pointerMoved,
    saveRps,
    answerInvite,
    settleDebt,
    wearBlossom,
  };
}
