import { bondLevel, type PetBondState } from './petBond';

/**
 * What a growing bond brings, one new thing per level. Only additions: nothing the pet could do
 * before is held back for a level, nothing is ever lost again (points never drop), and there is no
 * chance and no deadline in it. The list is open to the user from the start.
 *
 * - `bow`: a bow, a hand on the chest.
 * - `blossom`: a blossom in its hair (`assets/pet/blossom.glb`), put on and off in the menu.
 * - `tea`: a scene for two: it sits down with a cup and puts one down for the user.
 * - `heart`: a big heart, both arms over the head.
 * - `ourDance`: a little waltz with a turn each way, in poses of its own (no motion file).
 */
export type UnlockId = 'bow' | 'blossom' | 'tea' | 'heart' | 'ourDance';

/** What the shown figure allows: poses of its own (VRM), a head bone to put something on. */
export interface FigureCan {
  vrm: boolean;
  head: boolean;
}

export interface PetUnlock {
  id: UnlockId;
  level: number;
  /** `vrm`: moves the body in poses only a VRM figure has; `head`: worn on the head bone. */
  needs: keyof FigureCan | null;
  glyph: string;
}

export const PET_UNLOCKS: readonly PetUnlock[] = [
  { id: 'bow', level: 1, needs: 'vrm', glyph: '🙇' },
  { id: 'blossom', level: 2, needs: 'head', glyph: '🌸' },
  { id: 'tea', level: 3, needs: null, glyph: '☕' },
  { id: 'heart', level: 4, needs: 'vrm', glyph: '🫶' },
  { id: 'ourDance', level: 5, needs: 'vrm', glyph: '💃' },
];

export const suits = (unlock: PetUnlock, can: FigureCan) => unlock.needs === null || can[unlock.needs];

/** What this figure can do of what the bond brought so far. */
export const unlocksFor = (points: number, can: FigureCan): PetUnlock[] =>
  PET_UNLOCKS.filter((unlock) => unlock.level <= bondLevel(points) && suits(unlock, can));

/** Levels the user has not been told about yet: what they brought this figure (null: none). */
export function untold(bond: Pick<PetBondState, 'points' | 'announced'>, can: FigureCan): PetUnlock[] | null {
  if (bondLevel(bond.points) <= bond.announced) return null;
  return unlocksFor(bond.points, can).filter((unlock) => unlock.level > bond.announced);
}
