import * as THREE from 'three';
import { reachWithArm } from './armReach';
import type { V3 } from './ragdoll';

/**
 * Turning a rig's bones by turns given in the world, whatever way the rig's own axes point
 * (VRM 0.x and 1.0 alike). Used by the pet's hanging and getting up (`petHang.ts`).
 */

// Scratch values (single-threaded; no caller keeps them across a call).
const parentTurn = new THREE.Quaternion();
const axisTurn = new THREE.Quaternion();
const inParent = new THREE.Quaternion();
const aimTurn = new THREE.Quaternion();
const now = new THREE.Vector3();
const from = new THREE.Vector3();
const want = new THREE.Vector3();
const keepUpper = new THREE.Quaternion();
const keepLower = new THREE.Quaternion();

/** Turns a bone by a turn given in the world. */
export function turnInWorld(node: THREE.Object3D, turn: THREE.Quaternion) {
  const parent = node.parent;
  if (parent) parent.getWorldQuaternion(parentTurn);
  else parentTurn.identity();
  // In the parent's space: parent⁻¹ · turn · parent, applied before the bone's own turn.
  inParent.copy(parentTurn).invert().multiply(turn).multiply(parentTurn);
  node.quaternion.premultiply(inParent);
  node.updateWorldMatrix(false, true);
}

/** Turns `node` so the way to `child` points along `direction` (world). */
export function aimBone(node: THREE.Object3D | null, child: THREE.Object3D | null, direction: V3) {
  if (!node || !child) return;
  child.getWorldPosition(now).sub(node.getWorldPosition(from));
  want.set(direction.x, direction.y, direction.z);
  if (now.lengthSq() < 1e-10 || want.lengthSq() < 1e-10) return;
  turnInWorld(node, aimTurn.setFromUnitVectors(now.normalize(), want.normalize()));
}

/** Turns a bone by `angle` about a world axis (without updating its world matrix). */
export function bendInWorld(node: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  const parent = node.parent;
  if (parent) parent.getWorldQuaternion(parentTurn);
  else parentTurn.identity();
  axisTurn.setFromAxisAngle(axis, angle);
  inParent.copy(parentTurn).invert().multiply(axisTurn).multiply(parentTurn);
  node.quaternion.premultiply(inParent);
}

/** Turns a limb (upper, lower, end) so its end hangs at `target`, mixed in by `weight`. */
export function reachLimb(
  upper: THREE.Object3D | null,
  lower: THREE.Object3D | null,
  end: THREE.Object3D | null,
  target: THREE.Vector3,
  weight: number,
) {
  if (!upper || !lower || !end || weight <= 0.001) return;
  keepUpper.copy(upper.quaternion);
  keepLower.copy(lower.quaternion);
  reachWithArm(upper, lower, end, target);
  upper.quaternion.copy(keepUpper.slerp(upper.quaternion, weight));
  lower.quaternion.copy(keepLower.slerp(lower.quaternion, weight));
  upper.updateWorldMatrix(false, true);
}
