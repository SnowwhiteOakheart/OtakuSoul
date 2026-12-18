import { describe, expect, it, vi } from 'vitest';
import { Group, Object3D } from 'three';
import { createWingIdle } from './wingIdle';

describe('Snowwhite wing idle', () => {
  it('requires both rig bones, waits for idle and returns to the original pose', () => {
    const scene = new Group();
    const left = new Object3D();
    left.name = 'Snowwhite_Wing_RootL';
    left.rotateX(0.3);
    scene.add(left);
    expect(createWingIdle(scene)).toBeNull();

    const right = new Object3D();
    right.name = 'Snowwhite_Wing_Root.R';
    scene.add(right);
    const rest = left.quaternion.clone();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const idle = createWingIdle(scene);
      if (!idle) throw new Error('Das Flügelrig fehlt');
      expect(idle.update(20, false)).toBe(false);
      expect(idle.update(4, true)).toBe(false);
      expect(idle.update(1, true)).toBe(false);
      expect(idle.update(1, false)).toBe(false);
      expect(idle.update(0.6, true)).toBe(true);
      expect(left.quaternion.angleTo(rest)).toBeGreaterThan(0.1);
      expect(idle.update(0.5, false)).toBe(true);
      expect(idle.update(2, false)).toBe(false);
      expect(left.quaternion.equals(rest)).toBe(true);
      expect(idle.update(10, true)).toBe(false);
      expect(idle.update(0.6, true)).toBe(false);
    } finally {
      random.mockRestore();
    }
  });
});
