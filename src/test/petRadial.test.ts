import { PET_UNLOCKS } from '../components/companion/petUnlocks';
import { describe, expect, it, vi } from 'vitest';
import {
  mainSlices,
  MIN_OPEN_SPAN,
  openArc,
  polar,
  RADIAL_MAX_RADIUS,
  radialRings,
  radialWidth,
  subSlices,
  wrapAngle,
} from '../components/companion/pet/radialLayout';
import { PetBehavior } from '../components/companion/petBehavior';
import { buildPetMenu, type PetMenuArgs } from '../components/companion/pet/petMenuModel';
import { PET_HEIGHT_MIN, PET_HEIGHT_MAX, type PetPrefs } from '../services/desktopPet';

const TAU = Math.PI * 2;

describe('radial menu geometry', () => {
  it('fits the smallest pet and stays at hand on the tallest', () => {
    const small = radialRings(PET_HEIGHT_MIN, 110)!;
    expect(small).not.toBeNull();
    expect(small.r0).toBeGreaterThanOrEqual(20);
    expect(small.r0 < small.r1 && small.r1 < small.r2 && small.r2 < small.r3).toBe(true);
    // Inside the window's height.
    expect(small.cy - small.r3).toBeGreaterThan(0);
    expect(small.cy + small.r3).toBeLessThan(PET_HEIGHT_MIN);
    const tall = radialRings(PET_HEIGHT_MAX, 0)!;
    expect(tall.r3).toBe(RADIAL_MAX_RADIUS);
    expect(radialWidth(tall)).toBeGreaterThanOrEqual(2 * tall.r3);
    // Far too small: the native menu takes over.
    expect(radialRings(100, 0)).toBeNull();
  });

  it('opens the whole circle in the middle of the screen', () => {
    const rings = radialRings(440, 220)!;
    const arc = openArc(rings, { left: 0, top: 0, right: 440, bottom: 440 })!;
    expect(arc).toEqual({ start: 0, span: TAU, full: true });
    const slices = mainSlices(8, arc);
    // The first sector sits on top, all of them around the circle.
    expect(slices[0]!.mid).toBeCloseTo(0);
    expect(slices[7]!.a1 - slices[0]!.a0).toBeCloseTo(TAU);
  });

  it('opens a fan facing inwards at a screen edge', () => {
    const rings = radialRings(440, 220)!;
    // Left of x = 200 is off the screen (the figure stands at the left edge).
    const arc = openArc(rings, { left: 200, top: 0, right: 440, bottom: 440 })!;
    expect(arc.full).toBe(false);
    expect(arc.span).toBeGreaterThan(MIN_OPEN_SPAN);
    for (const slice of mainSlices(8, arc)) {
      for (const a of [slice.a0, slice.a1]) {
        expect(polar(rings.cx, rings.cy, rings.r3, a).x).toBeGreaterThanOrEqual(200 - 1e-6);
      }
    }
    // At the right edge the fan faces left.
    const left = openArc(rings, { left: 0, top: 0, right: 240, bottom: 440 })!;
    for (const slice of mainSlices(8, left)) {
      expect(polar(rings.cx, rings.cy, rings.r3, slice.mid).x).toBeLessThanOrEqual(240);
    }
  });

  it('keeps the sub arc around its item and inside the fan', () => {
    const rings = radialRings(440, 220)!;
    const full = openArc(rings, { left: 0, top: 0, right: 440, bottom: 440 })!;
    const around = mainSlices(8, full)[2]!.mid;
    const subs = subSlices(4, around, rings, full);
    expect((subs[0]!.a0 + subs[3]!.a1) / 2).toBeCloseTo(around);
    const fan = openArc(rings, { left: 200, top: 0, right: 440, bottom: 440 })!;
    const last = mainSlices(8, fan)[7]!;
    const crowded = subSlices(9, last.mid, rings, fan);
    for (const slice of crowded) {
      const along = wrapAngle(slice.a0 - fan.start);
      expect(along).toBeGreaterThanOrEqual(-1e-9);
      expect(along + (slice.a1 - slice.a0)).toBeLessThanOrEqual(fan.span + 1e-9);
    }
  });
});

describe('PetBehavior with the menu open', () => {
  it('starts no idle action until the menu closes', () => {
    const pet = new PetBehavior(0, () => 0);
    pet.attend(0);
    for (let now = 0; now <= 30_000; now += 100) {
      pet.pointer(now);
      expect(pet.tick(now).frame.walk).toBe(0);
      expect(pet.tick(now).frame.gaze).toBeNull();
    }
    pet.endAttend(30_000);
    let started = false;
    for (let now = 30_100; now <= 60_000; now += 100) {
      if (pet.tick(now).frame.gaze !== null) started = true;
    }
    expect(started).toBe(true);
  });
});

describe('pet menu model', () => {
  const prefs = {
    idleActions: true,
    liveliness: 'normal',
    chatBubbles: true,
    physics: false,
    rideWindows: false,
    hideInFullscreen: true,
    batterySaver: true,
    quietAtNight: false,
    reactToDesktop: true,
    frameRate: 30,
    pose: 'auto',
    openAtStart: false,
    eventRemarks: false,
    speakRemarks: true,
    commentPrograms: false,
    ambientLight: false,
    desktopLipSync: false,
    ignoredApps: ['game.exe'],
    needs: true,
    knocks: true,
    company: true,
    knockMemories: false,
    guestChat: true,
    habits: true,
    innerLife: true,
    thoughts: true,
    sounds: 40,
    breakReminder: true,
    focusMode: true,
    chasePointer: true,
    props: true,
    traces: true,
    weather: false,
    weatherCity: '',
    nudgeWindows: false,
    ragdoll: false,
    wakeWord: false,
    wakePhrase: '',
  figures: {},
  } satisfies PetPrefs;
  const args = (setPrefs = vi.fn()): PetMenuArgs => ({
    pet: null,
    prefs,
    statusOpen: false,
    canSit: false,
    currentHeight: 440,
    t: (key) => key,
    tEmotion: (emotion) => emotion,
    openCompose: vi.fn(),
    talking: false,
    toggleTalk: vi.fn(),
    pat: vi.fn(),
    parts: [],
    hiddenParts: [],
    togglePart: vi.fn(),
    accessories: [],
    wornAccessories: [],
    toggleAccessory: vi.fn(),
    undress: vi.fn(),
    dances: [],
    dancing: false,
    danceChoice: null,
    startDance: vi.fn(),
    stopDance: vi.fn(),
    peeking: false,
    startPeek: vi.fn(),
    endPeek: vi.fn(),
    feeding: false,
    ballOut: false,
    toggleBall: vi.fn(),
    startFeeding: vi.fn(),
    stopFeeding: vi.fn(),
    timer: null,
    alarms: [],
    language: 'de',
    startTimer: vi.fn(),
    startPomodoro: vi.fn(),
    stopPomodoro: vi.fn(),
    openAlarms: vi.fn(),
    motionPack: null,
    loadMotionPack: vi.fn(),
    lastApp: 'editor.exe',
    setStatusOpen: vi.fn(),
    setPrefs,
    resizeTo: vi.fn(),
    lookTargets: { window: { id: 7, title: 'Editor' }, area: true },
    look: vi.fn(),
    readClipboard: vi.fn(),
    openSettings: vi.fn(),
    openApp: vi.fn(),
    hide: vi.fn(),
  });

  it('puts the actions in the ring and every switch in a group', () => {
    const model = buildPetMenu(args());
    expect(model.actions.map((item) => item.id)).toEqual(['compose', 'talk', 'pat', 'ball', 'feed', 'timer', 'mood', 'look', 'figure', 'more']);
    // Rock-paper-scissors only where the window offers it (not for the guest).
    const withGame = buildPetMenu({ ...args(), playRps: vi.fn() });
    expect(withGame.actions.map((item) => item.id).slice(3, 5)).toEqual(['ball', 'rps']);
    // Hide and seek right after the other games, where the pet offers it (with physics).
    const allGames = buildPetMenu({ ...args(), playRps: vi.fn(), playShells: vi.fn(), playHide: vi.fn() });
    expect(allGames.actions.map((item) => item.id).slice(3, 7)).toEqual(['ball', 'rps', 'shells', 'hide']);
    const switches = model.settings.flatMap((group) => group.items.map((item) => item.id));
    for (const key of Object.keys(prefs).filter((k) => typeof prefs[k as keyof PetPrefs] === 'boolean')) {
      // Opening at start lives in the Desktop-Pet tab only.
      if (key !== 'openAtStart') expect(switches).toContain(key);
    }
    // Without physics, riding windows and peeking cannot be chosen.
    const ride = model.settings[0]!.items.find((item) => item.id === 'rideWindows');
    expect(ride).toMatchObject({ kind: 'toggle', enabled: false });
    const peek = model.actions.find((item) => item.id === 'look')!.children!.find((item) => item.id === 'peek');
    expect(peek?.enabled).toBe(false);
  });

  it('offers the last window and a marked part only where they exist, the webcam always', () => {
    const ids = (look: PetMenuArgs) => buildPetMenu(look).actions.find((item) => item.id === 'look')!.children!.map((item) => item.id);
    expect(ids(args())).toEqual(['screen', 'window', 'area', 'webcam', 'clipboard', 'status', 'peek']);
    expect(ids({ ...args(), lookTargets: { window: null, area: false } })).toEqual(['screen', 'webcam', 'clipboard', 'status', 'peek']);
  });

  it('offers accessories once loaded, and taking them off only while something is worn', () => {
    const figure = (look: Partial<PetMenuArgs>) => buildPetMenu({ ...args(), ...look }).actions.find((item) => item.id === 'figure')!.children!;
    const ids = (look: Partial<PetMenuArgs>) => figure(look).map((item) => item.id).filter((id) => !id.startsWith('size-'));
    const accessories = [{ id: 'witch-hat', name: 'Hexenhut' }];
    expect(ids({})).toEqual([]);
    expect(ids({ accessories })).toEqual(['accessories']);
    // A worn one whose file is gone is not on the figure.
    expect(ids({ accessories, wornAccessories: ['halo'] })).toEqual(['accessories']);
    const undress = vi.fn();
    const worn = { accessories, wornAccessories: ['witch-hat'], undress };
    expect(ids(worn)).toEqual(['accessories', 'undress']);
    figure(worn).find((item) => item.id === 'undress')!.action!();
    expect(undress).toHaveBeenCalledOnce();
  });

  it('offers what the bond brought, the blossom as a switch', () => {
    const together = (look: Partial<PetMenuArgs>) => buildPetMenu({ ...args(), ...look }).actions.find((item) => item.id === 'together');
    expect(together({ unlocks: [] })).toBeUndefined();
    const playUnlock = vi.fn();
    const unlocks = PET_UNLOCKS.slice(0, 2);
    const items = together({ unlocks, blossom: true, playUnlock })!.children!;
    expect(items.map((item) => [item.id, item.checked])).toEqual([['unlock-bow', undefined], ['unlock-blossom', true]]);
    items[0]!.action!();
    expect(playUnlock).toHaveBeenCalledWith(unlocks[0]);
  });

  it('lets the user choose a dance, or any, and stop again', () => {
    const named = (count: number) => Array.from({ length: count }, (_, i) => ({ name: `Dance_${i}.vrma`, seconds: 10 }));
    const dance = (look: Partial<PetMenuArgs>) => buildPetMenu({ ...args(), ...look }).actions.find((item) => item.id === 'dance');
    expect(dance({})).toBeUndefined();
    // A single one needs no choice.
    const startDance = vi.fn();
    dance({ dances: named(1), startDance })!.action!();
    expect(startDance).toHaveBeenCalledWith(named(1)[0]);
    const stopDance = vi.fn();
    dance({ dances: named(1), dancing: true, stopDance })!.action!();
    expect(stopDance).toHaveBeenCalledOnce();
    const two = dance({ dances: named(2), startDance, dancing: true, danceChoice: 'Dance_1.vrma' })!.children!;
    expect(two.map((item) => [item.label, item.checked])).toEqual([['pet.danceAny', false], ['Dance 0', false], ['Dance 1', true], ['pet.danceStop', undefined]]);
    two[0]!.action!();
    expect(startDance).toHaveBeenLastCalledWith(null);
    // Too many for the ring: the card has them all.
    const many = buildPetMenu({ ...args(), dances: named(20) });
    expect(many.dances).toHaveLength(20);
    expect(many.actions.find((item) => item.id === 'dance')!.children!.at(-1)!.id).toBe('dance-more');
  });

  it('shows the next alarm or pomodoro phase at the timer', () => {
    const timer = (look: Partial<PetMenuArgs>) => buildPetMenu({ ...args(), ...look }).actions.find((item) => item.id === 'timer')!;
    const alarm = (minutes: number) => ({ id: 'a', at: Date.now() + minutes * 60_000 - 500, clock: null, daily: false, text: '' });
    expect(timer({})).toMatchObject({ label: 'pet.timer', badge: undefined });
    expect(timer({ alarms: [alarm(12)] })).toMatchObject({ label: 'pet.alarmNext', badge: '12' });
    expect(timer({ alarms: [alarm(600)] }).badge).toBe('10h');
    const work = { phase: 'work' as const, endsAt: Date.now() + 5 * 60_000 - 500 };
    expect(timer({ alarms: [alarm(12)], timer: work })).toMatchObject({ label: 'pet.timerRunning', badge: '5' });
    const ids = (look: Partial<PetMenuArgs>) => timer(look).children!.map((item) => item.id).slice(4);
    expect(ids({})).toEqual(['pomodoro', 'alarms']);
    expect(ids({ timer: work })).toEqual(['pomodoro', 'timer-stop', 'alarms']);
  });

  it('switches through the shared setter', () => {
    const setPrefs = vi.fn();
    const model = buildPetMenu(args(setPrefs));
    const bubbles = model.settings.flatMap((group) => group.items).find((item) => item.id === 'chatBubbles')!;
    if (bubbles.kind !== 'toggle') throw new Error('expected a toggle');
    bubbles.set(false);
    const update = setPrefs.mock.calls[0]![0] as (p: PetPrefs) => PetPrefs;
    expect(update(prefs).chatBubbles).toBe(false);
    model.apps.allow('game.exe');
    const allowed = setPrefs.mock.calls[1]![0] as (p: PetPrefs) => PetPrefs;
    expect(allowed(prefs).ignoredApps).toEqual([]);
  });
});
