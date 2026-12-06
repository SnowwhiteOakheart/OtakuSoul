import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { TranslationKey } from '../../../i18n';
import { IS_GUEST_PET } from '../../../services/desktopPet';
import type { PetBehavior } from '../petBehavior';
import { advance, loadTimer, saveTimer, startPomodoro, startTimer, type PetTimerState } from '../petTimer';
import { PROACTIVE_BUBBLE_MS } from './petConstants';
import type { PetLife } from './usePetLife';

interface UsePetAlarmArgs {
  behavior: PetBehavior;
  say: (text: string, ms?: number) => void;
  /** Fullscreen or lock screen in front: a finished phase waits until the pet is back. */
  awayRef: React.RefObject<boolean>;
  lifeRef: React.RefObject<PetLife>;
  tRef: React.RefObject<(key: TranslationKey) => string>;
}

export interface PetAlarm {
  alarm: PetTimerState | null;
  startAlarm: (kind: 'timer' | 'pomodoro', minutes?: number) => void;
  stopAlarm: () => void;
}

/** The alarm (timer or pomodoro), kept across restarts of the pet. */
export function usePetAlarm({ behavior, say, awayRef, lifeRef, tRef }: UsePetAlarmArgs): PetAlarm {
  const [alarm, setAlarm] = useState<PetTimerState | null>(loadTimer);
  const timerRef = useRef(alarm);
  const startAlarm = useCallback((kind: 'timer' | 'pomodoro', minutes = 0) => {
    const next = kind === 'pomodoro' ? startPomodoro(Date.now()) : startTimer(minutes, Date.now());
    timerRef.current = next;
    saveTimer(next);
    setAlarm(next);
  }, []);
  const stopAlarm = useCallback(() => {
    timerRef.current = null;
    saveTimer(null);
    setAlarm(null);
  }, []);
  // When a phase ends the figure wakes up, waves and says so; during fullscreen it waits.
  useEffect(() => {
    if (IS_GUEST_PET) return undefined;
    const check = window.setInterval(() => {
      if (!timerRef.current || awayRef.current) return;
      const { state, finished } = advance(timerRef.current, Date.now());
      if (!finished) return;
      timerRef.current = state;
      saveTimer(state);
      setAlarm(state);
      // A work phase done: it closes its book and celebrates with the user.
      if (finished === 'work') {
        behavior.setFocus(false, performance.now());
        behavior.celebrate(performance.now());
        lifeRef.current.care('pomodoro');
      } else {
        behavior.announce(performance.now());
      }
      const key = finished === 'work' ? 'pet.pomodoroBreak' : finished === 'break' ? 'pet.pomodoroWork' : 'pet.timerDone';
      say(tRef.current(key), PROACTIVE_BUBBLE_MS);
    }, 2000);
    return () => window.clearInterval(check);
  }, [behavior, say, awayRef, lifeRef, tRef]);
  return { alarm, startAlarm, stopAlarm };
}
