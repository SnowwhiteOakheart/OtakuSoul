import { useRef, type RefObject } from 'react';
import type React from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { PetFigure } from '../../avatar/avatarStage';
import type { PetFraming } from '../../../services/avatarViewState';
import { IS_GUEST_PET } from '../../../services/desktopPet';
import type { TranslationKey } from '../../../i18n';
import { HOLD_HAND_MS, touchZoneAt, type PetBehavior, type PetHang, type PetSeat, type TouchZone } from '../petBehavior';
import type { BondCare } from '../petBond';
import { StrokeDetector } from '../petStroke';
import { HandTilt, showHand } from './petCursor';
import { DRAG_THRESHOLD, SIT_DROP, seatDrop } from './petConstants';
import { grabbedAt, handGrab, openForHang } from './petHangWindow';

/** The stroking hand is level again when the pointer rests this long (ms). */
const HAND_REST_MS = 250;

/** A press on the figure until it is let go or becomes a drag. */
interface Press {
  x: number;
  y: number;
  /** Where in the window it was pressed (logical px). */
  cx: number;
  cy: number;
  dragging: boolean;
  /** Pressed on one of the figure's hands. */
  hand: boolean;
  /** Held long enough on the hand: the figure holds hands. */
  holding: boolean;
  holdTimer?: number;
}

interface PointerOptions {
  behavior: PetBehavior;
  t: (key: TranslationKey) => string;
  say: (text: string) => void;
  care: (kind: BondCare) => void;
  applyHormoneInteraction: (type: string) => Promise<void>;
  /** Stroking or a click on the body. */
  pat: (zone?: TouchZone, side?: -1 | 1) => Promise<void>;
  /** Where the head ends in the window now (share of the height). */
  headEnd: () => number;
  stageRef: RefObject<PetFigure | null>;
  framingRef: RefObject<PetFraming>;
  sittingRef: RefObject<boolean>;
  seatRef: RefObject<PetSeat | null>;
  /** The menu is open (it takes the next click). */
  menuOpen: () => boolean;
  closeMenu: () => Promise<void>;
  /** Hide and seek: a click finds the hidden figure (true: the click is used up). */
  seek?: () => boolean;
  /** The pointer is on the figure itself, not on an empty part of the window. */
  onFigure: () => boolean;
  /** No hand as the pointer (it hides: the hand would give it away). */
  noHand: () => boolean;
  peeking: () => boolean;
  endPeek: () => void;
  beginDrag: (now: number) => void;
  hasFood: () => boolean;
  eatFood: () => void;
  /** Click-through stays off while the figure is pressed. */
  setHeld: (held: boolean) => void;
  /** The window widened from this width (logical px) for the hang. */
  onWidened: (width: number) => void;
  startFootDrag: (held: PetHang) => void;
}

/**
 * The figure under the left button: a click pats or high-fives (on a hand), holding a hand makes
 * the figure hold it, pulling drags the window (hanging by the grabbed part, by a foot the pet
 * moves the window itself), and wiggling over it without a button strokes it.
 */
export function usePetPointer(o: PointerOptions) {
  const pressRef = useRef<Press | null>(null);
  const strokeRef = useRef(new StrokeDetector());
  const tiltRef = useRef(new HandTilt());
  const restTimer = useRef<number | undefined>(undefined);

  /** Hovering: a stroking hand at the head and while stroking, elsewhere one ready to grab. */
  const hoverHand = (e: React.PointerEvent) => {
    const figure = e.currentTarget as HTMLElement;
    window.clearTimeout(restTimer.current);
    if (!o.onFigure() || o.noHand() || o.menuOpen() || o.hasFood()) {
      tiltRef.current.rest();
      showHand(figure, null);
      return;
    }
    const tilted = tiltRef.current.move(e.clientX);
    const pats = touchZoneAt(e.clientY / window.innerHeight, o.headEnd()) === 'head' || strokeRef.current.strokes(performance.now());
    showHand(figure, pats ? tilted : 'open');
    if (pats) {
      restTimer.current = window.setTimeout(() => {
        const level = tiltRef.current.rest();
        if (figure.dataset.petHand?.startsWith('pat')) showHand(figure, level);
      }, HAND_REST_MS);
    }
  };

  /** A quick click on a hand. */
  const highFive = async () => {
    o.behavior.highFive(performance.now());
    if (!IS_GUEST_PET) o.say(Math.random() < 0.5 ? o.t('pet.highFiveReply1') : o.t('pet.highFiveReply2'));
    o.care('highFive');
    await o.applyHormoneInteraction('high_five');
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    // With the menu open, a click on the figure only closes it.
    if (o.menuOpen()) {
      void o.closeMenu();
      return;
    }
    if (o.seek?.()) return;
    o.setHeld(true);
    window.clearTimeout(restTimer.current);
    // It stays closed while the system drags the window; the next free move opens it.
    showHand(e.currentTarget as HTMLElement, o.hasFood() ? null : 'closed');
    // Sitting draws the figure lower than the window: ask where it really is.
    const y = o.sittingRef.current ? e.clientY - window.innerHeight * SIT_DROP : e.clientY;
    const hand = !!o.stageRef.current?.handAt(e.clientX, y);
    const press: Press = { x: e.screenX, y: e.screenY, cx: e.clientX, cy: e.clientY, dragging: false, hand, holding: false };
    // Pressed on a hand and kept there: the figure holds hands until it is let go.
    if (hand) {
      press.holdTimer = window.setTimeout(() => {
        if (pressRef.current !== press || press.dragging) return;
        press.holding = true;
        o.behavior.holdHand(performance.now());
        if (!IS_GUEST_PET) o.say(Math.random() < 0.5 ? o.t('pet.holdHandReply1') : o.t('pet.holdHandReply2'));
        o.care('holdHand');
        void o.applyHormoneInteraction('hold_hand');
      }, HOLD_HAND_MS);
    }
    pressRef.current = press;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const press = pressRef.current;
    // Without a pressed button, wiggling or circling over the figure is stroking it.
    if (!press && e.buttons === 0) {
      if (strokeRef.current.move(e.clientX, e.clientY, performance.now())) {
        void o.pat(touchZoneAt(e.clientY / window.innerHeight, o.headEnd()), e.clientX < window.innerWidth / 2 ? -1 : 1);
      }
      hoverHand(e);
      return;
    }
    if (!press || press.dragging) return;
    if (Math.hypot(e.screenX - press.x, e.screenY - press.y) < DRAG_THRESHOLD) return;
    press.dragging = true;
    if (press.holdTimer !== undefined) window.clearTimeout(press.holdTimer);
    const now = performance.now();
    o.beginDrag(now);
    o.endPeek();
    // Where it was grabbed decides how it hangs (VRM pose): the window moves so the grabbed
    // part (drawn at `anchor`) is under the pointer before the system drag keeps that offset.
    // Pulled by a hand it dangles from the raised arm; elsewhere the height decides the grip.
    const held =
      o.behavior.canHang && !o.sittingRef.current
        ? press.hand
          ? handGrab(press, o.framingRef.current)
          : grabbedAt(press, o.framingRef.current, seatDrop(o.seatRef.current))
        : null;
    o.behavior.dragStart(now, held);
    if (held?.grip === 'feet') {
      // The pet moves the window itself; the press keeps its pointer until it is let go.
      (e.target as Element).setPointerCapture?.(e.pointerId);
      o.startFootDrag(held);
      return;
    }
    const win = getCurrentWindow();
    void openForHang(held)
      .then((width) => {
        if (width !== null) o.onWidened(width);
      })
      .catch(() => {})
      // The system moves the window from here and keeps the button release (on Windows the
      // call returns at once; the drag ends when the moves stop).
      .then(() => win.startDragging())
      .catch(() => {})
      .finally(() => {
        pressRef.current = null;
        o.setHeld(false);
      });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const press = pressRef.current;
    pressRef.current = null;
    o.setHeld(false);
    hoverHand(e);
    if (!press || press.dragging) return;
    if (press.holdTimer !== undefined) window.clearTimeout(press.holdTimer);
    if (o.peeking()) o.endPeek();
    if (o.hasFood()) o.eatFood();
    else if (press.holding) o.behavior.releaseHand(performance.now());
    else if (press.hand) void highFive();
    else void o.pat(touchZoneAt(e.clientY / window.innerHeight, o.headEnd()), e.clientX < window.innerWidth / 2 ? -1 : 1);
  };

  return { onPointerDown, onPointerMove, onPointerUp };
}
