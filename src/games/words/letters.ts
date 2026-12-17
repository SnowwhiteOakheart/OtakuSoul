import type { WordLang } from './things';

/**
 * Letters and spelling for the word games: what counts as the first and last letter of a word
 * in each language, and how typed words are compared (case, accents and kana forms do not
 * matter). Russian skips ь, ъ and ы at the end, Japanese the long vowel mark ー; small kana
 * count as their big form and katakana as hiragana.
 */

const SMALL_KANA: Record<string, string> = {
  ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', っ: 'つ', ゎ: 'わ',
};

/** Katakana → hiragana, small kana → big. */
function kana(text: string): string {
  return Array.from(text)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      const hira = code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : ch;
      return SMALL_KANA[hira] ?? hira;
    })
    .join('');
}

const isKana = (ch: string) => /^[\u3041-\u3096]$/.test(ch);

/** The comparable form of a word: no case, accents, spaces or punctuation. */
export function normalize(word: string, lang: WordLang): string {
  let text = word.trim().toLowerCase();
  if (lang === 'ja') return kana(text).replace(/[\s・-]/g, '');
  if (lang === 'ru') text = text.replace(/ё/g, 'е');
  else text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
  return text.replace(/[^\p{L}\p{N}]+/gu, '');
}

const RU_SKIP = new Set(['ь', 'ъ', 'ы']);

/** The letter (or kana) a word starts with, `null` if it has none the game can use. */
export function firstLetter(word: string, lang: WordLang): string | null {
  const first = Array.from(normalize(word, lang))[0];
  if (!first) return null;
  if (lang === 'ja') return isKana(first) ? first : null;
  return /\p{L}/u.test(first) ? first : null;
}

/** The letter the next word in a chain must start with. */
export function lastLetter(word: string, lang: WordLang): string | null {
  const chars = Array.from(normalize(word, lang));
  while (chars.length) {
    const ch = chars[chars.length - 1]!;
    if ((lang === 'ru' && RU_SKIP.has(ch)) || (lang === 'ja' && (ch === 'ー' || !isKana(ch))) || !/\p{L}/u.test(ch)) {
      chars.pop();
      continue;
    }
    return ch;
  }
  return null;
}

/** A letter as shown to the user (upper case where there is one). */
export const showLetter = (letter: string) => letter.toLocaleUpperCase();
