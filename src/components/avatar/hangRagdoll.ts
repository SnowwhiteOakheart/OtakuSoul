import * as THREE from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import { Ragdoll, type JointName, type V3 } from './ragdoll';

/** The figure fills about this share of the pet window (`petFigureTop`): window heights to world units. */
const FIGURE_SHARE = 0.78;

/**
 * A ragdoll starting from the body's points now (world): the pet falls freely for the first
 * moments of getting up after a hard landing (`petHang.ts`). `speed` is the landing's speed in
 * window heights per second; `floor` the world height of the ground.
 */
export function ragdollFromPose(
  vrm: VRM,
  shape: { height: number; floor: number; arm: [number, number]; leg: [number, number] },
  speed: { down: number; side: number },
): Ragdoll {
  vrm.scene.updateMatrixWorld(true);
  const bone = (name: VRMHumanBoneName) => vrm.humanoid.getNormalizedBoneNode(name);
  const at = (name: VRMHumanBoneName, fallback: VRMHumanBoneName = 'hips'): V3 => {
    const p = (bone(name) ?? bone(fallback))!.getWorldPosition(new THREE.Vector3());
    return { x: p.x, y: p.y, z: p.z };
  };
  const { height } = shape;
  const hips = at('hips');
  const neck = at('neck', 'chest');
  const head = at('head', 'neck');
  const up = new THREE.Vector3(neck.x - hips.x, neck.y - hips.y, neck.z - hips.z).normalize();
  const joints: Record<JointName, V3> = {
    hips,
    chest: at('chest', 'spine'),
    neck,
    headTop: { x: head.x + up.x * 0.13 * height, y: head.y + up.y * 0.13 * height, z: head.z + up.z * 0.13 * height },
    lShoulder: at('leftUpperArm'),
    rShoulder: at('rightUpperArm'),
    lHip: at('leftUpperLeg'),
    rHip: at('rightUpperLeg'),
    lHand: at('leftHand'),
    rHand: at('rightHand'),
    lFoot: at('leftFoot'),
    rFoot: at('rightFoot'),
  };
  // Window heights per second to world units.
  const perHeight = height / FIGURE_SHARE;
  return new Ragdoll({
    joints,
    velocity: { x: speed.side * perHeight, y: -speed.down * perHeight, z: 0 },
    floor: shape.floor,
    height,
    arm: shape.arm,
    leg: shape.leg,
  });
}
