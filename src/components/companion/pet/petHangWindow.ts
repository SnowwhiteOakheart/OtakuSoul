import { currentMonitor, getCurrentWindow, LogicalSize, PhysicalPosition } from '@tauri-apps/api/window';
import { PET_FEET_SHARE, petFigureTop, type PetFraming } from '../../../services/avatarViewState';
import { gripAt, hangAnchor, type PetHang } from '../petBehavior';
import { HANG_ASPECT, within } from './petConstants';

/**
 * Held by a foot, the body counts as lying on (or leaning against) the floor when the foot is
 * less than this share of the body's length above it.
 */
export const GROUND_DRAG_SHARE = 0.8;

/** The grip on a hand (dragged from it): the arm stretches up, the body dangles below. */
export function handGrab(press: { cx: number; cy: number }, framing: PetFraming): PetHang {
  const { innerWidth: width, innerHeight: height } = window;
  const at = { x: (press.cx - width / 2) / height, y: press.cy / height };
  return { grip: 'hand', at, anchor: hangAnchor('hand', at, petFigureTop(framing)) };
}

/** The grip at a press (logical px in the window) and where the grabbed part then hangs (see `HangPoint`). */
export function grabbedAt(press: { cx: number; cy: number }, framing: PetFraming, drop: number): PetHang {
  const { innerWidth: width, innerHeight: height } = window;
  const at = { x: (press.cx - width / 2) / height, y: press.cy / height };
  const top = petFigureTop(framing);
  // Seated, the figure is drawn lower (and squatter): the grip is read as if it stood.
  const grip = gripAt(at.y - drop, top, 1 - PET_FEET_SHARE - framing.lift - drop);
  return { grip, at, anchor: hangAnchor(grip, at, top) };
}

/**
 * Makes room for the hanging figure and puts the grabbed part under the pointer: the window
 * widens to `HANG_ASPECT` (same height, so the figure keeps its size and stays in the middle;
 * it swings and turns over sideways) and moves by the way from the grip to where that part is
 * drawn. Returns the width it had (logical px) when it widened, to go back to it later.
 */
export async function openForHang(held: PetHang | null): Promise<number | null> {
  if (!held) return null;
  const { innerWidth: width, innerHeight: height } = window;
  const wide = Math.max(width, Math.round(height * HANG_ASPECT));
  const win = getCurrentWindow();
  const [position, factor, monitor] = await within(
    Promise.all([win.outerPosition(), win.scaleFactor(), currentMonitor().catch(() => null)]),
  );
  if (wide > width) await within(win.setSize(new LogicalSize(wide, height)));
  const dx = width / 2 + held.at.x * height - (wide / 2 + held.anchor.x * height);
  const dy = (held.at.y - held.anchor.y) * height;
  let nextX = Math.round(position.x + dx * factor);
  let nextY = Math.round(position.y + dy * factor);
  if (monitor) {
    const { position: at, size: extent } = monitor.workArea;
    const maxX = Math.max(at.x, at.x + extent.width - wide * factor);
    const maxY = Math.max(at.y, at.y + extent.height - height * factor);
    nextX = Math.round(Math.max(at.x, Math.min(maxX, nextX)));
    nextY = Math.round(Math.max(at.y, Math.min(maxY, nextY)));
  }
  await within(win.setPosition(new PhysicalPosition(nextX, nextY)));
  return wide > width ? width : null;
}

/** Back to the width before hanging, keeping the middle where it is. */
export async function closeAfterHang(width: number) {
  const win = getCurrentWindow();
  const [position, size, factor] = await within(Promise.all([win.outerPosition(), win.innerSize(), win.scaleFactor()]));
  await within(win.setSize(new LogicalSize(width, size.height / factor)));
  await within(win.setPosition(new PhysicalPosition(Math.round(position.x + (size.width - width * factor) / 2), position.y)));
}
