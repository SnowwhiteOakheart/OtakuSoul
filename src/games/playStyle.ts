import { blend, type Nature, type Temperament } from '../components/companion/pet/petTemperament';
import type { PlayStyle } from './types';

/** How strong the character plays: by its temperament, or as the user set it. */
export type Difficulty = 'nature' | 'easy' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['nature', 'easy', 'hard'];

/** Skill and risk per temperament: the curious think ahead, the playful gamble, the shy play safe. */
const SKILL: Record<Temperament, number> = { curious: 0.8, shy: 0.6, playful: 0.5, cuddly: 0.45, lazy: 0.3 };
const RISK: Record<Temperament, number> = { playful: 0.85, curious: 0.5, lazy: 0.45, cuddly: 0.3, shy: 0.1 };

export function playStyle(nature: Nature, difficulty: Difficulty): PlayStyle {
  const risk = blend(nature, (t) => RISK[t]);
  if (difficulty === 'easy') return { skill: 0.1, risk: Math.max(risk, 0.6) };
  if (difficulty === 'hard') return { skill: 1, risk: Math.min(risk, 0.2) };
  return { skill: blend(nature, (t) => SKILL[t]), risk };
}
