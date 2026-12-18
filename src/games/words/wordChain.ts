import type { PlayStyle } from '../types';
import { aliasCode, countries, countryKey } from './countries';
import { firstLetter, lastLetter } from './letters';
import type { WordLang } from './things';

/**
 * A word chain with country names (B17): each name starts with the last letter of the one
 * before, none twice. Whoever cannot go on gives up; in Japanese, as in shiritori, a name
 * ending in ん loses at once. The code checks every word; the character's words come from the
 * same list, chosen to leave you few countries (the better it plays).
 */
export interface ChainWord {
  code: string;
  name: string;
  /** 0 = you, 1 = the character. */
  by: 0 | 1;
}

/** A country as said: its code and the name with the letters that count. */
export interface Said {
  code: string;
  name: string;
  first: string;
  last: string;
}

export interface WordChain {
  lang: WordLang;
  words: ChainWord[];
  /** The letter the next country must start with (`null` at the start: any). */
  need: string | null;
  turn: 0 | 1;
  /** Set once someone gave up, said a name ending in ん, or had no country left: the other one wins. */
  winner: 0 | 1 | null;
  /** Why it ended: `n` = a Japanese name ending in ん, `none` = no country left for the loser. */
  ending?: 'gaveUp' | 'n' | 'none';
}

export type ChainProblem = 'unknown' | 'used' | 'letter';

export function startChain(lang: WordLang, starter: 0 | 1): WordChain {
  return { lang, words: [], need: null, turn: starter, winner: null };
}

const usedCodes = (chain: WordChain) => new Set(chain.words.map((w) => w.code));
/** Countries you must at least have left after the character's first word. */
const FAIR_OPENING = 3;
/** In Japanese a word ending in ん ends the game for whoever says it. */
const endsWithN = (lang: WordLang, last: string) => lang === 'ja' && last === 'ん';

/** Countries that may come next (names ending in ん included: they are allowed, just losing). */
export function options(chain: WordChain): Said[] {
  const used = usedCodes(chain);
  return countries(chain.lang).filter((c) => !used.has(c.code) && (chain.need === null || c.first === chain.need));
}

/** Finds a typed name: the official one, an everyday name ("USA", "Holland") or the English one. */
export function findCountry(chain: WordChain, typed: string): Said | null {
  const lang = chain.lang;
  const key = countryKey(typed, lang);
  if (!key) return null;
  const own = countries(lang).find((c) => c.key === key);
  if (own) return own;
  const code = aliasCode(typed, lang) ?? countries('en').find((c) => c.key === countryKey(typed, 'en'))?.code ?? null;
  if (!code) return null;
  // Said in other words: the letters of what was typed count.
  const name = typed.trim();
  const first = firstLetter(name, lang);
  const last = lastLetter(name, lang);
  return first && last ? { code, name, first, last } : null;
}

function add(chain: WordChain, said: Said): WordChain {
  const next: WordChain = {
    ...chain,
    words: [...chain.words, { code: said.code, name: said.name, by: chain.turn }],
    need: said.last,
    turn: chain.turn === 0 ? 1 : 0,
  };
  if (endsWithN(chain.lang, said.last)) return { ...next, winner: next.turn, ending: 'n' };
  return next;
}

/** Your word: the new chain, or why it does not count. */
export function playWord(chain: WordChain, typed: string): WordChain | ChainProblem {
  const said = findCountry(chain, typed);
  if (!said) return 'unknown';
  if (usedCodes(chain).has(said.code)) return 'used';
  if (chain.need !== null && said.first !== chain.need) return 'letter';
  return afterMove(add(chain, said));
}

/** The player whose turn it is gives up (`none`: because no country is left). */
export function giveUp(chain: WordChain, ending: 'gaveUp' | 'none' = 'gaveUp'): WordChain {
  return { ...chain, winner: chain.turn === 0 ? 1 : 0, ending };
}

/** No country at all left for the one whose turn it is: the game ends there. */
function afterMove(chain: WordChain): WordChain {
  if (chain.winner !== null) return chain;
  const playable = options(chain).filter((c) => chain.turn === 0 || !endsWithN(chain.lang, c.last));
  return playable.length === 0 ? giveUp(chain, 'none') : chain;
}

/**
 * The character's word, or `null` when it knows none (then it gives up). A skilled character
 * picks the country that leaves you the fewest answers; now and then (less often the better it
 * plays) it "cannot think of one" even though there is one, like a person would. It never says
 * a Japanese name ending in ん on purpose, and never opens with a name that leaves you (almost)
 * nothing to say ("Uruguay" in German): you would have lost before your first word.
 */
export function characterWord(chain: WordChain, style: PlayStyle, random: () => number): Said | null {
  const choices = options(chain).filter((c) => !endsWithN(chain.lang, c.last));
  if (choices.length === 0) return null;
  if (chain.words.length === 0) {
    const all = countries(chain.lang);
    const fair = choices.filter((c) => all.filter((o) => o.code !== c.code && o.first === c.last && !endsWithN(chain.lang, o.last)).length >= FAIR_OPENING);
    const pool = fair.length > 0 ? fair : choices;
    return pool[Math.floor(random() * pool.length)]!;
  }
  // The more words already played, the more likely a blank – a person tires.
  const blank = (1 - style.skill) * 0.04 * chain.words.length;
  if (random() < blank) return null;
  if (random() > 0.25 + style.skill * 0.75) return choices[Math.floor(random() * choices.length)]!;
  const used = usedCodes(chain);
  const all = countries(chain.lang);
  const left = (country: Said) => all.filter((c) => !used.has(c.code) && c.code !== country.code && c.first === country.last).length;
  const scored = choices.map((c) => ({ c, left: left(c) })).sort((a, b) => a.left - b.left);
  const best = scored.filter((s) => s.left <= scored[0]!.left + Math.round(style.risk * 2));
  return best[Math.floor(random() * best.length)]!.c;
}

/** The character's turn; when it leaves you no country at all, the game ends right there. */
export function playCharacter(chain: WordChain, style: PlayStyle, random: () => number): WordChain {
  const said = characterWord(chain, style, random);
  return said ? afterMove(add(chain, said)) : giveUp(chain);
}
