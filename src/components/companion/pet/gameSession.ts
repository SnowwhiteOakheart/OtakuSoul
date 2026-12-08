/**
 * How long the user has been playing: a fullscreen window in front counts as a game. Alt-tabbing
 * out for a moment does not end it (`GAME_GRACE_MS`). Pure and time-injected (ms), so the pet's
 * remarks about it (a break after long play, "how did it go?" afterwards) are testable.
 */

/** Out of fullscreen this long and the game is over (a quick look at the desktop is not). */
export const GAME_GRACE_MS = 3 * 60_000;
/** Playing this long, the pet (when shown) suggests a break … */
export const GAME_LONG_MS = 2 * 60 * 60_000;
/** … and again after this long. */
export const GAME_AGAIN_MS = 60 * 60_000;
/** A game at least this long gets a "how did it go?" when it ends. */
export const GAME_OVER_MIN_MS = 60 * 60_000;

export type GameNews = { kind: 'long'; minutes: number } | { kind: 'over'; minutes: number } | null;

export class GameSession {
  private since: number | null = null;
  private lastSeen = 0;
  private lastReminder = Number.NEGATIVE_INFINITY;

  /** A game is going on (it may be paused by a quick alt-tab). */
  get playing() {
    return this.since !== null;
  }

  /** Minutes played so far (0 when no game). */
  minutes(now: number) {
    return this.since === null ? 0 : Math.floor((now - this.since) / 60_000);
  }

  /**
   * Advances to `now`: `fullscreen` whether a fullscreen window is in front, `shown` whether
   * the pet is to be seen there. Returns what the pet may say about it.
   */
  update(now: number, fullscreen: boolean, shown: boolean): GameNews {
    if (fullscreen) {
      if (this.since === null) {
        this.since = now;
        this.lastReminder = Number.NEGATIVE_INFINITY;
      }
      this.lastSeen = now;
      const played = now - this.since;
      if (shown && played >= GAME_LONG_MS && now - this.lastReminder >= GAME_AGAIN_MS) {
        this.lastReminder = now;
        return { kind: 'long', minutes: Math.floor(played / 60_000) };
      }
      return null;
    }
    if (this.since === null || now - this.lastSeen < GAME_GRACE_MS) return null;
    const played = this.lastSeen - this.since;
    this.since = null;
    return played >= GAME_OVER_MIN_MS ? { kind: 'over', minutes: Math.floor(played / 60_000) } : null;
  }
}
