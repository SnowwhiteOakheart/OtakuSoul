import { LOOP_ROLES, type LoopRole } from '../../utils/avatarGestures';
import type { Dancer } from '../../utils/dances';

export type LoopReport = (available: Record<LoopRole, boolean>, dancer: Dancer) => void;

/** Flat figures (Live2D, a picture) play no motion files: no walking, sitting or dancing loop. */
export const NO_LOOPS = Object.fromEntries(LOOP_ROLES.map((role) => [role, false])) as Record<LoopRole, boolean>;
export const noDances: Dancer = { dances: [], beat: () => null, follow: () => {} };

/** The pet's faces are VRM expressions; a Live2D model takes the feeling behind them. */
export const EXPRESSION_EMOTIONS: Record<string, string> = {
  happy: 'joy',
  angry: 'anger',
  sad: 'sadness',
  surprised: 'surprise',
  relaxed: 'relief',
  blush: 'embarrassment',
  neutral: 'neutral',
};
