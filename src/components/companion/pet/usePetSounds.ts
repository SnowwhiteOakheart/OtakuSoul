import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import { IS_GUEST_PET, type PetPrefs } from '../../../services/desktopPet';
import { isNightHour } from '../../../utils/dayTime';
import type { PetBehavior, PetFrame } from '../petBehavior';
import { PetSounds, soundsFor, stepGap, type PetSound, type SoundState } from './petSounds';

const NIGHT_SHARE = 0.4;
const SILENT: SoundState = { fx: null, hands: null, eat: null, falling: false };

/**
 * The pet's noises to its frames (`petSounds.ts`). Silent in focus and games and with
 * the volume at 0, softer at night like its voice (`quietAtNight`).
 */
export function usePetSounds(behavior: PetBehavior, prefsRef: React.RefObject<PetPrefs>) {
  const sounds = useRef<PetSounds | null>(null);
  const last = useRef(SILENT);
  const nextStep = useRef(0);
  useEffect(() => () => {
    sounds.current?.close();
    sounds.current = null;
  }, []);

  const playSound = useCallback(
    (sound: PetSound, delay = 0) => {
      const { sounds: volume, quietAtNight } = prefsRef.current;
      if (volume <= 0 || behavior.quiet) return;
      const night = quietAtNight && isNightHour(new Date().getHours()) ? NIGHT_SHARE : 1;
      sounds.current ??= new PetSounds();
      sounds.current.play(sound, (volume / 100) * night, delay);
    },
    [behavior, prefsRef],
  );

  const soundFrame = useCallback(
    (frame: PetFrame, now: number) => {
      const was = last.current;
      const is: SoundState = { fx: frame.fx, hands: frame.hands, eat: frame.eat, falling: frame.mode === 'falling' };
      last.current = is;
      // Picked up or startled in the middle of it: the rest of the knocks or bites does not come.
      if ((was.eat && !is.eat) || (['knock', 'breath'].includes(was.fx?.kind ?? '') && is.fx?.id !== was.fx?.id)) sounds.current?.hush();
      for (const { sound, at } of soundsFor(was, is, IS_GUEST_PET)) playSound(sound, at);
      if (frame.walk === 0) nextStep.current = now + 150;
      else if (now >= nextStep.current) {
        nextStep.current = now + stepGap(frame.pace);
        playSound('step');
      }
    },
    [playSound],
  );

  return { soundFrame, playSound };
}
