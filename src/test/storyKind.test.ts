import { describe, expect, it } from 'vitest';
import { isCalmStory, storyGenre } from '../components/stage/storyKind';
import type { StageState } from '../types';

const state = (genre: string | null, opts: { fiveE?: boolean; fight?: boolean } = {}) =>
  ({
    definition: {
      extensions: genre ? { otakusoul_story: { genre } } : {},
      rules: opts.fiveE ? { ruleset: '5e' } : null,
    },
    combat: { is_active: !!opts.fight },
  }) as unknown as StageState;

describe('isCalmStory', () => {
  it('treats slice of life, comedy and romance as quiet', () => {
    expect(isCalmStory(state('slice_of_life'))).toBe(true);
    expect(isCalmStory(state('comedy'))).toBe(true);
    expect(isCalmStory(state('romance'))).toBe(true);
  });

  it('keeps values for adventure genres, 5e scenes, fights and own scenes', () => {
    expect(isCalmStory(state('fantasy'))).toBe(false);
    expect(isCalmStory(state('slice_of_life', { fiveE: true }))).toBe(false);
    expect(isCalmStory(state('slice_of_life', { fight: true }))).toBe(false);
    expect(isCalmStory(state(null))).toBe(false);
    expect(isCalmStory(null)).toBe(false);
  });

  it('reads the genre from the gallery data', () => {
    expect(storyGenre(state('mystery'))).toBe('mystery');
    expect(storyGenre(state(null))).toBeNull();
  });
});
