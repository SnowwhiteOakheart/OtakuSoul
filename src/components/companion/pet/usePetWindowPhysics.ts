import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import { emitTo } from '@tauri-apps/api/event';
import {
  availableMonitors,
  currentMonitor,
  getCurrentWindow,
  LogicalSize,
  monitorFromPoint,
  PhysicalPosition,
} from '@tauri-apps/api/window';
import type { PetFigure } from '../../avatar/avatarStage';
import { api } from '../../../services/api';
import { PET_EDGE_SINK, PET_FEET_SHARE } from '../../../services/avatarViewState';
import { SeatEase } from '../../avatar/sitTimeline';
import {
  clampPetHeight,
  loadPetPlacement,
  PET_RESIZE_EVENT,
  petWindowSize,
  savePetModelHeight,
  savePetPlacement,
  type PetPrefs,
} from '../../../services/desktopPet';
import { planLeap, scoutPlan, walkSpan, type World } from './petRoutes';
import type { PlanStep } from './petPlans';
import type { PeerReport } from './petSocial';
import type { PetPlanKind } from './petPlans';
import { bubbleSide, type BubbleSide, type PetBehavior, type PetSeat } from '../petBehavior';
import { edgeCorner, planJump, rampWalk, stepBody, throwVelocity, walkArea, type Body, type Platform, type Rect } from '../petPhysics';
import {
  AREA_REFRESH_MS,
  COME_NEAR_PX,
  GOAL_NEAR_PX,
  DRAG_GIVE_UP_MS,
  DRAG_SETTLE_MS,
  JUMP_CHECK_TICKS,
  PHYSICS_TICK_MS,
  PLACEMENT_SAVE_MS,
  THROW_STILL_MS,
  THROW_WINDOW_MS,
  WHEEL_STEP,
  windowSink,
  within,
} from './petConstants';

/** A title bar this far above the pointer (physical px) still holds the dragged foot's body. */
const FLOOR_SLACK_PX = 10;
/** A kick moves the window it stands on this far (logical px). */
const KICK_PX = 24;
/**
 * The window edges come from the backend's watch, the first ones possibly before this webview
 * listens and then only every 2 s: opened on a window (its remembered place), it would fall
 * through it. So it waits for the first list, this long at most (systems without edges send none).
 */
const PLATFORMS_WAIT_MS = 2500;
/** How fast the feet sink follows hanging from a ledge and standing again (per second). */
const FEET_SINK_RATE = 8;

export interface DragState {
  startedAt: number;
  movedAt: number;
  ending?: boolean;
  /** Recent pointer positions (physical px, backend ms), for the speed of a throw. */
  samples: { t: number; x: number; y: number }[];
}

interface UsePetWindowPhysicsArgs {
  behavior: PetBehavior;
  prefsRef: React.RefObject<PetPrefs>;
  awayRef: React.RefObject<boolean>;
  stageRef: React.RefObject<PetFigure | null>;
  figureRef: React.RefObject<HTMLDivElement | null>;
  seatRef: React.RefObject<PetSeat | null>;
  modelRef: React.RefObject<string>;
  /** Peeking in from a side (-1 left, 1 right, 0 not); the figure slides out that far. */
  peekRef: React.RefObject<-1 | 0 | 1>;
}

/**
 * Manages the pet window's desktop position, multi-monitor work areas, falling/walking physics,
 * edge sinking, drag settling/throwing, "Komm her" movement and Ctrl+wheel resizing.
 */
/** Carried sideways further than this in one step (logical px), it wobbles to keep its balance. */
const RIDE_WOBBLE_PX = 6;

export function usePetWindowPhysics({
  behavior,
  prefsRef,
  awayRef,
  stageRef,
  figureRef,
  seatRef,
  modelRef,
  peekRef,
}: UsePetWindowPhysicsArgs) {
  /** How far the window has sunk below where the figure stands (physical px): legs hanging off an edge. */
  const sink = useRef(0);
  /** Where the physics last put the window (physical px). */
  const placed = useRef({ x: Number.NaN, y: Number.NaN });
  /** Desktop physics: the window (physical px), its size, the floor's work area and the scale. */
  const body = useRef<Body | null>(null);
  const windowSize = useRef({ width: 0, height: 0 });
  const area = useRef<Rect | null>(null);
  /** Work areas of all monitors: the figure walks over to one that continues to the side. */
  const monitors = useRef<Rect[]>([]);
  const monitorScale = useRef(1);
  /** Walking direction, times the pace (running). */
  const walkDirection = useRef(0);
  /** Top edges of the other windows to stand on (empty outside Windows). */
  const platforms = useRef<Platform[]>([]);
  /** The first list of window edges came (see `PLATFORMS_WAIT_MS`). */
  const platformsSeen = useRef(false);
  const placementSavedAt = useRef(0);
  /** Last global pointer position (physical px), for "Komm her". */
  const lastCursor = useRef<{ x: number; y: number } | null>(null);
  /** Window height (logical px) and the resize running now with the next wish waiting. */
  const heightRef = useRef(loadPetPlacement().height);
  const resizing = useRef<{ busy: boolean; next: number | null }>({ busy: false, next: null });
  /** Where "Komm her" walks to (physical x of the pointer) and which way, null when not called. */
  const comeTarget = useRef<{ x: number; direction: -1 | 1 } | null>(null);
  /** Where its plan walks to (physical x of the feet) and which way; the window it explored last. */
  const goal = useRef<{ x: number; direction: -1 | 1 } | null>(null);
  const explored = useRef<string | null>(null);
  const drag = useRef<DragState | null>(null);
  /**
   * The window is held where it is (the menu widened it around the figure): no physics steps, no
   * re-reads of its size and no saved placement until released.
   */
  const held = useRef(false);

  /** Its favourite place (share of the ground from the left), null: none yet. */
  const spot = useRef<number | null>(null);
  const setSpot = useCallback((share: number | null) => {
    spot.current = share;
  }, []);
  /** What places on the ground mean to it (`petMind.ts`), null: nothing. */
  const feeling = useRef<((share: number) => number) | null>(null);
  const setFeeling = useCallback((of: ((share: number) => number) | null) => {
    feeling.current = of;
  }, []);
  /** The other pet, if there is one. */
  const peer = useRef<PeerReport | null>(null);
  const setPeer = useCallback((report: PeerReport | null) => {
    peer.current = report;
  }, []);
  /** The edges it goes for by itself: not the other pet's window (the air above its head). */
  const ownPlatforms = useCallback(() => {
    const other = peer.current;
    if (!other) return platforms.current;
    const slack = 40 * other.scale;
    const [top, left] = [other.y - other.height, other.x - other.width / 2];
    return platforms.current.filter(
      (p) => Math.abs(p.y - top) > slack || p.left < left - slack || p.right > left + other.width + slack,
    );
  }, []);

  /** Reads where the window stands and the work area of the monitor under its feet. */
  const syncWindow = useCallback(async () => {
    const win = getCurrentWindow();
    const [position, size, factor] = await within(Promise.all([win.outerPosition(), win.outerSize(), win.scaleFactor()]));
    const monitor =
      (await within(monitorFromPoint(position.x + size.width / 2, position.y - sink.current + size.height - 1)).catch(() => null)) ??
      (await within(currentMonitor()).catch(() => null));
    // The window may have sunk below the figure's feet (sitting on an edge).
    body.current = { x: position.x, y: position.y - sink.current, vy: 0, support: null, edge: null };
    placed.current = { x: position.x, y: position.y };
    windowSize.current = { width: size.width, height: size.height };
    monitorScale.current = factor;
    if (monitor) {
      const { position: at, size: extent } = monitor.workArea;
      area.current = { x: at.x, y: at.y, width: extent.width, height: extent.height };
    }
    const all = await within(availableMonitors()).catch(() => null);
    if (all) {
      monitors.current = all.map(({ workArea }) => ({
        x: workArea.position.x,
        y: workArea.position.y,
        width: workArea.size.width,
        height: workArea.size.height,
      }));
    }
  }, []);

  /** The behaviour wants to jump: launch towards the nearest reachable window edge, if there still is one. */
  const startJump = useCallback(
    (now: number) => {
      const current = body.current;
      if (!prefsRef.current.physics || !current || !area.current) return;
      const size = windowSize.current;
      const plan = planJump(
        current,
        size,
        walkArea(monitors.current, current.x + size.width / 2, area.current),
        monitorScale.current,
        ownPlatforms(),
      );
      if (!plan) return;
      body.current = { ...current, vx: plan.vx, vy: plan.vy, support: null, edge: null };
      behavior.jumped(now);
    },
    [behavior, ownPlatforms, prefsRef],
  );

  /** The desktop as its plans see it; null while the physics rests (dragged, held, hidden). */
  const world = useCallback((): World | null => {
    const current = body.current;
    if (!prefsRef.current.physics || awayRef.current || drag.current || held.current || !current || !area.current) return null;
    const size = windowSize.current;
    return {
      body: current,
      size,
      area: walkArea(monitors.current, current.x + size.width / 2, area.current),
      scale: monitorScale.current,
      platforms: ownPlatforms(),
    };
  }, [awayRef, ownPlatforms, prefsRef]);

  /** Where its feet are and how far they can walk there, for the other pet. */
  const standingAt = useCallback(() => {
    const here = world();
    if (!here) return null;
    const { body: at, size, scale } = here;
    return {
      x: at.x + size.width / 2,
      y: at.y + size.height,
      width: size.width,
      height: size.height,
      scale,
      support: at.support,
      span: walkSpan(here),
    };
  }, [world]);

  /** The behaviour has something in mind (`petPlans.ts`): looks whether it is possible from here. */
  const scout = useCallback(
    (kind: PetPlanKind, now: number) => {
      const here = world();
      const found = here && scoutPlan(kind, here, Math.random, explored.current, peer.current?.support ?? null, spot.current, feeling.current);
      if (!found) return behavior.noPlan(now, kind);
      if (found.target) explored.current = found.target;
      behavior.follow(now, kind, found);
    },
    [behavior, world],
  );

  /** The steps down to the ground from where it stands ([] there already), null without a way. */
  const wayDown = useCallback((): PlanStep[] | null => {
    const here = world();
    if (!here) return null;
    if (here.body.support === null) return [];
    const found = scoutPlan('descend', here, Math.random);
    return found && [{ do: 'walk', x: found.points[0]!, pace: 1.5 }, { do: 'leap', target: null }];
  }, [world]);

  /** Walks it to a place of its plan (physical x of the feet). */
  const walkTo = useCallback(
    (x: number, now: number) => {
      const here = world();
      if (!here) return behavior.planFailed(now);
      const dx = x - (here.body.x + here.size.width / 2);
      if (Math.abs(dx) <= GOAL_NEAR_PX * here.scale) return behavior.goalReached(now);
      const direction = dx < 0 ? -1 : 1;
      goal.current = { x, direction };
      behavior.goTo(now, direction);
    },
    [behavior, world],
  );

  /** Its plan jumps onto a window (or climbs its edge), or down from the one it stands on. */
  const leapTo = useCallback(
    (target: string | null, now: number) => {
      // Something came in between while it crouched.
      if (behavior.planning === null) return;
      const here = world();
      const leap = here && planLeap(here, target);
      if (!here || !leap) return behavior.planFailed(now);
      body.current = { ...here.body, ...leap, support: null, edge: null };
      behavior.jumped(now);
    },
    [behavior, world],
  );

  /**
   * The drag is over: the physics takes over where the figure was let go. With `fling`, the
   * speed of the last moves goes along (a throw), if the mouse was still moving at release.
   */
  const finishDrag = useCallback(
    (fling: boolean) => {
      const dragging = drag.current;
      if (!dragging || dragging.ending) return;
      dragging.ending = true;
      // The last sample is the release; the last move is where the position last changed.
      const samples = dragging.samples;
      const release = samples[samples.length - 1];
      let moved = samples.length - 1;
      while (moved > 0 && samples[moved]!.x === samples[moved - 1]!.x && samples[moved]!.y === samples[moved - 1]!.y) {
        moved -= 1;
      }
      const lastMove = samples[moved];
      const recent =
        release && lastMove && release.t - lastMove.t <= THROW_STILL_MS
          ? samples.slice(0, moved + 1).filter((s) => lastMove.t - s.t <= THROW_WINDOW_MS)
          : [];
      const speed = fling ? throwVelocity(recent, monitorScale.current) : { vx: 0, vy: 0 };
      void syncWindow()
        .catch(() => {})
        .finally(() => {
          if (body.current) {
            body.current.vx = speed.vx;
            body.current.vy = speed.vy;
          }
          drag.current = null;
          behavior.dragEnd(performance.now());
        });
    },
    [behavior, syncWindow],
  );

  // Desktop physics: falling to the floor above the taskbar, walking, turning at the walls.
  useEffect(() => {
    let last = performance.now();
    const started = last;
    let moving = false;
    let jumpCheck = 0;
    // The edge seat's sink follows the same timeline as the figure sitting down (`sitTimeline.ts`).
    const sinkEase = new SeatEase();
    const height = () => windowSize.current.height;
    // Picks up where the last run left it: the feet sink is there unless it hung from a ledge.
    let feet = sink.current > 0 ? 1 : 0;
    const edgeRoom = height() * (PET_EDGE_SINK - PET_FEET_SHARE);
    if (edgeRoom > 0) sinkEase.set(Math.max(0, (sink.current - height() * PET_FEET_SHARE * feet) / edgeRoom));
    /** Walking speed (share of `WALK_PACE`, signed): it gets going and stops over `WALK_RAMP_S`. */
    let gait = 0;
    const step = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const current = body.current;
      if (
        !prefsRef.current.physics ||
        awayRef.current ||
        drag.current ||
        held.current ||
        resizing.current.busy ||
        !current ||
        !area.current ||
        (!platformsSeen.current && now - started < PLATFORMS_WAIT_MS)
      ) {
        // Held, dragged or paused: it starts from standing afterwards.
        gait = 0;
        return;
      }
      // The last move is still on its way (one `setPosition` at a time).
      if (moving) return;
      gait = rampWalk(gait, walkDirection.current, dt);
      const result = stepBody(
        current,
        windowSize.current,
        walkArea(monitors.current, current.x + windowSize.current.width / 2, area.current),
        dt,
        gait,
        monitorScale.current,
        platforms.current,
        prefsRef.current.rideWindows,
        { keepInside: peekRef.current === 0, peek: peekRef.current, ledges: true },
      );
      // Caught a window's edge in the air: it hangs, then climbs up (before the landing logic).
      if (result.caught) behavior.setLedge(true, now);
      if (result.climbed) behavior.setLedge(false, now);
      // Off the edge without climbing up (the window went, a re-read …): no hanging pose left behind.
      else if (behavior.ledge && !result.onLedge) behavior.dropLedge(now);
      const scale = monitorScale.current;
      if (result.wallSpeed) behavior.wallHit(now, result.wallSpeed / scale);
      // The window under it was pulled away sideways: it keeps its balance.
      if (result.rode && Math.abs(result.rode) / scale > RIDE_WOBBLE_PX) behavior.wobble(now, result.rode > 0 ? 1 : -1);
      behavior.setGrounded(
        result.grounded,
        now,
        result.impact
          ? { down: result.impact.down / scale, side: result.impact.side / scale, height: windowSize.current.height / scale }
          : null,
      );
      behavior.setOnWindow(result.body.support !== null, now);
      // Sitting down on a window it goes to the corner first, the legs then hang over the side.
      behavior.setCorner(
        edgeCorner(
          result.body,
          windowSize.current,
          walkArea(monitors.current, result.body.x + windowSize.current.width / 2, area.current),
          monitorScale.current,
        ),
      );
      // About once a second: is a window's edge within jumping reach?
      if (++jumpCheck % JUMP_CHECK_TICKS === 0 && result.grounded) {
        behavior.setCanJump(
          planJump(
            result.body,
            windowSize.current,
            walkArea(monitors.current, result.body.x + windowSize.current.width / 2, area.current),
            monitorScale.current,
            ownPlatforms(),
          ) !== null,
        );
      }
      if (result.wall) {
        // Ran into a wall: it stands still there before it turns and walks back.
        gait = 0;
        behavior.bumped(result.wall, now);
      }
      // Sitting on an edge: the window sinks below it so the hanging legs show (eased like the pose).
      // Standing, it sinks so the feet touch the floor (`windowSink`); eased, so landing on or
      // letting go of a ledge does not jump.
      feet += ((result.onLedge ? 0 : 1) - feet) * (1 - Math.exp(-dt * FEET_SINK_RATE));
      sink.current = windowSink(height(), sinkEase.update(seatRef.current === 'edge', dt), feet);
      const [x, y] = [Math.round(result.body.x), Math.round(result.body.y + sink.current)];
      // Arms and hair swing with the window's moves.
      stageRef.current?.addWindowMove(result.body.x - current.x, result.body.y - current.y);
      body.current = result.body;
      // "Komm her": stops below the pointer (or once it has walked past it).
      const target = comeTarget.current;
      if (target !== null) {
        const dx = target.x - (result.body.x + windowSize.current.width / 2);
        if (!behavior.coming) comeTarget.current = null;
        else if (Math.abs(dx) < COME_NEAR_PX * monitorScale.current || Math.sign(dx) !== target.direction) {
          comeTarget.current = null;
          behavior.arrived(now);
        }
      }
      // The plan's place: reached, or walked past it.
      const place = goal.current;
      if (place !== null) {
        const dx = place.x - (result.body.x + windowSize.current.width / 2);
        if (!behavior.heading) goal.current = null;
        else if (Math.abs(dx) <= GOAL_NEAR_PX * scale || Math.sign(dx) !== place.direction) {
          goal.current = null;
          behavior.goalReached(now);
        }
      }
      if (x === placed.current.x && y === placed.current.y) return;
      placed.current = { x, y };
      // One move at a time; the next step waits for it.
      moving = true;
      void within(getCurrentWindow().setPosition(new PhysicalPosition(x, y)))
        .catch(() => {})
        .finally(() => {
          moving = false;
        });
    }, PHYSICS_TICK_MS);
    const refresh = window.setInterval(() => {
      if (prefsRef.current.physics && !drag.current && !held.current) {
        const kept = body.current;
        void syncWindow().then(() => {
          // Keep the falling speed and the window it stands on across the re-read.
          if (kept && body.current) {
            body.current.vy = kept.vy;
            body.current.vx = kept.vx;
            body.current.support = kept.support;
            body.current.edge = kept.edge;
            // Hanging from an edge it caught: the climb goes on.
            body.current.ledge = kept.ledge;
          }
        });
      }
    }, AREA_REFRESH_MS);
    return () => {
      window.clearInterval(step);
      window.clearInterval(refresh);
    };
  }, [awayRef, behavior, ownPlatforms, peekRef, prefsRef, seatRef, stageRef, syncWindow]);

  /**
   * "Komm her" (tray menu, double click on the tray icon): with physics the figure walks along
   * its floor below the pointer; without, or when it cannot walk now, it jumps there with its
   * feet at the pointer, inside the monitor's work area.
   */
  const comeHere = useCallback(async (how: 'come' | 'walk' | 'chase' = 'come') => {
    const chase = how === 'chase';
    const cursor = lastCursor.current;
    if (!cursor || awayRef.current || drag.current || held.current) return;
    const now = performance.now();
    if (prefsRef.current.physics && body.current) {
      const dx = cursor.x - (body.current.x + windowSize.current.width / 2);
      if (Math.abs(dx) < COME_NEAR_PX * monitorScale.current) {
        if (!chase) behavior.arrived(now);
        return;
      }
      const direction = dx < 0 ? -1 : 1;
      if (behavior.come(now, direction, chase)) {
        comeTarget.current = { x: cursor.x, direction };
        return;
      }
    }
    // A game, a visit or a letter only walks over (no jump to the pointer).
    if (how !== 'come') return;
    await syncWindow().catch(() => {});
    const { width, height } = windowSize.current;
    const under =
      monitors.current.find(
        (m) => cursor.x >= m.x && cursor.x < m.x + m.width && cursor.y >= m.y && cursor.y < m.y + m.height,
      ) ?? area.current;
    if (!under || !width) return;
    const x = Math.round(Math.min(Math.max(cursor.x - width / 2, under.x), under.x + under.width - width));
    const y = Math.round(Math.min(Math.max(cursor.y - height, under.y), under.y + under.height - height));
    await within(getCurrentWindow().setPosition(new PhysicalPosition(x, y))).catch(() => {});
    savePetPlacement({ x, y });
    // The physics (if on) goes on from the new place.
    await syncWindow().catch(() => {});
    behavior.arrived(performance.now());
  }, [awayRef, behavior, prefsRef, syncWindow]);

  /**
   * Resizes the pet to `wanted` (logical window height) with its feet where they stood. Runs one
   * resize at a time; wishes meanwhile (wheel notches) collect and the last one wins. The size
   * is remembered for the shown model too.
   */
  const resizeTo = useCallback(
    async (wanted: number) => {
      const queue = resizing.current;
      queue.next = clampPetHeight(wanted);
      if (queue.busy) return;
      queue.busy = true;
      try {
        while (queue.next !== null) {
          const height = queue.next;
          queue.next = null;
          if (height === heightRef.current) continue;
          const win = getCurrentWindow();
          const size = petWindowSize(height);
          const [scale, position, current] = await within(
            Promise.all([win.scaleFactor(), win.outerPosition(), win.innerSize()]),
          );
          let x = Math.round(position.x + (current.width - size.width * scale) / 2);
          let y = Math.round(position.y + current.height - size.height * scale);
          if (area.current) {
            const field = walkArea(monitors.current, x + (size.width * scale) / 2, area.current);
            const maxX = Math.max(field.x, field.x + field.width - size.width * scale);
            const maxY = Math.max(field.y, field.y + field.height - size.height * scale);
            x = Math.round(Math.max(field.x, Math.min(maxX, x)));
            y = Math.round(Math.max(field.y, Math.min(maxY, y)));
          }
          await within(win.setSize(new LogicalSize(size.width, size.height)));
          await within(win.setPosition(new PhysicalPosition(x, y)));
          heightRef.current = height;
          savePetPlacement({ height, x, y });
          if (modelRef.current) savePetModelHeight(modelRef.current, height);
        }
      } catch {
        queue.next = null;
      } finally {
        queue.busy = false;
      }
      // The Desktop-Pet tab's slider follows (also after Ctrl+wheel or a model's own size).
      void emitTo('main', PET_RESIZE_EVENT, heightRef.current).catch(() => {});
      await syncWindow().catch(() => {});
    },
    [modelRef, syncWindow],
  );

  // Ctrl+wheel over the figure: size in small steps (the pointer is over it, so it gets the wheel).
  useEffect(() => {
    const figure = figureRef.current;
    if (!figure) return undefined;
    const onWheel = (e: WheelEvent) => {
      // While the menu holds the window, its size stays (the menu closes before a resize).
      if (!e.ctrlKey || !e.deltaY || held.current) return;
      e.preventDefault();
      const notches = Math.max(-3, Math.min(3, -e.deltaY / 100)) || -Math.sign(e.deltaY);
      const from = resizing.current.next ?? heightRef.current;
      void resizeTo(from * WHEEL_STEP ** notches);
    };
    figure.addEventListener('wheel', onWheel, { passive: false });
    return () => figure.removeEventListener('wheel', onWheel);
  }, [figureRef, resizeTo]);

  const beginDrag = useCallback((now: number) => {
    drag.current = { startedAt: now, movedAt: now, samples: [] };
  }, []);

  const settleDrag = useCallback(
    (now: number) => {
      const dragging = drag.current;
      if (!dragging) return;
      const stillFor = now - Math.max(dragging.startedAt, dragging.movedAt);
      if (dragging.ending && stillFor > DRAG_GIVE_UP_MS) {
        // Where it stands now is unknown: the physics waits for the next read (AREA_REFRESH_MS).
        body.current = null;
        drag.current = null;
        behavior.dragEnd(now);
      } else if (!dragging.ending && stillFor > DRAG_SETTLE_MS) {
        // Without a button state (outside Windows) the drag ends when the window rests.
        finishDrag(false);
      }
    },
    [behavior, finishDrag],
  );

  const trackWindowMoved = useCallback((now: number, x: number, y: number) => {
    if (drag.current) drag.current.movedAt = now;
    // Widened for the menu, the window stands further left than the pet does.
    if (held.current) return;
    if (drag.current || now - placementSavedAt.current > PLACEMENT_SAVE_MS) {
      placementSavedAt.current = now;
      savePetPlacement({ x, y });
    }
  }, []);

  const recordCursorMove = useCallback(
    (gx: number, gy: number, button: boolean | null | undefined, polledAt: number) => {
      lastCursor.current = { x: gx, y: gy };
      const dragging = drag.current;
      if (dragging && !dragging.ending) {
        const previous = dragging.samples[dragging.samples.length - 1];
        if (previous) stageRef.current?.addWindowMove(gx - previous.x, gy - previous.y);
        dragging.samples.push({ t: polledAt, x: gx, y: gy });
        if (dragging.samples.length > 30) dragging.samples.shift();
        // Released: the drag ends now, and a release in motion throws the figure.
        if (button === false) finishDrag(true);
      }
    },
    [finishDrag, stageRef],
  );

  const setPlatforms = useCallback((next: Platform[]) => {
    platforms.current = next;
    platformsSeen.current = true;
  }, []);

  const setWalkDirection = useCallback((dir: number) => {
    walkDirection.current = dir;
  }, []);

  const readBubbleSide = useCallback(async (): Promise<BubbleSide | null> => {
    await (body.current && area.current ? Promise.resolve() : syncWindow()).catch(() => {});
    const current = body.current;
    const monitor = area.current;
    if (!current || !monitor) return null;
    return bubbleSide(current.x + windowSize.current.width / 2, monitor.x, monitor.width);
  }, [syncWindow]);

  const currentHeight = useCallback(() => heightRef.current, []);

  /**
   * The floor under a point (physical px): the nearest top edge of a window (title bar) or the
   * work area's bottom (taskbar) at or below it. Null while the physics does not know the screen.
   */
  const floorBelow = useCallback((x: number, y: number): number | null => {
    const field = area.current;
    if (!field) return null;
    const monitor = monitors.current.find((m) => x >= m.x && x < m.x + m.width) ?? field;
    let floor = monitor.y + monitor.height;
    for (const edge of platforms.current) {
      // A little below the pointer still counts (the foot is held a few pixels into the bar).
      if (x >= edge.left && x <= edge.right && edge.y >= y - FLOOR_SLACK_PX && edge.y < floor) floor = edge.y;
    }
    return floor;
  }, []);

  /** Being dragged right now (pressed and moved, until the drag has settled). */
  const isDragging = useCallback(() => drag.current !== null && !drag.current.ending, []);

  /** Holds the window still (menu open) or lets the physics go on; after releasing, call `syncWindow`. */
  const holdWindow = useCallback((on: boolean) => {
    held.current = on;
  }, []);

  /**
   * Gives the window it stands on a little kick (`direction` -1 left, 1 right): the backend moves
   * that window (only when the user allowed it); the figure moves along, standing where it stood.
   */
  const kickSupport = useCallback(async (direction: -1 | 1): Promise<boolean> => {
    const current = body.current;
    const id = current?.support;
    if (!current || !id || !prefsRef.current.nudgeWindows) return false;
    const dx = Math.round(direction * KICK_PX * monitorScale.current);
    const moved = await api.nudgePetWindow(id, dx).catch(() => false);
    // Each physics step makes a new body: whatever stands on that window now moves along.
    const now = body.current;
    if (!moved || now?.support !== id) return moved;
    // The scan of the windows comes later: move the edge and the figure now, so it stays on it.
    now.x += dx;
    if (now.edge) now.edge = { ...now.edge, left: now.edge.left + dx, right: now.edge.right + dx };
    platforms.current = platforms.current.map((p) => (p.id === id ? { ...p, left: p.left + dx, right: p.right + dx } : p));
    return true;
  }, [prefsRef]);

  /** Where the window stands now (physical px) and the monitor's scale; null before the physics knows. */
  const windowAt = useCallback(
    () => (Number.isFinite(placed.current.x) ? { x: placed.current.x, y: placed.current.y, scale: monitorScale.current } : null),
    [],
  );

  /** The side wall nearer to the figure (-1 left, 1 right); null while the physics does not know the floor. */
  const nearestWall = useCallback((): -1 | 1 | null => {
    const current = body.current;
    const field = area.current;
    if (!current || !field) return null;
    const middle = current.x + windowSize.current.width / 2;
    return middle < field.x + field.width / 2 ? -1 : 1;
  }, []);

  return {
    syncWindow,
    beginDrag,
    settleDrag,
    trackWindowMoved,
    recordCursorMove,
    setPlatforms,
    setWalkDirection,
    place: standingAt,
    setPeer,
    setSpot,
    setFeeling,
    wayDown,
    readBubbleSide,
    currentHeight,
    holdWindow,
    floorBelow,
    isDragging,
    nearestWall,
    startJump,
    scout,
    walkTo,
    leapTo,
    comeHere,
    kickSupport,
    windowAt,
    resizeTo,
  };
}
