import type { StageState } from '../../types';

/** Genres of quiet stories: no fights expected, so values, rests and tactics stay hidden. */
const CALM_GENRES = new Set(['slice_of_life', 'comedy', 'romance']);

/** The genre from the story's gallery data (`extensions.otakusoul_story.genre`), if any. */
export function storyGenre(state: StageState | null | undefined): string | null {
  const extensions = state?.definition.extensions;
  if (!extensions || typeof extensions !== 'object' || Array.isArray(extensions)) return null;
  const story = (extensions as Record<string, unknown>).otakusoul_story;
  if (!story || typeof story !== 'object') return null;
  const genre = (story as Record<string, unknown>).genre;
  return typeof genre === 'string' ? genre : null;
}

/**
 * A quiet story without rules and without a running fight: the Stage leaves out hit points,
 * stress, rests and the tactics tab (they come back as soon as a fight starts).
 */
export function isCalmStory(state: StageState | null | undefined): boolean {
  if (!state || state.definition.rules?.ruleset === '5e' || state.combat?.is_active) return false;
  const genre = storyGenre(state);
  return genre !== null && CALM_GENRES.has(genre);
}
