import { drift, mindForPrompt } from '../components/companion/pet/petMind';
import type { Nature } from '../components/companion/pet/petTemperament';
import { needs, parseBond } from '../components/companion/petBond';
import { api } from './api';
import { loadPetPrefs } from './desktopPet';

/**
 * The desktop pet's inner state for the talk with it (`petMind.ts`), as its window last wrote it
 * down; null while its inner life is off or has not begun.
 */
export async function petMindPrompt(characterId: string, nature: Nature, name: string, user: string, now = Date.now()): Promise<string | null> {
  if (!loadPetPrefs().innerLife) return null;
  // The talk goes on without it.
  const bond = parseBond(await api.getPetBond(characterId).catch(() => null));
  if (bond.mind.at === 0) return null;
  const mind = drift(bond.mind, now, nature, false);
  return mindForPrompt(mind, { ...mind.drives, hunger: needs(bond, now, now).hunger }, now, name, user);
}
