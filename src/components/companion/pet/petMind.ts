import type { TranslationKey } from '../../../i18n';
import type { PetPlanKind } from './petPlans';
import { blend, type Nature, type Temperament } from './petTemperament';

/**
 * The pet's inner life without a language model: needs that rise and fall with time and with
 * what happens, and moments it remembers with a feeling and the place they happened at. What it
 * does next follows from them (`PetBehavior.setUrges`, `scoutPlan`), and its thoughts name
 * exactly that reason – never one made up afterwards.
 *
 * Part of the bond (`petBond.ts`), so it is in backups and device sync. Places are only tenths of
 * the ground; no programs or windows. Pure and time-injected (wall clock in ms).
 */
export type Drive = 'rest' | 'curiosity' | 'closeness' | 'play';
export const DRIVES: Drive[] = ['rest', 'curiosity', 'closeness', 'play'];
/** Hunger counts from the last meal (`petBond.ts`); for what it wants it stands beside the others. */
export type Need = Drive | 'hunger';
export type Urges = Record<Need, number>;

export type MomentKind = 'petted' | 'fed' | 'played' | 'explored' | 'friend' | 'thrown' | 'fell';
export interface Moment {
  kind: MomentKind;
  /** When (the last time, when it happened over and over), and how often in a row. */
  at: number;
  times: number;
  /** Tenth of the ground (0 left … 9 right); null when not on the ground. */
  spot: number | null;
}

export interface PetMind {
  /** 0 = satisfied … 1 = strong. */
  drives: Record<Drive, number>;
  /** As of this time (0: not begun yet). */
  at: number;
  /** Oldest first. */
  moments: Moment[];
}

const HOUR = 3_600_000;
const SPOTS = 10;
const MOMENTS = 40;
/** The same again within this time is one moment that went on. */
const SAME_MOMENT_MS = 5 * 60_000;

/** How fast a need grows while it is up and about (per hour). */
const GROWTH: Record<Drive, number> = { rest: 1.5, curiosity: 3, closeness: 0.5, play: 0.9 };
/** Sitting or asleep it recovers this fast (per hour): it only ever sits for a minute or two. */
const RECOVERY = 12;
/** Not running (or the computer asleep): it sleeps, and misses things only slowly and up to here. */
const APART_AFTER_MS = 5 * 60_000;
const APART_GROWTH = 0.05;
const APART_MOST = 0.75;

const NATURE: Record<Temperament, Partial<Record<Drive, number>>> = {
  curious: { curiosity: 1.4 },
  lazy: { rest: 1.6, play: 0.6, curiosity: 0.7 },
  playful: { play: 1.5, rest: 0.8 },
  cuddly: { closeness: 1.7 },
  shy: { closeness: 0.7, curiosity: 0.8 },
};

/**
 * Left alone, what only the user can really satisfy grows up to here and no further: otherwise it
 * would drown out everything else after an hour of work. Only a cuddly or playful one really pines.
 */
const ALONE: Partial<Record<Drive, number>> = { closeness: 0.5, play: 0.65 };
const ALONE_MORE: Partial<Record<Temperament, Partial<Record<Drive, number>>>> = { cuddly: { closeness: 0.7 }, playful: { play: 0.8 } };
const most = (drive: Drive, nature: Nature) => blend(nature, (t) => ALONE_MORE[t]?.[drive] ?? ALONE[drive] ?? 1);

/** What a moment does to its needs. */
const EASES: Record<MomentKind, Partial<Record<Drive, number>>> = {
  petted: { closeness: 0.35, play: 0.15 },
  fed: { closeness: 0.15 },
  played: { play: 0.5, closeness: 0.15, rest: -0.08 },
  explored: { curiosity: 0.25, play: 0.04, rest: -0.05 },
  friend: { closeness: 0.2, play: 0.2 },
  thrown: {},
  fell: { curiosity: 0.2 },
};

/** How a moment feels at its place. */
const FEELS: Record<MomentKind, number> = { petted: 0.4, fed: 0.3, played: 0.3, explored: 0.1, friend: 0.3, thrown: -0.5, fell: -0.7 };
/** A fright fades within hours, something nice stays for days. */
const FRIGHT_HALF_MS = 6 * HOUR;
const FOND_HALF_MS = 72 * HOUR;
/** A place feels bad or good from here on. */
export const WARY = -0.25;
export const FOND = 0.35;

/** From this level on a need is the reason for what it does … */
const NEED_FELT = 0.45;
/** … and from this one the strongest leads. */
const NEED_LEADS = 0.55;

const unit = (n: number) => Math.min(1, Math.max(0, n));

export const emptyMind = (): PetMind => ({ drives: { rest: 0.2, curiosity: 0.5, closeness: 0.3, play: 0.4 }, at: 0, moments: [] });

/** Time passed: awake the needs grow, resting it recovers, not running it slept. */
export function drift(mind: PetMind, now: number, nature: Nature, resting: boolean): PetMind {
  const gone = now - mind.at;
  // Just begun, or the clock was set back.
  if (mind.at === 0 || gone <= 0) return { ...mind, at: now };
  const apart = gone > APART_AFTER_MS;
  const hours = gone / HOUR;
  const drives = { ...mind.drives };
  for (const drive of DRIVES) {
    const grown = GROWTH[drive] * blend(nature, (t) => NATURE[t][drive] ?? 1) * hours;
    if (drive === 'rest') drives.rest = unit(drives.rest + (apart || resting ? -RECOVERY * hours : grown));
    else if (apart) drives[drive] = Math.max(drives[drive], Math.min(APART_MOST, drives[drive] + grown * APART_GROWTH));
    // Dozing it misses nothing much.
    else drives[drive] = Math.max(drives[drive], Math.min(most(drive, nature), drives[drive] + grown * (resting ? 0.6 : 1)));
  }
  return { ...mind, drives, at: now };
}

/** Something satisfied (or cost) it a little. */
export function ease(mind: PetMind, by: Partial<Record<Drive, number>>): PetMind {
  const drives = { ...mind.drives };
  for (const drive of DRIVES) drives[drive] = unit(drives[drive] - (by[drive] ?? 0));
  return { ...mind, drives };
}

/** What it gets out of its own doing, without anyone's help (`explore` is a moment of its own). */
export const OWN_DOING: Partial<Record<PetThought['what'], Partial<Record<Drive, number>>>> = {
  stroll: { curiosity: 0.2 },
  visit: { closeness: 0.15 },
  jump: { play: 0.06 },
};

const spotOf = (share: number) => Math.min(SPOTS - 1, Math.max(0, Math.floor(share * SPOTS)));

/** It lived through something, at this place (share of the ground; null elsewhere). */
export function lived(mind: PetMind, kind: MomentKind, now: number, share: number | null): PetMind {
  const spot = share === null ? null : spotOf(share);
  const last = mind.moments.at(-1);
  const goesOn = last && last.kind === kind && last.spot === spot && now - last.at < SAME_MOMENT_MS;
  const moments = goesOn
    ? [...mind.moments.slice(0, -1), { ...last, at: now, times: last.times + 1 }]
    : [...mind.moments, { kind, at: now, times: 1, spot }];
  return ease({ ...mind, moments: moments.slice(-MOMENTS) }, EASES[kind]);
}

/** A playful one finds being thrown great fun. */
const feels = (kind: MomentKind, nature: Nature) => blend(nature, (t) => (kind === 'thrown' && t === 'playful' ? 0.3 : FEELS[kind]));

/** What a place on the ground means to it now (−1 … 1); next to it half as much. */
export function feelingAt(mind: PetMind, share: number, now: number, nature: Nature): number {
  const spot = spotOf(share);
  let sum = 0;
  for (const moment of mind.moments) {
    const apart = moment.spot === null ? 2 : Math.abs(moment.spot - spot);
    if (apart > 1) continue;
    const base = feels(moment.kind, nature) * Math.min(2, 1 + (moment.times - 1) * 0.25);
    const half = base < 0 ? FRIGHT_HALF_MS : FOND_HALF_MS;
    sum += base * 0.5 ** (Math.max(0, now - moment.at) / half) * (apart === 1 ? 0.5 : 1);
  }
  return Math.min(1, Math.max(-1, sum));
}

/** The need that leads what it does now; null while none is strong. */
export function leading(urges: Urges): Need | null {
  const [first] = (Object.entries(urges) as [Need, number][]).sort((a, b) => b[1] - a[1]);
  return first && first[1] >= NEED_LEADS ? first[0] : null;
}

/** What it can do about a need (plans and single actions), the first one being the main reason. */
export const SERVES = {
  explore: ['curiosity', 'play'],
  stroll: ['curiosity'],
  descend: ['closeness'],
  nest: ['rest'],
  visit: ['closeness', 'hunger'],
  wave: ['closeness'],
  sit: ['rest'],
  sitFloor: ['rest'],
  yawn: ['rest'],
  hop: ['play'],
  jump: ['play'],
  kick: ['play'],
  walk: ['curiosity'],
  lookAround: ['curiosity'],
} satisfies Record<string, Need[]>;

/** Whether doing this helps with that need. */
export const serves = (what: string, need: Need): boolean => !!(SERVES as Record<string, Need[]>)[what]?.includes(need);

/** How much its needs speak for doing this (about 0.3 … 7; 1 for what serves none). */
export function pull(urges: Urges | null, what: string): number {
  const served = (SERVES as Record<string, Need[]>)[what];
  if (!urges || !served) return 1;
  const lead = leading(urges);
  return Math.max(...served.map((need) => (0.3 + 2.1 * urges[need] ** 2) * (need === lead ? 3 : 1)));
}

/** Why it does this: the strongest need behind it, if it is felt at all. */
export function reasonFor(urges: Urges | null, what: string): Need | null {
  const served = (SERVES as Record<string, Need[]>)[what];
  if (!urges || !served) return null;
  const need = [...served].sort((a, b) => urges[b] - urges[a])[0]!;
  return urges[need] >= NEED_FELT ? need : null;
}

/** What else made it choose this place: something nice there, something bad elsewhere, the other pet. */
export type Because = 'fond' | 'wary' | 'friend';

/** Its own doing with the reason (cue `thought`). */
export interface PetThought {
  what: PetPlanKind | 'visit' | 'sit' | 'jump';
  need: Need | null;
  because?: Because;
}

const THOUGHTS: Record<Need | Because | 'down' | 'whim', TranslationKey[]> = {
  curiosity: ['pet.thought.curiosity1', 'pet.thought.curiosity2', 'pet.thought.curiosity3'],
  play: ['pet.thought.play1', 'pet.thought.play2'],
  rest: ['pet.thought.rest1', 'pet.thought.rest2', 'pet.thought.rest3'],
  closeness: ['pet.thought.closeness1', 'pet.thought.closeness2'],
  hunger: ['pet.thought.hunger1'],
  fond: ['pet.thought.fond1', 'pet.thought.fond2'],
  wary: ['pet.thought.wary1', 'pet.thought.wary2'],
  friend: ['pet.thought.friend1'],
  down: ['pet.thought.down1'],
  whim: ['pet.thought.whim1', 'pet.thought.whim2'],
};

/** The words for a thought, and whether there was a real reason (a whim is not worth a bubble). */
export function thoughtWords({ what, need, because }: PetThought, random: () => number = Math.random): { key: TranslationKey; felt: boolean } {
  const reason = because ?? need ?? (what === 'descend' ? 'down' : 'whim');
  const keys = THOUGHTS[reason];
  return { key: keys[Math.min(keys.length - 1, Math.floor(random() * keys.length))]!, felt: reason !== 'whim' && reason !== 'down' };
}

const PROMPT_NEEDS: Record<Need, string> = {
  rest: 'tired',
  curiosity: 'curious and a little restless',
  closeness: 'longing for some attention',
  play: 'in the mood to play',
  hunger: 'hungry',
};
const PROMPT_MOMENTS: Record<MomentKind, string> = {
  petted: 'was petted',
  fed: 'was given something to eat',
  played: 'played',
  explored: 'climbed onto a window',
  friend: 'spent time with the other little figure',
  thrown: 'was flung across the screen',
  fell: 'fell down',
};

/**
 * Its state for a language model (the talk with the pet), so it can tell of its day; null when
 * there is nothing to say.
 */
export function mindForPrompt(mind: PetMind, urges: Urges, now: number, name: string, user: string): string | null {
  const felt = (Object.entries(urges) as [Need, number][])
    .filter(([, level]) => level >= NEED_LEADS)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([need]) => PROMPT_NEEDS[need]);
  const day = new Date(now).toDateString();
  const counts = new Map<MomentKind, number>();
  for (const { kind, at, times } of mind.moments) {
    if (new Date(at).toDateString() === day) counts.set(kind, (counts.get(kind) ?? 0) + times);
  }
  const today = [...counts].map(([kind, n]) => `${PROMPT_MOMENTS[kind]}${n > 1 ? ` (${n} times)` : ''}`);
  if (felt.length === 0 && today.length === 0) return null;
  return (
    `[${name} also lives as a small figure on ${user}'s desktop.` +
    (felt.length > 0 ? ` Right now ${name} is ${felt.join(' and ')}.` : '') +
    (today.length > 0 ? ` Today on the desktop ${name} ${today.join(', ')}.` : '') +
    ` This may colour the answer; ${name} speaks of it only when it fits or when asked, and makes up nothing more.]`
  );
}

/** The mind from stored JSON, every field checked. */
export function parseMind(raw: unknown): PetMind {
  const empty = emptyMind();
  if (!raw || typeof raw !== 'object') return empty;
  const stored = raw as Partial<PetMind>;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const drives = { ...empty.drives };
  for (const drive of DRIVES) {
    const level = stored.drives?.[drive];
    if (ok(level)) drives[drive] = unit(level);
  }
  const moments = (Array.isArray(stored.moments) ? stored.moments : []).filter(
    (m): m is Moment =>
      !!m && typeof m === 'object' && Object.hasOwn(FEELS, m.kind) && ok(m.at) && ok(m.times) && (m.spot === null || (ok(m.spot) && m.spot < SPOTS)),
  );
  return { drives, at: ok(stored.at) ? stored.at : 0, moments: moments.slice(-MOMENTS) };
}
