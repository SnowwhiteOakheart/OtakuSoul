import { PORTRAIT_MOODS } from './characterPortraits';

/**
 * The expression tag a chat reply ends with (`[emotion: blush]`, asked for by the prompt): it picks
 * the portrait language independently and is never shown, read aloud or stored in the text.
 */
const EMOTION_TAG = /\[emotion:\s*([a-z_]+)\s*\]|<emotion>\s*([a-z_]+)\s*<\/emotion>/gi;
/** The same tag set in bold, quotes or code by the model (`**[emotion: happy]**`), with its marks. */
const WRAPPED_TAG = /(^|\s)(\*{1,3}|"|`)\[emotion:\s*[a-z_]+\s*\]\2(?!\S)/gi;
const NAMES: readonly string[] = PORTRAIT_MOODS.map((mood) => mood.key);
/**
 * Some models (Ministral) shorten the tag to `[teasing]`. Only a known name at the very end
 * counts (HUD values may follow), so other text in brackets stays.
 */
const SHORT_TAG = new RegExp(`(^|\\W)(\\*{1,3}|"|\`)?\\[\\s*(${NAMES.join('|')})\\s*\\]\\2\\s*(?=<state>|$)`, 'i');
/** A tag still being streamed at the end of the text (`[emo`, `[emotion: bl`). */
const PARTIAL_TAG = /\s*(?:\[(?:e(?:m(?:o(?:t(?:i(?:o(?:n(?::[^\]\n]*)?)?)?)?)?)?)?)?|<emotion>[^<\n]*)$/i;

/** The name in the reply's last expression tag, lowercase; `undefined` without one. */
export function emotionTagOf(text: string): string | undefined {
  let name: string | undefined;
  for (const match of text.matchAll(EMOTION_TAG)) name = (match[1] ?? match[2])?.toLowerCase();
  return name ?? SHORT_TAG.exec(text)?.[3]?.toLowerCase();
}

/** The text without expression tags (also an unfinished one at the end while streaming). */
export function withoutEmotionTag(text: string): string {
  return text
    .replace(WRAPPED_TAG, '$1')
    .replace(EMOTION_TAG, '')
    .replace(SHORT_TAG, '$1')
    .replace(PARTIAL_TAG, '')
    .replace(/\s*\[([a-z]+)$/i, (rest, start: string) => (NAMES.some((name) => name.startsWith(start.toLowerCase())) ? '' : rest))
    .trim();
}
