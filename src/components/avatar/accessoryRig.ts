import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** How an accessory sits on this figure, in head units (see `AccessoryFit` in the pet service). */
export interface Fit {
  lift: number;
  forward: number;
  size: number;
}

const AS_MODELLED: Fit = { lift: 0, forward: 0, size: 1 };

/** An accessory to wear: its id, the bytes of its `.glb` and, if adjusted, how it sits. */
export interface WornAccessory {
  id: string;
  bytes: ArrayBuffer;
  fit?: Fit;
}

/** Marks the root of a worn accessory: it belongs to no model part (hiding parts skips it). */
const ACCESSORY = 'otakusoulAccessory';

/** Whether `node` is the root of a worn accessory. */
export const isAccessory = (node: THREE.Object3D) => node.userData[ACCESSORY] === true;

/** Calls `visit` for every node under `root` except worn accessories and what is under them. */
export function traverseFigure(root: THREE.Object3D, visit: (node: THREE.Object3D) => void) {
  if (isAccessory(root)) return;
  visit(root);
  for (const child of root.children) traverseFigure(child, visit);
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
  });
}

/**
 * Accessories on the figure's head. Each is modelled in head units (origin at the head bone, y up,
 * +z where the face looks, 1 = from the head bone to the top of the head); here it is scaled to the
 * figure and held upright and facing forward as in the rest pose, then follows the head.
 */
export class AccessoryRig {
  private head: THREE.Object3D | null = null;
  /** The head bone's world rotation and scale in the rest pose (taken when the figure is set). */
  private readonly restTurn = new THREE.Quaternion();
  private restScale = 1;
  /** World units from the head bone to the top of the head. */
  private unit = 0;
  private headY = 0;
  private topY = 0;
  private readonly worn = new Map<string, THREE.Group>();
  /** Highest point of each accessory above its origin as modelled, in head units. */
  private readonly tops = new Map<string, number>();
  private readonly fits = new Map<string, Fit>();
  private wanted: WornAccessory[] = [];
  private loading = 0;
  private disposed = false;

  /** `onChange`: something was put on or taken off (draw again, frame again). */
  constructor(private readonly onChange: () => void) {}

  /**
   * The figure to dress, in its rest pose: head bone and the heights of the head bone and the top
   * (world units). Null takes everything off the old figure (it goes back to the avatar cache).
   */
  setFigure(head: THREE.Object3D | null, headY = 0, topY = 0) {
    for (const group of this.worn.values()) group.removeFromParent();
    this.head = head;
    if (!head || topY <= headY) {
      this.head = null;
      this.onChange();
      return;
    }
    head.updateWorldMatrix(true, false);
    head.getWorldQuaternion(this.restTurn);
    this.restScale = head.getWorldScale(new THREE.Vector3()).x || 1;
    this.unit = topY - headY;
    this.headY = headY;
    this.topY = topY;
    for (const group of this.worn.values()) this.place(group);
    this.onChange();
  }

  private place(group: THREE.Group) {
    if (!this.head) return;
    // In world space upright and facing the front at rest: undo the head bone's rest turn.
    group.quaternion.copy(this.restTurn).invert();
    group.position.set(0, 0, 0);
    group.scale.setScalar(this.unit / this.restScale);
    this.head.add(group);
  }

  /** Moves the accessory inside its head-unit group: lifted, pushed forward and scaled. */
  private fit(group: THREE.Group, fit: Fit) {
    const inner = group.children[0];
    if (!inner) return;
    inner.position.set(0, fit.lift, fit.forward);
    inner.scale.setScalar(fit.size);
  }

  /** Wears exactly these (others come off); files are parsed once and kept while worn. */
  async wear(items: readonly WornAccessory[]) {
    this.wanted = [...items];
    const load = ++this.loading;
    const ids = new Set(items.map((item) => item.id));
    for (const [id, group] of this.worn) {
      if (ids.has(id)) continue;
      group.removeFromParent();
      disposeTree(group);
      this.worn.delete(id);
      this.tops.delete(id);
      this.fits.delete(id);
    }
    // Worn already: only the seat may have changed.
    for (const item of items) {
      const group = this.worn.get(item.id);
      if (!group) continue;
      const fit = item.fit ?? AS_MODELLED;
      this.fits.set(item.id, fit);
      this.fit(group, fit);
    }
    for (const item of items) {
      if (this.worn.has(item.id)) continue;
      try {
        const gltf = await new GLTFLoader().parseAsync(item.bytes.slice(0), '');
        if (this.disposed || load !== this.loading || !this.wanted.some((w) => w.id === item.id) || this.worn.has(item.id)) {
          disposeTree(gltf.scene);
          continue;
        }
        const group = new THREE.Group();
        group.name = `accessory:${item.id}`;
        group.userData[ACCESSORY] = true;
        gltf.scene.traverse((node) => {
          if ((node as THREE.Mesh).isMesh) {
            node.frustumCulled = false;
            node.castShadow = true;
          }
        });
        group.add(gltf.scene);
        this.tops.set(item.id, new THREE.Box3().setFromObject(gltf.scene).max.y);
        const fit = item.fit ?? AS_MODELLED;
        this.fits.set(item.id, fit);
        this.fit(group, fit);
        this.worn.set(item.id, group);
        this.place(group);
      } catch (error) {
        console.warn(`Zubehör ${item.id} nicht geladen:`, error);
      }
    }
    this.onChange();
  }

  /** How far the worn accessories reach above the figure's top (world units, 0 if not). */
  headroom(): number {
    if (!this.head || this.worn.size === 0) return 0;
    const highest = Math.max(
      ...[...this.tops].map(([id, top]) => {
        const fit = this.fits.get(id) ?? AS_MODELLED;
        return fit.lift + top * fit.size;
      }),
    );
    return Math.max(0, this.headY + highest * this.unit - this.topY);
  }

  /** The ids worn now. */
  wornIds(): string[] {
    return [...this.worn.keys()];
  }

  dispose() {
    this.disposed = true;
    for (const group of this.worn.values()) {
      group.removeFromParent();
      disposeTree(group);
    }
    this.worn.clear();
    this.tops.clear();
    this.fits.clear();
    this.head = null;
  }
}
