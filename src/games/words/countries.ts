import { firstLetter, lastLetter, normalize } from './letters';
import type { WordLang } from './things';

/**
 * Country names for the word games, in the player's language straight from the system's
 * language data (`Intl.DisplayNames`), so no list of names has to be shipped or licensed. Only
 * the codes of the sovereign states are listed here. Additions in brackets are dropped
 * ("Myanmar (Burma)"); Japanese keeps only names written all in kana, so they can be typed and
 * chained by sound.
 */
const CODES =
  'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW'.split(
    ' ',
  );

/** Everyday names besides the official ones, in any language (they count as typed). */
const ALIASES: Record<string, string[]> = {
  US: ['USA', 'US', 'Amerika', 'America', 'United States', 'Vereinigte Staaten', 'США', 'Америка', 'あめりか'],
  GB: ['England', 'UK', 'Großbritannien', 'Grossbritannien', 'Great Britain', 'Britain', 'Англия', 'Великобритания', 'いぎりす'],
  NL: ['Holland', 'Голландия'],
  CZ: ['Tschechien', 'Czechia', 'Czech Republic', 'Tschechische Republik', 'Чехия'],
  CI: ['Elfenbeinküste', 'Ivory Coast', 'Cote dIvoire', 'Кот-д’Ивуар'],
  TR: ['Türkei', 'Turkey', 'Türkiye', 'Turkiye', 'Турция'],
  MM: ['Burma', 'Birma', 'Myanmar', 'Мьянма', 'Бирма'],
  AE: ['VAE', 'UAE', 'Emirate', 'Emirates', 'ОАЭ'],
  KR: ['Südkorea', 'South Korea', 'Korea', 'Южная Корея', 'Корея', 'かんこく'],
  KP: ['Nordkorea', 'North Korea', 'КНДР', 'Северная Корея', 'きたちょうせん'],
  CD: ['Kongo-Kinshasa', 'DR Kongo', 'DR Congo', 'ДР Конго'],
  CG: ['Kongo-Brazzaville', 'Kongo', 'Congo', 'Конго'],
  SZ: ['Swasiland', 'Swaziland', 'Eswatini', 'Эсватини', 'Свазиленд'],
  MK: ['Mazedonien', 'Macedonia', 'Nordmazedonien', 'North Macedonia', 'Македония'],
  VA: ['Vatikan', 'Vatican', 'Ватикан'],
  BA: ['Bosnien', 'Bosnia', 'Босния'],
  CN: ['ちゅうごく'],
  JP: ['にほん', 'にっぽん'],
};

export interface Country {
  code: string;
  name: string;
  /** Normalized name, for comparing typed words. */
  key: string;
  first: string;
  last: string;
}

/** The comparable form of a country name: brackets, "and"/"&" and punctuation do not matter. */
export function countryKey(name: string, lang: WordLang): string {
  const plain = name
    .replace(/\s*[(（].*?[)）]\s*/g, ' ')
    .replace(/&|\b(and|und)\b|(^|\s)и(\s|$)/giu, ' ');
  return normalize(plain, lang);
}

const KANA_NAME = /^[ぁ-ゖァ-ヺー・\s]+$/;
const cache = new Map<WordLang, Country[]>();

export function countries(lang: WordLang): Country[] {
  const known = cache.get(lang);
  if (known) return known;
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([lang], { type: 'region' });
  } catch {
    names = null;
  }
  const list: Country[] = [];
  for (const code of CODES) {
    const full = names?.of(code);
    if (!full || full === code) continue;
    const name = full.replace(/\s*[(（].*?[)）]\s*/g, ' ').trim();
    if (lang === 'ja' && !KANA_NAME.test(name)) continue;
    const first = firstLetter(name, lang);
    const last = lastLetter(name, lang);
    if (first && last) list.push({ code, name, key: countryKey(name, lang), first, last });
  }
  cache.set(lang, list);
  return list;
}

/** The country a typed alias means (`null` if none). */
export function aliasCode(typed: string, lang: WordLang): string | null {
  const key = countryKey(typed, lang);
  if (!key) return null;
  for (const [code, names] of Object.entries(ALIASES)) if (names.some((n) => countryKey(n, lang) === key)) return code;
  return null;
}
