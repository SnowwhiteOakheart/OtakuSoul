import { useCallback, useEffect, useRef, useState } from 'react';
import { availableMonitors, getCurrentWindow, PhysicalPosition } from '@tauri-apps/api/window';
import { api } from '../../../services/api';
import { PET_FEET_SHARE } from '../../../services/avatarViewState';
import type { TranslationKey } from '../../../i18n';
import type { MotionRole } from '../../../utils/avatarGestures';
import { addToRecord } from '../../../games/gamePrefs';
import { playStyle } from '../../../games/playStyle';
import { chooseHidingPlace, GIGGLE_MS, HIDE_MS, QUICK_FIND_MS, sidePlan, peekShare, type HidePlan } from '../../../games/hide';
import type { PetBehavior } from '../petBehavior';
import type { Nature } from './petTemperament';

const GAME = 'hide';
/** It says "eyes shut!" and waits this long before it vanishes (ms). */
export const HIDE_COUNT_MS = 2500;
/** Gone from sight this long while it slips into its hiding place (ms). */
const VANISH_MS = 400;

const LINES = {
  start: ['pet.hide.start1', 'pet.hide.start2'],
  found: ['pet.hide.found1', 'pet.hide.found2'],
  quick: ['pet.hide.quick1', 'pet.hide.quick2'],
  notFound: ['pet.hide.notFound1', 'pet.hide.notFound2'],
} satisfies Record<string, TranslationKey[]>;

const pick = (keys: TranslationKey[]) => keys[Math.floor(Math.random() * keys.length)]!;

export type HidePhase = 'off' | 'counting' | 'hidden';

interface UsePetHideArgs {
  behavior: PetBehavior;
  characterId: string;
  nature: Nature;
  /** Physics paused (the window stays where it is put) or running again. */
  holdWindow: (on: boolean) => void;
  /** Re-reads where the window is after it was moved. */
  syncWindow: () => Promise<void>;
  say: (text: string) => void;
  speak: (text: string) => void;
  showFace: (face: string | null, ms?: number) => void;
  playGesture: (role: MotionRole) => void;
  /** The pet steps back now (fullscreen game, locked screen …): the game ends quietly. */
  away: boolean;
  t: (key: TranslationKey) => string;
}

/**
 * Hide and seek at the desktop pet: "eyes shut!", then it is gone and peeks out beside an open
 * window (on Windows really behind it: the window covers the rest), or at the side of the
 * screen. A click on the slice that shows finds it. After a while it giggles (a little wiggle),
 * and if nobody comes it jumps out by itself, proud. It never hides behind the same window
 * twice in a row, and the better it plays the less of it shows.
 */
export function usePetHide({ behavior, characterId, nature, holdWindow, syncWindow, say, speak, showFace, playGesture, away, t }: UsePetHideArgs) {
  const [phase, setPhase] = useState<HidePhase>('off');
  /** Invisible while it slips into place. */
  const [vanished, setVanished] = useState(false);
  const phaseRef = useRef<HidePhase>('off');
  const plan = useRef<HidePlan | null>(null);
  const hiddenAt = useRef(0);
  const lastSpot = useRef<string | null>(null);
  const timers = useRef<number[]>([]);
  const args = useRef({ behavior, characterId, nature, holdWindow, syncWindow, say, speak, showFace, playGesture, t });
  useEffect(() => {
    args.current = { behavior, characterId, nature, holdWindow, syncWindow, say, speak, showFace, playGesture, t };
  });

  const clearTimers = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }, []);
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  const setNow = useCallback((next: HidePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  /** Back on top of all windows, physics running again from where it is. */
  const release = useCallback(async () => {
    const a = args.current;
    a.behavior.setPeeking(false);
    await api.petStopHiding().catch(() => {});
    await a.syncWindow().catch(() => {});
    a.holdWindow(false);
  }, []);

  /** The game ends: `found` by you, or it came out by itself. */
  const comeOut = useCallback(
    async (found: boolean) => {
      if (phaseRef.current !== 'hidden') return;
      clearTimers();
      setNow('off');
      const a = args.current;
      const took = performance.now() - hiddenAt.current;
      addToRecord(GAME, a.characterId, !found);
      await release();
      const line = a.t(pick(found ? (took < QUICK_FIND_MS ? LINES.quick : LINES.found) : LINES.notFound));
      a.say(line);
      a.speak(line);
      a.showFace(found ? 'surprised' : 'happy', 2500);
      a.playGesture(found ? 'surprised' : 'jump');
      if (found) later(() => args.current.playGesture('happy'), 1200);
    },
    [release, clearTimers, setNow, later],
  );

  /** Slips into its hiding place (out of sight meanwhile). */
  const hide = useCallback(async () => {
    const a = args.current;
    setVanished(true);
    a.holdWindow(true);
    try {
      const win = getCurrentWindow();
      const [size, monitors, spots] = await Promise.all([win.outerSize(), availableMonitors(), api.petHidingSpots().catch(() => [])]);
      const areas = monitors.map((m) => ({ x: m.workArea.position.x, y: m.workArea.position.y, width: m.workArea.size.width, height: m.workArea.size.height }));
      const style = playStyle(a.nature, 'nature');
      const box = { width: size.width, height: size.height };
      let next = chooseHidingPlace(spots, areas, box, PET_FEET_SHARE, style, Math.random, lastSpot.current);
      if (!next || phaseRef.current !== 'counting') throw new Error('no place');
      await win.setPosition(new PhysicalPosition(next.x, next.y));
      if (next.behind && !(await api.petHideBehind(next.behind).catch(() => false))) {
        // It could not get behind that window: the side of the screen then.
        next = sidePlan(areas[0]!, box, PET_FEET_SHARE, peekShare(style), next.side);
        await win.setPosition(new PhysicalPosition(next.x, next.y));
      }
      plan.current = next;
      lastSpot.current = next.behind;
      a.behavior.setPeeking(true);
      hiddenAt.current = performance.now();
      setNow('hidden');
      later(() => {
        const side = plan.current?.side ?? 1;
        args.current.behavior.wobble(performance.now(), side);
        args.current.showFace('happy', 1200);
      }, GIGGLE_MS);
      later(() => void comeOut(false), HIDE_MS);
    } catch {
      setNow('off');
      await release();
    } finally {
      window.setTimeout(() => setVanished(false), VANISH_MS);
    }
  }, [comeOut, release, setNow, later]);

  const start = useCallback(() => {
    if (phaseRef.current !== 'off') return;
    setNow('counting');
    const line = args.current.t(pick(LINES.start));
    args.current.say(line);
    args.current.speak(line);
    args.current.playGesture('happy');
    later(() => void hide(), HIDE_COUNT_MS);
  }, [hide, setNow, later]);

  /** A click on the figure: found it (true: the click is used up). */
  const seek = useCallback(() => {
    if (phaseRef.current === 'off') return false;
    if (phaseRef.current === 'hidden') void comeOut(true);
    return true;
  }, [comeOut]);

  // Stepping back (a fullscreen game …) or closing ends it quietly, back on top.
  useEffect(() => {
    if (!away || phaseRef.current === 'off') return;
    clearTimers();
    setNow('off');
    setVanished(false);
    void release();
  }, [away, release, clearTimers, setNow]);
  useEffect(
    () => () => {
      clearTimers();
      if (phaseRef.current !== 'off') void api.petStopHiding().catch(() => {});
    },
    [clearTimers],
  );

  return { phase, vanished, start, seek };
}
