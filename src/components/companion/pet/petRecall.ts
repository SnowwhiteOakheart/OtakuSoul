import type { EpisodicMemory } from '../../../types/generated/EpisodicMemory';
import type { IntentionEntry } from '../../../types/generated/IntentionEntry';

/**
 * What the pet asks about when it knocks (`PetPrefs.knockMemories`): something the user meant to
 * do, right after or shortly before it was due, else something they told the character. Pure; the
 * main window loads the memory and hands the choice to the model as one short request.
 */
export interface Recall {
  /** Remembered as asked, so it does not come again soon. */
  key: string;
  text: string;
  /** How it lies in time: over, still to come, or just something told. */
  when: 'past' | 'soon' | 'told';
}

const DAY_S = 86_400;
/** Asks about a plan from this long after it was due until … */
const PAST_S: [number, number] = [2 * 3600, 5 * DAY_S];
/** … and before it, this far ahead. */
const SOON_S = 2 * DAY_S;
const MAX_CHARS = 240;
/** Memories that are nobody's small talk. */
const PRIVATE = new Set(['secret']);

export function pickRecall(
  intentions: IntentionEntry[],
  memories: EpisodicMemory[],
  asked: readonly string[],
  nowS: number,
  random: () => number = Math.random,
): Recall | null {
  const fresh = (key: string) => !asked.includes(key);
  const plans = intentions
    .filter((i) => i.time_basis === 'real' && i.due_at !== null && i.initiator !== 'character' && i.status !== 'abandoned')
    .flatMap((i): Recall[] => {
      // A whole day is over in its evening.
      const since = nowS - i.due_at! - (i.due_has_time ? 0 : 18 * 3600);
      const text = [i.title, i.details].filter(Boolean).join(': ').slice(0, MAX_CHARS);
      if (since >= PAST_S[0] && since <= PAST_S[1]) return [{ key: `i${i.id}-past`, text, when: 'past' }];
      if (since < 0 && -since <= SOON_S && i.status === 'pending') return [{ key: `i${i.id}-soon`, text, when: 'soon' }];
      return [];
    })
    .filter(({ key }) => fresh(key));
  // What is over comes first: "how did it go?".
  const plan = plans.find((p) => p.when === 'past') ?? plans[0];
  if (plan) return plan;
  const told = memories.filter(
    (m) => m.significance >= 2 && !m.needs_review && !PRIVATE.has(m.category) && m.content.trim() && fresh(`m${m.id}`),
  );
  const pick = told[Math.min(told.length - 1, Math.floor(random() * told.length))];
  return pick ? { key: `m${pick.id}`, text: pick.content.trim().slice(0, MAX_CHARS), when: 'told' } : null;
}

const KEY = 'otakusoul.desktopPetAsked';
/** This many are remembered as asked; then the oldest may come again. */
const ASKED_KEPT = 40;

export function loadAsked(characterId: string): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(`${KEY}.${characterId}`) ?? '[]');
    return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

export function saveAsked(characterId: string, key: string) {
  try {
    localStorage.setItem(`${KEY}.${characterId}`, JSON.stringify([...loadAsked(characterId), key].slice(-ASKED_KEPT)));
  } catch {
    // It may ask about the same thing again.
  }
}
