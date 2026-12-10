import type { SamplingParams } from '../types';

/** Room for a spoken reply: one to three short sentences (a cut-off reply is cut at a sentence). */
export const TALK_MAX_TOKENS = 160;

/**
 * Talking face to face (desktop pet, its microphone): the reply sounds like a person speaking –
 * short, words only, no narration. Added last to the prompt, so it outweighs the roleplay format.
 */
export function talkInstruction(name: string, user: string): string {
  return (
    `[Spoken conversation: ${user} is talking with ${name} face to face, out loud. ${name} answers like a real ` +
    `person in a casual talk: usually one or two short sentences, at most about 40 words, natural and direct. ` +
    `Only the words ${name} says – no actions, no asterisks, no descriptions of what ${name} does or feels, ` +
    `no narration, no lists, no emojis. Ask back now and then instead of explaining at length.]`
  );
}

/** Sampling for a spoken reply: the chat's own, with a short length limit. */
export function talkSampling(sampling: SamplingParams): SamplingParams {
  return { ...sampling, max_tokens: Math.min(sampling.max_tokens ?? TALK_MAX_TOKENS, TALK_MAX_TOKENS) };
}

/** A reply that ends like this ended by itself (not cut by the length limit). */
const ENDED = /[.!?…。！？」』"“”»)~♪]$|\p{Extended_Pictographic}\uFE0F?$/u;
/** Where a sentence ends (Latin and Japanese marks). */
const SENTENCE_END = /[.!?…。！？]/g;

/**
 * The spoken words of a reply: actions between asterisks left out, and a reply cut off by the
 * length limit (ending mid-sentence) ends at its last full sentence.
 */
export function spokenWords(text: string): string {
  const words = text
    .replace(/\*[^*\n]*\*/g, ' ')
    .replace(/\*/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
  if (ENDED.test(words)) return words;
  const end = Math.max(-1, ...[...words.matchAll(SENTENCE_END)].map((match) => match.index));
  // Without any full sentence the fragment stays (better than nothing).
  return end > 0 ? words.slice(0, end + 1).trim() : words;
}
