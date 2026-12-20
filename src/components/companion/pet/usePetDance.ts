import { useEffect, useRef } from 'react';
import type React from 'react';
import { emitTo } from '@tauri-apps/api/event';
import { GUEST_LABEL, IS_GUEST_PET, listenOwn, PET_DANCE_EVENT, type PetPrefs } from '../../../services/desktopPet';
import { DanceFollower, type DanceCall, type Dancer } from '../../../utils/dances';
import type { PetBehavior } from '../petBehavior';

/** The pet tells its guest this often what it dances (ms). */
const CALL_MS = 250;

interface UsePetDanceArgs {
  behavior: PetBehavior;
  prefsRef: React.RefObject<PetPrefs>;
  awayRef: React.RefObject<boolean>;
  /** The figure's motions; null until they are loaded. */
  dancerRef: React.RefObject<Dancer | null>;
}

/**
 * Pet and guest dance the same dance in step. The pet leads: it tells the guest which clip it
 * plays and when its round began (clock time, the same for both windows); the guest joins in and
 * keeps to that beat. A guest without that dance dances one of its own.
 */
export function usePetDance({ behavior, prefsRef, awayRef, dancerRef }: UsePetDanceArgs) {
  const follower = useRef(new DanceFollower());

  useEffect(() => {
    const show = () => {
      // Visible to tests: the clip and when its round began.
      const beat = dancerRef.current?.beat() ?? null;
      document.documentElement.dataset.petBeat = beat ? `${beat.clip}@${Math.round(beat.at)}` : '';
    };
    if (!IS_GUEST_PET) {
      const timer = window.setInterval(() => {
        show();
        if (!prefsRef.current.company) return;
        const dancing = behavior.wantsDance && !awayRef.current;
        const call: DanceCall = { dancing, asked: dancing && behavior.danceAsked, beat: (dancing && dancerRef.current?.beat()) || null, still: behavior.sitsOut };
        void emitTo(GUEST_LABEL, PET_DANCE_EVENT, call).catch(() => {});
      }, CALL_MS);
      return () => window.clearInterval(timer);
    }
    const timer = window.setInterval(() => {
      show();
      follower.current.lost(performance.now(), dancerRef.current);
    }, CALL_MS);
    const stop = listenOwn<DanceCall>(PET_DANCE_EVENT, ({ payload }) => {
      if (!awayRef.current) follower.current.hear(performance.now(), payload, behavior, dancerRef.current);
    });
    return () => {
      window.clearInterval(timer);
      void stop.then((unlisten) => unlisten());
    };
  }, [awayRef, behavior, dancerRef, prefsRef]);
}
