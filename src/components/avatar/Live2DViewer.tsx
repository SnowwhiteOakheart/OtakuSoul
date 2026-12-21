import { answerSnapshots } from '../../services/avatarSnapshot';
import { isWindowShown, onWindowShownChange } from '../../services/windowShown';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Application, extensions, Bounds, Rectangle } from 'pixi.js';
// Lets pixi.js compile shaders without `eval`, so the CSP can forbid 'unsafe-eval'.
import 'pixi.js/unsafe-eval';
import { Live2DModel, Live2DPlugin, ModelSettings } from 'untitled-pixi-live2d-engine/cubism';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useAppStore } from '../../store/useAppStore';
import { audioPlayer } from '../../services/audioPlayer';
import { DEFAULT_PET_FRAMING, loadLive2DViewState, PET_FEET_SHARE, saveLive2DViewState, type PetFraming } from '../../services/avatarViewState';
import { DEFAULT_PET_FRAME_RATE, type PetFigure } from './avatarStage';
import {
  emotionMotionCandidates,
  expressionCandidates,
  installPixiUrlPatch,
  tapMotionCandidates,
} from './live2dFallbacks';
import { type FigureTouch } from './avatarTouch';
import type { GestureRequest } from '../../utils/avatarGestures';
import { NO_LOOPS, noDances, type LoopReport } from './flatFigure';
import { FlatSway, type FlatPose } from './flatSway';
import { touchZoneAt } from '../companion/petBehavior';
import { Loader2, Sparkles, RefreshCw } from 'lucide-react';
import { translate, useTranslation } from '../../i18n';
import { errorMessage } from '../../utils/errors';

installPixiUrlPatch();

// The Live2D render pipe must be registered before any renderer is created.
extensions.add(Live2DPlugin);

// Path normalization helper for resolving relative model assets
function normalizePath(parts: string[]): string {
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

// Monkey-patch ModelSettings.prototype.resolveURL to correctly handle Tauri asset:// URLs
ModelSettings.prototype.resolveURL = function (targetPath: string): string {
  if (!targetPath) return targetPath;

  // Don't modify absolute URLs or special protocols
  if (
    targetPath.startsWith('data:') ||
    targetPath.startsWith('blob:') ||
    targetPath.startsWith('http://') ||
    targetPath.startsWith('https://') ||
    targetPath.startsWith('asset://')
  ) {
    return targetPath;
  }

  const settingsUrl = this.url;
  if (!settingsUrl) {
    return targetPath;
  }

  // Handle Tauri asset URLs
  const isAsset = settingsUrl.startsWith('asset://') || settingsUrl.startsWith('http://asset.localhost');
  let basePath = settingsUrl;

  if (isAsset) {
    try {
      basePath = decodeURIComponent(settingsUrl);
    } catch {}

    if (basePath.startsWith('asset://localhost/')) {
      basePath = basePath.slice('asset://localhost/'.length);
    } else if (basePath.startsWith('http://asset.localhost/')) {
      basePath = basePath.slice('http://asset.localhost/'.length);
    } else if (basePath.startsWith('asset://')) {
      basePath = basePath.slice('asset://'.length);
    }
  }

  // Windows paths come back with backslashes, often with the long-path prefix (`\\?\C:\Users\…`):
  // worked on with `/` below and turned back into the same form, which the asset scope allows.
  const windowsPath = basePath.includes('\\');
  basePath = basePath.replace(/\\/g, '/');
  const longPrefix = basePath.startsWith('//?/');
  if (longPrefix) basePath = basePath.slice('//?/'.length);
  const windowsDrive = /^[a-zA-Z]:/.test(basePath);
  const native = (path: string) =>
    windowsDrive && windowsPath ? `${longPrefix ? '\\\\?\\' : ''}${path.replace(/\//g, '\\')}` : path;

  // Ensure leading slash on Unix systems
  if (!basePath.startsWith('/') && !windowsDrive) {
    basePath = '/' + basePath;
  }

  // Extract directory path of the settings file
  const lastSlash = basePath.lastIndexOf('/');
  const baseDir = lastSlash !== -1 ? basePath.substring(0, lastSlash) : '';

  // Handle GoEmotions expression paths from Soul-of-Waifu
  // Format: ../../../../app/utils/emotions/live2d/expressions/xxx_animation.exp3.json
  if (targetPath.includes('emotions/live2d/expressions/') || targetPath.endsWith('_animation.exp3.json')) {
    const filename = targetPath.slice(targetPath.lastIndexOf('/') + 1);
    const assetsMarker = '/assets/live2d';
    const idx = baseDir.indexOf(assetsMarker);
    if (idx !== -1) {
      const rootAssets = baseDir.substring(0, idx) + '/assets';
      const expPath = `${rootAssets}/emotions/live2d/expressions/${filename}`;
      return convertFileSrc(native(expPath));
    }
    // Model lives outside the bundled assets (e.g. user data dir): use the bundled emotion set.
    const bundledVrmDir = useAppStore.getState().appPaths?.bundled_vrm_dir?.replace(/\\/g, '/');
    if (bundledVrmDir) {
      const bundledAssets = bundledVrmDir.replace(/\/vrm\/?$/, '');
      return convertFileSrc(`${bundledAssets}/emotions/live2d/expressions/${filename}`);
    }
    return targetPath;
  }

  // Standard relative file path resolution
  const cleanTarget = targetPath.replace(/\\/g, '/');
  const joined = normalizePath([...baseDir.split('/'), ...cleanTarget.split('/')]);
  // A drive letter stays in front (`C:/…`); Unix paths start at the root.
  const resolved = windowsDrive ? native(joined) : '/' + joined;

  return convertFileSrc(resolved);
};

/** Cheek blush intensity for romance/extra emotions on Live2D models. */
const CHEEK_EMOTIONS: Record<string, number> = {
  blush: 0.9,
  aroused: 0.85,
  ecstasy: 1.0,
  afterglow: 0.6,
  seductive: 0.45,
};

/**
 * Applies a GoEmotions label using ordered fallbacks: exact emotion name, `_animation`,
 * romance fallback, Cubism numbered IDs (`exp_01`..`exp_08` / `f01`..`f08`), then motion groups.
 */
const applyEmotion = async (model: Live2DModel, emotion: string) => {
  try {
    for (const candidate of expressionCandidates(emotion)) {
      if (await model.expression(candidate)) return;
    }
    for (const motionGroup of emotionMotionCandidates(emotion)) {
      if (await model.motion(motionGroup)) return;
    }
  } catch (err) {
    console.warn('Could not set expression on Live2D model:', err);
  }
};

/** Plays an ordered tap motion group for the touched zone, falling back to `mtn_*`/`Idle`. */
const playTapMotion = async (model: Live2DModel, zone: 'head' | 'body' = 'body') => {
  try {
    for (const motionGroup of tapMotionCandidates(zone)) {
      if (await model.motion(motionGroup)) return;
    }
  } catch (e) {
    console.warn('Motion error:', e);
  }
};

/** Drawn frames after which a pet's model has taken its first pose. */
const SETTLE_FRAMES = 6;

/** Sets a parameter of the shown pose; the engine knows its parameters by id objects, not by name. */
const setParameter = (model: Live2DModel, id: string, value: number) => {
  const internal = model.internalModel as unknown as {
    idManager?: { getId: (id: string) => unknown };
    coreModel?: { setParameterValueById?: (id: unknown, value: number) => void };
  };
  const handle = internal.idManager?.getId(id);
  if (handle) internal.coreModel?.setParameterValueById?.(handle, value);
};

/**
 * Where the model is drawn, in its own coordinates. Many models leave wide empty margins and carry
 * hidden effects: a pet stands on its feet, not on the canvas' or an effect's edge.
 */
const drawnBounds = (model: Live2DModel) => {
  const internal = model.internalModel;
  const core = internal.coreModel as { getDrawableOpacity?: (i: number) => number; getDrawableDynamicFlagIsVisible?: (i: number) => boolean };
  const around = new Bounds();
  for (let i = internal.getDrawableIDs().length - 1; i >= 0; i -= 1) {
    if (core.getDrawableDynamicFlagIsVisible?.(i) === false || (core.getDrawableOpacity?.(i) ?? 1) < 0.1) continue;
    const { x, y, width, height } = internal.getDrawableBounds(i);
    if ([x, y, width, height].every(Number.isFinite)) around.addFrame(x, y, x + width, y + height, internal.localTransform);
  }
  if (around.isValid && around.width > 0 && around.height > 0) return around.rectangle.clone();
  return new Rectangle(0, 0, internal.width, internal.height);
};

interface Live2DViewerProps {
  modelPath: string; // Absolute path to .model3.json or .model.json
  emotion?: string;  // e.g. "joy", "anger", "sadness", "surprise", etc.
  isSpeaking?: boolean;
  /**
   * Desktop pet: whole figure standing at the bottom of a transparent window, looking where the
   * pet window tells it; no dragging, zooming or tapping. Receives the figure's controls once loaded.
   */
  pet?: { onStage: (figure: PetFigure | null) => void; onLoops?: LoopReport };
  /** A gesture asked for (pet): the model plays one of its tap motions. */
  gesture?: GestureRequest | null;
  /** The figure was tapped (not dragged): a pat on the head or a poke, with its place in the viewer. */
  onTouch?: (touch: FigureTouch) => void;
}

export const Live2DViewer: React.FC<Live2DViewerProps> = ({
  modelPath,
  emotion = 'neutral',
  isSpeaking: _isSpeaking = false,
  pet,
  gesture = null,
  onTouch,
}) => {
  const { t, tEmotion } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isDraggingRef = useRef(false);
  const didDragRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const baseScaleRef = useRef(1);

  const petRef = useRef(pet);
  useLayoutEffect(() => {
    petRef.current = pet;
  }, [pet]);
  const onTouchRef = useRef(onTouch);
  useLayoutEffect(() => {
    onTouchRef.current = onTouch;
  }, [onTouch]);

  const modelRef = useRef<Live2DModel | null>(null);
  const appRef = useRef<Application | null>(null);
  const currentEmotionRef = useRef(emotion);
  useLayoutEffect(() => {
    currentEmotionRef.current = emotion;
  }, [emotion]);

  // React to emotion changes
  useEffect(() => {
    if (!modelRef.current) return;
    const model = modelRef.current;
    
    void applyEmotion(model, emotion);
  }, [emotion]);

  const lastGesture = useRef(gesture?.id ?? 0);
  useEffect(() => {
    if (!gesture || gesture.id === lastGesture.current || !modelRef.current) return;
    lastGesture.current = gesture.id;
    void playTapMotion(modelRef.current);
  }, [gesture]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !modelPath) return;

    let isDisposed = false;
    setLoading(true);
    setError(null);

    const app = new Application();
    appRef.current = app;
    const appReady = app.init({
      resizeTo: container,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      preference: 'webgl',
      resolution: window.devicePixelRatio || 1,
    });

    // Nothing to draw while the window is in the tray (the ticker exists once `init` is done).
    const stopFollowingWindow = onWindowShownChange((shown) => {
      if (shown) app.ticker?.start();
      else app.ticker?.stop();
    });
    void appReady
      .then(() => {
        if (!isDisposed && !isWindowShown()) app.ticker.stop();
      })
      .catch(() => {});

    let cleanupAudio: (() => void) | null = null;
    let stopSnapshots: (() => void) | null = null;
    let saveTimer: number | null = null;
    let petFigure: PetFigure | null = null;
    let petResize: ResizeObserver | null = null;

    const saveViewState = () => {
      const model = modelRef.current;
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!model || width <= 0 || height <= 0 || baseScaleRef.current <= 0) return;
      saveLive2DViewState(modelPath, {
        xRatio: model.x / width,
        yRatio: model.y / height,
        zoom: model.scale.x / baseScaleRef.current,
      });
    };

    const scheduleViewSave = () => {
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        saveTimer = null;
        saveViewState();
      }, 150);
    };

    const init = async () => {
      try {
        await appReady;
        if (isDisposed) return;

        container.appendChild(app.canvas);
        stopSnapshots = answerSnapshots(app.canvas, () => app.render());

        // Convert filesystem path to Tauri Asset URL
        const assetUrl = convertFileSrc(modelPath);

        // Load the Live2D model
        // Pointer handling (drag, zoom, tap, look-at) is done by the listeners below.
        const model = await Live2DModel.from(assetUrl, {
          autoHitTest: false,
          autoFocus: false,
        });

        if (isDisposed) {
          try {
            model.destroy();
          } catch {}
          return;
        }

        modelRef.current = model;

        // Center and scale model appropriately
        const bounds = model.getBounds();
        const containerWidth = container.clientWidth || 300;
        const containerHeight = container.clientHeight || 500;

        const baseScale = Math.min(
          (containerWidth * 0.85) / bounds.width,
          (containerHeight * 0.85) / bounds.height
        );
        baseScaleRef.current = baseScale;

        const savedView = petRef.current ? null : loadLive2DViewState(modelPath);

        model.scale.set(baseScale * (savedView?.zoom ?? 1));
        model.anchor.set(0.5, 0.5);
        model.x = containerWidth * (savedView?.xRatio ?? 0.5);
        model.y = containerHeight * (savedView?.yRatio ?? 0.55);

        app.stage.addChild(model);

        const petLink = petRef.current;
        if (petLink) {
          // Desktop pet: the whole figure stands on the window's bottom (feet at the lower edge of
          // what is drawn), the top fifth stays free for speech bubbles; its own framing zooms around
          // the feet and lifts them.
          let framing: PetFraming = DEFAULT_PET_FRAMING;
          let saver = false;
          let petFps = DEFAULT_PET_FRAME_RATE;
          app.ticker.maxFPS = petFps;
          // Measured once more when the first motion has hidden what does not belong to the pose;
          // until then nothing shows, so the figure does not jump.
          let drawn = drawnBounds(model);
          let settling = SETTLE_FRAMES;
          app.canvas.style.visibility = 'hidden';
          const sway = new FlatSway();
          let turn = 0;
          let look = 0;
          let pose: FlatPose = { tilt: 0, lift: 0 };
          // The window's size changes (size presets, Ctrl+wheel): framed from its size each time.
          const framePet = () => {
            const w = container.clientWidth || containerWidth;
            const h = container.clientHeight || containerHeight;
            const fit = Math.min((h * 0.8) / drawn.height, (w * 0.95) / drawn.width);
            baseScaleRef.current = fit;
            model.pivot.set(drawn.x + drawn.width / 2, drawn.y + drawn.height);
            model.scale.set(fit * framing.zoom);
            model.x = w / 2;
            model.y = h * (1 - PET_FEET_SHARE - framing.lift - pose.lift);
            model.rotation = pose.tilt;
          };
          framePet();
          petResize = new ResizeObserver(framePet);
          petResize.observe(container);
          const focus = model.internalModel?.focusController as { focus?: (x: number, y: number) => void } | undefined;
          const figure: PetFigure = {
            mouse: { x: 0, y: 0 },
            lids: { closed: 0 },
            probe: (x, y, onResult) => {
              // Opaque pixel under the pointer, so the desktop shows through the rest.
              let hit = false;
              try {
                const { pixels } = app.renderer.extract.pixels({
                  target: app.stage,
                  frame: new Rectangle(Math.floor(x), Math.floor(y), 1, 1),
                  resolution: 1,
                });
                hit = (pixels[3] ?? 0) > 24;
              } catch {
                const b = model.getBounds();
                hit = x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
              }
              onResult(hit);
            },
            setPaused: (paused) => {
              if (paused) app.ticker.stop();
              else app.ticker.start();
            },
            setSaver: (next) => {
              saver = next;
              app.ticker.maxFPS = saver ? 12 : petFps;
            },
            setFrameRate: (fps) => {
              petFps = fps >= 60 ? 0 : fps;
              if (!saver) app.ticker.maxFPS = petFps;
            },
            addWindowMove: (dx, dy) => {
              const height = Math.max(1, container.clientHeight * (window.devicePixelRatio || 1));
              sway.move(dx / height, dy / height);
            },
            // A Live2D model has no turn to the side: head and eyes go there as far as they can.
            setTurn: (yaw) => {
              turn = yaw;
            },
            setFraming: (next) => {
              framing = next;
              framePet();
            },
            headLine: () => {
              const h = container.clientHeight;
              const tall = drawn.height * model.scale.y;
              // A whole body or only the upper half (many models end at the hips).
              const head = drawn.height / drawn.width > 2 ? 0.22 : 0.38;
              return h > 0 ? (model.y - tall * (1 - head)) / h : null;
            },
            handAt: () => false,
          };
          // The head follows the pointer the pet window reports (-1…1, y up).
          app.ticker.add(() => {
            if (settling > 0 && --settling === 0) {
              drawn = drawnBounds(model);
              app.canvas.style.visibility = '';
            }
            look += (turn - look) * 0.15;
            focus?.focus?.(Math.max(-1, Math.min(1, figure.mouse.x + look)), figure.mouse.y);
            pose = sway.step(app.ticker.elapsedMS / 1000);
            framePet();
          });
          petFigure = figure;
          petLink.onStage(figure);
          petLink.onLoops?.(NO_LOOPS, noDances);
        }

        // Mouth, blush and eyelids are laid over motion and expression right before each drawing
        // (afterwards the engine puts its own values back). Where nothing is to add, theirs stay.
        const add = (id: string, value: number) => setParameter(model, id, value);
        let voice = 0;
        cleanupAudio = audioPlayer.onAudioFrame((amplitude) => {
          voice = Math.min(1, amplitude * 2.2);
        });
        let currentCheek = 0;
        let currentHeart = 0;
        model.internalModel.on('beforeModelUpdate', () => {
          if (voice > 0.02) for (const id of ['ParamMouthOpenY', 'PARAM_MOUTH_OPEN_Y']) add(id, voice);
          const mood = currentEmotionRef.current;
          currentCheek += ((CHEEK_EMOTIONS[mood] ?? 0) - currentCheek) * 0.1;
          currentHeart += ((mood === 'aroused' || mood === 'ecstasy' ? 1 : 0) - currentHeart) * 0.1;
          if (currentCheek > 0.02) for (const id of ['ParamCheek', 'PARAM_CHEEK', 'ParamBlush']) add(id, currentCheek);
          if (currentHeart > 0.02) for (const id of ['ParamHeartEye', 'ParamEyeHeart', 'PARAM_HEART_EYE']) add(id, currentHeart);
          const closed = petFigure?.lids.closed ?? 0;
          if (closed > 0.02) for (const id of ['ParamEyeLOpen', 'ParamEyeROpen', 'PARAM_EYE_L_OPEN', 'PARAM_EYE_R_OPEN']) add(id, 1 - closed);
        });

        // Set initial expression
        if (currentEmotionRef.current && currentEmotionRef.current !== 'neutral') {
          void applyEmotion(model, currentEmotionRef.current);
        }

        setLoading(false);
      } catch (err) {
        console.error('Failed to load Live2D model:', err);
        if (!isDisposed) {
          setError(
            err instanceof Error || typeof err === 'string'
              ? errorMessage(err)
              : translate('avatar.live2dLoadFailed')
          );
          setLoading(false);
        }
      }
    };

    void init();

    // The pet window handles the pointer itself (drag, pats, looking).
    const petMode = !!petRef.current;

    let cachedRect: DOMRect | null = null;
    const invalidateRect = () => {
      cachedRect = null;
    };
    const getRect = () => (cachedRect ??= container.getBoundingClientRect());

    // Click on canvas to trigger Tap motion
    const handleCanvasClick = (e: MouseEvent) => {
      if (!modelRef.current || !container) return;
      // A pointer drag ends before the synthetic click event fires. Remember the
      // completed drag separately so repositioning the model never triggers a motion.
      if (didDragRef.current) {
        didDragRef.current = false;
        return;
      }
      const rect = getRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      try {
        const model = modelRef.current;
        const bounds = model.getBounds();
        const insideBounds =
          x >= bounds.x && x <= bounds.x + bounds.width && y >= bounds.y && y <= bounds.y + bounds.height;
        const areas = model.hitTest(x, y);
        if (areas.length > 0 || insideBounds) {
          // The model's own hit areas say "head" or "face"; without them the top third of the figure is the head.
          const headArea = areas.some((area) => /head|face|hair|kao|atama/i.test(area));
          const zone = areas.length > 0 && !headArea ? 'body' : headArea ? 'head' : touchZoneAt((y - bounds.y) / Math.max(1, bounds.height), 0.33);
          void playTapMotion(model, zone);
          onTouchRef.current?.({ zone, x, y });
        }
      } catch {}
    };

    // Mouse tracking (look at cursor)
    const handlePointerMove = (e: PointerEvent) => {
      if (!modelRef.current || !container) return;
      const rect = getRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (isDraggingRef.current) {
        const dx = x - dragStartRef.current.x;
        const dy = y - dragStartRef.current.y;
        if (Math.abs(dx) + Math.abs(dy) > 0.5) didDragRef.current = true;
        dragStartRef.current = { x, y };
        modelRef.current.x += dx;
        modelRef.current.y += dy;
        return;
      }

      try {
        modelRef.current.focus(x, y);
      } catch {}
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      isDraggingRef.current = true;
      didDragRef.current = false;
      cachedRect = container.getBoundingClientRect();
      const rect = cachedRect;
      dragStartRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      container.setPointerCapture?.(e.pointerId);
    };

    const handlePointerUp = (e: PointerEvent) => {
      isDraggingRef.current = false;
      if (container.hasPointerCapture?.(e.pointerId)) {
        container.releasePointerCapture(e.pointerId);
      }
      // Browsers normally dispatch click immediately after pointerup. Clear the
      // guard on the next task as a fallback when a platform suppresses that click.
      if (didDragRef.current) {
        scheduleViewSave();
        window.setTimeout(() => {
          didDragRef.current = false;
        }, 0);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!modelRef.current) return;
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      const currentZoom = modelRef.current.scale.x / baseScaleRef.current;
      const nextZoom = Math.min(8, Math.max(0.1, currentZoom * zoomFactor));
      modelRef.current.scale.set(baseScaleRef.current * nextZoom);
      scheduleViewSave();
    };

    window.addEventListener('resize', invalidateRect);
    if (!petMode) {
      container.addEventListener('pointerenter', invalidateRect);
      container.addEventListener('click', handleCanvasClick);
      container.addEventListener('pointermove', handlePointerMove);
      container.addEventListener('pointerdown', handlePointerDown);
      container.addEventListener('pointerup', handlePointerUp);
      container.addEventListener('pointercancel', handlePointerUp);
      container.addEventListener('wheel', handleWheel, { passive: false });
    }

    return () => {
      isDisposed = true;
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      // The pet's framing is its own; the chat's view stays as it was.
      if (!petMode) saveViewState();
      petResize?.disconnect();
      if (cleanupAudio) cleanupAudio();
      stopFollowingWindow();
      stopSnapshots?.();
      if (petMode) petRef.current?.onStage(null);
      window.removeEventListener('resize', invalidateRect);
      container.removeEventListener('pointerenter', invalidateRect);
      container.removeEventListener('click', handleCanvasClick);
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerdown', handlePointerDown);
      container.removeEventListener('pointerup', handlePointerUp);
      container.removeEventListener('pointercancel', handlePointerUp);
      container.removeEventListener('wheel', handleWheel);

      if (modelRef.current) {
        try {
          modelRef.current.destroy();
        } catch {}
        modelRef.current = null;
      }

      // pixi v8 cannot destroy an application whose async init is still running.
      void appReady
        .catch(() => {})
        .then(() => {
          try {
            app.destroy({ removeView: true }, { children: true });
          } catch {}
        });
      appRef.current = null;

      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }
    };
  }, [modelPath]);

  const handleResetView = () => {
    if (!modelRef.current || !containerRef.current) return;
    const container = containerRef.current;
    modelRef.current.scale.set(baseScaleRef.current);
    modelRef.current.x = container.clientWidth / 2;
    modelRef.current.y = container.clientHeight / 2 + container.clientHeight * 0.05;
    saveLive2DViewState(modelPath, { xRatio: 0.5, yRatio: 0.55, zoom: 1 });
  };

  const handleTriggerRandomMotion = () => {
    if (!modelRef.current) return;
    void playTapMotion(modelRef.current);
  };

  // Desktop pet: only the figure on a transparent window (no background, controls or labels).
  if (pet) {
    return (
      <div className="relative w-full h-full overflow-hidden select-none">
        <div ref={containerRef} className="w-full h-full touch-none" data-avatar-format="live2d" />
        {error && (
          <p role="alert" data-pet-solid className="absolute inset-x-3 bottom-3 rounded-2xl border border-slate-700 bg-app/85 p-3 text-center text-xs text-slate-300">
            {t('avatar.live2dError')}: {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden bg-app/60 select-none">
      {/* 2D PixiJS Canvas Container */}
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
      />

      {/* Loading Overlay */}
      {loading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-app/70 backdrop-blur-sm gap-2 text-accent-400">
          <Loader2 className="w-8 h-8 animate-spin" />
          <span className="text-xs font-medium text-slate-300">{t('avatar.live2dModelLoading')}</span>
        </div>
      )}

      {/* Error Message */}
      {error && !loading && (
        <div className="absolute inset-x-6 top-6 z-20 p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 backdrop-blur-md">
          <p className="font-semibold mb-1">{t('avatar.live2dError')}</p>
          <p>{error}</p>
        </div>
      )}

      {/* Controls Overlay Bottom-Right */}
      <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5 bg-slate-900/80 p-1 rounded-xl border border-slate-700/60 backdrop-blur shadow-lg text-slate-300">
        <button
          onClick={handleTriggerRandomMotion}
          className="p-1.5 hover:text-accent-400 hover:bg-slate-800 rounded-lg transition-colors text-xs flex items-center gap-1 outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400"
          title={t('avatar.playMotion')}
          aria-label={t('avatar.playMotion')}
        >
          <Sparkles className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleResetView}
          className="p-1.5 hover:text-accent-400 hover:bg-slate-800 rounded-lg transition-colors text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400"
          title={t('avatar.resetView')}
          aria-label={t('avatar.resetView')}
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Current Emotion Indicator Top-Left */}
      {emotion && emotion !== 'neutral' && (
        <div className="absolute top-3 left-3 z-20 px-2.5 py-1 bg-accent-950/60 border border-accent-500/30 rounded-lg backdrop-blur text-xs text-accent-300 font-mono shadow-md flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-accent-400 animate-pulse" />
          <span>{tEmotion(emotion)}</span>
        </div>
      )}
    </div>
  );
};
