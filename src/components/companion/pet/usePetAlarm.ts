import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { TranslationKey } from '../../../i18n';
import { IS_GUEST_PET } from '../../../services/desktopPet';
import { addAlarm, alarmWords, loadAlarms, saveAlarms, takeStoredDue, watchAlarms, type AlarmWish, type PetAlarm } from '../petAlarms';
import type { PetBehavior } from '../petBehavior';
import { advance, loadTimer, saveTimer, startPomodoro, type PetTimerState } from '../petTimer';
import { PROACTIVE_BUBBLE_MS } from './petConstants';
import { CHIME_MS, CHIME_NOTES_S, type PetSound } from './petSounds';
import { alarmLine, timerLine, type FixedLine } from './touchLines';
import type { PetLife } from './usePetLife';

interface UsePetAlarmArgs {
  behavior: PetBehavior;
  say: (text: string, ms?: number) => void;
  /** Says the line out loud too (the character's voice, where it has one). */
  speak: (spoken: string) => void;
  playSound: (sound: PetSound, delay?: number) => void;
  /** Fullscreen or lock screen in front: it waits until the pet is back. */
  awayRef: React.RefObject<boolean>;
  /** Its bubble could not be seen now (menu open, hiding): it waits for that too. */
  heldRef: React.RefObject<boolean>;
  lifeRef: React.RefObject<PetLife>;
  tRef: React.RefObject<(key: TranslationKey, vars?: Record<string, string | number>) => string>;
  /** The app's language (times of day). */
  language: string;
}

export interface PetAlarmState {
  pomodoro: PetTimerState | null;
  alarms: PetAlarm[];
  /** The words that rang last: that bubble shows over everything else. */
  rung: string | null;
  runPomodoro: () => void;
  stopPomodoro: () => void;
  setAlarm: (wish: AlarmWish, text: string) => void;
  removeAlarm: (id: string) => void;
}

/** The user's alarms and the pomodoro, kept across restarts of the pet; they ring one after the other. */
export function usePetAlarm(args: UsePetAlarmArgs): PetAlarmState {
  const { behavior, say, speak, playSound, awayRef, heldRef, lifeRef, tRef, language } = args;
  const [pomodoro, setPomodoro] = useState<PetTimerState | null>(loadTimer);
  const [alarms, setAlarms] = useState<PetAlarm[]>(loadAlarms);
  const [rung, setRung] = useState<string | null>(null);
  const pomodoroRef = useRef(pomodoro);
  /** Until then the last one's bubble stays up to be read (`performance.now()`). */
  const freeAt = useRef(0);

  const keepPomodoro = useCallback((next: PetTimerState | null) => {
    pomodoroRef.current = next;
    saveTimer(next);
    setPomodoro(next);
  }, []);
  const keepAlarms = useCallback((next: PetAlarm[]) => {
    saveAlarms(next);
    setAlarms(next);
  }, []);
  const runPomodoro = useCallback(() => keepPomodoro(startPomodoro(Date.now())), [keepPomodoro]);
  const stopPomodoro = useCallback(() => keepPomodoro(null), [keepPomodoro]);
  const setAlarm = useCallback(
    (wish: AlarmWish, text: string) => keepAlarms(addAlarm(loadAlarms(), wish, text, Date.now())),
    [keepAlarms],
  );
  const removeAlarm = useCallback(
    (id: string) => keepAlarms(loadAlarms().filter((alarm) => alarm.id !== id)),
    [keepAlarms],
  );

  useEffect(() => watchAlarms(() => setAlarms(loadAlarms())), []);

  // When something is due the figure wakes up, waves and says so.
  useEffect(() => {
    if (IS_GUEST_PET) return undefined;
    const ring = ({ text, spoken }: FixedLine) => {
      freeAt.current = performance.now() + PROACTIVE_BUBBLE_MS;
      setRung(text);
      say(text, PROACTIVE_BUBBLE_MS);
      for (const at of CHIME_NOTES_S) playSound('chime', at);
      window.setTimeout(() => speak(spoken), CHIME_MS);
    };
    const check = window.setInterval(() => {
      if (awayRef.current || heldRef.current || performance.now() < freeAt.current) return;
      const now = Date.now();
      const due = takeStoredDue(now);
      if (due) {
        setAlarms(loadAlarms());
        behavior.announce(performance.now());
        ring(alarmLine(alarmWords(due, now, tRef.current, language)));
        return;
      }
      if (!pomodoroRef.current) return;
      const { state, finished } = advance(pomodoroRef.current, now);
      if (!finished) return;
      keepPomodoro(state);
      // A work phase done: it closes its book and celebrates with the user.
      if (finished === 'work') {
        behavior.setFocus(false, performance.now());
        behavior.celebrate(performance.now());
        lifeRef.current.care('pomodoro');
      } else {
        behavior.announce(performance.now());
      }
      ring(timerLine(finished, tRef.current));
    }, 1000);
    return () => window.clearInterval(check);
  }, [behavior, say, speak, playSound, awayRef, heldRef, lifeRef, tRef, language, keepPomodoro]);

  return { pomodoro, alarms, rung, runPomodoro, stopPomodoro, setAlarm, removeAlarm };
}
