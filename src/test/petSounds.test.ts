import { describe, expect, it } from 'vitest';
import { KNOCK_HITS_S } from '../components/avatar/handTimeline';
import { CHIME_PEAK, soundsFor, STEP_PEAK, stepGap, type SoundState } from '../components/companion/pet/petSounds';

const quiet: SoundState = { fx: null, hands: null, eat: null, falling: false };

describe('petSounds', () => {
  it('knocks in time with the hand, once per knocking', () => {
    const knocking = { ...quiet, fx: { kind: 'knock', id: 3 } };
    expect(soundsFor(quiet, knocking).map(({ at }) => at)).toEqual([...KNOCK_HITS_S]);
    expect(soundsFor(knocking, knocking)).toEqual([]);
  });
  it('lands, and claps only once for the two of them', () => {
    expect(soundsFor({ ...quiet, falling: true }, quiet)).toEqual([{ sound: 'land', at: 0 }]);
    const five = { ...quiet, hands: { kind: 'five' as const, id: 1 } };
    expect(soundsFor(quiet, five)).toHaveLength(1);
    expect(soundsFor(quiet, five, true)).toEqual([]);
  });
  it('steps faster when running, too soft to count as music', () => {
    expect(stepGap(2)).toBeLessThan(stepGap(1));
    expect(STEP_PEAK).toBeLessThan(0.02);
  });
  it('rings without startling itself (0.4 out of quiet)', () => {
    expect(CHIME_PEAK).toBeLessThan(0.4);
  });
});
