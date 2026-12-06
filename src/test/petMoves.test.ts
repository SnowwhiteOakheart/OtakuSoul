import { describe, expect, it } from 'vitest';
import { HAND_POSE_S, JUMP_CROUCH_S, jumpCrouch, KICK_HIT_S, kickLift } from '../components/avatar/handTimeline';

describe('stamping and jumping', () => {
  it('lifts the knee and has the foot down at the hit', () => {
    expect(kickLift(0)).toBe(0);
    expect(kickLift(KICK_HIT_S - 0.1)).toBeCloseTo(1, 1);
    expect(kickLift(KICK_HIT_S)).toBe(0);
    expect(HAND_POSE_S.kick).toBeGreaterThan(KICK_HIT_S);
  });

  it('is lowest at take-off and straight again soon after', () => {
    expect(jumpCrouch(0)).toBe(0);
    expect(jumpCrouch(JUMP_CROUCH_S)).toBeCloseTo(1);
    expect(jumpCrouch(HAND_POSE_S.jump)).toBe(0);
  });
});
