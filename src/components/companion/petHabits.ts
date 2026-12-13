import type { BondCare } from './petBond';

/**
 * What the pet picks up about everyday life with the user: where it is put and cared for (its
 * favourite place), when the user first shows up, and what they mostly do together. Only coarse
 * numbers – a tenth of the screen's width, minutes of the day, counts – never programs or
 * windows. Part of the bond (`petBond.ts`), pure and time-injected.
 */
export interface PetHabits {
  /** How much each tenth of the ground (left to right) means to it. */
  spots: number[];
  /** Minute of the day the user first showed up, one per day, the last `ARRIVALS` days. */
  arrivals: number[];
  /** How often they did what together. */
  done: Partial<Record<BondCare, number>>;
}

const SPOTS = 10;
const ARRIVALS = 10;
/** Other places fade by this with every new visit to one. */
const SPOT_FADE = 0.96;
/** A place means something from this weight on. */
const SPOT_KNOWN = 4;
/** A usual time needs this many days … */
const ARRIVALS_KNOWN = 4;
/** … half of them within this of the middle one (min). */
const ARRIVAL_SPREAD = 60;
/** It waits from this long before the usual time until this long after it (min). */
const WAIT_MIN: [number, number] = [25, 45];
/** Earlier or later than usual by this much it notices (min). */
const OFF_TIME = 75;
/** A favourite thing to do: done this often, and clearly more than the rest. */
const DONE_KNOWN = 8;

const DAY_MIN = 24 * 60;

export const emptyHabits = (): PetHabits => ({ spots: Array<number>(SPOTS).fill(0), arrivals: [], done: {} });

/** The user put it there (`weight` 2) or was nice to it there (1). `share`: 0 left … 1 right. */
export function spotUsed(habits: PetHabits, share: number, weight: number): PetHabits {
  const at = Math.min(SPOTS - 1, Math.max(0, Math.floor(share * SPOTS)));
  return { ...habits, spots: habits.spots.map((w, i) => Math.round((w * SPOT_FADE + (i === at ? weight : 0)) * 100) / 100) };
}

/** The middle of its favourite place (0 left … 1 right); null while it has none. */
export function favoriteSpot({ spots }: PetHabits): number | null {
  const best = spots.reduce((top, w, i) => (w > spots[top]! ? i : top), 0);
  return spots[best]! >= SPOT_KNOWN ? (best + 0.5) / SPOTS : null;
}

const minuteOf = (now: number) => {
  const date = new Date(now);
  return date.getHours() * 60 + date.getMinutes();
};
/** From `a` to `b` around the clock, −720 … 720. */
const apart = (a: number, b: number) => ((b - a + DAY_MIN * 1.5) % DAY_MIN) - DAY_MIN / 2;

/** The first sight of the user on a new day. */
export const arrived = (habits: PetHabits, now: number): PetHabits => ({
  ...habits,
  arrivals: [...habits.arrivals, minuteOf(now)].slice(-ARRIVALS),
});

/** The minute of the day the user usually comes; null without a habit. */
export function usualArrival({ arrivals }: PetHabits): number | null {
  if (arrivals.length < ARRIVALS_KNOWN) return null;
  // The one closest to all others (around the clock, so late nights work too).
  const spread = (m: number) => arrivals.reduce((sum, other) => sum + Math.abs(apart(m, other)), 0);
  const middle = [...arrivals].sort((a, b) => spread(a) - spread(b))[0]!;
  const near = arrivals.filter((m) => Math.abs(apart(middle, m)) <= ARRIVAL_SPREAD).length;
  return near * 2 > arrivals.length ? middle : null;
}

/** The user should be here any moment: it waits at its place. */
export function expecting(habits: PetHabits, now: number): boolean {
  const usual = usualArrival(habits);
  if (usual === null) return false;
  const late = apart(usual, minuteOf(now));
  return late >= -WAIT_MIN[0] && late <= WAIT_MIN[1];
}

/** How this arrival compares with the usual one; null without a habit. */
export function punctuality(habits: PetHabits, now: number): 'usual' | 'early' | 'late' | null {
  const usual = usualArrival(habits);
  if (usual === null) return null;
  const late = apart(usual, minuteOf(now));
  return late > OFF_TIME ? 'late' : late < -OFF_TIME ? 'early' : 'usual';
}

export const did = (habits: PetHabits, kind: BondCare): PetHabits => ({
  ...habits,
  done: { ...habits.done, [kind]: (habits.done[kind] ?? 0) + 1 },
});

/** What they do together most, if one thing stands out. */
export function favoriteThing({ done }: PetHabits): 'pat' | 'feed' | 'play' | 'highFive' | 'pomodoro' | null {
  const sums = {
    pat: (done.pat ?? 0) + (done.holdHand ?? 0),
    feed: (done.feed ?? 0) + (done.favorite ?? 0),
    play: done.play ?? 0,
    highFive: done.highFive ?? 0,
    pomodoro: done.pomodoro ?? 0,
  };
  const [first, second] = (Object.entries(sums) as [keyof typeof sums, number][]).sort((a, b) => b[1] - a[1]);
  return first![1] >= DONE_KNOWN && first![1] >= second![1] * 1.3 ? first![0] : null;
}

/** The habits from stored JSON, every field checked. */
export function parseHabits(raw: unknown): PetHabits {
  const empty = emptyHabits();
  if (!raw || typeof raw !== 'object') return empty;
  const stored = raw as Partial<PetHabits>;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  return {
    spots: Array.isArray(stored.spots) && stored.spots.length === SPOTS && stored.spots.every(ok) ? stored.spots : empty.spots,
    arrivals: Array.isArray(stored.arrivals) ? stored.arrivals.filter((m) => ok(m) && m < DAY_MIN).slice(-ARRIVALS) : [],
    done: Object.fromEntries(Object.entries(stored.done ?? {}).filter(([, n]) => ok(n))) as PetHabits['done'],
  };
}
