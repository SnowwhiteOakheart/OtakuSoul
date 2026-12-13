import type { PetAction } from './petBehaviorModel';
import type { PetPlanKind } from './petPlans';

/**
 * What sets one figure's idle life apart from another's: a temperament, or a mix of them, from its
 * character card (`petCard.ts`) that shifts what it likes to do, how long it rests and how
 * often it sets out for something. How busy it is at all is the user's choice (`Liveliness`).
 */
export type Temperament = 'curious' | 'lazy' | 'playful' | 'cuddly' | 'shy';
export const TEMPERAMENTS: Temperament[] = ['curious', 'lazy', 'playful', 'cuddly', 'shy'];

/** Shares of the temperaments (adding up to 1): two shy figures need not be alike. */
export type NatureMix = Partial<Record<Temperament, number>>;
export type Nature = Temperament | NatureMix;

/** How much of this temperament it has (0…1). */
export const shareOf = (nature: Nature, temperament: Temperament): number =>
  typeof nature === 'string' ? Number(nature === temperament) : (nature[temperament] ?? 0);

/** A value that differs by temperament, for this mix. */
export const blend = (nature: Nature, of: (temperament: Temperament) => number): number =>
  typeof nature === 'string' ? of(nature) : TEMPERAMENTS.reduce((sum, t) => sum + (nature[t] ? nature[t] * of(t) : 0), 0);

/** What it mostly is, and what else it clearly has (null: nothing much). */
export function leaning(nature: Nature): [Temperament, Temperament | null] {
  const [main, also] = [...TEMPERAMENTS].sort((a, b) => shareOf(nature, b) - shareOf(nature, a));
  return [main!, shareOf(nature, also!) >= 0.2 ? also! : null];
}

export type Liveliness = 'calm' | 'normal' | 'lively';
export const LIVELINESS: Liveliness[] = ['calm', 'normal', 'lively'];

/** Factors on the idle behaviour; whatever is missing counts as 1. */
export interface Traits {
  /** Single actions it likes more or less. */
  actions: Partial<Record<PetAction, number>>;
  /** Plans it likes more or less. */
  plans: Partial<Record<PetPlanKind, number>>;
  /** How readily it makes plans at all. */
  eager: number;
  /** Pauses between two things it does. */
  pause: number;
  /** How long it stays seated. */
  rest: number;
  /** How long it stays awake without the pointer moving. */
  awake: number;
  /** Bond level from which it comes over by itself. */
  visitFrom: number;
  /** How long it goes unnoticed before it knocks on the screen. */
  patience: number;
}

export const NEUTRAL_TRAITS: Traits = { actions: {}, plans: {}, eager: 1, pause: 1, rest: 1, awake: 1, visitFrom: 3, patience: 1 };

export const TRAITS: Record<Temperament, Traits> = {
  curious: {
    actions: { lookAround: 1.6, jump: 1.5, walk: 1.3, think: 1.3 },
    plans: { explore: 2, stroll: 1.4, nest: 0.4, descend: 1.3 },
    eager: 1.3,
    pause: 0.85,
    rest: 0.8,
    awake: 1.2,
    visitFrom: 3,
    patience: 1,
  },
  lazy: {
    actions: { yawn: 1.8, sit: 1.8, sitFloor: 2, walk: 0.6, hop: 0.4, jump: 0.4 },
    plans: { explore: 0.5, stroll: 0.5, nest: 3, descend: 0.6 },
    eager: 0.7,
    pause: 1.4,
    rest: 2,
    awake: 0.7,
    visitFrom: 4,
    patience: 1.3,
  },
  playful: {
    actions: { hop: 2, jump: 1.8, kick: 2, wave: 1.3, think: 0.6 },
    plans: { explore: 1.6, stroll: 1.3, nest: 0.4, descend: 1.5 },
    eager: 1.2,
    pause: 0.75,
    rest: 0.6,
    awake: 1.2,
    visitFrom: 2,
    patience: 0.8,
  },
  cuddly: {
    actions: { wave: 1.8, visit: 3, nod: 1.3, kick: 0.5 },
    plans: { explore: 0.8, nest: 1.2 },
    eager: 0.9,
    pause: 1,
    rest: 1.2,
    awake: 1,
    visitFrom: 1,
    patience: 0.6,
  },
  shy: {
    actions: { wave: 0.5, think: 1.6, lookAround: 1.4, visit: 0.4, kick: 0.3, sitFloor: 1.4 },
    plans: { explore: 0.7, nest: 2.5 },
    eager: 0.9,
    pause: 1.1,
    rest: 1.4,
    awake: 1,
    visitFrom: 4,
    patience: 1.7,
  },
};

/** The factors of a mixed nature. */
export function traitsOf(nature: Nature): Traits {
  if (typeof nature === 'string') return TRAITS[nature];
  // Factors multiply: "twice" and "half" of equal shares make "as usual".
  const factor = (of: (traits: Traits) => number) => Math.exp(blend(nature, (t) => Math.log(of(TRAITS[t]))));
  const each = <K extends string>(part: (traits: Traits) => Partial<Record<K, number>>) => {
    const keys = [...new Set(TEMPERAMENTS.flatMap((t) => Object.keys(part(TRAITS[t])) as K[]))];
    return Object.fromEntries(keys.map((key) => [key, factor((traits) => part(traits)[key] ?? 1)])) as Partial<Record<K, number>>;
  };
  return {
    actions: each((traits) => traits.actions),
    plans: each((traits) => traits.plans),
    eager: factor((traits) => traits.eager),
    pause: factor((traits) => traits.pause),
    rest: factor((traits) => traits.rest),
    awake: factor((traits) => traits.awake),
    visitFrom: Math.round(blend(nature, (t) => TRAITS[t].visitFrom)),
    patience: factor((traits) => traits.patience),
  };
}

/** Share of the moments to do something in which it makes a plan, and how long it pauses between. */
export const LIVELINESS_PACE: Record<Liveliness, { plan: number; pause: number }> = {
  calm: { plan: 0.2, pause: 1.8 },
  normal: { plan: 0.4, pause: 1 },
  lively: { plan: 0.65, pause: 0.55 },
};

/** Without any attention for this long (ms, random within) it knocks on the screen. */
const KNOCK_GAP_MS: Record<Liveliness, [number, number]> = {
  calm: [60 * 60_000, 100 * 60_000],
  normal: [25 * 60_000, 45 * 60_000],
  lively: [12 * 60_000, 22 * 60_000],
};

export function knockGap(nature: Nature, liveliness: Liveliness, random: () => number = Math.random): number {
  const [min, max] = KNOCK_GAP_MS[liveliness];
  return (min + random() * (max - min)) * traitsOf(nature).patience;
}
