import type { PlayStyle } from './types';

/**
 * Rock-paper-scissors with the desktop pet. The pet remembers the user's hands (last
 * `HISTORY_MAX`) and guesses the next one from what followed the same hand before; how often it
 * trusts that guess depends on its skill, so the curious ones learn your habits, the lazy ones
 * mostly pick at random.
 */
export type Hand = 'rock' | 'paper' | 'scissors';
export const HANDS: Hand[] = ['rock', 'paper', 'scissors'];
export const HAND_GLYPH: Record<Hand, string> = { rock: '✊', paper: '✋', scissors: '✌️' };
const BEATS: Record<Hand, Hand> = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
const BEATEN_BY: Record<Hand, Hand> = { rock: 'paper', paper: 'scissors', scissors: 'rock' };

export const HISTORY_MAX = 60;

/** 1: `a` wins, -1: `b` wins, 0: the same hand. */
export function outcome(a: Hand, b: Hand): 1 | -1 | 0 {
  if (a === b) return 0;
  return BEATS[a] === b ? 1 : -1;
}

/**
 * The user's likely next hand: what most often followed their last hand, or else their most
 * frequent one; null without enough to go on.
 */
export function predict(history: Hand[]): Hand | null {
  if (history.length < 3) return null;
  const count = (hands: Hand[]) => {
    const n: Record<Hand, number> = { rock: 0, paper: 0, scissors: 0 };
    for (const h of hands) n[h] += 1;
    const best = HANDS.reduce((a, b) => (n[b] > n[a] ? b : a));
    return n[best] > 0 && HANDS.filter((h) => n[h] === n[best]).length === 1 ? best : null;
  };
  const last = history.at(-1)!;
  const followers = history.slice(1).filter((_h, i) => history[i] === last);
  return (followers.length >= 2 ? count(followers) : null) ?? count(history);
}

/** The pet's hand: against the guess with chance by skill, else at random. */
export function chooseHand(history: Hand[], style: PlayStyle, random: () => number): Hand {
  const guess = predict(history);
  if (guess && random() < 0.25 + style.skill * 0.6) return BEATEN_BY[guess];
  return HANDS[Math.floor(random() * HANDS.length)]!;
}

const HISTORY_KEY = 'otakusoul.rpsHistory';

/** The user's hands against one pet (stays on this device). */
export function loadHands(charId: string): Hand[] {
  try {
    const all = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '{}') as Record<string, unknown>;
    const list = all[charId];
    return Array.isArray(list) ? list.filter((h): h is Hand => HANDS.includes(h as Hand)) : [];
  } catch {
    return [];
  }
}

export function rememberHand(charId: string, hand: Hand): Hand[] {
  let all: Record<string, unknown> = {};
  try {
    all = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '{}') ?? {};
  } catch {
    all = {};
  }
  const list = [...loadHands(charId), hand].slice(-HISTORY_MAX);
  all[charId] = list;
  localStorage.setItem(HISTORY_KEY, JSON.stringify(all));
  return list;
}
