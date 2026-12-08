import { translate, type TranslationKey } from '../../../i18n';
import type { PetEvent } from '../../../types/generated/PetEvent';

/** Variants of each fixed game line (`pet.gameHello1` …). */
const VARIANTS = 3;
const PREFIX: Partial<Record<PetEvent, string>> = { game: 'pet.gameHello', gameLong: 'pet.gameLong', gameOver: 'pet.gameOver' };

/**
 * A fixed line about the game, for when no model may answer (remarks off, or a local model that
 * is not running and must not start beside the game); null for other events.
 */
export function gameLine(event: PetEvent, minutes = 0, pick = Math.random()): string | null {
  const prefix = PREFIX[event];
  if (!prefix) return null;
  const n = Math.min(VARIANTS, Math.floor(pick * VARIANTS) + 1);
  return translate(`${prefix}${n}` as TranslationKey, { hours: Math.max(1, Math.round(minutes / 60)) });
}
