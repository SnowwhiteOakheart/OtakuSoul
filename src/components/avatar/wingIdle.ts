import { MathUtils, PropertyBinding, Quaternion, Vector3, type Object3D } from 'three';

const DURATION = 3;
const POSES = [
  { time: 0, sweep: 0, lift: 0 },
  { time: 0.6, sweep: 8, lift: 2 },
  { time: 1.25, sweep: -13, lift: -3 },
  { time: 2.35, sweep: 5, lift: 1.5 },
  { time: DURATION, sweep: 0, lift: 0 },
] as const;

/**
 * Snowwhite's two root bones drive the flap. The VRM spring joints handle the outer feathers.
 * With the clips of her file (`wingClips.ts`), those put the wings back to rest every frame.
 */
export function createWingIdle(scene: Object3D) {
  const root = (side: string) => {
    const name = 'Snowwhite_Wing_Root.' + side;
    return scene.getObjectByName(name) ?? scene.getObjectByName(PropertyBinding.sanitizeNodeName(name));
  };
  const left = root('L');
  const right = root('R');
  if (!left || !right) return null;

  const hinges = [left, right].map((node, index) => {
    const inverse = node.getWorldQuaternion(new Quaternion()).invert();
    const side = index === 0 ? 1 : -1;
    return {
      node,
      rest: node.quaternion.clone(),
      sweep: new Vector3(0, side, 0).applyQuaternion(inverse),
      lift: new Vector3(0, 0, side).applyQuaternion(inverse),
    };
  });
  const rotation = new Quaternion();
  let wait = MathUtils.randFloat(5, 9);
  let time = 0;

  const reset = () => {
    for (const hinge of hinges) hinge.node.quaternion.copy(hinge.rest);
  };

  return {
    update(delta: number, idle: boolean) {
      if (wait > 0) {
        if (idle) wait = Math.max(0, wait - delta);
        return false;
      }
      if (time === 0 && !idle) return false;
      // Once started, finish the soft return to rest even if the avatar starts speaking.
      time += delta;
      if (time >= DURATION) {
        reset();
        wait = MathUtils.randFloat(11, 19);
        time = 0;
        return false;
      }
      const next = POSES.findIndex((pose) => pose.time > time);
      const from = POSES[next - 1] ?? POSES[0];
      const to = POSES[next] ?? POSES[4];
      const mix = MathUtils.smoothstep(time, from.time, to.time);
      const sweep = MathUtils.degToRad(MathUtils.lerp(from.sweep, to.sweep, mix));
      const lift = MathUtils.degToRad(MathUtils.lerp(from.lift, to.lift, mix));
      for (const hinge of hinges) {
        hinge.node.quaternion.copy(hinge.rest)
          .multiply(rotation.setFromAxisAngle(hinge.sweep, sweep))
          .multiply(rotation.setFromAxisAngle(hinge.lift, lift));
      }
      return true;
    },
    /** Breaks the stroke off: something else moves the wings. */
    stop() {
      if (time === 0) return;
      wait = MathUtils.randFloat(11, 19);
      time = 0;
    },
    reset,
  };
}
