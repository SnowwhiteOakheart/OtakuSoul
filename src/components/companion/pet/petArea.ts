/** A part of the monitor, as shares (0…1) of its size. */
export interface PetArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Point {
  x: number;
  y: number;
}

const share = (v: number) => Math.min(1, Math.max(0, v));

/** The frame between two points, whichever way it was dragged, kept on the monitor. */
export function areaBetween(a: Point, b: Point): PetArea {
  const [left, right] = [share(Math.min(a.x, b.x)), share(Math.max(a.x, b.x))];
  const [top, bottom] = [share(Math.min(a.y, b.y)), share(Math.max(a.y, b.y))];
  return { x: left, y: top, width: right - left, height: bottom - top };
}
