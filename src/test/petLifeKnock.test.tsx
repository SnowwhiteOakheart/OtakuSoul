// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let stamp = 0;
vi.mock('../services/api', () => ({
  api: {
    getPetBond: () => Promise.resolve(null),
    savePetBond: () => Promise.resolve(),
    petInputStamp: () => Promise.resolve(stamp),
  },
}));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: () => Promise.resolve(), listen: () => Promise.resolve(() => {}) }));

import { usePetLife } from '../components/companion/pet/usePetLife';
const KNOCK_AFTER_MIN = 25;
import { PetBehavior } from '../components/companion/petBehavior';
import { loadPetPrefs } from '../services/desktopPet';

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 5, 1, 14, 0, 0) });
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

/** The pet's half-minute clock over `minutes`, the user typing (or not); when it knocked, in minutes. */
async function live(minutes: number, typing: boolean, knocks = true): Promise<number[]> {
  const behavior = new PetBehavior(performance.now());
  const at: number[] = [];
  const start = Date.now();
  const noticed = () => {
    at.push((Date.now() - start) / 60_000);
    return true;
  };
  vi.spyOn(behavior, 'knock').mockImplementation(noticed);
  vi.spyOn(behavior, 'pane').mockImplementation(noticed);
  const prefs = { ...loadPetPrefs(), knocks, needs: false, breakReminder: false };
  const args = {
    behavior, prefs, characterKey: 'ayu', nature: 'curious' as const, tastes: { favorite: 'tea', disliked: 'cake' } as const, place: () => null, setSpot: () => {}, setFeeling: () => {},
    away: false, say: () => {}, tRef: { current: ((k: string) => k) as never }, speakingRef: { current: false },
  };
  const { unmount } = renderHook(() => usePetLife(args));
  for (let i = 0; i < minutes * 4; i++) {
    if (typing) stamp += 1;
    await act(() => vi.advanceTimersByTimeAsync(15_000));
  }
  unmount();
  return at;
}

it('knocks by itself once it was left alone long enough, and again after that', async () => {
  const at = await live(240, true);
  expect(at.length).toBeGreaterThanOrEqual(2);
  expect(at[0]).toBeGreaterThanOrEqual(KNOCK_AFTER_MIN * 0.6);
  expect(at[1]! - at[0]!).toBeGreaterThanOrEqual(KNOCK_AFTER_MIN * 0.6);
});

it('does not knock at an empty desk or when switched off', async () => {
  expect(await live(240, false)).toEqual([]);
  expect(await live(240, true, false)).toEqual([]);
});
