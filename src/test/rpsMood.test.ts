import { describe, expect, it } from 'vitest';
import {
  afterMatch,
  announce,
  answered,
  cheatHand,
  decider,
  emptyRivalry,
  freshSitting,
  habit,
  inviteGap,
  INVITE_GAP_MS,
  INVITE_WISH,
  lastTime,
  matchOver,
  parseRivalry,
  roundStyle,
  SITTING_GAP_MS,
  SULK_MS,
  sulking,
  wantsToAsk,
} from '../games/rpsMood';
import { emptyBond, parseBond } from '../components/companion/petBond';

/** Chance that returns the given values in turn (then the last one). */
const seq = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)]!;
};

describe('rock-paper-scissors matches', () => {
  it('ends at two won rounds and knows the deciding round', () => {
    expect(matchOver({ pet: 1, you: 1 })).toBe(false);
    expect(decider({ pet: 1, you: 1 })).toBe(true);
    expect(matchOver({ pet: 2, you: 0 })).toBe(true);
    expect(decider({ pet: 2, you: 1 })).toBe(false);
  });

  it('counts a won match, gets cocky and wants another one', () => {
    const { rivalry, verdict } = afterMatch(emptyRivalry(), true, 'playful', 1000, () => 0);
    expect(rivalry).toMatchObject({ won: 1, lost: 0, streak: 1, sitting: { pet: 1, you: 0 }, owed: true, lastAt: 1000 });
    expect(rivalry.cocky).toBeGreaterThan(0.3);
    expect(verdict).toBe('again');
  });

  it('wants revenge after a loss, quits and sulks after too many in a row', () => {
    const lost = afterMatch(emptyRivalry(), false, 'playful', 1000, () => 0);
    expect(lost.verdict).toBe('revenge');
    expect(lost.rivalry.streak).toBe(-1);
    // The shy give up after two lost matches; then they sulk for a while.
    const once = afterMatch(emptyRivalry(), false, 'shy', 1000, () => 0.99).rivalry;
    const twice = afterMatch(once, false, 'shy', 2000, () => 0.99);
    expect(twice.verdict).toBe('quit');
    expect(twice.rivalry.sulkUntil).toBe(2000 + SULK_MS);
    expect(sulking(twice.rivalry, 2000 + SULK_MS - 1)).toBe(true);
    expect(sulking(twice.rivalry, 2000 + SULK_MS)).toBe(false);
  });

  it('the lazy have had enough after two matches, without being cross', () => {
    const one = afterMatch(emptyRivalry(), true, 'lazy', 1000, () => 0.99).rivalry;
    const two = afterMatch(one, true, 'lazy', 2000, () => 0.99);
    expect(two.verdict).toBe('tired');
    expect(two.rivalry.sulkUntil).toBe(0);
  });

  it('starts a new evening after a long break and remembers the last one', () => {
    let rivalry = emptyRivalry();
    for (const [at, won] of [[1000, false], [2000, false], [3000, true]] as const) rivalry = afterMatch(rivalry, won, 'playful', at, () => 0.99).rivalry;
    expect(lastTime(rivalry, 4000)).toBeNull();
    const later = 3000 + SITTING_GAP_MS;
    expect(lastTime(rivalry, later)).toEqual({ you: 2, pet: 1, who: 'you' });
    const fresh = freshSitting(rivalry, later);
    expect(fresh.sitting).toEqual({ pet: 0, you: 0 });
    expect(fresh.last).toEqual({ pet: 1, you: 2 });
  });

  it('plays carelessly when cocky and now and then on purpose when it leads', () => {
    const base = { skill: 0.8, risk: 0.5 };
    const cocky = { ...emptyRivalry(), cocky: 1 };
    expect(roundStyle(base, cocky, { pet: 0, you: 0 }, 'curious', () => 0).skill).toBeCloseTo(0.24);
    const leading = roundStyle(base, emptyRivalry(), { pet: 1, you: 0 }, 'cuddly', () => 0);
    expect(leading).toMatchObject({ skill: 0, mercy: true });
    // The curious never let you win.
    expect(roundStyle(base, emptyRivalry(), { pet: 1, you: 0 }, 'curious', () => 0).mercy).toBe(false);
  });
});

describe('rock-paper-scissors tricks', () => {
  it('honest ones play what they announce, bluffers what beats your answer', () => {
    expect(announce('shy', seq(0, 0))).toEqual({ said: 'rock', plays: 'rock', bluff: false });
    // Rock announced, you answer paper, the bluffer plays scissors.
    expect(announce('playful', seq(0, 0, 0))).toEqual({ said: 'rock', plays: 'scissors', bluff: true });
    expect(announce('playful', () => 0.99)).toBeNull();
  });

  it('swaps a losing hand only when that does not decide the match', () => {
    expect(cheatHand('playful', 'scissors', 'rock', { pet: 0, you: 0 }, () => 0)).toBe('paper');
    expect(cheatHand('playful', 'scissors', 'rock', { pet: 1, you: 0 }, () => 0)).toBeNull();
    expect(cheatHand('playful', 'rock', 'scissors', { pet: 0, you: 0 }, () => 0)).toBeNull();
    expect(cheatHand('curious', 'scissors', 'rock', { pet: 0, you: 0 }, () => 0)).toBeNull();
  });

  it('notices what usually follows the last hand', () => {
    expect(habit(['rock', 'paper', 'rock', 'paper', 'rock', 'paper', 'rock'])).toEqual({ after: 'rock', next: 'paper' });
    expect(habit(['rock', 'paper', 'rock', 'scissors', 'rock', 'rock', 'rock'])).toBeNull();
    expect(habit(['rock', 'paper'])).toBeNull();
  });
});

describe('rock-paper-scissors invitations', () => {
  it('asks when it wants to play, waits longer after each no, never while sulking', () => {
    const rivalry = emptyRivalry();
    expect(wantsToAsk(rivalry, INVITE_WISH - 0.01, 'playful', INVITE_GAP_MS)).toBeNull();
    expect(wantsToAsk(rivalry, INVITE_WISH, 'curious', INVITE_GAP_MS * 2)).toBe('invite');
    const asked = answered(rivalry, 'no', 1000);
    expect(asked.noes).toBe(1);
    expect(inviteGap(asked, 'curious')).toBeGreaterThan(inviteGap(rivalry, 'curious'));
    expect(wantsToAsk(asked, 1, 'curious', 1000 + inviteGap(rivalry, 'curious'))).toBeNull();
    // No answer counts less than a no; a yes forgets the noes.
    expect(answered(asked, 'none', 2000).noes).toBe(1.5);
    expect(answered(asked, 'yes', 2000).noes).toBe(0);
    // The playful ask more often than the lazy.
    expect(inviteGap(rivalry, 'playful')).toBeLessThan(inviteGap(rivalry, 'lazy'));
    const cross = { ...rivalry, sulkUntil: 5000, sulked: true };
    expect(wantsToAsk(cross, 1, 'playful', 4000)).toBeNull();
    expect(wantsToAsk(cross, 0, 'playful', 5000)).toBe('comeback');
  });
});

describe('rock-paper-scissors in the bond', () => {
  it('is kept with the bond and survives bad data', () => {
    const rps = { ...emptyRivalry(), won: 3, lost: 1, streak: -1, owed: true, last: { pet: 2, you: 1 } };
    expect(parseBond(JSON.stringify({ ...emptyBond(), rps })).rps).toEqual(rps);
    expect(parseBond(JSON.stringify({ ...emptyBond(), rps: 'x' })).rps).toEqual(emptyRivalry());
    expect(parseRivalry({ won: -2, cocky: 9, sitting: null })).toMatchObject({ won: 0, cocky: 1, sitting: { pet: 0, you: 0 } });
  });
});
