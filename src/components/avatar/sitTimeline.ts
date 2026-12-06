/**
 * Sitting down and getting up as one timeline, shared by the figure (`VrmViewer`) and the pet
 * window sinking below an edge (`usePetWindowPhysics`), so both move together: an S-curve
 * (slow start, slow landing) instead of an exponential snap, and a forward lean while the
 * weight passes over the feet.
 */

/** Sitting down takes this long (s). */
export const SIT_DOWN_S = 1.2;
/** Getting up takes this long (s): a push, quicker than lowering oneself. */
export const STAND_UP_S = 0.9;
/** The largest forward lean of the upper body on the way (rad): floor, edge. */
export const SIT_LEAN_FLOOR = 0.42;
export const SIT_LEAN_EDGE = 0.22;
/** Down to the ground: the hips are down at this share of the way (feet planted, crouching)… */
export const SQUAT_HIPS_END = 0.8;
/** …and the legs start moving from the crouch into the seat here. */
export const SQUAT_LEGS_START = 0.45;
/** How far the feet stand in front of the hip joints when crouched low (thigh lengths). */
export const SQUAT_REACH = 0.3;

/** Smootherstep: 0 → 1 with zero speed and zero acceleration at both ends. */
export const sitCurve = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** How far the upper body leans forward on the way (0 … 1 of the peak): most when half seated. */
export const sitLean = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u));

/**
 * Where on the way between standing (0) and sitting (1) the figure is. `progress` runs linearly
 * in time; `value` is the eased share the pose uses. Turning around midway keeps both continuous.
 */
export class SeatEase {
  progress = 0;
  /** Last moved towards standing. */
  rising = false;

  get value() {
    return sitCurve(this.progress);
  }

  /** Advances by `dt` seconds towards sitting (`sit`) or standing. */
  update(sit: boolean, dt: number) {
    if (dt <= 0) return this.value;
    this.rising = !sit;
    this.progress = sit
      ? Math.min(1, this.progress + dt / SIT_DOWN_S)
      : Math.max(0, this.progress - dt / STAND_UP_S);
    return this.value;
  }

  /** Takes over a share set from elsewhere (getting up after a fall), so the curve goes on from there. */
  set(value: number) {
    const target = Math.min(1, Math.max(0, value));
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (sitCurve(mid) < target) lo = mid;
      else hi = mid;
    }
    this.progress = (lo + hi) / 2;
  }

  /** On the way (neither standing nor fully seated). */
  get moving() {
    return this.progress > 0 && this.progress < 1;
  }
}
