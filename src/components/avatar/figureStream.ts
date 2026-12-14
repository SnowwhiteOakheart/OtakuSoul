import * as THREE from 'three';
import type { GLTF, GLTFLoaderPlugin, GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * What the Godot figure needs of a posed model (roadmap G2): which way every node went from its
 * place in the file, in world space. A vertex stands in the same place in both programs, so
 * nothing depends on how either of them names, turns or renames bones; motions, hand reaching,
 * ragdoll and spring bones all arrive as they were computed here.
 */

/** A glTF file's nodes that move something, with the way back to their place in the file. */
export interface FigureMap {
  /** Bones and unskinned meshes, in frame order. */
  nodes: { node: number; object: THREE.Object3D; inverseRest: THREE.Matrix4; rest: THREE.Vector3 }[];
  /** Meshes with morph targets (one per glTF node), in frame order. */
  morphs: { node: number; mesh: THREE.Mesh }[];
  /** Every mesh with its glTF node and which part of that node's mesh it is, for hiding parts. */
  parts: { node: number; primitive: number; mesh: THREE.Mesh }[];
}

const maps = new WeakMap<THREE.Object3D, FigureMap>();

/** The map made by `mapFigure` for the model shown in `scene`. */
export const findFigureMap = (scene: THREE.Object3D) => {
  for (const child of scene.children) {
    const map = maps.get(child);
    if (map) return { root: child, map };
  }
  return null;
};

/**
 * Records where the file's nodes are. Call it on a freshly parsed model, before anything turns,
 * scales or poses it.
 */
export function mapFigure({ scene, parser }: Pick<GLTF, 'scene' | 'parser'>): FigureMap {
  const map: FigureMap = { nodes: [], morphs: [], parts: [] };
  scene.updateMatrixWorld(true);
  const reference = (object: THREE.Object3D) =>
    parser.associations.get(object) as { nodes?: number; primitives?: number } | undefined;
  const isRigidPart = (object: THREE.Object3D) =>
    (object as THREE.Mesh).isMesh && !(object as THREE.SkinnedMesh).isSkinnedMesh;
  scene.traverse((object) => {
    const own = reference(object);
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh) {
      // A mesh of several parts is a group: the node is its parent's.
      const node = own?.nodes ?? (object.parent ? reference(object.parent)?.nodes : undefined);
      if (node !== undefined) {
        map.parts.push({ node, primitive: own?.primitives ?? 0, mesh });
        if (mesh.morphTargetInfluences?.length && !map.morphs.some((m) => m.node === node)) map.morphs.push({ node, mesh });
      }
    }
    if (own?.nodes === undefined) return;
    const moves =
      (object as THREE.Bone).isBone ||
      isRigidPart(object) ||
      object.children.some((child) => isRigidPart(child) && reference(child)?.nodes === undefined);
    if (!moves) return;
    map.nodes.push({
      node: own.nodes,
      object,
      inverseRest: object.matrixWorld.clone().invert(),
      rest: new THREE.Vector3().setFromMatrixPosition(object.matrixWorld),
    });
  });
  maps.set(scene, map);
  return map;
}

/** Parses without decoding pictures: the figure here is only posed, Godot draws it. */
export function withoutTextures(_parser: GLTFParser): GLTFLoaderPlugin {
  return { name: 'otakusoul_without_textures', loadTexture: () => Promise.resolve(new THREE.Texture()) };
}

/** Where and how the figure is drawn in one picture. */
export interface FigureView {
  /** The viewer's box on screen (physical px from the window's content), with hops and drops. */
  box: { x: number; y: number; width: number; height: number };
  /** The viewer's size without them (physical px). */
  size: { width: number; height: number };
  camera: THREE.PerspectiveCamera;
  /** Height of the ground shadow (world), null: none. */
  shadow: number | null;
  ambient: number;
  key: number;
  /** Colours of the desktop left and right of the window. */
  tints: readonly [THREE.Light, THREE.Light];
  accessories: readonly THREE.Object3D[];
}

/** Floats before the matrices: box, size, field of view, shadow, lights, tints, number of accessories. */
export const VIEW_FLOATS = 19;
export const MATRIX_FLOATS = 12;
const NO_SHADOW = -1e6;

const moved = new THREE.Matrix4();

/** A matrix as Godot's `Transform3D(x, y, z, origin)`. */
const putMatrix = (into: Float32Array, at: number, { elements: e }: THREE.Matrix4) => {
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 3; row += 1) into[at + column * 3 + row] = e[column * 4 + row]!;
  }
  return at + MATRIX_FLOATS;
};

/** One picture as the floats `streamed.gd` reads; the scene's world matrices must be up to date. */
export function packFrame(map: FigureMap, view: FigureView): Float32Array {
  const morphs = map.morphs.reduce((sum, { mesh }) => sum + (mesh.morphTargetInfluences?.length ?? 0), 0);
  const { box, size, camera, tints, accessories } = view;
  const data = new Float32Array(VIEW_FLOATS + MATRIX_FLOATS * (1 + accessories.length + map.nodes.length) + morphs);
  data.set([
    box.x, box.y, box.width, box.height, size.width, size.height,
    camera.fov, view.shadow ?? NO_SHADOW, view.ambient, view.key,
    ...tints.flatMap(({ color, intensity }) => [color.r, color.g, color.b, intensity]),
    accessories.length,
  ]);
  let at = putMatrix(data, VIEW_FLOATS, camera.matrixWorld);
  for (const accessory of accessories) at = putMatrix(data, at, accessory.matrixWorld);
  for (const { object, inverseRest } of map.nodes) {
    at = putMatrix(data, at, moved.multiplyMatrices(object.matrixWorld, inverseRest));
  }
  for (const { mesh } of map.morphs) {
    data.set(mesh.morphTargetInfluences!, at);
    at += mesh.morphTargetInfluences!.length;
  }
  return data;
}
