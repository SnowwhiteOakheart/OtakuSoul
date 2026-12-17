import type { PlayStyle } from '../types';
import { countries } from './countries';
import { firstLetter, normalize } from './letters';
import { THINGS, type ThingKind, type WordLang } from './things';

/**
 * A categories game in the style of "country, animal, food" (B17): one letter, one word per
 * category, then both sides compare. The code knows the lists (countries from the system's
 * language data, animals and food from `things.ts`); a word it does not know may still count
 * when you say so – the character only grumbles a little.
 */
export const CATEGORIES = ['country', 'animal', 'food'] as const;
export type Category = (typeof CATEGORIES)[number];

interface Entry {
  name: string;
  key: string;
  first: string;
}

const cache = new Map<string, Entry[]>();

export function entries(category: Category, lang: WordLang): Entry[] {
  const id = `${category}:${lang}`;
  const known = cache.get(id);
  if (known) return known;
  const list: Entry[] =
    category === 'country'
      ? countries(lang).map((c) => ({ name: c.name, key: c.key, first: c.first }))
      : THINGS.filter((t) => t.kind === (category as ThingKind))
          .map((t) => ({ name: t.names[lang], key: normalize(t.names[lang], lang), first: firstLetter(t.names[lang], lang) ?? '' }))
          .filter((e) => e.first);
  cache.set(id, list);
  return list;
}

/** Letters with at least one word in every category, so each round can be won. */
export function playableLetters(lang: WordLang): string[] {
  const sets = CATEGORIES.map((c) => new Set(entries(c, lang).map((e) => e.first)));
  return [...sets[0]!].filter((letter) => sets.every((s) => s.has(letter))).sort();
}

export type Verdict = 'ok' | 'unknown' | 'letter' | 'empty';

/** What the code says about a typed word for `category` and `letter`. */
export function judge(category: Category, lang: WordLang, letter: string, typed: string): Verdict {
  if (!typed.trim()) return 'empty';
  if (firstLetter(typed, lang) !== letter) return 'letter';
  const key = normalize(typed, lang);
  return entries(category, lang).some((e) => e.key === key) ? 'ok' : 'unknown';
}

/** The character's words: found from the lists, but not always – how often by its skill. */
export function characterAnswers(lang: WordLang, letter: string, style: PlayStyle, random: () => number): Record<Category, string> {
  const out = {} as Record<Category, string>;
  for (const category of CATEGORIES) {
    const pool = entries(category, lang).filter((e) => e.first === letter);
    const finds = pool.length > 0 && random() < 0.45 + style.skill * 0.5;
    out[category] = finds ? pool[Math.floor(random() * pool.length)]!.name : '';
  }
  return out;
}

/**
 * Points of every player per category: a counting word 10, a word someone else also wrote 5,
 * else 0. `answers[0]` are yours; `accepted` lists your words the code did not know but you
 * said count (the characters only write words the code knows).
 */
export function scoreAll(lang: WordLang, letter: string, answers: Record<Category, string>[], accepted: Category[]): Record<Category, number>[] {
  const points = answers.map(() => ({}) as Record<Category, number>);
  for (const category of CATEGORIES) {
    const counted = answers.map((a, i) => {
      const verdict = judge(category, lang, letter, a[category]);
      return verdict === 'ok' || (i === 0 && verdict === 'unknown' && accepted.includes(category)) ? normalize(a[category], lang) : null;
    });
    counted.forEach((word, i) => {
      const twice = word !== null && counted.some((other, j) => j !== i && other === word);
      points[i]![category] = word === null ? 0 : twice ? 5 : 10;
    });
  }
  return points;
}

export const total = (points: Record<Category, number>) => CATEGORIES.reduce((sum, c) => sum + points[c], 0);
