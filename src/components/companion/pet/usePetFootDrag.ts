import { useCallback, useRef, type RefObject } from 'react';
import { getCurrentWindow, LogicalSize, PhysicalPosition } from '@tauri-apps/api/window';
import type { PetFigure } from '../../avatar/avatarStage';
import type { HangHold } from '../../avatar/hangTimeline';
import { PET_FEET_SHARE, petFigureTop, type PetFraming } from '../../../services/avatarViewState';
import type { PetBehavior, PetHang } from '../petBehavior';
import { HANG_ASPECT, within } from './petConstants';
import { GROUND_DRAG_SHARE } from './petHangWindow';

interface FootDrag {
  /** The foot sideways from the window's middle (window heights). */
  anchorX: number;
  /** Where the foot hangs from with room enough (share of the height from the top). */
  topAnchor: number;
  /** Where the feet stand on the floor, and the body's length from foot to head top (shares). */
  feetLine: number;
  reach: number;
  /** The window's size (logical px) and the monitor's scale. */
  width: number;
  height: number;
  factor: number;
  /** A move is on its way; the newest wish waits for it. */
  busy: boolean;
  next: { x: number; y: number; hold: HangHold } | null;
  lastAt: { x: number; y: number } | null;
}

interface FootDragOptions {
  behavior: PetBehavior;
  stageRef: RefObject<PetFigure | null>;
  framingRef: RefObject<PetFraming>;
  /** The floor under a global point (physical px), or null. */
  floorBelow: (gx: number, gy: number) => number | null;
  isDragging: () => boolean;
  /** The window widened from this width (logical px) for the hang. */
  onWidened: (width: number) => void;
}

/**
 * Held by a foot (VRM): the pet moves its window with the pointer itself (no system drag), so
 * the foot stays under the pointer and the body above the floor: lifted high it hangs head
 * down, held low it lies at an angle or flat and is dragged along the taskbar or title bar.
 * Also keeps the pointer's last global position, which the foot drag starts from.
 */
export function usePetFootDrag({ behavior, stageRef, framingRef, floorBelow, isDragging, onWidened }: FootDragOptions) {
  const dragRef = useRef<FootDrag | null>(null);
  /** The pointer's last global position (physical px). */
  const cursorRef = useRef<{ x: number; y: number } | null>(null);

  /** Puts the window so the held foot is at the pointer, never lower than standing on the floor below it. */
  const placeFoot = useCallback(
    (gx: number, gy: number) => {
      const held = dragRef.current;
      if (!held) return;
      const height = held.height * held.factor;
      const floor = floorBelow(gx, gy);
      const hanging = gy - held.topAnchor * height;
      const top = floor === null ? hanging : Math.min(hanging, floor - held.feetLine * height);
      const left = gx - (held.width / 2 + held.anchorX * held.height) * held.factor;
      const floorShare = floor === null ? Number.POSITIVE_INFINITY : (floor - top) / height;
      const hold: HangHold = {
        anchor: { x: held.anchorX, y: Math.min((gy - top) / height, floorShare) },
        floor: floorShare,
        reach: held.reach,
      };
      const moved = !!held.lastAt && Math.hypot(gx - held.lastAt.x, gy - held.lastAt.y) > 2 * held.factor;
      held.lastAt = { x: gx, y: gy };
      behavior.dragAlong(performance.now(), hold.floor - hold.anchor.y < held.reach * GROUND_DRAG_SHARE, moved);
      held.next = { x: Math.round(left), y: Math.round(top), hold };
      if (held.busy) return;
      held.busy = true;
      void (async () => {
        while (dragRef.current === held && held.next) {
          const { x, y, hold: placed } = held.next;
          held.next = null;
          await within(getCurrentWindow().setPosition(new PhysicalPosition(x, y))).catch(() => {});
          // The foot is drawn at its new place once the window is there (no jump in between).
          stageRef.current?.setHangHold?.(placed);
        }
        held.busy = false;
      })();
    },
    [behavior, floorBelow, stageRef],
  );

  /**
   * Starts dragging by a foot: the window widens (the body may lie sideways), the foot stays
   * where it was grabbed, standing on the floor, until the window follows the pointer.
   */
  const startFootDrag = useCallback(
    (held: PetHang) => {
      const { innerWidth: width, innerHeight: height } = window;
      const framed = framingRef.current;
      const feetLine = 1 - PET_FEET_SHARE - framed.lift;
      const reach = Math.max(0.3, feetLine - petFigureTop(framed));
      stageRef.current?.setHangHold?.({ anchor: held.at, floor: feetLine, reach });
      const win = getCurrentWindow();
      void (async () => {
        const [position, factor] = await within(Promise.all([win.outerPosition(), win.scaleFactor()]));
        const wide = Math.max(width, Math.round(height * HANG_ASPECT));
        if (wide > width) {
          await within(win.setSize(new LogicalSize(wide, height)));
          await within(win.setPosition(new PhysicalPosition(Math.round(position.x - ((wide - width) / 2) * factor), position.y)));
          onWidened(width);
        }
        // Let go meanwhile: the drag is over before it began.
        if (!isDragging()) return;
        dragRef.current = {
          anchorX: held.at.x,
          topAnchor: held.anchor.y,
          feetLine,
          reach,
          width: wide,
          height,
          factor,
          busy: false,
          next: null,
          lastAt: null,
        };
        const cursor = cursorRef.current;
        if (cursor) placeFoot(cursor.x, cursor.y);
      })().catch(() => {});
    },
    [framingRef, stageRef, isDragging, onWidened, placeFoot],
  );

  /**
   * A new pointer position (global, physical px) with the button's state: a held foot follows
   * it until the button is let go. True when the pointer moved since the last report.
   */
  const followPointer = useCallback(
    (gx: number, gy: number, button: boolean | null | undefined) => {
      const last = cursorRef.current;
      cursorRef.current = { x: gx, y: gy };
      if (dragRef.current) {
        if (button === false || !isDragging()) dragRef.current = null;
        else placeFoot(gx, gy);
      }
      return !last || last.x !== gx || last.y !== gy;
    },
    [isDragging, placeFoot],
  );

  return { startFootDrag, followPointer };
}
