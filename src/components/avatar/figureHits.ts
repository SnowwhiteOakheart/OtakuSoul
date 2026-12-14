import * as THREE from 'three';
import { isAccessory } from './accessoryRig';

/** Distance between the points on the figure's surface (share of its height). */
const STEP = 0.02;
/** A point covers this much of the distance around it. */
const REACH = 0.8;
const MAX_SPLITS = 12;
/** What counts as the feet in the rest pose: this low and this close to the middle (shares of its height). */
const FEET = { top: 0.06, side: 0.15 };

interface Group {
  /** Moves the points: a bone, or the mesh itself. */
  carrier: THREE.Object3D;
  mesh: THREE.Mesh;
  points: THREE.Vector3[];
}

/**
 * Whether a place on screen is on the figure where no picture of it exists here (Godot draws it):
 * points spread over its surface, each following the bone that moves it most.
 */
export class FigureHits {
  private readonly groups = new Map<string, Group>();
  private readonly step: number;
  private readonly point = new THREE.Vector3();
  /** The feet in the rest pose, in the scene. */
  private readonly feet: THREE.Vector3[] = [];

  /** `root` in its rest pose, world matrices up to date; a worn accessory counts only as `root` itself. */
  constructor(root: THREE.Object3D, private readonly height: number) {
    this.step = Math.max(1e-4, height * STEP);
    const taken = new Set<string>();
    const visit = (node: THREE.Object3D) => {
      if (node !== root && isAccessory(node)) return;
      if ((node as THREE.Mesh).isMesh) this.spread(node as THREE.SkinnedMesh, taken);
      for (const child of node.children) visit(child);
    };
    visit(root);
  }

  /** How many points there are. */
  get size() {
    let sum = 0;
    for (const { points } of this.groups.values()) sum += points.length;
    return sum;
  }

  private spread(mesh: THREE.SkinnedMesh, taken: Set<string>) {
    const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!position) return;
    const bones = mesh.isSkinnedMesh ? mesh.skeleton.bones : null;
    const skinIndex = mesh.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const skinWeight = mesh.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    // From the mesh's space to each bone's.
    const toBone = bones?.map((_, i) => mesh.skeleton.boneInverses[i]!.clone().multiply(mesh.bindMatrix));
    const strongest = (vertex: number) => {
      if (!bones || !skinIndex || !skinWeight) return -1;
      let best = 0;
      for (let k = 1; k < 4; k += 1) {
        if (skinWeight.getComponent(vertex, k) > skinWeight.getComponent(vertex, best)) best = k;
      }
      return skinIndex.getComponent(vertex, best);
    };
    const put = (at: THREE.Vector3, bone: number) => {
      const carrier = bone >= 0 ? bones![bone] : mesh;
      if (!carrier) return;
      const local = at.clone();
      if (bone >= 0) local.applyMatrix4(toBone![bone]!);
      const world = this.point.copy(local).applyMatrix4(carrier.matrixWorld);
      const [cx, cy, cz] = [world.x, world.y, world.z].map((v) => Math.round(v / this.step));
      const cell = `${mesh.id}:${cx}:${cy}:${cz}`;
      if (taken.has(cell)) return;
      taken.add(cell);
      if (world.y < this.height * FEET.top && Math.abs(world.x) < this.height * FEET.side) this.feet.push(world.clone());
      const key = `${mesh.id}:${bone}`;
      const group = this.groups.get(key) ?? { carrier, mesh, points: [] };
      group.points.push(local);
      this.groups.set(key, group);
    };
    const index = mesh.geometry.getIndex();
    const corners = index?.count ?? position.count;
    const scale = mesh.matrixWorld.getMaxScaleOnAxis();
    const [a, b, c, at] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i + 2 < corners; i += 3) {
      const [ia, ib, ic] = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
      a.fromBufferAttribute(position, ia!);
      b.fromBufferAttribute(position, ib!);
      c.fromBufferAttribute(position, ic!);
      // Large faces (skirts, capes) get points between their corners too.
      const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) * scale;
      const splits = Math.min(MAX_SPLITS, Math.max(1, Math.ceil(longest / this.step)));
      const bone = strongest(ia!);
      for (let u = 0; u <= splits; u += 1) {
        for (let v = 0; u + v <= splits; v += 1) {
          at.copy(a)
            .multiplyScalar(1 - (u + v) / splits)
            .addScaledVector(b, u / splits)
            .addScaledVector(c, v / splits);
          put(at, bone);
        }
      }
    }
  }

  /**
   * How far above the picture's bottom edge the soles show in the rest pose (share of its height;
   * negative: below it), or null without feet. Nearer parts (toes) show lower.
   */
  soles(camera: THREE.PerspectiveCamera): number | null {
    camera.updateMatrixWorld();
    let lowest: number | null = null;
    for (const foot of this.feet) {
      const { y } = this.point.copy(foot).project(camera);
      if (lowest === null || y < lowest) lowest = y;
    }
    return lowest === null ? null : (lowest + 1) / 2;
  }

  /** Is (x, y) (px in a viewer of `width` × `height`) on the figure as posed and seen now? */
  at(x: number, y: number, width: number, height: number, camera: THREE.PerspectiveCamera): boolean {
    const { point } = this;
    camera.updateMatrixWorld();
    const perUnit = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    for (const { carrier, mesh, points } of this.groups.values()) {
      if (!mesh.visible) continue;
      for (const local of points) {
        point.copy(local).applyMatrix4(carrier.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        const depth = -point.z;
        if (depth <= 0) continue;
        const px = width / 2 + (point.x * perUnit) / depth;
        const py = height / 2 - (point.y * perUnit) / depth;
        if (Math.hypot(px - x, py - y) <= Math.max(2, (this.step * REACH * perUnit) / depth)) return true;
      }
    }
    return false;
  }
}
