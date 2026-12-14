// @vitest-environment jsdom
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FigureHits } from '../components/avatar/figureHits';
import { findFigureMap, mapFigure, MATRIX_FLOATS, packFrame, VIEW_FLOATS, type FigureView } from '../components/avatar/figureStream';

const sent = vi.hoisted(() => ({
  open: vi.fn(() => Promise.resolve()),
  frame: vi.fn(() => Promise.resolve()),
  change: vi.fn(() => Promise.resolve()),
  close: vi.fn(() => Promise.resolve()),
  answer: null as null | ((event: { payload: { type: string; reason?: string } }) => void),
}));
vi.mock('../services/api', () => ({
  api: { openPetFigure: sent.open, sendPetFigureFrame: sent.frame, changePetFigure: sent.change, closePetFigure: sent.close },
}));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({
    listen: (_event: string, handler: typeof sent.answer) => {
      sent.answer = handler;
      return Promise.resolve(() => {
        sent.answer = null;
      });
    },
  }),
}));

import { GodotFigure } from '../services/godotFigure';

/** A bone one metre up that carries a 1 m tall, 0.2 m wide skinned sheet, and a rigid hat on it. */
const figure = () => {
  const scene = new THREE.Group();
  const bone = new THREE.Bone();
  bone.position.set(0, 1, 0);
  const geometry = new THREE.PlaneGeometry(0.2, 1);
  const corners = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(corners * 4), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: corners }, () => [1, 0, 0, 0]).flat(), 4));
  geometry.morphAttributes.position = [geometry.getAttribute('position').clone() as THREE.BufferAttribute];
  const sheet = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  const hat = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  hat.position.y = 0.6;
  bone.add(hat);
  scene.add(bone, sheet);
  scene.updateMatrixWorld(true);
  // Bound at the origin: the sheet stands from 0.5 to 1.5 m once the bone carries it there.
  sheet.bind(new THREE.Skeleton([bone], [new THREE.Matrix4()]), new THREE.Matrix4());
  const associations = new Map<THREE.Object3D, { nodes?: number; meshes?: number; primitives?: number }>([
    [bone, { nodes: 4 }],
    [sheet, { nodes: 5, meshes: 0, primitives: 0 }],
    [hat, { nodes: 6, meshes: 1, primitives: 0 }],
  ]);
  const map = mapFigure({ scene, parser: { associations } } as unknown as Parameters<typeof mapFigure>[0]);
  return { scene, bone, sheet, hat, map };
};

const camera = () => {
  const eye = new THREE.PerspectiveCamera(32, 0.5, 0.1, 20);
  eye.position.set(0, 1, 4);
  eye.updateMatrixWorld();
  return eye;
};
const view = (): FigureView => ({
  box: { x: 1, y: 2, width: 100, height: 200 },
  size: { width: 100, height: 200 },
  camera: camera(),
  shadow: null,
  ambient: 0.85,
  key: 1.2,
  tints: [new THREE.DirectionalLight(0xff0000, 0.5), new THREE.DirectionalLight(0xffffff, 0)],
  accessories: [],
});

describe('figure stream', () => {
  it('sends what moves, by its glTF node', () => {
    const { scene, map } = figure();
    expect(map.nodes.map(({ node }) => node)).toEqual([4, 6]);
    expect(map.nodes[0]!.rest.y).toBeCloseTo(1);
    expect(map.morphs.map(({ node }) => node)).toEqual([5]);
    const world = new THREE.Scene();
    world.add(scene);
    expect(findFigureMap(world)?.map).toBe(map);
  });

  it('sends the way from the place in the file, whatever turned or scaled the model', () => {
    const { scene, bone, sheet, map } = figure();
    scene.rotation.y = Math.PI;
    scene.scale.setScalar(2);
    bone.position.x = 0.5;
    sheet.morphTargetInfluences![0] = 0.25;
    scene.updateMatrixWorld(true);
    const data = packFrame(map, view());
    expect(data.length).toBe(VIEW_FLOATS + MATRIX_FLOATS * 3 + 1);
    const at = VIEW_FLOATS + MATRIX_FLOATS;
    // A vertex at the bone's place in the file goes where the bone is now.
    const [x, y, z, origin] = [0, 3, 6, 9].map((i) => new THREE.Vector3().fromArray(data, at + i));
    const place = origin!.clone().addScaledVector(x!, 0).addScaledVector(y!, 1).addScaledVector(z!, 0);
    expect(place.x).toBeCloseTo(-1);
    expect(place.y).toBeCloseTo(2);
    expect(data.at(-1)).toBeCloseTo(0.25);
  });
});

describe('figure hits', () => {
  it('finds the figure as posed, not beside it and not where a hidden part was', () => {
    const { scene, bone, sheet, hat } = figure();
    const hits = new FigureHits(scene, 1.6);
    const eye = camera();
    const at = (x: number, y: number) => hits.at(x, y, 100, 200, eye);
    expect(at(50, 100)).toBe(true);
    expect(at(80, 100)).toBe(false);
    bone.position.x = 0.35;
    scene.updateMatrixWorld(true);
    expect(at(50, 100)).toBe(false);
    expect(at(80, 100)).toBe(true);
    sheet.visible = false;
    expect(at(80, 100)).toBe(false);
    expect(hat.visible).toBe(true);
  });
});

describe('figure soles', () => {
  it('measures how far the feet show above the bottom of the picture', () => {
    const { scene } = figure();
    const eye = camera();
    const box = new THREE.Box3().setFromObject(scene);
    scene.position.y -= box.min.y;
    scene.updateMatrixWorld(true);
    const before = new FigureHits(scene, 1.6).soles(eye)!;
    scene.position.y += 0.05;
    scene.updateMatrixWorld(true);
    expect(new FigureHits(scene, 1.6).soles(eye)!).toBeGreaterThan(before);
  });
});

describe('Godot figure', () => {
  beforeEach(() => {
    for (const call of [sent.open, sent.frame, sent.change, sent.close]) call.mockClear();
  });

  it('sends pictures once opened, one at a time, with a number in front', async () => {
    const drawn = new GodotFigure('a.vrm', vi.fn());
    drawn.setHidden([[5, 0]]);
    drawn.setToon(true);
    await drawn.open(figure().map);
    drawn.frame(new Float32Array([1]));
    expect(sent.frame).not.toHaveBeenCalled();
    sent.answer!({ payload: { type: 'opened' } });
    expect(sent.change).toHaveBeenCalledWith({ type: 'parts', hidden: [[5, 0]] });
    expect(sent.change).toHaveBeenCalledWith({ type: 'toon', on: true });
    drawn.frame(new Float32Array([1]));
    drawn.frame(new Float32Array([2]));
    expect(sent.frame).toHaveBeenCalledTimes(1);
    const [bytes] = sent.frame.mock.calls[0] as unknown as [Uint8Array];
    expect(new DataView(bytes.buffer).getUint32(0, true)).toBeGreaterThan(0);
    expect(new DataView(bytes.buffer).getFloat32(4, true)).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    drawn.frame(new Float32Array([3]));
    expect(sent.frame).toHaveBeenCalledTimes(2);
    drawn.setAway(true);
    expect(drawn.wantsFrame).toBe(false);
    drawn.close();
  });

  it('gives the figure back once when Godot fails', async () => {
    const onLost = vi.fn();
    const drawn = new GodotFigure('a.vrm', onLost);
    await drawn.open(figure().map);
    const answer = sent.answer!;
    answer({ payload: { type: 'failed', reason: 'model not readable' } });
    answer({ payload: { type: 'lost' } });
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(onLost).toHaveBeenCalledWith('model not readable');
  });

  it('keeps Godot for the next figure and ends it without one', async () => {
    vi.useFakeTimers();
    try {
      const first = new GodotFigure('a.vrm', vi.fn());
      await first.open(figure().map);
      first.close();
      const second = new GodotFigure('b.vrm', vi.fn());
      await second.open(figure().map);
      vi.advanceTimersByTime(10_000);
      expect(sent.close).not.toHaveBeenCalled();
      second.close();
      vi.advanceTimersByTime(10_000);
      expect(sent.close).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
