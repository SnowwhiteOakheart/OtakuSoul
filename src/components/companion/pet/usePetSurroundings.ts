import { useEffect, useRef } from 'react';
import type React from 'react';
import { emitTo } from '@tauri-apps/api/event';
import type { PetFigure } from '../../avatar/avatarStage';
import { api } from '../../../services/api';
import {
  IS_GUEST_PET,
  PET_REMARK_EVENT,
  smoothColor,
  type PetAmbient,
  type PetPrefs,
  type PetRemark,
  type PetScreen,
} from '../../../services/desktopPet';
import type { PetBehavior } from '../petBehavior';
import { AMBIENT_POLL_MS, PROGRAM_DWELL_MS, PROGRAM_GAP_MS } from './petConstants';

interface UsePetSurroundingsArgs {
  behavior: PetBehavior;
  prefs: PetPrefs;
  screen: PetScreen;
  stageRef: React.RefObject<PetFigure | null>;
  awayRef: React.RefObject<boolean>;
  speakingRef: React.RefObject<boolean>;
  prefsRef: React.RefObject<PetPrefs>;
}

/** What is around the pet: the desktop's colours on its lights and the program in front, which it may comment on. */
export function usePetSurroundings({ behavior, prefs, screen, stageRef, awayRef, speakingRef, prefsRef }: UsePetSurroundingsArgs): void {
  // The lights take the desktop's colours (only while shown, a second apart; off: studio colours).
  useEffect(() => {
    if (!prefs.ambientLight) {
      stageRef.current?.setAmbientTint?.(null, null);
      return undefined;
    }
    let colors: PetAmbient | null = null;
    let live = true;
    const read = () => {
      if (awayRef.current) return;
      void api
        .samplePetAmbient()
        .then((next) => {
          if (!live || !next) return;
          colors = colors
            ? { left: smoothColor(colors.left, next.left, 0.5), right: smoothColor(colors.right, next.right, 0.5) }
            : next;
          stageRef.current?.setAmbientTint?.(colors.left, colors.right);
        })
        .catch(() => {});
    };
    read();
    const timer = window.setInterval(read, AMBIENT_POLL_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [prefs.ambientLight, stageRef, awayRef]);
  // The same program in front for a while (never its title or content): the pet may comment on it.
  const lastProgramAt = useRef(Number.NEGATIVE_INFINITY);
  const lastProgram = useRef('');
  useEffect(() => {
    if (IS_GUEST_PET || !prefs.commentPrograms || !prefs.chatBubbles || screen.ignored || screen.locked || screen.focus === 0) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      const now = performance.now();
      if (awayRef.current || speakingRef.current || behavior.focused || now - lastProgramAt.current < PROGRAM_GAP_MS) return;
      void api
        .getPetLastApp()
        .then((app) => {
          if (!app || app === lastProgram.current || !prefsRef.current.commentPrograms) return;
          lastProgram.current = app;
          lastProgramAt.current = performance.now();
          void emitTo('main', PET_REMARK_EVENT, { event: 'program', detail: app } satisfies PetRemark).catch(() => {});
        })
        .catch(() => {});
    }, PROGRAM_DWELL_MS);
    return () => window.clearTimeout(timer);
  }, [behavior, prefs.commentPrograms, prefs.chatBubbles, screen.focus, screen.ignored, screen.locked, awayRef, speakingRef, prefsRef]);
}
