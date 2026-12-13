import { describe, expect, it } from 'vitest';
import { PetBehavior, type PetCue } from '../components/companion/petBehavior';
import { BALL_RADIUS, restingPlace, stepBall, type Ball } from '../components/companion/pet/petBall';

const area = { x: 0, y: 0, width: 1920, height: 1040 };

describe('pet ball', () => {
  it('bounces, stays on the screen and comes to rest where it said', () => {
    let ball: Ball = { x: 300, y: 500, vx: 1800, vy: -900 };
    const to = restingPlace(ball, area, 1);
    let still = false;
    for (let i = 0; i < 1500 && !still; i++) {
      ({ ball, still } = stepBall(ball, area, 1));
      expect(ball.x).toBeGreaterThanOrEqual(BALL_RADIUS);
      expect(ball.x).toBeLessThanOrEqual(area.width - BALL_RADIUS);
    }
    expect(still).toBe(true);
    expect(ball.y).toBe(area.height - BALL_RADIUS);
    expect(ball.x).toBeCloseTo(to, 3);
  });

  /** The pet in front of the ball at once; `stop` ends it on the way back. */
  const play = (stop = false) => {
    const pet = new PetBehavior(0, () => 0.5);
    pet.setPhysics(true);
    pet.setNature('playful', 'normal');
    pet.setGrounded(true, 0);
    pet.setMusic(true);
    pet.tick(0);
    expect(pet.fetch(0, [], 900, 300)).toBe(true);
    const seen: PetCue[] = [];
    const walks: number[] = [];
    let held = false;
    for (let now = 100; now < 20_000; now += 100) {
      const { frame, cues } = pet.tick(now);
      held ||= frame.hands?.item === 'ball';
      for (const cue of cues) {
        seen.push(cue);
        if (cue.kind === 'take') pet.holdBall(true);
        if (cue.kind !== 'walkTo') continue;
        walks.push(cue.x);
        if (stop && walks.length === 2) pet.dragStart(now);
        else pet.goalReached(now);
      }
    }
    return { gave: seen.find((c) => c.kind === 'give'), played: seen.some((c) => c.kind === 'play'), walks, held };
  };

  it('fetches it and brings it back, to music too', () => {
    expect(play()).toEqual({ gave: { kind: 'give', home: true }, played: true, walks: [900, 300], held: true });
  });

  it('does not let a plan of its own push the ball aside', () => {
    const pet = new PetBehavior(0, () => 0.5);
    pet.setPhysics(true);
    pet.setNature('playful', 'normal');
    pet.setGrounded(true, 0);
    pet.tick(0);
    expect(pet.fetch(0, [], 900, 300)).toBe(true);
    pet.follow(0, 'nest', { points: [0], target: null, gaze: { x: 0, y: 0 } });
    expect(pet.planning).toBe('fetch');
  });

  it('drops it when picked up on the way', () => {
    expect(play(true)).toMatchObject({ gave: { kind: 'give', home: false }, played: false });
  });
});
