import { answerSnapshots } from '../../services/avatarSnapshot';
import { requestShownFrame } from '../../services/windowShown';
import { watchTaps, zoneInViewer, type FigureTouch } from './avatarTouch';
import type { HangHold } from './hangTimeline';
import { AccessoryRig, traverseFigure, type WornAccessory } from './accessoryRig';
import { followWornAccessories } from './wornAccessories';
import { findFigureMap, packFrame } from './figureStream';
import { FigureHits } from './figureHits';
import type { GodotFigure } from '../../services/godotFigure';
import * as THREE from 'three';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  clearVrmViewState,
  DEFAULT_PET_FRAMING,
  frameFullBody,
  frameUpperBody,
  loadVrmViewState,
  saveVrmViewState,
  type PetFraming,
  type VrmViewState,
} from '../../services/avatarViewState';

const DEFAULT_CAMERA_POSITION: [number, number, number] = [0.0, 1.35, 1.0];
const DEFAULT_CAMERA_TARGET: [number, number, number] = [0.0, 1.25, 0.0];

/**
 * What every 3D avatar viewer shares: scene with soft anime lighting, camera with orbit
 * controls, the remembered camera per model, mouse position for looking and the render loop.
 * The model-specific part only adds its object and a per-frame callback.
 */
export interface AvatarStage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Mouse over the viewer in -1…1 (x right, y up). */
  mouse: { x: number; y: number };
  /** Frames the loaded model (head height and top in world units) unless the user moved the camera. */
  frameModel: (headY: number, topY: number) => void;
  resetView: () => void;
  /**
   * Soft studio reflections for PBR materials (plain glTF): without an environment, metallic
   * parts such as eyes render almost black. VRM (MToon) and MMD (toon) do not need it.
   */
  applyStudioEnvironment: () => void;
  /**
   * Cel-shaded look (glTF toon switch): outlines through `OutlineEffect` and neutral tone mapping,
   * which keeps anime colours instead of the filmic curve's washed-out skin.
   */
  setToon: (enabled: boolean) => void;
  start: (onFrame: (delta: number, elapsed: number) => void) => void;
  /** Times the next rendered frame (shader compile and texture upload of a new model) as `avatar:firstFrame`. */
  timeNextFrame: (modelPath: string) => void;
  /**
   * Whether the model covers the point (CSS pixels in the viewer) in the next rendered frame:
   * the desktop pet lets clicks through everywhere else. A newer probe drops an unanswered one.
   */
  probe: (x: number, y: number, onResult: (hit: boolean) => void) => void;
  /**
   * Desktop pet: turns the figure (radians, positive = towards the right of the screen),
   * eased in the render loop. The camera circles the figure, so every model format turns.
   */
  setTurn: (yaw: number) => void;
  /** Stops drawing (desktop pet behind a fullscreen window or the lock screen). */
  setPaused: (paused: boolean) => void;
  /** Desktop pet on battery and at rest: draws only ~12 FPS, whatever happens. */
  setSaver: (saver: boolean) => void;
  /**
   * Desktop pet: tints the lights with the colours of the desktop beside the window (RGB 0…255;
   * left tints the rim light, right the key light); null puts the studio colours back.
   */
  setAmbientTint: (left: readonly [number, number, number] | null, right: readonly [number, number, number] | null) => void;
  /** Names of the model's meshes (clothes, accessories, hair …), each once, in scene order; hideable with `setHiddenParts`. */
  listParts: () => string[];
  /** Hides every mesh with one of these names (and shows all others); also applies to a model loaded later. */
  setHiddenParts: (names: readonly string[]) => void;
  /**
   * Desktop pet: wears exactly these accessories on the head (a hat, a halo …; [] takes them off),
   * also on a figure that is still loading. The pet frames the figure with them.
   */
  setAccessories?: (items: readonly WornAccessory[]) => void;
  /** Desktop pet: frames per second it draws (20, 30 or 60); the battery saver goes below. */
  setFrameRate: (fps: number) => void;
  /**
   * Desktop pet: its window moved by (dx, dy) physical px (walking, falling, dragged), so arms
   * and hair can swing with it. Collected until the viewer takes it with `takeWindowMove`.
   */
  addWindowMove: (dx: number, dy: number) => void;
  /** The window's movement since the last call, in heights of the viewer (y down). */
  takeWindowMove: () => { dx: number; dy: number };
  /** Desktop pet: the model's own framing (zoom around the feet, lift); applies at once. */
  setFraming: (framing: PetFraming) => void;
  /**
   * Desktop pet: where the head ends on screen (share of the viewer's height from the top;
   * above it counts as head), from the model as framed and turned now. Null until it is framed.
   */
  headLine: () => number | null;
  /**
   * Desktop pet: where the head bone is drawn right now (shares of the viewer's width and height
   * from the top left), posed as it is (sitting, leaning); null without a head bone. Touches above
   * it are on the head, the mouth is just above it.
   */
  headNow?: () => { x: number; y: number } | null;
  /** The model's head bone (posed), for `headNow`; set by the viewer once loaded. */
  setHeadBone?: (head: THREE.Object3D | null) => void;
  /**
   * Desktop pet: where the mouth is drawn right now (shares of the viewer's width and height):
   * in front of the face, so turned aside it is off the head's middle. Null without a model.
   */
  mouthNow?: () => { x: number; y: number } | null;
  /** Writes the posed mouth's world position into `into` (false without one); set by the viewer. */
  setMouthPoint?: (mouth: ((into: THREE.Vector3) => boolean) | null) => void;
  /** The model's hand bones (wrists), for touching the hands; set by the viewer once loaded. */
  setHands: (hands: THREE.Object3D[]) => void;
  /** Desktop pet: is this point (px in the viewer) on one of the hands as posed right now? */
  handAt: (x: number, y: number) => boolean;
  /**
   * Taps on the figure (not on the background; drags turn the camera) as a pat on the head or a
   * poke elsewhere; `null` stops it. Used by the chat's avatar.
   */
  setTapHandler: (handler: ((touch: FigureTouch) => void) | null) => void;
  /**
   * Desktop pet: updates the 3D shadow-catcher floor height (`null` hides the shadow while hanging/falling).
   */
  setShadowFloor?: (y: number | null) => void;
  /**
   * Desktop pet held by a foot that the user drags: where the foot is drawn and where the floor
   * is (window shares); the hanging body stays above that floor. Null: the hang's own anchor.
   */
  setHangHold?: (hold: HangHold | null) => void;
  /** The hold set last (read by the VRM viewer every frame). */
  hangHold?: () => HangHold | null;
  /**
   * Desktop pet: marks high-activity states (walking, falling, dragged, talking, dancing) so
   * full configured frame rate runs while calm idling throttles to ~30 FPS.
   */
  setActivity?: (active: boolean) => void;
  dispose: () => void;
}

/** What the desktop pet needs of any figure. */
export type PetFigure = Pick<
  AvatarStage,
  'mouse' | 'probe' | 'setPaused' | 'setSaver' | 'setFrameRate' | 'addWindowMove' | 'setTurn' | 'setFraming' | 'headLine' | 'handAt'
> &
  Partial<Pick<AvatarStage, 'setAmbientTint' | 'listParts' | 'setHiddenParts' | 'setAccessories' | 'setShadowFloor' | 'setActivity' | 'setHangHold' | 'headNow' | 'mouthNow'>>;

/** Names of all meshes under `root`, each once, in scene order (empty names left out); worn accessories are no parts. */
export function meshNames(root: THREE.Object3D): string[] {
  const names: string[] = [];
  traverseFigure(root, (node) => {
    if ((node as THREE.Mesh).isMesh && node.name && !names.includes(node.name)) names.push(node.name);
  });
  return names;
}

/** Reach around a wrist bone that counts as the hand (metres; the hand itself is about this long). */
const HAND_REACH = 0.11;

export interface AvatarStageOptions {
  /**
   * Desktop pet: whole figure, no camera controls and no remembered view; the pet window
   * sets `mouse` itself (from the global pointer, also outside the window).
   */
  pet?: boolean;
  /** Godot draws the figure: no WebGL here, every picture goes there (desktop pet). */
  remote?: GodotFigure | null;
  /** The materials bring their finished colours (MToon): no film look over them, as in Godot. */
  ownColors?: boolean;
}

/** Desktop pet: strongest light of a desktop colour beside the window (a bright, full one). */
const AMBIENT_TINT = 1.4;
/** How far to the side the desktop's colour lights come from (against 0.5 in front). */
const AMBIENT_SIDE = 1;

/** Desktop pet turning (walking direction, seated to the side): spring rate (1/s), settled in ~0.6 s. */
const TURN_STIFFNESS = 8;

/** Alpha above which a pixel counts as part of the model (soft hair edges stay click-through). */
const PROBE_ALPHA = 24;
/** With Godot: the soles are never moved by more than this share of the window's height … */
const MAX_SOLES = 0.08;
/** … and get there by this share of the rest with each picture. */
const SOLES_EASE = 0.25;
/** Frame interval of the pet in power-saving mode (~12 FPS). */
export const SAVER_FRAME_MS = 83;
export const DEFAULT_PET_FRAME_RATE = 30;
/** Interval between frames for a rate (a millisecond less, so a 60 Hz display keeps every second frame). */
export const frameInterval = (fps: number) => (fps >= 60 ? 0 : 1000 / fps - 1);

export function createAvatarStage(container: HTMLElement, modelPath: string, options: AvatarStageOptions = {}): AvatarStage {
  const pet = !!options.pet;
  const remote = options.remote ?? null;
  // Idle frame interval in the app: 30 FPS (the pet has its own rate, `setFrameRate`).
  const idleFrameMs = 31;
  let paused = false;
  let saver = false;
  let petActive = false;
  // The pet moves all the time (breathing, drifting arms): it draws at its own steady rate.
  let petFrameMs = frameInterval(DEFAULT_PET_FRAME_RATE);
  let windowMove = { dx: 0, dy: 0 };
  let hangHold: HangHold | null = null;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, container.clientWidth / container.clientHeight, 0.1, 20.0);
  camera.position.fromArray(DEFAULT_CAMERA_POSITION);

  const renderer = remote ? null : new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  /** What the figure is drawn on; with Godot an empty box of the same size. */
  const surface: HTMLElement = renderer?.domElement ?? document.createElement('div');
  if (!renderer) surface.className = 'h-full w-full';
  if (renderer) {
    // Fully transparent background (the desktop pet window shows the desktop through it).
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = options.ownColors ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    if (pet) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
  }
  // MESSAUFBAU: das Bild füllt das ganze große Fenster, die Figur bleibt im mittleren Kasten.
  const room = pet && renderer && new URLSearchParams(window.location.search).get('room') === '1';
  const fitRoom = () => {
    if (!room || !renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    const box = { left: w / 3, top: h / 4, width: w / 3, height: h / 2 };
    camera.aspect = box.width / box.height;
    (window as unknown as { roomBox: unknown }).roomBox = [box.left, box.top, box.width, box.height, camera.aspect];
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.setViewOffset(box.width, box.height, -box.left, -box.top, window.innerWidth, window.innerHeight);
  };
  if (room) {
    Object.assign(surface.style, { position: 'fixed', left: '0', top: '0', pointerEvents: 'none' });
    document.body.appendChild(surface);
    fitRoom();
    window.setInterval(fitRoom, 500);
  } else container.appendChild(surface);
  // Preview pictures for the avatar manager (drawn again in the same call, see avatarSnapshot).
  const stopSnapshots = renderer
    ? answerSnapshots(renderer.domElement, () => {
        if (toon && outline) outline.render(scene, camera);
        else renderer.render(scene, camera);
      })
    : () => {};

  const controls = new OrbitControls(camera, surface);
  controls.target.fromArray(DEFAULT_CAMERA_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.minDistance = 0.4;
  // The orbit limit is for the chat viewer's mouse wheel. The pet frames the whole figure from
  // further away (about 3.6 m for 1.6 m); `controls.update()` would pull the camera in and cut
  // off the legs.
  controls.maxDistance = pet ? Infinity : 2.5;
  controls.maxPolarAngle = Math.PI / 2 + 0.1;
  // The pet is dragged as a whole window; the camera stays put.
  controls.enabled = !pet;

  // Earlier versions stored the fixed start view even without a camera move; that is no
  // choice of the user and must not hide the framing of the model.
  const storedView = pet ? null : loadVrmViewState(modelPath);
  const savedView =
    storedView &&
    !(
      storedView.camera.every((v, i) => Math.abs(v - DEFAULT_CAMERA_POSITION[i]!) < 1e-4) &&
      storedView.target.every((v, i) => Math.abs(v - DEFAULT_CAMERA_TARGET[i]!) < 1e-4)
    )
      ? storedView
      : null;
  // The pet's turn: the camera offset from the target in the framed view, turned around Y.
  const baseOffset = new THREE.Vector3();
  const turnedOffset = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);
  let turn = 0;
  let turnSpeed = 0;
  let turnTarget = 0;
  const applyView = (view: VrmViewState) => {
    camera.position.fromArray(view.camera);
    controls.target.fromArray(view.target);
    controls.update();
    baseOffset.subVectors(camera.position, controls.target);
    turn = 0;
    turnSpeed = 0;
  };
  const applyTurn = (delta: number) => {
    if (!pet || baseOffset.lengthSq() === 0 || (Math.abs(turnTarget - turn) < 1e-4 && Math.abs(turnSpeed) < 1e-3)) return;
    // A critically damped spring: the turn starts and ends softly instead of snapping round.
    const dt = Math.min(delta, 0.1);
    turnSpeed += (TURN_STIFFNESS ** 2 * (turnTarget - turn) - 2 * TURN_STIFFNESS * turnSpeed) * dt;
    turn += turnSpeed * dt;
    // Turning the figure to the right is the camera going round to its left.
    turnedOffset.copy(baseOffset).applyAxisAngle(upAxis, -turn);
    camera.position.copy(controls.target).add(turnedOffset);
    camera.lookAt(controls.target);
  };
  if (savedView) applyView(savedView);
  controls.update();

  let saveTimer: number | null = null;
  // Only a camera the user moved is remembered; otherwise the model framing applies.
  let userMoved = !!savedView;
  const saveViewState = () => {
    if (!userMoved || pet) return;
    saveVrmViewState(modelPath, {
      camera: [camera.position.x, camera.position.y, camera.position.z],
      target: [controls.target.x, controls.target.y, controls.target.z],
    });
  };
  const scheduleViewSave = () => {
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      saveViewState();
    }, 200);
  };
  let lastActiveTime = performance.now();
  const markActive = () => {
    lastActiveTime = performance.now();
  };
  const markMoved = () => {
    userMoved = true;
    markActive();
  };
  const markChanged = () => {
    markActive();
    scheduleViewSave();
  };
  controls.addEventListener('start', markMoved);
  controls.addEventListener('change', markChanged);

  // Framing of the loaded model; the fixed values only until it is there.
  let defaultView: VrmViewState = { camera: DEFAULT_CAMERA_POSITION, target: DEFAULT_CAMERA_TARGET };
  // Desktop pet: the model's top (once framed) and its own framing from the avatar manager.
  let modelTop: number | null = null;
  /** Height of the head bone (the head's lower end, about the chin) in the rest pose. */
  let modelHead: number | null = null;
  const headPoint = new THREE.Vector3();
  /** Wrist bones (hands) as the viewer found them; they follow every pose and motion. */
  let hands: THREE.Object3D[] = [];
  const handPoint = new THREE.Vector3();
  const handEdge = new THREE.Vector3();
  let petFraming: PetFraming = DEFAULT_PET_FRAMING;

  const ambient = new THREE.AmbientLight(0xffffff, 0.85);
  scene.add(ambient);
  const keyLight = new THREE.DirectionalLight(0xfff5ea, 1.2);
  if (pet) {
    keyLight.position.set(1.2, 2.4, 1.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 6.0;
    keyLight.shadow.camera.left = -1.1;
    keyLight.shadow.camera.right = 1.1;
    keyLight.shadow.camera.top = 2.2;
    keyLight.shadow.camera.bottom = -0.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.012;
  } else {
    keyLight.position.set(1.0, 2.0, 1.5).normalize();
  }
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xccdcff, 0.6);
  rimLight.position.set(-1.0, 1.5, -1.0).normalize();
  scene.add(rimLight);
  // Desktop pet: the desktop's colours beside the window, as light from the screen's left and
  // right (kept beside the camera, which circles when the figure turns); off without a tint.
  const tintLights = ([-1, 1] as const).map((side) => {
    const light = new THREE.DirectionalLight(0xffffff, 0);
    scene.add(light);
    scene.add(light.target);
    return { side, light };
  });
  const tintSide = new THREE.Vector3();
  const placeTintLights = () => {
    if (tintLights.every(({ light }) => light.intensity === 0)) return;
    for (const { side, light } of tintLights) {
      // From the side of the view, a little in front and above.
      tintSide.set(side * AMBIENT_SIDE, 0.4, 0.5).applyQuaternion(camera.quaternion);
      light.target.position.copy(controls.target);
      light.position.copy(controls.target).add(tintSide);
    }
  };
  let shadowPlane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial> | null = null;
  let shadowFloor: number | null = 0;
  if (pet && !remote) {
    const shadowMat = new THREE.ShadowMaterial({
      color: 0x000000,
      opacity: 0.24,
      transparent: true,
      depthWrite: false,
    });
    shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 3.0), shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.001;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);
  }

  /** Mesh names the user hid; applied again once the model is framed (it loads after the stage is made). */
  let hiddenParts = new Set<string>();
  /** Meshes this hid, so showing them again never touches a mesh the model itself keeps invisible. */
  const hiddenByUser = new Set<THREE.Object3D>();
  const applyHiddenParts = () => {
    traverseFigure(scene, (node) => {
      if (!(node as THREE.Mesh).isMesh || !node.name) return;
      if (hiddenParts.has(node.name)) {
        node.visible = false;
        hiddenByUser.add(node);
      } else if (hiddenByUser.delete(node)) {
        node.visible = true;
      }
    });
    const figure = remote && findFigureMap(scene);
    if (figure) remote.setHidden(figure.map.parts.filter(({ mesh }) => !mesh.visible).map(({ node, primitive }) => [node, primitive]));
  };

  let cachedRect: DOMRect | null = null;
  const invalidateRect = () => {
    cachedRect = null;
  };
  const mouse = { x: 0, y: 0 };
  const handleMouseMove = (e: MouseEvent) => {
    markActive();
    const rect = (cachedRect ??= container.getBoundingClientRect());
    if (rect.width > 0 && rect.height > 0) {
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }
  };
  if (!pet) {
    container.addEventListener('mouseenter', invalidateRect);
    container.addEventListener('mousemove', handleMouseMove);
  }

  const handleResize = () => {
    invalidateRect();
    markActive();
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer?.setSize(container.clientWidth, container.clientHeight);
    fitRoom();
  };
  window.addEventListener('resize', handleResize);

  let cancelFrame: () => void = () => {};
  let environment: THREE.Texture | null = null;
  let outline: OutlineEffect | null = null;
  let toon = false;
  let timedFrame: string | null = null;
  /** With Godot: where the figure is on screen (there is no picture here to look at). */
  let hits: FigureHits | null = null;
  const accessoryHits = new WeakMap<THREE.Object3D, FigureHits>();
  /** With Godot: how far the soles stand above the ground, and how much of it the picture is lowered now (shares). */
  let soles = 0;
  let lowered = 0;
  const measureSoles = () => {
    soles = THREE.MathUtils.clamp((hits?.soles(camera) ?? petFraming.lift) - petFraming.lift, -MAX_SOLES, MAX_SOLES);
  };
  const onFigure = (x: number, y: number) => {
    const { clientWidth: width, clientHeight: height } = container;
    const seen = y - lowered * height;
    if (hits?.at(x, seen, width, height, camera)) return true;
    return accessories.wornGroups().some((group) => {
      let own = accessoryHits.get(group);
      if (!own) {
        group.updateWorldMatrix(true, true);
        own = new FigureHits(group, modelTop ?? 1.6);
        accessoryHits.set(group, own);
      }
      return own.at(x, seen, width, height, camera);
    });
  };
  let pendingProbe: { x: number; y: number; onResult: (hit: boolean) => void } | null = null;
  const probePixel = new Uint8Array(4);
  // Right after rendering, before the frame is shown, the drawing buffer still holds it.
  const answerProbe = () => {
    if (!pendingProbe) return;
    const { x, y, onResult } = pendingProbe;
    pendingProbe = null;
    if (!renderer) {
      onResult(onFigure(x, y));
      return;
    }
    const gl = renderer.getContext();
    const ratio = gl.drawingBufferWidth / Math.max(1, container.clientWidth);
    const px = Math.floor(x * ratio);
    const py = Math.floor(gl.drawingBufferHeight - y * ratio);
    if (px < 0 || py < 0 || px >= gl.drawingBufferWidth || py >= gl.drawingBufferHeight) {
      onResult(false);
      return;
    }
    gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probePixel);
    const isShadowOnly =
      probePixel[0] === 0 && probePixel[1] === 0 && probePixel[2] === 0 && probePixel[3]! <= 75;
    onResult(probePixel[3]! > PROBE_ALPHA && !isShadowOnly);
  };
  let headBone: THREE.Object3D | null = null;
  const headNow = () => {
    if (!headBone) return null;
    camera.updateMatrixWorld();
    headBone.getWorldPosition(headPoint).project(camera);
    return { x: (headPoint.x + 1) / 2, y: (1 - headPoint.y) / 2 };
  };
  let mouthPoint: ((into: THREE.Vector3) => boolean) | null = null;
  const mouthNow = () => {
    if (!mouthPoint || !mouthPoint(headPoint)) return null;
    camera.updateMatrixWorld();
    headPoint.project(camera);
    return { x: (headPoint.x + 1) / 2, y: (1 - headPoint.y) / 2 };
  };
  const headLineNow = () => {
    if (modelHead === null) return null;
    camera.updateMatrixWorld();
    headPoint.set(0, modelHead, 0).project(camera);
    return (1 - headPoint.y) / 2;
  };
  let tapHandler: ((touch: FigureTouch) => void) | null = null;
  const stopTaps = watchTaps(surface, (clientX, clientY) => {
    if (!tapHandler) return;
    const rect = surface.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    markActive();
    // The next rendered frame says whether the figure (and not the background) is there.
    pendingProbe = {
      x,
      y,
      onResult: (hit) => {
        if (hit) tapHandler?.({ zone: zoneInViewer(y, rect.height, headLineNow()), x, y });
      },
    };
  });
  const setAmbientTint: AvatarStage['setAmbientTint'] = (left, right) => {
    // Each side's desktop colour as its own light from that side (brighter colours shine more);
    // the white ambient steps back a little so the colour shows, the figure stays itself.
    const tints = [left, right];
    for (const [i, { light }] of tintLights.entries()) {
      const tint = tints[i];
      if (!tint) {
        light.intensity = 0;
        continue;
      }
      light.color.setRGB(tint[0] / 255, tint[1] / 255, tint[2] / 255, THREE.SRGBColorSpace);
      const hsl = { h: 0, s: 0, l: 0 };
      light.color.getHSL(hsl);
      // Desktop averages are muted: a little more colour, never a glaring one.
      light.color.setHSL(hsl.h, Math.min(1, hsl.s * 2), Math.min(0.6, Math.max(0.4, hsl.l)));
      light.intensity = AMBIENT_TINT * (0.4 + 0.6 * Math.max(hsl.l, Math.max(...tint) / 255));
    }
    // The toon shader caps the light: the white studio light steps back for the colours to show.
    const tinted = !!(left || right);
    ambient.intensity = tinted ? 0.5 : 0.85;
    keyLight.intensity = tinted ? 0.55 : 1.2;
    placeTintLights();
    markActive();
  };

  /** Desktop pet: frames the figure again (own framing, a hat or halo above the head), keeping its turn. */
  const reframePet = () => {
    if (modelTop === null) return;
    if (!pet) {
      // Chat and preview: a halo or hat stays in the picture, unless the user framed it themselves.
      if (modelHead === null) return;
      defaultView = frameUpperBody(modelHead, modelTop + accessories.headroom(), camera.fov, camera.aspect);
      if (!userMoved) applyView(defaultView);
      return;
    }
    const keptTurn = turn;
    defaultView = frameFullBody(modelTop + accessories.headroom(), camera.fov, camera.aspect, petFraming);
    applyView(defaultView);
    measureSoles();
    // Turned while walking: stays turned in the new framing.
    turn = keptTurn;
    turnedOffset.copy(baseOffset).applyAxisAngle(upAxis, -turn);
    camera.position.copy(controls.target).add(turnedOffset);
    camera.lookAt(controls.target);
    markActive();
  };
  const accessories = new AccessoryRig(() => {
    // What it wears, for tests and the inspector (no part of the figure's own meshes).
    container.dataset.accessories = accessories.wornIds().join(' ');
    remote?.wear(accessories.wornFiles());
    reframePet();
  });
  let stopWearing: (() => void) | null = null;

  /** With Godot: the posed figure, seen by the camera, in the viewer's box on screen. */
  const sendFrame = () => {
    const figure = remote?.wantsFrame ? findFigureMap(scene) : null;
    if (!figure || !remote) return;
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    const ratio = window.devicePixelRatio || 1;
    const box = container.getBoundingClientRect();
    lowered += ((remote.grounded ? soles : 0) - lowered) * SOLES_EASE;
    remote.frame(
      packFrame(figure.map, {
        box: { x: box.x * ratio, y: (box.y + lowered * box.height) * ratio, width: box.width * ratio, height: box.height * ratio },
        size: { width: container.clientWidth * ratio, height: container.clientHeight * ratio },
        camera,
        shadow: shadowFloor,
        ambient: ambient.intensity,
        key: keyLight.intensity,
        tints: [tintLights[0]!.light, tintLights[1]!.light],
        accessories: accessories.wornGroups(),
      }),
    );
  };

  const stage: AvatarStage = {
    scene,
    camera,
    mouse,
    frameModel: (headY, topY) => {
      const figure = remote && findFigureMap(scene);
      if (figure) {
        hits = new FigureHits(figure.root, topY);
        void remote.open(figure.map);
      }
      applyHiddenParts();
      modelTop = topY;
      modelHead = headY;
      defaultView = pet
        ? frameFullBody(topY + accessories.headroom(), camera.fov, camera.aspect, petFraming)
        : frameUpperBody(headY, topY + accessories.headroom(), camera.fov, camera.aspect);
      if (!savedView) applyView(defaultView);
      measureSoles();
    },
    setHands: (nodes) => {
      hands = nodes;
    },
    handAt: (x, y) => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!hands.length || !width || !height) return false;
      camera.updateMatrixWorld();
      return hands.some((hand) => {
        hand.getWorldPosition(handPoint);
        // The reach on screen: a point that far above the wrist, projected the same way.
        handEdge.copy(handPoint);
        handEdge.y += HAND_REACH;
        handPoint.project(camera);
        handEdge.project(camera);
        const hx = ((handPoint.x + 1) / 2) * width;
        const hy = ((1 - handPoint.y) / 2) * height;
        const reach = (Math.abs(handEdge.y - handPoint.y) / 2) * height;
        return Math.hypot(x - hx, y - hy) <= reach;
      });
    },
    headLine: headLineNow,
    headNow,
    setHeadBone: (head) => {
      headBone = head;
      // The viewer sets it once the model is framed, in its rest pose: the accessories' measure.
      accessories.setFigure(head, modelHead ?? 0, modelTop ?? 0);
      // What the model wears (chosen in the avatar manager or the pet menu), kept up to date.
      if (head && !stopWearing) stopWearing = followWornAccessories(stage, modelPath);
    },
    mouthNow,
    setMouthPoint: (mouth) => {
      mouthPoint = mouth;
    },
    setTapHandler: (handler) => {
      tapHandler = handler;
    },
    setHangHold: (hold) => {
      hangHold = hold;
      markActive();
    },
    hangHold: () => hangHold,
    setShadowFloor: (y) => {
      shadowFloor = y;
      if (!shadowPlane) return;
      shadowPlane.visible = y !== null;
      if (y !== null) shadowPlane.position.y = y + 0.001;
    },
    setFraming: (framing) => {
      petFraming = framing;
      reframePet();
    },
    resetView: () => {
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      userMoved = false;
      clearVrmViewState(modelPath);
      applyView(defaultView);
    },
    applyStudioEnvironment: () => {
      if (environment || !renderer) return;
      const pmrem = new THREE.PMREMGenerator(renderer);
      environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      scene.environment = environment;
      scene.environmentIntensity = 0.6;
    },
    setToon: (enabled) => {
      const changed = enabled !== toon;
      toon = enabled;
      if (!renderer) {
        if (!changed) return;
        remote?.setToon(enabled);
        ambient.intensity = enabled ? 1.5 : 0.85;
        return;
      }
      if (enabled) outline ??= new OutlineEffect(renderer, { defaultThickness: 0.0035, defaultColor: [0.16, 0.11, 0.14] });
      renderer.toneMapping = enabled ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
      // Toon materials take no light from the studio environment; more ambient light makes up for it.
      ambient.intensity = enabled ? 1.5 : 0.85;
      // Tone mapping is compiled into each shader.
      scene.traverse((node) => {
        const material = (node as THREE.Mesh).material;
        for (const m of Array.isArray(material) ? material : material ? [material] : []) m.needsUpdate = true;
      });
    },
    timeNextFrame: (nextModelPath) => {
      timedFrame = nextModelPath;
    },
    setPaused: (next) => {
      paused = next;
      remote?.setAway(next);
      markActive();
    },
    setSaver: (next) => {
      saver = next;
    },
    setActivity: (active) => {
      petActive = active;
      if (active) markActive();
    },
    listParts: () => meshNames(scene),
    setAccessories: (items) => {
      void accessories.wear(items);
    },
    setHiddenParts: (names) => {
      hiddenParts = new Set(names);
      applyHiddenParts();
      markActive();
    },
    setAmbientTint,
    setFrameRate: (fps) => {
      petFrameMs = frameInterval(fps);
    },
    addWindowMove: (dx, dy) => {
      windowMove.dx += dx;
      windowMove.dy += dy;
      markActive();
    },
    takeWindowMove: () => {
      // Physical px over the viewer's height in physical px.
      const height = Math.max(1, container.clientHeight * (window.devicePixelRatio || 1));
      const moved = { dx: windowMove.dx / height, dy: windowMove.dy / height };
      windowMove = { dx: 0, dy: 0 };
      return moved;
    },
    setTurn: (yaw) => {
      // Called on every behaviour tick; only a new direction is activity worth full frame rate.
      if (yaw === turnTarget) return;
      turnTarget = yaw;
      markActive();
    },
    probe: (x, y, onResult) => {
      // A newer pointer position replaces one not yet answered.
      pendingProbe = { x, y, onResult };
    },
    start: (onFrame) => {
      let lastTime = performance.now();
      const startTime = lastTime;
      const animate = () => {
        cancelFrame = requestShownFrame(animate);
        const now = performance.now();
        if (timedFrame === null) {
          if (paused || (typeof document !== 'undefined' && document.hidden)) {
            lastTime = now;
            return;
          }
          // Throttle idle breathing/blinking to ~30 FPS after 2s (chat) or 2.5s (calm desktop pet)
          // so local LLM/SD GPU workloads aren't starved by 60-144 Hz WebGL redraws.
          const petTargetMs =
            petActive || now - lastActiveTime <= 2500 ? petFrameMs : Math.max(petFrameMs, idleFrameMs);
          const frameMs = saver
            ? SAVER_FRAME_MS
            : pet
              ? petTargetMs
              : now - lastActiveTime > 2000
                ? idleFrameMs
                : 0;
          if (now - lastTime < frameMs) {
            return;
          }
        }
        // Long pauses (hidden window) must not make physics and motions jump.
        const delta = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;
        controls.update();
        applyTurn(delta);
        placeTintLights();
        onFrame(delta, (now - startTime) / 1000);
        if (!renderer) {
          sendFrame();
          answerProbe();
          timedFrame = null;
          return;
        }
        const frameStart = timedFrame === null ? 0 : performance.now();
        if (toon && outline) outline.render(scene, camera);
        else renderer.render(scene, camera);
        answerProbe();
        if (timedFrame !== null) {
          // A WebGL call returns before the GPU finishes; reading one pixel waits for it.
          renderer.getContext().readPixels(0, 0, 1, 1, WebGL2RenderingContext.RGBA, WebGL2RenderingContext.UNSIGNED_BYTE, new Uint8Array(4));
          try {
            performance.measure('avatar:firstFrame', { start: frameStart, end: performance.now(), detail: timedFrame });
          } catch {
            // Diagnostic only.
          }
          timedFrame = null;
        }
      };
      animate();
    },
    dispose: () => {
      // Off the head before the model goes back to the avatar cache.
      stopWearing?.();
      stopWearing = null;
      accessories.dispose();
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      saveViewState();
      cancelFrame();
      pendingProbe = null;
      tapHandler = null;
      stopTaps();
      stopSnapshots();
      controls.removeEventListener('start', markMoved);
      controls.removeEventListener('change', markChanged);
      controls.dispose();
      window.removeEventListener('resize', handleResize);
      container.removeEventListener('mouseenter', invalidateRect);
      container.removeEventListener('mousemove', handleMouseMove);
      if (shadowPlane) {
        shadowPlane.geometry.dispose();
        shadowPlane.material.dispose();
      }
      environment?.dispose();
      remote?.close();
      renderer?.dispose();
      surface.remove();
    },
  };
  return stage;
}

/** Natural blinking every 2.5–6 s; returns the eyelid weight for this frame. */
export function createBlinker() {
  let next = 2.0;
  let start = -1;
  const duration = 0.15;
  return (elapsed: number) => {
    if (start < 0 && elapsed > next) start = elapsed;
    if (start < 0) return 0;
    const progress = (elapsed - start) / duration;
    if (progress < 1) return Math.sin(progress * Math.PI);
    start = -1;
    next = elapsed + 2.5 + Math.random() * 3.5;
    return 0;
  };
}

/**
 * Skinned meshes are culled by their bounds in the rest pose. Once a pose moves a part far from
 * there (feet while sitting or stepping, near the window edge) three.js drops it although it is
 * on screen: shoes vanished. An avatar is a handful of meshes, so they are always drawn.
 */
export function neverCull(root: THREE.Object3D) {
  root.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      node.frustumCulled = false;
      node.castShadow = true;
    }
  });
}
