/** Footprints on the floor behind the walking pet; they stay where they were left and fade. */
export interface PetFootprint {
  id: number;
  /** Global x (physical px), where it was left. */
  gx: number;
  born: number;
  /** Place in the window now (logical px) and how much is still seen. */
  left: number;
  opacity: number;
}

/** One print per step (ms) while it walks, each fading over this long (ms). */
export const STEP_MS = 420;
export const FOOTPRINT_MS = 1600;

/**
 * The prints after one behaviour tick: old ones fade and go, a new one is left per step while it
 * walks. `placed` is the window's place (physical px) and scale; null while unknown. Returns `was`
 * itself when nothing changed (no re-render).
 */
export function stepFootprints(
  was: PetFootprint[],
  placed: { x: number; scale: number } | null,
  now: number,
  walking: boolean,
  windowWidth: number,
): PetFootprint[] {
  if (!placed) return was.length ? [] : was;
  const kept = was.filter((p) => now - p.born < FOOTPRINT_MS);
  const last = kept[kept.length - 1];
  if (walking && (!last || now - last.born >= STEP_MS)) {
    const middle = placed.x + (windowWidth * placed.scale) / 2;
    const id = (last?.id ?? 0) + 1;
    kept.push({ id, gx: middle + (id % 2 ? -5 : 5) * placed.scale, born: now, left: 0, opacity: 1 });
  }
  if (!kept.length) return was.length ? kept : was;
  return kept.map((p) => ({
    ...p,
    left: (p.gx - placed.x) / placed.scale,
    opacity: Math.max(0, 1 - (now - p.born) / FOOTPRINT_MS),
  }));
}

/** The prints at the feet line (`feetShare`: share of the window height from the top). */
export function PetFootprints({ prints, feetShare }: { prints: PetFootprint[]; feetShare: number }) {
  return (
    <>
      {prints.map((print) => (
        <span
          key={print.id}
          aria-hidden
          className="pet-footprint"
          style={{ left: print.left - 3.5, top: `calc(${feetShare * 100}% - 6px)`, opacity: print.opacity }}
        />
      ))}
    </>
  );
}
