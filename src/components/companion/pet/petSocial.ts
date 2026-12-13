import { blend, shareOf, type Liveliness, type Nature, type Temperament } from './petTemperament';

/**
 * The pet and the guest pet together: they meet, wave, clap hands, chat, sit side by side or play
 * tag. The pet directs: it picks a scene and sends the guest its steps; both work theirs off as a
 * plan (`petPlans.ts`) and wait for each other at `sync` steps. Pure; `usePetPeer.ts` carries the
 * messages between the two windows.
 */
export type SocialKind = 'greet' | 'five' | 'talk' | 'sit' | 'tag' | 'shy';

export type SocialAct = 'look' | 'wave' | 'five' | 'talk' | 'listen' | 'laugh' | 'blush' | 'startled' | 'fond' | 'sit';

export type SocialStep =
  /** To these feet (physical x), `pace` times the usual walk. */
  | { do: 'walk'; x: number; pace?: number }
  /** Waits until the other one is here too. */
  | { do: 'sync'; n: number; side: -1 | 1 }
  /** Does this for `ms`, turned to the other one (`side`: -1 it stands left, 1 right). */
  | { do: 'social'; act: SocialAct; ms: number; side: -1 | 1 };

/** What each of the two windows tells the other a few times a second (physical px). */
export interface PeerReport {
  /** The feet. */
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  /** The window it stands on; null = the ground. */
  support: string | null;
  /** It would join in right now. */
  free: boolean;
  nature: Nature;
}

export type SocialMessage =
  | { do: 'start'; id: number; kind: SocialKind; steps: SocialStep[] }
  | { do: 'ready'; id: number; n: number }
  | { do: 'end'; id: number };

/** Reports go out this often; without one for `PEER_GONE_MS` the other one is gone. */
export const PEER_REPORT_MS = 400;
export const PEER_GONE_MS = 2500;
/** Waiting for the other one at a `sync` step gives up after this long. */
export const SYNC_WAIT_MS = 30_000;
/** Between two scenes (ms, random within). */
const SCENE_GAP_MS: Record<Liveliness, [number, number]> = {
  calm: [5 * 60_000, 10 * 60_000],
  normal: [100_000, 4 * 60_000],
  lively: [40_000, 100_000],
};

export const sceneGap = (liveliness: Liveliness, random: () => number = Math.random) => {
  const [min, max] = SCENE_GAP_MS[liveliness];
  return min + random() * (max - min);
};

/** Feet this close in height (logical px) stand on the same ground. */
const LEVEL = 6;
/** Further apart than this (logical px) they do not set out to meet. */
const FAR = 2000;

/** Both stand on the same ground, near enough to walk to each other. */
export const sameGround = (a: PeerReport, b: PeerReport) =>
  a.support === b.support && Math.abs(a.y - b.y) <= LEVEL * a.scale && Math.abs(a.x - b.x) <= FAR * a.scale;

type Weights = Record<Exclude<SocialKind, 'greet'>, number>;
const LIKES: Record<Temperament, Weights> = {
  curious: { five: 1, talk: 2, sit: 0.8, tag: 1.2, shy: 0.4 },
  lazy: { five: 0.7, talk: 1, sit: 3, tag: 0.2, shy: 0.4 },
  playful: { five: 2, talk: 0.8, sit: 0.5, tag: 3, shy: 0.4 },
  cuddly: { five: 1.2, talk: 1.2, sit: 2, tag: 0.6, shy: 0.8 },
  shy: { five: 0.4, talk: 0.7, sit: 1.2, tag: 0.4, shy: 4 },
};

/** Hands only meet between figures of about the same size. */
const alike = (a: PeerReport, b: PeerReport) => Math.max(a.height, b.height) / Math.min(a.height, b.height) < 1.25;

/** What the two feel like doing, by both natures; not the same as `last` again. */
export function chooseScene(me: PeerReport, other: PeerReport, last: SocialKind | null, random: () => number = Math.random): SocialKind {
  if (last === null) return 'greet';
  const weights = (Object.keys(LIKES.curious) as (keyof Weights)[])
    .filter((kind) => kind !== last && (kind !== 'five' || alike(me, other)))
    .map((kind): [SocialKind, number] => [kind, blend(me.nature, (t) => LIKES[t][kind]) * blend(other.nature, (t) => LIKES[t][kind])]);
  let at = random() * weights.reduce((sum, [, w]) => sum + w, 0);
  return weights.find(([, w]) => (at -= w) < 0)?.[0] ?? 'talk';
}

/** Distance between their feet (share of their mean height). */
const APART: Record<SocialKind, number> = { greet: 0.46, five: 0.34, talk: 0.4, sit: 0.5, tag: 0.5, shy: 0.45 };
const RUN = 2;

/**
 * Both step lists of a scene. `span`: where the feet can walk on their ground (physical x).
 * Null when there is no room for the two side by side.
 */
export function sceneSteps(
  kind: SocialKind,
  me: PeerReport,
  other: PeerReport,
  span: readonly [number, number],
  random: () => number = Math.random,
): { mine: SocialStep[]; theirs: SocialStep[] } | null {
  const size = (me.height + other.height) / 2;
  const apart = APART[kind] * size;
  const [min, max] = span;
  if (max - min < apart) return null;
  const side: -1 | 1 = me.x <= other.x ? 1 : -1;
  const clamp = (x: number, low = min, high = max) => Math.min(high, Math.max(low, x));
  const mine: SocialStep[] = [];
  const theirs: SocialStep[] = [];
  // Where the two stand now, and the side of the other one as seen from me.
  let [meAt, otherAt, facing] = [me.x, other.x, side];
  let syncs = 0;
  const sync = () => {
    mine.push({ do: 'sync', n: syncs, side: facing });
    theirs.push({ do: 'sync', n: syncs, side: facing === 1 ? -1 : 1 });
    syncs += 1;
  };
  const both = (act: SocialAct, theirAct: SocialAct, ms: number) => {
    mine.push({ do: 'social', act, ms, side: facing });
    theirs.push({ do: 'social', act: theirAct, ms, side: facing === 1 ? -1 : 1 });
  };
  const walk = (steps: SocialStep[], from: number, x: number, pace?: number) => {
    if (Math.abs(x - from) > size * 0.06) steps.push({ do: 'walk', x, pace });
  };
  /** Both walk until they stand `apart` from each other, around the middle between them. */
  const meet = () => {
    const middle = clamp((meAt + otherAt) / 2, min + apart / 2, max - apart / 2);
    const [a, b] = [middle - (facing * apart) / 2, middle + (facing * apart) / 2];
    walk(mine, meAt, a);
    walk(theirs, otherAt, b);
    [meAt, otherAt] = [a, b];
    sync();
  };
  /** One runs off to the side with more room, the other one after it; caught at the end. */
  const chase = (iRun: boolean) => {
    const from = iRun ? meAt : otherAt;
    const way = max - from > from - min ? 1 : -1;
    const room = way === 1 ? max - from : from - min;
    const to = from + way * Math.min(room, size * (1.2 + random()));
    const behind = clamp(to - way * apart);
    const [runner, catcher] = iRun ? [mine, theirs] : [theirs, mine];
    both(iRun ? 'laugh' : 'startled', iRun ? 'startled' : 'laugh', 600);
    walk(runner, from, to, RUN);
    walk(catcher, iRun ? otherAt : meAt, behind, RUN * 1.1);
    if (iRun) [meAt, otherAt] = [to, behind];
    else [meAt, otherAt] = [behind, to];
    facing = meAt <= otherAt ? 1 : -1;
    sync();
    both(iRun ? 'startled' : 'laugh', iRun ? 'laugh' : 'startled', 1100);
  };

  meet();
  switch (kind) {
    case 'greet':
      both('wave', 'look', 900);
      both('laugh', 'wave', 1800);
      break;
    case 'five':
      both('five', 'five', 1400);
      both('laugh', 'laugh', 1300);
      break;
    case 'talk': {
      const rounds = 2 + Math.floor(random() * 2);
      for (let i = 0; i < rounds; i++) {
        both('talk', 'listen', 1800 + random() * 1400);
        sync();
        both('listen', 'talk', 1800 + random() * 1400);
        sync();
      }
      both('laugh', 'laugh', 1400);
      break;
    }
    case 'sit':
      both('sit', 'sit', 14_000 + random() * 12_000);
      sync();
      both('fond', 'laugh', 1500);
      break;
    case 'tag': {
      const first = random() < 0.5;
      chase(first);
      sync();
      chase(!first);
      both('laugh', 'laugh', 1400);
      break;
    }
    case 'shy': {
      // The shyer one steps back, blushing; the other one comes after it slowly.
      const iAm = shareOf(me.nature, 'shy') !== shareOf(other.nature, 'shy') ? shareOf(me.nature, 'shy') > shareOf(other.nature, 'shy') : random() < 0.5;
      both(iAm ? 'blush' : 'wave', iAm ? 'wave' : 'blush', 1600);
      const away = (iAm ? -facing : facing) * size * 0.5;
      const from = iAm ? meAt : otherAt;
      const to = clamp(from + away);
      const after = clamp(to - Math.sign(away) * apart * 0.9);
      walk(iAm ? mine : theirs, from, to);
      (iAm ? theirs : mine).push({ do: 'social', act: 'look', ms: 1500, side: iAm ? (facing === 1 ? -1 : 1) : facing });
      walk(iAm ? theirs : mine, iAm ? otherAt : meAt, after);
      sync();
      both(iAm ? 'blush' : 'fond', iAm ? 'fond' : 'blush', 1800);
      both('laugh', 'laugh', 1200);
      break;
    }
  }
  return { mine, theirs };
}
