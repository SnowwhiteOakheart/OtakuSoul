// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let saved: string | null = null;
let loadBond: () => Promise<string | null> = () => Promise.resolve(saved);
let stamp = 0;
vi.mock('../services/api', () => ({
  api: {
    getPetBond: () => loadBond(),
    savePetBond: (_id: string, bond: string) => {
      saved = bond;
      return Promise.resolve();
    },
    petInputStamp: () => Promise.resolve(++stamp),
  },
}));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: () => Promise.resolve(), listen: () => Promise.resolve(() => {}) }));

import { bowBend, HAND_POSE_S, sipLift, SIP_EVERY_S, waltzTurn } from '../components/avatar/handTimeline';
import { BOND_LEVELS, bondLevel, dayOf, emptyBond, MAX_BOND_LEVEL, parseBond, type PetBondState } from '../components/companion/petBond';
import { PetBehavior, TEA_MS } from '../components/companion/petBehavior';
import { PET_UNLOCKS, unlocksFor, untold, type FigureCan } from '../components/companion/petUnlocks';
import { usePetLife } from '../components/companion/pet/usePetLife';
import { loadPetPrefs } from '../services/desktopPet';

const VRM = { vrm: true, head: true };

describe('what the bond brings', () => {
  it('has one thing per level and never takes one back', () => {
    expect(PET_UNLOCKS.map((unlock) => unlock.level)).toEqual([1, 2, 3, 4, 5]);
    let before: string[] = [];
    for (const points of BOND_LEVELS) {
      const now = unlocksFor(points, VRM).map((unlock) => unlock.id);
      expect(now.slice(0, before.length)).toEqual(before);
      before = now;
    }
    expect(before).toHaveLength(MAX_BOND_LEVEL);
  });

  it('offers a figure without own poses only what it can do', () => {
    expect(unlocksFor(1000, { vrm: false, head: true }).map((unlock) => unlock.id)).toEqual(['blossom', 'tea']);
    expect(unlocksFor(1000, { vrm: false, head: false }).map((unlock) => unlock.id)).toEqual(['tea']);
    expect(untold({ points: 40, announced: 0 }, { vrm: false, head: true })).toEqual([]);
    expect(untold({ points: 40, announced: 1 }, VRM)).toBeNull();
  });

  it('reads bonds from before and refuses nonsense', () => {
    expect(parseBond('{"points":300}')).toMatchObject({ points: 300, announced: 0, blossom: false });
    expect(parseBond('{"points":300,"announced":99,"blossom":"yes"}')).toMatchObject({ announced: MAX_BOND_LEVEL, blossom: false });
  });
});

describe('the new poses', () => {
  it('start and end at rest', () => {
    expect(bowBend(0)).toBe(0);
    expect(bowBend(1.4)).toBeCloseTo(1);
    expect(bowBend(HAND_POSE_S.bow)).toBe(0);
    expect(waltzTurn(0)).toBe(0);
    expect(waltzTurn(5.5)).toBeCloseTo(Math.PI * 2);
    expect(waltzTurn(HAND_POSE_S.waltz)).toBe(0);
    expect(sipLift(1)).toBe(0);
    expect(sipLift(SIP_EVERY_S - 1)).toBeCloseTo(1);
  });

  const pet = (vrm = true) => {
    const behavior = new PetBehavior(0, () => 0.5);
    behavior.setFloorSit(vrm);
    behavior.setIdleActions(false);
    behavior.tick(100);
    return behavior;
  };

  it('bows, shows a heart and dances once round', () => {
    const behavior = pet();
    expect(behavior.treat(1000, 'bow')).toBe(true);
    expect(behavior.tick(1100).frame.hands).toMatchObject({ kind: 'bow' });
    expect(behavior.treat(5000, 'heart')).toBe(true);
    expect(behavior.tick(5100).frame).toMatchObject({ hands: { kind: 'heart' }, fx: { kind: 'hearts' } });
    expect(behavior.treat(10_000, 'ourDance')).toBe(true);
    expect(behavior.tick(15_500).frame.turn).toBeCloseTo(Math.PI * 2);
    expect(behavior.tick(10_100 + HAND_POSE_S.waltz * 1000).frame).toMatchObject({ mode: 'idle', turn: 0, hands: null });
  });

  it('does not when it cannot: carried, in focus, or without the poses', () => {
    expect(pet(false).treat(1000, 'bow')).toBe(false);
    const reading = pet();
    reading.setFocus(true, 500);
    expect(reading.treat(1000, 'tea')).toBe(false);
    const held = pet();
    held.dragStart(900);
    expect(held.treat(1000, 'heart')).toBe(false);
  });

  it('sits down for tea, drinks up and counts it as time together', () => {
    const behavior = pet();
    expect(behavior.treat(1000, 'tea')).toBe(true);
    const begun = behavior.tick(1100);
    expect(begun.frame).toMatchObject({ seat: 'floor', hands: { kind: 'carry', item: 'cup' } });
    expect(begun.cues).toContainEqual({ kind: 'bubble', text: 'tea' });
    const over = behavior.tick(1000 + TEA_MS);
    expect(over.cues).toEqual(expect.arrayContaining([{ kind: 'bubble', text: 'teaOver' }, { kind: 'play' }]));
    expect(behavior.tick(1100 + TEA_MS).frame).toMatchObject({ seat: null, hands: null });
  });

  it('drops the tea without a word when it is picked up', () => {
    const behavior = pet();
    behavior.treat(1000, 'tea');
    behavior.tick(1100);
    behavior.dragStart(2000);
    expect(behavior.tick(2100).cues).not.toContainEqual({ kind: 'play' });
    behavior.dragEnd(2200);
    expect(behavior.tick(9000).frame.hands).toBeNull();
  });
});

describe('telling about it', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 5, 1, 14, 0, 0) });
    localStorage.clear();
    saved = null;
    stamp = 0;
    loadBond = () => Promise.resolve(saved);
  });
  afterEach(() => vi.useRealTimers());

  const start = (bond: Partial<PetBondState>, over: { canTell?: () => boolean; stillSays?: () => boolean; figure?: FigureCan | null } = {}) => {
    saved = JSON.stringify({ ...emptyBond(), day: dayOf(Date.now()), days: 3, ...bond });
    const said: string[] = [];
    const behavior = new PetBehavior(performance.now());
    behavior.setFloorSit(true);
    const treat = vi.spyOn(behavior, 'treat');
    const args = {
      behavior, prefs: { ...loadPetPrefs(), knocks: false, needs: false, breakReminder: false, thoughts: false }, characterKey: 'ayu', nature: 'curious' as const,
      tastes: { favorite: 'tea', disliked: 'cake' } as const, place: () => null, setSpot: () => {}, setFeeling: () => {}, away: false,
      say: (text: string) => void said.push(text), tRef: { current: ((k: string) => k) as never }, speakingRef: { current: false }, figure: VRM, ...over,
    };
    const hook = renderHook(() => usePetLife(args));
    const news = () => said.filter((text) => text.includes('unlock.') || text.includes('bondUp'));
    return { ...hook, news, treat };
  };
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const stored = () => JSON.parse(saved!) as PetBondState;

  it('names the new thing on a level up, shows it and says it once', async () => {
    const { result, news, treat } = start({ points: 39 });
    await pass(100);
    act(() => result.current.care('pat'));
    // The words for the pat come first.
    expect(news()).toEqual([]);
    await pass(2600);
    expect(news()).toEqual(['pet.bondUp pet.unlock.new']);
    await pass(3000);
    expect(treat).toHaveBeenCalledWith(expect.any(Number), 'bow');
    await pass(120_000);
    expect(news()).toHaveLength(1);
    expect(stored().announced).toBe(1);
  });

  it('puts the blossom on when it comes, and it can be taken off', async () => {
    const { result } = start({ points: 119, announced: 1 });
    await pass(100);
    act(() => result.current.care('pat'));
    await pass(8000);
    expect(stored()).toMatchObject({ announced: 2, blossom: true });
    act(() => result.current.wearBlossom(false));
    expect(stored().blossom).toBe(false);
  });

  it('tells a long friendship everything in one line', async () => {
    const { news, treat } = start({ points: 700 });
    await pass(70_000);
    expect(news()).toEqual(['pet.unlock.catchUp']);
    expect(stored()).toMatchObject({ announced: 4, blossom: false });
    expect(treat).not.toHaveBeenCalled();
    expect(bondLevel(700)).toBe(4);
  });

  it('keeps quiet about a level that brings this figure nothing', async () => {
    const { news } = start({ points: 60 }, { figure: { vrm: false, head: true } });
    await pass(40_000);
    expect(news()).toEqual([]);
    expect(stored().announced).toBe(1);
  });

  it('waits while it could not be seen', async () => {
    let open = true;
    const { news } = start({ points: 700 }, { canTell: () => !open });
    await pass(90_000);
    expect(news()).toEqual([]);
    expect(saved && stored().announced).toBe(0);
    open = false;
    await pass(30_000);
    expect(news()).toHaveLength(1);
  });

  it('tells it again when other words took its place', async () => {
    let read = false;
    const { news } = start({ points: 700 }, { stillSays: () => read });
    await pass(36_000);
    expect(news()).toHaveLength(1);
    expect(saved && stored().announced).toBe(0);
    read = true;
    await pass(90_000);
    expect(news()).toHaveLength(2);
    expect(stored().announced).toBe(4);
  });

  it('says nothing before the stored bond and the figure are there', async () => {
    let arrive = (_bond: string | null) => {};
    const { news } = start({ points: 700 }, { figure: null });
    await pass(90_000);
    expect(news()).toEqual([]);
    loadBond = () => new Promise((resolve) => (arrive = resolve));
    localStorage.setItem('otakusoul.desktopPetBond.ayu', JSON.stringify({ points: 700 }));
    const late = start({ points: 700, announced: 4 });
    await pass(90_000);
    expect(late.news()).toEqual([]);
    act(() => arrive(JSON.stringify({ points: 700, announced: 4 })));
    await pass(60_000);
    expect(late.news()).toEqual([]);
  });
});
