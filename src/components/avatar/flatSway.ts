/**
 * How a flat pet figure (Live2D, a picture) moves with its window: it has no walk and no hanging
 * body, so it rocks from step to step while it is carried along the floor and leans behind when it
 * is dragged or falls. Lengths are heights of the viewer, angles radians.
 */
const STEP_LENGTH = 0.16;
const ROCK = 0.045;
const LEAN = 0.5;
const MAX_LEAN = 0.22;
const STIFFNESS = 90;
const DAMPING = 9;

export interface FlatPose {
  /** Clockwise on the screen, around the feet. */
  tilt: number;
  /** Upwards. */
  lift: number;
}

export class FlatSway {
  private dx = 0;
  private dy = 0;
  private way = 0;
  private walk = 0;
  private lean = 0;
  private speed = 0;

  /** The window moved by this much since the last call (y down). */
  move(dx: number, dy: number) {
    this.dx += dx;
    this.dy += dy;
  }

  /** The pose after `dt` seconds. */
  step(dt: number): FlatPose {
    const seconds = Math.min(0.1, Math.max(0.001, dt));
    const velocity = this.dx / seconds;
    // Steps only on the floor: lifted, thrown or falling it leans instead.
    const onFloor = Math.abs(this.dy) < Math.abs(this.dx) * 0.2 && Math.abs(velocity) < 1.5;
    if (onFloor && this.dx !== 0) this.way += Math.abs(this.dx);
    this.walk += ((onFloor && Math.abs(velocity) > 0.02 ? 1 : 0) - this.walk) * Math.min(1, seconds * 8);
    const target = onFloor ? 0 : Math.max(-MAX_LEAN, Math.min(MAX_LEAN, -velocity * LEAN * 0.2));
    // In small steps, so a slow frame rate does not make the spring jump.
    for (let left = seconds; left > 0; left -= 0.02) {
      const part = Math.min(0.02, left);
      this.speed += (STIFFNESS * (target - this.lean) - DAMPING * this.speed) * part;
      this.lean += this.speed * part;
    }
    this.dx = 0;
    this.dy = 0;
    const phase = (this.way / STEP_LENGTH) * Math.PI;
    return {
      tilt: Math.max(-MAX_LEAN, Math.min(MAX_LEAN, this.lean)) + this.walk * ROCK * Math.sin(phase),
      lift: this.walk * 0.012 * Math.abs(Math.sin(phase)),
    };
  }
}
