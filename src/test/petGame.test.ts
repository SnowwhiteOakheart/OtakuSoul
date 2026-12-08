import { describe, expect, it } from 'vitest';
import { gameLine } from '../components/companion/pet/gameLines';
import { GAME_AGAIN_MS, GAME_GRACE_MS, GAME_LONG_MS, GAME_OVER_MIN_MS, GameSession } from '../components/companion/pet/gameSession';

const MIN = 60_000;

describe('game session', () => {
  it('suggests a break after long play only while shown, then again an hour later', () => {
    const game = new GameSession();
    expect(game.update(0, true, false)).toBeNull();
    expect(game.playing).toBe(true);
    // Hidden in the game: nothing to say.
    expect(game.update(GAME_LONG_MS, true, false)).toBeNull();
    expect(game.update(GAME_LONG_MS + MIN, true, true)).toEqual({ kind: 'long', minutes: 121 });
    expect(game.update(GAME_LONG_MS + 2 * MIN, true, true)).toBeNull();
    expect(game.update(GAME_LONG_MS + MIN + GAME_AGAIN_MS, true, true)).toEqual({ kind: 'long', minutes: 181 });
  });

  it('ends a game only after a while out of fullscreen and asks about long ones', () => {
    const game = new GameSession();
    game.update(0, true, false);
    game.update(GAME_OVER_MIN_MS, true, false);
    // A quick alt-tab: still the same game.
    expect(game.update(GAME_OVER_MIN_MS + MIN, false, true)).toBeNull();
    expect(game.update(GAME_OVER_MIN_MS + 2 * MIN, true, false)).toBeNull();
    expect(game.minutes(GAME_OVER_MIN_MS + 2 * MIN)).toBe(62);
    const end = GAME_OVER_MIN_MS + 2 * MIN;
    expect(game.update(end + GAME_GRACE_MS, false, true)).toEqual({ kind: 'over', minutes: 62 });
    expect(game.playing).toBe(false);
    // A short game ends without a word.
    game.update(0, true, true);
    expect(game.update(10 * MIN + GAME_GRACE_MS, false, true)).toBeNull();
  });

  it('has fixed lines for the games only, with the hours rounded', () => {
    expect(gameLine('game', 0, 0)).toBe('Ich schau Dir zu – viel Glück!');
    expect(gameLine('gameLong', 150, 0)).toBe('Schon 3 Stunden am Spielen – kurze Pause?');
    expect(gameLine('gameOver', 70, 0.99)).toBe('Willkommen zurück! Hast Du gewonnen?');
    expect(gameLine('thrown')).toBeNull();
  });
});
