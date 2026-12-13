import type { Gaze, PetAction } from './petBehaviorModel';
import { pull, type Because, type Urges } from './petMind';
import type { SocialStep } from './petSocial';
import type { Traits } from './petTemperament';

/**
 * Plans of the desktop pet: several steps that belong together ("look at that window, walk
 * there, climb up, sit on its corner"), instead of one random action after another. Pure: the
 * caller scouts the desktop (`petRoutes.ts`) and the behaviour works the steps off, waiting
 * while it talks or is petted and giving up when it is carried off.
 *
 * - `explore`: onto another window that is in reach.
 * - `descend`: down from the window it stands on.
 * - `stroll`: to two places along the ground (or window), looking around there.
 * - `nest`: to the side of the screen, sitting down there.
 */
export type PetPlanKind = 'explore' | 'descend' | 'stroll' | 'nest';
export const PLAN_KINDS: PetPlanKind[] = ['explore', 'descend', 'stroll', 'nest'];

/** What the caller found for a plan: where to walk (physical x of the feet) and what to jump to. */
export interface PetScout {
  points: number[];
  /** The window to get onto; null = down from the one it stands on. */
  target: string | null;
  /** Where to look before setting out. */
  gaze: Gaze;
  /** Why this place and no other. */
  because?: Because;
}

export type PlanStep =
  | { do: 'glance'; gaze: Gaze }
  /** Something with the other pet: meeting, waiting for it, doing something together. */
  | SocialStep
  | { do: 'leap'; target: string | null }
  | { do: 'act'; action: PetAction }
  /** Picks up the ball in front of its feet. */
  | { do: 'take' }
  /** Sits down where it is (a window's corner or the ground), or looks around when it cannot sit. */
  | { do: 'rest' };

export interface PetPlan {
  kind: PetPlanKind | 'social' | 'fetch';
  steps: PlanStep[];
  /** The next step starts no sooner (a breath between two steps). */
  readyAt: number;
  /** Given up then, however far it got (interrupted over and over). */
  until: number;
}

export const PLAN_MS = 4 * 60_000;
/** Between two steps of a plan (ms, random within). */
export const STEP_GAP_MS: [number, number] = [300, 1100];
/** A kind of plan that was not possible is not tried again for this long. */
export const PLAN_RETRY_MS = 25_000;
/** The look at the goal before setting out. */
export const PLAN_GLANCE_MS = 1300;
/** Walking to a plan's place gives up after this long. */
export const PLAN_WALK_MS = 25_000;
/** … and running after the ball or back with it. */
export const PLAN_FETCH_MS = 100_000;
/** Crouching and taking off take less than this; after it the jump did not happen. */
export const PLAN_LEAP_MS = 1500;

/** The steps of a plan for what the caller found. */
export function planSteps(kind: PetPlanKind, scout: PetScout, random: () => number): PlanStep[] {
  const act = (action: PetAction): PlanStep => ({ do: 'act', action });
  const glance: PlanStep = { do: 'glance', gaze: scout.gaze };
  const walks = scout.points.map((x): PlanStep => ({ do: 'walk', x }));
  switch (kind) {
    case 'explore':
      return [
        glance,
        ...(random() < 0.4 ? [act('think')] : []),
        ...walks,
        { do: 'leap', target: scout.target },
        act('lookAround'),
        { do: 'rest' },
        ...(random() < 0.5 ? [act('wave')] : []),
      ];
    case 'descend':
      return [...walks, glance, { do: 'leap', target: null }, act('lookAround')];
    case 'stroll':
      return [glance, ...walks.flatMap((walk) => [walk, act(random() < 0.6 ? 'lookAround' : 'think')])];
    case 'nest':
      return [glance, ...walks, act('yawn'), { do: 'rest' }];
  }
}

/** What speaks for each plan now (0 = not possible here). */
export function planWeights(
  now: { onWindow: boolean; windowMs: number; floorSit: boolean; fatigue: number; night: boolean },
  traits: Traits,
  urges: Urges | null = null,
): [PetPlanKind, number][] {
  const busy = now.night ? 0.5 : 1;
  const weights: Record<PetPlanKind, number> = {
    explore: 3 * busy,
    // The longer it has been up there, the more it wants down.
    descend: now.onWindow ? 1 + Math.min(4, now.windowMs / 60_000) : 0,
    stroll: 2 * busy,
    nest: !now.onWindow && now.floorSit ? (1 + now.fatigue * 2) * (now.night ? 2 : 1) : 0,
  };
  return PLAN_KINDS.map((kind) => [kind, weights[kind] * (traits.plans[kind] ?? 1) * pull(urges, kind)]);
}
