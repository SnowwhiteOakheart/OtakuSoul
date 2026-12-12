import type { PetAction } from './petBehaviorModel';
import type { PetPlanKind } from './petPlans';

/**
 * What sets one figure's idle life apart from another's: a temperament fixed per character (like
 * its favourite food, `petBond.ts`) that shifts what it likes to do, how long it rests and how
 * often it sets out for something. How busy it is at all is the user's choice (`Liveliness`).
 */
export type Temperament = 'curious' | 'lazy' | 'playful' | 'cuddly' | 'shy';
export const TEMPERAMENTS: Temperament[] = ['curious', 'lazy', 'playful', 'cuddly', 'shy'];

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

export function knockGap(temperament: Temperament, liveliness: Liveliness, random: () => number = Math.random): number {
  const [min, max] = KNOCK_GAP_MS[liveliness];
  return (min + random() * (max - min)) * TRAITS[temperament].patience;
}
