import { WALK_PACE } from '../companion/petPhysics';

/** The step rhythm follows the window's speed at this rate (1/s)… */
const GAIT_FOLLOW = 8;
/** …and goes at most this much faster than a stroll. */
const GAIT_MAX = 1.3;
/** No move for this long (s): it stands (the physics steps every ~33 ms). */
const STILL_S = 0.1;

/**
 * Desktop pet: how fast the figure really walks (share of `WALK_PACE`), measured from its
 * window's moves (`AvatarStage.takeWindowMove`, viewer heights). Getting going, stopping and a
 * wall all show, so procedural steps and a walk motion keep time and the feet never slide. The
 * window moves in ~33 ms steps; the smoothing evens them out.
 */
export class GaitMeter {
  gait = 0;
  /** Seconds since the window last moved, and the speed of that move (share of `WALK_PACE`). */
  private quiet = 0;
  private pace = 0;

  update(dx: number, delta: number): number {
    if (delta <= 0) return this.gait;
    this.quiet += delta;
    if (dx !== 0) {
      // The move covers all frames since the last one.
      this.pace = Math.abs(dx) / this.quiet / WALK_PACE;
      this.quiet = 0;
    } else if (this.quiet > STILL_S) {
      this.pace = 0;
    }
    this.gait += (Math.min(GAIT_MAX, this.pace) - this.gait) * Math.min(1, delta * GAIT_FOLLOW);
    return this.gait;
  }
}
