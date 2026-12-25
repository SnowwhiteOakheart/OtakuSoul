import { describe, expect, it, vi } from 'vitest';
import { AnimationClip, Group, Object3D, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';
import { createWingClips, wingReach, wingWish } from './wingClips';

const Z = new Vector3(0, 0, 1);
/** Turns the wing around Z by these degrees over `seconds`. */
const clip = (name: string, seconds: number, degrees: number[], bone = 'Wing') =>
  new AnimationClip(name, seconds, [
    new QuaternionKeyframeTrack(
      `${bone}.quaternion`,
      degrees.map((_, i) => (i * seconds) / (degrees.length - 1)),
      degrees.flatMap((deg) => new Quaternion().setFromAxisAngle(Z, (deg * Math.PI) / 180).toArray()),
    ),
  ]);
const CLIPS = [
  clip('Wings_Fold', 1.2, [0, -40, -80]),
  clip('Wings_Folded_Idle', 4, [-80, -78, -80]),
  clip('Wings_Flap', 1, [50, 0, -40, 0, 50]),
  clip('Wings_Glide', 4, [13, 15, 13]),
];

function rig() {
  const scene = new Group();
  const wing = new Object3D();
  wing.name = 'Wing';
  scene.add(wing);
  const wings = createWingClips(scene, CLIPS);
  if (!wings) throw new Error('Die Flügel fehlen');
  /** Plays on; lowest and highest angle. */
  const play = (seconds: number, wish: Parameters<typeof wings.update>[1], idle = false) => {
    let [low, high, open] = [Infinity, -Infinity, false];
    for (let i = 0; i < seconds * 60; i += 1) {
      open = wings.update(1 / 60, wish, idle);
      const angle = (2 * Math.atan2(wing.quaternion.z, wing.quaternion.w) * 180) / Math.PI;
      [low, high] = [Math.min(low, angle), Math.max(high, angle)];
    }
    return { low, high, open };
  };
  return { wings, wing, play };
}

describe('wing clips', () => {
  it('needs all clips, for bones the model has', () => {
    const scene = new Group();
    expect(createWingClips(scene, CLIPS)).toBeNull();
    const wing = new Object3D();
    wing.name = 'Wing';
    scene.add(wing);
    expect(createWingClips(scene, CLIPS)).not.toBeNull();
    expect(createWingClips(scene, CLIPS.slice(1))).toBeNull();
    expect(createWingClips(scene, [...CLIPS.slice(0, 3), clip('Wings_Glide', 4, [0, 1], 'Tail')])).toBeNull();
  });

  it('folds, beats, glides and comes back to rest', () => {
    const { wings, wing, play } = rig();
    expect(play(0.5, 'folded').open).toBe(true);
    expect(play(3, 'folded').open).toBe(false);
    expect(play(4, 'folded')).toMatchObject({ low: expect.closeTo(-80, 0), high: expect.closeTo(-78, 0) });
    play(1, 'beat');
    const beating = play(1, 'beat');
    expect(beating.high).toBeGreaterThan(45);
    expect(beating.low).toBeLessThan(-35);
    play(1, 'glide');
    const gliding = play(4, 'glide');
    expect(gliding.low).toBeGreaterThan(12);
    expect(gliding.high).toBeLessThan(16);
    expect(play(1, 'open').open).toBe(true);
    expect(wing.quaternion.angleTo(new Quaternion())).toBeCloseTo(0);
    play(3, 'folded');
    wings.reset();
    expect(wing.quaternion.angleTo(new Quaternion())).toBeCloseTo(0);
  });

  it('flutters while held, glides once let go', () => {
    const air = { grounded: false, loop: 'fall', airTime: 5 };
    expect(wingWish({ ...air, held: true })).toBe('flutter');
    expect(wingWish({ ...air, held: false })).toBe('glide');
    expect(wingWish({ ...air, held: false, airTime: 0.2 })).toBe('beat');
    expect(wingWish({ ...air, held: false, grounded: true })).toBe('folded');
    expect(wingWish({ ...air, held: false, loop: 'walk' })).toBe('folded');
    expect(wingWish({ ...air, held: false, loop: null })).toBeNull();
  });

  it('moves out less far where the view is narrow', () => {
    expect(wingReach(2)).toBe(1);
    expect(wingReach(0.68)).toBeCloseTo(0.48, 1);
    expect(wingReach(0.3)).toBe(0.35);
    const { wings, wing } = rig();
    let most = 0;
    for (let i = 0; i < 120; i += 1) {
      wings.update(1 / 60, 'beat', false, 0.5);
      most = Math.max(most, wing.quaternion.angleTo(new Quaternion()));
    }
    expect((most * 180) / Math.PI).toBeCloseTo(25, 0);
  });

  it('folds them now and then while nothing goes on, but not in between', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const { play } = rig();
      expect(play(34, null, true).open).toBe(true);
      expect(play(4, null, true).open).toBe(false);
      expect(play(1.5, null, false).open).toBe(true);
      expect(play(34, null, true).open).toBe(true);
      expect(play(4, null, true).open).toBe(false);
      expect(play(20, null, true).open).toBe(true);
    } finally {
      random.mockRestore();
    }
  });
});
