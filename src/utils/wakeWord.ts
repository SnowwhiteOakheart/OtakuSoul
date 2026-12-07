/**
 * Wake word for voice calls: with it on, only what the user addresses to the character is sent –
 * an utterance that begins with a wake word (the character's or a guest's name, or an own phrase),
 * optionally after a greeting ("Hey Ayu, …"). Speech recognition writes names in many ways, so
 * the comparison ignores case, accents, punctuation and a missing space.
 */

/** Greetings that may come before the wake word. */
const LEADS = ['hey', 'hi', 'hallo', 'he', 'ok', 'okay', 'oi', 'ne', 'ねえ', 'эй', 'привет'];
/** Words after the wake word that only fill the gap, at most this many. */
const MAX_LEAD_WORDS = 2;
/** How long saying just the wake word keeps the call listening for the actual request. */
export const WAKE_WINDOW_MS = 10_000;

const fold = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

/** The words of a text, folded and without punctuation. */
export const speechWords = (text: string): string[] =>
  fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * What follows the wake word, `''` when the utterance was only the wake word, `null` when no wake
 * word starts it. The rest keeps the original spelling.
 */
export function afterWakeWord(transcript: string, wakeWords: string[]): string | null {
  const phrases = wakeWords.map(speechWords).filter((w) => w.length > 0);
  if (phrases.length === 0) return null;
  // Original word spans, so the rest can be cut from the transcript as it was said.
  const spans: { word: string; end: number }[] = [];
  for (const match of transcript.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu)) {
    for (const word of speechWords(match[0])) spans.push({ word, end: (match.index ?? 0) + match[0].length });
  }
  for (let lead = 0; lead <= MAX_LEAD_WORDS && lead < spans.length; lead += 1) {
    if (lead > 0 && !LEADS.includes(spans[lead - 1]!.word)) break;
    for (const phrase of phrases) {
      const end = matchAt(spans.map((s) => s.word), lead, phrase);
      if (end < 0) continue;
      const cut = end === 0 ? 0 : spans[end - 1]!.end;
      return transcript.slice(cut).replace(/^[\s,.:;!?、。…-]+/u, '').trim();
    }
  }
  return null;
}

/** Index after the phrase when it starts at `start` (also written as one word), else -1. */
function matchAt(words: string[], start: number, phrase: string[]): number {
  if (phrase.every((p, i) => words[start + i] === p)) return start + phrase.length;
  // "Hinata Sakurai" heard as "hinatasakurai", or "Ayu-chan" as one word.
  const joined = phrase.join('');
  let glued = '';
  for (let i = start; i < words.length && glued.length < joined.length + 6; i += 1) {
    glued += words[i];
    if (glued === joined || (i === start && glued.startsWith(joined) && glued.length - joined.length <= 5)) return i + 1;
  }
  return -1;
}

/** Wake words of a call: an own phrase, otherwise the first name and full name of each speaker. */
export function wakeWordsFor(names: string[], ownPhrase: string): string[] {
  const own = ownPhrase.trim();
  if (own) return [own];
  const words = new Set<string>();
  for (const name of names) {
    const clean = name.trim();
    if (!clean) continue;
    words.add(clean);
    const first = clean.split(/\s+/)[0];
    if (first && first !== clean) words.add(first);
  }
  return [...words];
}
