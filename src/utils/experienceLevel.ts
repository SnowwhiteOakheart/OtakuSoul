/** How much the app explains and shows: chosen in the first-run wizard, `pro` goes with expert mode. */
export const EXPERIENCE_LEVELS = ['beginner', 'normal', 'pro'] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

/**
 * The saved level, or for settings from before the levels the one their expert mode stands for.
 * Expert mode wins over a saved level that disagrees, so both always give the same answer.
 */
export const resolveExperienceLevel = (saved: unknown, expertMode: boolean): ExperienceLevel => {
  if (expertMode) return 'pro';
  return saved === 'beginner' || saved === 'normal' ? saved : 'normal';
};
