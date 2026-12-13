import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import { emitTo } from '@tauri-apps/api/event';
import {
  GUEST_LABEL,
  IS_GUEST_PET,
  listenOwn,
  PET_LABEL,
  PET_PEER_EVENT,
  PET_SOCIAL_EVENT,
  type PetPrefs,
} from '../../../services/desktopPet';
import type { PetBehavior, PetCue } from '../petBehavior';
import {
  chooseScene,
  PEER_GONE_MS,
  PEER_REPORT_MS,
  sameGround,
  sceneGap,
  sceneSteps,
  type PeerReport,
  type SocialKind,
  type SocialMessage,
} from './petSocial';
import type { Temperament } from './petTemperament';

const OTHER = IS_GUEST_PET ? PET_LABEL : GUEST_LABEL;
/** The first scene comes this soon after the two see each other. */
const HELLO_MS = 4000;

interface UsePetPeerArgs {
  behavior: PetBehavior;
  temperament: Temperament;
  prefsRef: React.RefObject<PetPrefs>;
  awayRef: React.RefObject<boolean>;
  /** Where it stands and how far its ground goes; null while the physics rests. */
  place: () => { x: number; y: number; width: number; height: number; scale: number; support: string | null; span: [number, number] } | null;
  /** Where the other one is, for its own plans. */
  setPeer: (peer: PeerReport | null) => void;
}

/**
 * The two pets know of each other: each window reports where it stands; the pet (not the guest)
 * now and then starts a scene (`petSocial.ts`) and sends the guest its part. Both tell each other
 * when they are at a `sync` step and when something came in between. Returns what to do with the
 * behaviour's cues about it.
 */
export function usePetPeer({ behavior, temperament, prefsRef, awayRef, place, setPeer }: UsePetPeerArgs) {
  const peer = useRef<{ report: PeerReport; at: number } | null>(null);
  const scene = useRef<{ id: number; kind: SocialKind; mine: number; theirs: number } | null>(null);
  const last = useRef<SocialKind | null>(null);
  const nextAt = useRef(Number.POSITIVE_INFINITY);

  const tell = useCallback((message: SocialMessage) => {
    void emitTo(OTHER, PET_SOCIAL_EVENT, message).catch(() => {});
  }, []);
  const show = useCallback((kind: SocialKind | null) => {
    // Visible to tests: what the two are doing.
    if (kind) document.documentElement.dataset.petSocial = kind;
    else delete document.documentElement.dataset.petSocial;
  }, []);
  const goOn = useCallback(() => {
    const now = scene.current;
    if (now && now.mine >= 0 && now.theirs >= now.mine) behavior.synced(performance.now(), now.mine);
  }, [behavior]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = performance.now();
      const at = awayRef.current || !prefsRef.current.company ? null : place();
      if (at) {
        const { span: _span, ...here } = at;
        void emitTo(OTHER, PET_PEER_EVENT, { ...here, free: behavior.sociable, temperament } satisfies PeerReport).catch(() => {});
      }
      if (peer.current && (now - peer.current.at > PEER_GONE_MS || !prefsRef.current.company)) {
        peer.current = null;
        nextAt.current = Number.POSITIVE_INFINITY;
        behavior.partWays(now);
      }
      const other = peer.current?.report ?? null;
      setPeer(other);
      behavior.setPeer(other && at ? (other.x < at.x ? -1 : 1) : null);
      document.documentElement.dataset.petPeer = String(!!other);
      if (IS_GUEST_PET || scene.current || !other || !at) return;
      if (nextAt.current === Number.POSITIVE_INFINITY) nextAt.current = now + HELLO_MS;
      // Local checks name the scene they want to see (`e2e/local-pet-together.mjs`).
      const wanted = document.documentElement.dataset.petNextScene as SocialKind | undefined;
      if ((now < nextAt.current && !wanted) || !other.free || !behavior.sociable) return;
      const { span, ...here } = at;
      const me: PeerReport = { ...here, free: true, temperament };
      if (!sameGround(me, other)) return;
      const kind = wanted ?? chooseScene(me, other, last.current);
      const steps = sceneSteps(kind, me, other, span);
      nextAt.current = now + sceneGap(prefsRef.current.liveliness);
      if (!steps || !behavior.meet(now, steps.mine)) return;
      const id = Date.now();
      delete document.documentElement.dataset.petNextScene;
      scene.current = { id, kind, mine: -1, theirs: -1 };
      last.current = kind;
      show(kind);
      tell({ do: 'start', id, kind, steps: steps.theirs });
    }, PEER_REPORT_MS);
    const stops = [
      listenOwn<PeerReport>(PET_PEER_EVENT, ({ payload }) => {
        peer.current = { report: payload, at: performance.now() };
      }),
      listenOwn<SocialMessage>(PET_SOCIAL_EVENT, ({ payload }) => {
        const now = performance.now();
        if (payload.do === 'start') {
          if (awayRef.current || !behavior.meet(now, payload.steps)) return tell({ do: 'end', id: payload.id });
          scene.current = { id: payload.id, kind: payload.kind, mine: -1, theirs: -1 };
          show(payload.kind);
        } else if (payload.id !== scene.current?.id) {
          // About an earlier scene.
        } else if (payload.do === 'ready') {
          scene.current.theirs = payload.n;
          goOn();
        } else {
          behavior.partWays(now);
        }
      }),
    ];
    return () => {
      window.clearInterval(timer);
      for (const stop of stops) void stop.then((unlisten) => unlisten());
    };
  }, [awayRef, behavior, goOn, place, prefsRef, setPeer, show, tell, temperament]);

  return useCallback(
    (cue: PetCue) => {
      const now = scene.current;
      if (!now) return;
      if (cue.kind === 'sync') {
        now.mine = cue.n;
        tell({ do: 'ready', id: now.id, n: cue.n });
        goOn();
      } else if (cue.kind === 'socialOver') {
        // Finished, its part is done: the other one is (nearly) too. Broken off, it is told.
        scene.current = null;
        show(null);
        if (behavior.brokeOff) tell({ do: 'end', id: now.id });
      }
    },
    [behavior, goOn, show, tell],
  );
}
