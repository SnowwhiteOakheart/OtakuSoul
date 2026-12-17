import type { PlayStyle } from './types';

/**
 * Hide and seek with the desktop pet (B17): it hides behind an open window so only a slice of it
 * peeks out beside the window's edge, and you find it with a click. Without such a window (other
 * systems, everything maximised) it hides at the side of the screen. Pure and testable; the pet
 * moves its window and the backend puts it below the chosen window (`pet_hide_behind`).
 */

/** A window it can hide behind, physical px; `order` 0 is the one in front. */
export interface HidingSpot {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  order: number;
}

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where the figure stands in its window: its share from the left edge to the right edge. */
export const FIGURE_SPAN = { left: 0.3, right: 0.7 } as const;
/** How long it waits to be found before it comes out by itself (ms). */
export const HIDE_MS = 75_000;
/** After this long it giggles once, a hint where it is (ms). */
export const GIGGLE_MS = 30_000;
/** Found this fast: it says you are good at this (ms). */
export const QUICK_FIND_MS = 8_000;

/** The pet window's place while hiding (physical px) and what it hides behind. */
export interface HidePlan {
  x: number;
  y: number;
  /** The window id, null: at the side of the screen. */
  behind: string | null;
  /** Which way it peeks out: -1 to the left of the window (or screen), 1 to the right. */
  side: -1 | 1;
}

/**
 * How much of the figure's width shows: the better it plays, the less (a fifth to a third). A
 * reckless one shows a bit more, it cannot help looking.
 */
export function peekShare(style: PlayStyle): number {
  return Math.min(0.4, Math.max(0.15, 0.32 - 0.14 * style.skill + 0.06 * style.risk));
}

const overlaps = (a: { left: number; top: number; right: number; bottom: number }, b: { left: number; top: number; right: number; bottom: number }) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const inside = (r: { left: number; top: number; right: number; bottom: number }, area: Area) =>
  r.left >= area.x && r.right <= area.x + area.width && r.top >= area.y && r.bottom <= area.y + area.height;

/**
 * The places behind windows it could use: beside the left or right edge of a window that is at
 * least about as tall as the figure, with the slice that peeks out on a screen and not covered
 * by a window further in front. `feet` is the share of the pet window below the feet.
 */
export function hidingPlaces(spots: HidingSpot[], areas: Area[], size: { width: number; height: number }, feet: number, share: number): HidePlan[] {
  const figure = (FIGURE_SPAN.right - FIGURE_SPAN.left) * size.width;
  const plans: HidePlan[] = [];
  for (const spot of spots) {
    if (spot.bottom - spot.top < size.height * 0.7) continue;
    const area = areas.find((a) => spot.left < a.x + a.width && spot.right > a.x && spot.bottom > a.y && spot.top < a.y + a.height);
    if (!area) continue;
    const ground = Math.min(spot.bottom, area.y + area.height);
    const y = Math.round(ground - size.height * (1 - feet));
    for (const side of [-1, 1] as const) {
      const edge = side === 1 ? spot.right : spot.left;
      // The edge falls inside the figure so that `share` of its width is out beside the window.
      const at = side === 1 ? FIGURE_SPAN.right - share * (FIGURE_SPAN.right - FIGURE_SPAN.left) : FIGURE_SPAN.left + share * (FIGURE_SPAN.right - FIGURE_SPAN.left);
      const x = Math.round(edge - at * size.width);
      const slice = side === 1
        ? { left: edge, right: edge + share * figure, top: y, bottom: ground }
        : { left: edge - share * figure, right: edge, top: y, bottom: ground };
      if (!inside({ ...slice, top: Math.max(slice.top, area.y) }, area)) continue;
      if (spots.some((other) => other.order < spot.order && overlaps(other, slice))) continue;
      plans.push({ x, y, behind: spot.id, side });
    }
  }
  return plans;
}

/** At the side of the screen: only `share` of the figure looks in from the edge. */
export function sidePlan(area: Area, size: { width: number; height: number }, feet: number, share: number, side: -1 | 1): HidePlan {
  const span = FIGURE_SPAN.right - FIGURE_SPAN.left;
  const y = Math.round(area.y + area.height - size.height * (1 - feet));
  // side 1: at the right screen edge, the left `share` of the figure is still on screen.
  const x = side === 1 ? area.x + area.width - (FIGURE_SPAN.left + share * span) * size.width : area.x - (FIGURE_SPAN.right - share * span) * size.width;
  return { x: Math.round(x), y, behind: null, side };
}

/**
 * Where it hides: behind a window when there is one (not the window it hid behind last time, like
 * a child that knows you would look there first), else at a screen side.
 */
export function chooseHidingPlace(
  spots: HidingSpot[],
  areas: Area[],
  size: { width: number; height: number },
  feet: number,
  style: PlayStyle,
  random: () => number,
  last: string | null = null,
): HidePlan | null {
  const share = peekShare(style);
  const places = hidingPlaces(spots, areas, size, feet, share);
  const fresh = places.filter((p) => p.behind !== last);
  const pool = fresh.length ? fresh : places;
  if (pool.length) return pool[Math.floor(random() * pool.length)]!;
  const area = areas[Math.floor(random() * areas.length)];
  return area ? sidePlan(area, size, feet, share, random() < 0.5 ? -1 : 1) : null;
}
