import { useCallback, useEffect, useRef, useState } from 'react';
import { emitTo } from '@tauri-apps/api/event';
import { api } from '../../../services/api';
import { BALL_LABEL, IS_GUEST_PET, listenOwn, PET_BALL_EVENT, PET_BALL_ORDER_EVENT } from '../../../services/desktopPet';
import type { PetBehavior, PetCue } from '../petBehavior';
import { BALL_WINDOW, type BallNews, type BallOrder } from './petBall';
import type { PlanStep } from './petPlans';

/** It keeps wanting a thrown ball this long when it cannot run at once (ms). */
const WANT_MS = 20_000;

interface UsePetBallArgs {
  behavior: PetBehavior;
  place: () => { x: number; y: number; width: number; height: number; scale: number; support: string | null } | null;
  /** The steps down to the ground from where it stands ([] there already); null when there is no way. */
  wayDown: () => PlanStep[] | null;
  say: (text: string, ms?: number) => void;
  /** It brought the ball back (`thanks`: what it says now and then). */
  fetched: () => string | null;
}

const order = (what: BallOrder) => void emitTo(BALL_LABEL, PET_BALL_ORDER_EVENT, what).catch(() => {});

/** The pet's side of the ball game: runs after a thrown ball, picks it up, brings it back. */
export function usePetBall({ behavior, place, wayDown, say, fetched }: UsePetBallArgs) {
  const [ballOut, setBallOut] = useState(false);
  const wanted = useRef<{ from: number; to: number; until: number } | null>(null);
  const ballX = useRef(0);
  const back = useRef(0);

  const toggleBall = useCallback(
    (on: boolean) => {
      const at = place();
      // Dropped from above beside its head.
      const start = at ? { x: Math.round(at.x + at.width * 0.4), y: Math.round(at.y - at.height), width: BALL_WINDOW, height: BALL_WINDOW } : undefined;
      void api
        .togglePetBall(on, start)
        .then(setBallOut)
        .catch(() => {});
    },
    [place],
  );

  useEffect(() => {
    if (IS_GUEST_PET) return undefined;
    const news = listenOwn<BallNews>(PET_BALL_EVENT, ({ payload }) => {
      const now = performance.now();
      wanted.current = null;
      behavior.dropFetch(now);
      setBallOut(payload.do !== 'gone');
      if (payload.do === 'thrown') {
        wanted.current = { from: payload.from, to: payload.to, until: now + WANT_MS };
        // It follows the ball with its eyes before it runs (physical px, like the ball window).
        const scale = window.devicePixelRatio || 1;
        const dx = payload.to - (window.screenX + window.innerWidth / 2) * scale;
        behavior.watch(now, { x: Math.max(-0.85, Math.min(0.85, dx / (window.innerHeight * scale * 2))), y: -0.1 });
      }
    });
    return () => void news.then((stop) => stop());
  }, [behavior]);

  /** Every behaviour tick: off after a thrown ball as soon as it can. */
  const ballTick = useCallback(
    (now: number) => {
      const want = wanted.current;
      if (!want) return;
      if (now > want.until) wanted.current = null;
      if (!behavior.playful) return;
      const at = place();
      const down = at && wayDown();
      if (!at || !down) return;
      // Stops a little before it, so the ball lies in front of its feet.
      const gap = (from: number, to: number) => to - Math.sign(to - from) * at.height * 0.08;
      back.current = want.from;
      ballX.current = want.to;
      if (behavior.fetch(now, down, gap(at.x, want.to), want.from)) wanted.current = null;
    },
    [behavior, place, wayDown],
  );

  const onBallCue = useCallback(
    (cue: PetCue) => {
      const at = place();
      if (!at) return;
      if (cue.kind === 'take') {
        // A wall or another screen kept it away from the ball: it stays there.
        if (at.support !== null || Math.abs(at.x - ballX.current) > at.height * 0.4) return behavior.dropFetch(performance.now());
        behavior.holdBall(true);
        order({ do: 'take' });
      } else if (cue.kind === 'give') {
        const side = back.current < at.x ? -1 : 1;
        order({ do: 'give', x: at.x + side * at.height * 0.12, y: at.y, side });
        const words = cue.home ? fetched() : null;
        if (words) say(words, 4000);
      }
    },
    [behavior, fetched, place, say],
  );

  return { ballOut, toggleBall, ballTick, onBallCue };
}
