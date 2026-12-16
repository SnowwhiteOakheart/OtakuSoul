import { blend, leaning, type Nature, type Temperament } from '../components/companion/pet/petTemperament';
import { HANDS, type Hand } from './rps';
import type { PlayStyle } from './types';

/**
 * How the desktop pet lives a rock-paper-scissors evening: matches of best of three, its mood
 * over them (cocky after wins, frustrated after losses), when it wants a rematch, when it quits
 * and sulks for a while, when it asks the user by itself, its bluffs and little tricks, and the
 * rivalry it remembers. Pure: time and chance are passed in. Everything is seen from the pet.
 *
 * The rivalry lives in the pet's bond (`PetBondState.rps`), so it goes into backups and device
 * sync like the rest of what the pet remembers.
 */

/** Rounds to win a match (best of three). */
export const MATCH_WINS = 2;
/** A break this long ends a sitting: the next match starts a new evening. */
export const SITTING_GAP_MS = 30 * 60_000;
/** How long it sulks after quitting in frustration. */
export const SULK_MS = 4 * 60_000;
/** Between two invitations at least this long (more after each "no", see `inviteGap`). */
export const INVITE_GAP_MS = 40 * 60_000;
/** Its wish to play (0…1) from which it asks by itself. */
export const INVITE_WISH = 0.55;

/** One match: rounds won so far. */
export interface RpsMatch {
  pet: number;
  you: number;
}
export const newMatch = (): RpsMatch => ({ pet: 0, you: 0 });
export const matchOver = (match: RpsMatch) => match.pet >= MATCH_WINS || match.you >= MATCH_WINS;
/** The next round decides the match for either side. */
export const decider = (match: RpsMatch) => !matchOver(match) && match.pet === MATCH_WINS - 1 && match.you === MATCH_WINS - 1;

/** Matches of one sitting. */
export interface RpsSitting {
  pet: number;
  you: number;
}

/** What the pet remembers of playing with the user. */
export interface RpsRivalry {
  /** Matches over all time. */
  won: number;
  lost: number;
  /** >0: matches won in a row, <0: lost in a row (this sitting). */
  streak: number;
  /** This sitting and the one before (for "last time you beat me 3:0"). */
  sitting: RpsSitting;
  last: RpsSitting | null;
  /** When the last match ended (ms; 0 = never). */
  lastAt: number;
  /** Cocky after wins (0…1): it gets careless. */
  cocky: number;
  /** Sulking until then (ms); `sulked` until it came back by itself. */
  sulkUntil: number;
  sulked: boolean;
  /** When it last asked to play, and how many "no"s since the last "yes". */
  askedAt: number;
  noes: number;
  /** The user lost the last match and owes it a snack. */
  owed: boolean;
}

export const emptyRivalry = (): RpsRivalry => ({
  won: 0,
  lost: 0,
  streak: 0,
  sitting: { pet: 0, you: 0 },
  last: null,
  lastAt: 0,
  cocky: 0,
  sulkUntil: 0,
  sulked: false,
  askedAt: 0,
  noes: 0,
  owed: false,
});

/** A rivalry from stored JSON, every field checked. */
export function parseRivalry(raw: unknown): RpsRivalry {
  const empty = emptyRivalry();
  if (!raw || typeof raw !== 'object') return empty;
  const stored = raw as Partial<Record<keyof RpsRivalry, unknown>>;
  const num = (value: unknown, fallback: number, min = 0) =>
    typeof value === 'number' && Number.isFinite(value) && value >= min ? value : fallback;
  const sitting = (value: unknown): RpsSitting | null => {
    if (!value || typeof value !== 'object') return null;
    const s = value as Partial<Record<keyof RpsSitting, unknown>>;
    return { pet: num(s.pet, 0), you: num(s.you, 0) };
  };
  return {
    won: num(stored.won, 0),
    lost: num(stored.lost, 0),
    streak: num(stored.streak, 0, -Infinity),
    sitting: sitting(stored.sitting) ?? empty.sitting,
    last: sitting(stored.last),
    lastAt: num(stored.lastAt, 0),
    cocky: Math.min(1, num(stored.cocky, 0)),
    sulkUntil: num(stored.sulkUntil, 0),
    sulked: stored.sulked === true,
    askedAt: num(stored.askedAt, 0),
    noes: num(stored.noes, 0),
    owed: stored.owed === true,
  };
}

/** How each temperament takes the game. */
interface Temper {
  /** Matches lost in a row until it quits in frustration. */
  quitAfter: number;
  /** Matches in one sitting until it has had enough (tired, not cross). */
  tiredAfter: number;
  /** Chance to ask for a rematch after a lost match, and for another one after a win. */
  revenge: number;
  again: number;
  /** How much a won match goes to its head (0…1). */
  pride: number;
  /** Chance to announce its hand before a round, and to bluff when it does. */
  announce: number;
  bluff: number;
  /** Chance to swap its hand a moment too late when it would lose a round. */
  cheat: number;
  /** Chance to play carelessly on purpose when it leads (lets the user win). */
  mercy: number;
  /** How readily it asks to play by itself (factor on the time between invitations). */
  asks: number;
}

const TEMPER: Record<Temperament, Temper> = {
  playful: { quitAfter: 4, tiredAfter: 8, revenge: 0.95, again: 0.85, pride: 0.35, announce: 0.25, bluff: 0.65, cheat: 0.15, mercy: 0, asks: 1.6 },
  curious: { quitAfter: 4, tiredAfter: 6, revenge: 0.8, again: 0.6, pride: 0.2, announce: 0.15, bluff: 0.3, cheat: 0, mercy: 0, asks: 1.1 },
  lazy: { quitAfter: 2, tiredAfter: 2, revenge: 0.25, again: 0.2, pride: 0.15, announce: 0.1, bluff: 0.2, cheat: 0, mercy: 0, asks: 0.5 },
  cuddly: { quitAfter: 3, tiredAfter: 5, revenge: 0.5, again: 0.45, pride: 0.1, announce: 0.2, bluff: 0, cheat: 0, mercy: 0.35, asks: 1.2 },
  shy: { quitAfter: 2, tiredAfter: 4, revenge: 0.2, again: 0.35, pride: 0.05, announce: 0.1, bluff: 0, cheat: 0, mercy: 0.1, asks: 0.6 },
};

const temper = (nature: Nature, of: (t: Temper) => number) => blend(nature, (t) => of(TEMPER[t]));
/** What it mostly is: picks its words. */
export const mainTemper = (nature: Nature): Temperament => leaning(nature)[0];

/** A new evening once the last match is long enough ago: the sitting moves to `last`. */
export function freshSitting(rivalry: RpsRivalry, now: number): RpsRivalry {
  if (!rivalry.lastAt || now - rivalry.lastAt < SITTING_GAP_MS) return rivalry;
  const played = rivalry.sitting.pet + rivalry.sitting.you > 0;
  return { ...rivalry, sitting: { pet: 0, you: 0 }, last: played ? rivalry.sitting : rivalry.last, streak: 0, cocky: rivalry.cocky / 2 };
}

/** What it does after a match. */
export type MatchVerdict = 'revenge' | 'again' | 'done' | 'quit' | 'tired';

/** The rivalry after a finished match and what it wants next. */
export function afterMatch(given: RpsRivalry, petWon: boolean, nature: Nature, now: number, random: () => number): { rivalry: RpsRivalry; verdict: MatchVerdict } {
  const was = freshSitting(given, now);
  const streak = petWon ? Math.max(0, was.streak) + 1 : Math.min(0, was.streak) - 1;
  const sitting = { pet: was.sitting.pet + (petWon ? 1 : 0), you: was.sitting.you + (petWon ? 0 : 1) };
  const pride = temper(nature, (t) => t.pride);
  const cocky = petWon ? Math.min(1, was.cocky + pride) : Math.max(0, was.cocky - 0.4);
  let rivalry: RpsRivalry = {
    ...was,
    won: was.won + (petWon ? 1 : 0),
    lost: was.lost + (petWon ? 0 : 1),
    streak,
    sitting,
    cocky,
    lastAt: now,
    owed: petWon,
    // Playing is a yes: it may ask again more freely.
    noes: 0,
  };
  let verdict: MatchVerdict;
  if (-streak >= Math.round(temper(nature, (t) => t.quitAfter))) {
    verdict = 'quit';
    rivalry = { ...rivalry, sulkUntil: now + SULK_MS, sulked: true, streak: 0 };
  } else if (sitting.pet + sitting.you >= Math.round(temper(nature, (t) => t.tiredAfter))) verdict = 'tired';
  else if (random() < temper(nature, (t) => (petWon ? t.again : t.revenge))) verdict = petWon ? 'again' : 'revenge';
  else verdict = 'done';
  return { rivalry, verdict };
}

/** Still sulking at `now`. */
export const sulking = (rivalry: RpsRivalry, now: number) => now < rivalry.sulkUntil;

/** How it plays this round: careless when cocky, now and then on purpose when it leads. */
export function roundStyle(base: PlayStyle, rivalry: RpsRivalry, match: RpsMatch, nature: Nature, random: () => number): PlayStyle & { mercy: boolean } {
  const leads = match.pet > match.you || rivalry.streak > 0;
  if (leads && random() < temper(nature, (t) => t.mercy)) return { ...base, skill: 0, mercy: true };
  return { ...base, skill: base.skill * (1 - 0.7 * rivalry.cocky), mercy: false };
}

const BEATEN_BY: Record<Hand, Hand> = { rock: 'paper', paper: 'scissors', scissors: 'rock' };

/** Before the count it may tell its hand: honest ones play it, bluffers what beats your answer. */
export interface Announcement {
  said: Hand;
  plays: Hand;
  bluff: boolean;
}

export function announce(nature: Nature, random: () => number): Announcement | null {
  if (random() >= temper(nature, (t) => t.announce)) return null;
  const said = HANDS[Math.floor(random() * HANDS.length)]!;
  const bluff = random() < temper(nature, (t) => t.bluff);
  // You would answer `said` with what beats it; the bluffer plays what beats that.
  return { said, plays: bluff ? BEATEN_BY[BEATEN_BY[said]] : said, bluff };
}

/**
 * Would it swap its hand a moment too late? Only when it would lose the round and the trick
 * does not decide the match (then it stays a joke the user can call out); returns the new hand.
 */
export function cheatHand(nature: Nature, theirs: Hand, mine: Hand, match: RpsMatch, random: () => number): Hand | null {
  if (BEATEN_BY[theirs] !== mine || match.pet + 1 >= MATCH_WINS) return null;
  return random() < temper(nature, (t) => t.cheat) ? BEATEN_BY[mine] : null;
}

/** A habit it noticed: after `after` the user mostly shows `next` (at least 3 times, 60 %). */
export function habit(history: Hand[]): { after: Hand; next: Hand } | null {
  const after = history.at(-1);
  if (!after) return null;
  const followers = history.slice(1).filter((_h, i) => history[i] === after);
  if (followers.length < 3) return null;
  const next = HANDS.reduce((a, b) => (followers.filter((h) => h === b).length > followers.filter((h) => h === a).length ? b : a));
  return followers.filter((h) => h === next).length / followers.length >= 0.6 ? { after, next } : null;
}

/** Whether it mentions a noticed habit: the curious like to show they see through you. */
export const tellsHabit = (nature: Nature, random: () => number) => random() < blend(nature, (t) => (t === 'curious' ? 0.6 : t === 'playful' ? 0.2 : 0.05));

/** Time to wait after an invitation: longer after each "no", shorter for the playful. */
export function inviteGap(rivalry: RpsRivalry, nature: Nature): number {
  return (INVITE_GAP_MS * (1 + rivalry.noes)) / temper(nature, (t) => t.asks);
}

/** Does it ask to play now? Not while sulking; after sulking it comes back by itself. */
export function wantsToAsk(rivalry: RpsRivalry, wish: number, nature: Nature, now: number): 'invite' | 'comeback' | null {
  if (sulking(rivalry, now)) return null;
  if (rivalry.sulked) return 'comeback';
  if (wish < INVITE_WISH) return null;
  return now - rivalry.askedAt >= inviteGap(rivalry, nature) ? 'invite' : null;
}

/** The answer to an invitation: yes, no, or none (it gave up waiting; counts less than a no). */
export function answered(rivalry: RpsRivalry, answer: 'yes' | 'no' | 'none', now: number): RpsRivalry {
  const base = { ...rivalry, askedAt: now, sulked: false };
  if (answer === 'yes') return { ...base, noes: 0 };
  return { ...base, noes: rivalry.noes + (answer === 'no' ? 1 : 0.5) };
}

/** What it remembers of the last evening, for the greeting at the table (null: nothing to say). */
export function lastTime(rivalry: RpsRivalry, now: number): { you: number; pet: number; who: 'you' | 'pet' } | null {
  const was = freshSitting(rivalry, now);
  const last = was.last;
  if (!last || was.sitting.pet + was.sitting.you > 0 || last.pet === last.you) return null;
  return { you: last.you, pet: last.pet, who: last.you > last.pet ? 'you' : 'pet' };
}
