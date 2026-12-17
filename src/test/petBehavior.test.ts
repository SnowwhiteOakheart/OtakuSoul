import { describe, expect, it } from 'vitest';
import {
  bubbleMs,
  bubbleSide,
  bubbleText,
  DOZE_AFTER_MS,
  EDGE_SEAT_POSES,
  eyeLine,
  FLOOR_SEAT_POSES,
  gripAt,
  hangAnchor,
  HEAD_ZONE_END,
  headZoneEnd,
  isNightHour,
  NEUTRAL_DRIVE,
  PetBehavior,
  RECOVER_MS,
  SIT_TURN,
  touchZoneAt,
  type PetDrive,
} from '../components/companion/petBehavior';

/** Repeats the given values as "random" numbers. */
const fixed = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

/** Ticks every 100 ms from `from` to `to`, keeping the last frame and all cues. */
function run(pet: PetBehavior, from: number, to: number) {
  let last = pet.tick(from);
  const cues = [...last.cues];
  for (let now = from + 100; now <= to; now += 100) {
    last = pet.tick(now);
    cues.push(...last.cues);
  }
  return { frame: last.frame, cues };
}

describe('PetBehavior', () => {
  it('holds up its fist in rock-paper-scissors, then shows the hand in the same pose', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setGameHands({ kind: 'rps', shape: 'fist' });
    const counting = pet.tick(100).frame.hands;
    expect(counting).toMatchObject({ kind: 'rps', shape: 'fist' });
    pet.setGameHands({ kind: 'rps', shape: 'scissors' });
    const shown = pet.tick(200).frame.hands;
    expect(shown).toMatchObject({ kind: 'rps', shape: 'scissors', id: counting!.id });
    pet.setGameHands(null);
    expect(pet.tick(300).frame.hands).toBeNull();
  });

  it('shuffles the cups with both hands at the game\'s pace', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setGameHands({ kind: 'shuffle', pace: 0.35 });
    expect(pet.tick(100).frame.hands).toMatchObject({ kind: 'shuffle', pace: 0.35 });
  });

  it('stands idle and follows the pointer at first', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    const { frame } = pet.tick(100);
    expect(frame).toMatchObject({ mode: 'idle', gaze: null, expression: null, mouth: 0 });
  });

  it('starts a random action after the pause and returns to idle afterwards', () => {
    // Pause 8 s (random 0), then the first weighted action: lookAround with a resting pointer.
    const pet = new PetBehavior(0, fixed(0));
    const during = run(pet, 0, 9000).frame;
    expect(during.mode).toBe('idle');
    expect(during.gaze).not.toBeNull();
    const after = run(pet, 9100, 12_000).frame;
    expect(after.gaze).toBeNull();
  });

  it('does not look around on its own while the pointer moves', () => {
    const pet = new PetBehavior(0, fixed(0));
    let frame;
    for (let now = 0; now <= 9000; now += 100) {
      pet.pointer(now);
      frame = pet.tick(now).frame;
    }
    // With an active pointer the first pick is a yawn (look-around weight is 0).
    expect(frame!.expression).toBe('relaxed');
    expect(frame!.mouth).toBeGreaterThan(0);
  });

  it('keeps still when idle actions are off', () => {
    const pet = new PetBehavior(0, fixed(0));
    pet.setIdleActions(false);
    const { frame, cues } = run(pet, 0, 30_000);
    expect(frame).toMatchObject({ mode: 'idle', gaze: null, expression: null, hop: false });
    expect(cues).toEqual([]);
  });

  it('dozes off without pointer and wakes up drowsy', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setIdleActions(false);
    const dozing = run(pet, 0, DOZE_AFTER_MS + 200);
    expect(dozing.frame.mode).toBe('dozing');
    // Asleep the eyes are shut; just before, the lids were already heavy.
    expect(dozing.frame.lids).toBe(1);
    const nodding = new PetBehavior(0, fixed(0.5));
    nodding.setIdleActions(false);
    const before = run(nodding, 0, DOZE_AFTER_MS * 0.95).frame;
    expect(before.mode).toBe('idle');
    expect(before.lids).toBeGreaterThan(0);
    expect(dozing.cues).toContainEqual({ kind: 'bubble', text: 'doze' });

    pet.pointer(DOZE_AFTER_MS + 300);
    const woke = pet.tick(DOZE_AFTER_MS + 300);
    expect(woke.frame).toMatchObject({ mode: 'reacting', expression: 'relaxed', hop: true });
    expect(woke.cues).toContainEqual({ kind: 'bubble', text: 'wake' });
    expect(run(pet, DOZE_AFTER_MS + 400, DOZE_AFTER_MS + 3000).frame.mode).toBe('idle');
  });

  it('remembers touches: pokes add up to sulking, strokes deepen, asleep it wakes drowsy', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setIdleActions(false);
    pet.setFloorSit(true);
    expect(pet.pat(1000, 'body', 1)).toBe('startle');
    expect(pet.tick(1000).frame.hands?.kind).toBe('flinch');
    expect(pet.pat(2000, 'body', 1)).toBe('startle');
    expect(pet.pat(3000, 'body', 1)).toBe('annoyed');
    expect(pet.pat(4000, 'body', 1)).toBe('sulk');
    const sulking = pet.tick(4100).frame;
    expect(sulking).toMatchObject({ expression: 'angry', hands: { kind: 'cross' } });
    // Turned away from the hand on the right.
    expect(sulking.turn).toBeLessThan(0);
    // Long after, a poke is a surprise again.
    expect(pet.pat(20_000, 'body', 1)).toBe('startle');

    expect(pet.pat(30_000, 'head', -1)).toBe('blush');
    expect(pet.pat(31_000, 'head', -1)).toBe('blush');
    expect(pet.pat(32_000, 'head', -1)).toBe('melt');
    expect(pet.tick(32_100).frame.hands).toMatchObject({ kind: 'lean', side: 'right' });

    const sleepy = new PetBehavior(0, fixed(0.5));
    sleepy.setIdleActions(false);
    sleepy.setFloorSit(true);
    run(sleepy, 0, DOZE_AFTER_MS + 200);
    expect(sleepy.pat(DOZE_AFTER_MS + 300, 'body')).toBe('woken');
    expect(sleepy.tick(DOZE_AFTER_MS + 300).frame).toMatchObject({ expression: 'relaxed', hands: { kind: 'rubEyes' } });
    // Up again, it stretches once.
    run(sleepy, DOZE_AFTER_MS + 300, DOZE_AFTER_MS + 3800);
    expect(sleepy.tick(DOZE_AFTER_MS + 3800).frame.hands?.kind).toBe('stretch');
  });

  it('dozes off sooner when tired or at night', () => {
    const dozeTime = (drive: Partial<PetDrive>) => {
      const pet = new PetBehavior(0, fixed(0.5));
      pet.setIdleActions(false);
      pet.setDrive({ ...NEUTRAL_DRIVE, ...drive });
      for (let now = 0; now <= DOZE_AFTER_MS; now += 100) if (pet.tick(now).frame.mode === 'dozing') return now;
      return Infinity;
    };
    expect(dozeTime({})).toBe(Infinity);
    expect(dozeTime({ fatigue: 100 })).toBeLessThan(DOZE_AFTER_MS * 0.5);
    expect(dozeTime({ night: true })).toBeLessThanOrEqual(DOZE_AFTER_MS * 0.5 + 100);
  });

  it('yawns instead of hopping when tired, hops instead of yawning when lively', () => {
    // The pointer moves, so the weights are: lookAround 0, yawn 10, hop 15, wave 10, ...
    const firstAction = (drive: Partial<PetDrive>, roll: number) => {
      const pet = new PetBehavior(0, fixed(0, roll));
      pet.setDrive({ ...NEUTRAL_DRIVE, ...drive });
      for (let now = 0; now <= 9000; now += 100) {
        pet.pointer(now);
        const { frame } = pet.tick(now);
        if (frame.expression === 'relaxed') return 'yawn';
        if (frame.hop) return 'hop';
      }
      return 'none';
    };
    expect(firstAction({ fatigue: 100 }, 0.1)).toBe('yawn');
    expect(firstAction({}, 0.1)).toBe('yawn');
    // Roll 0.2 lies behind yawn (10 of 90) in the hop range; tiredness widens yawn (30 of 110) over it.
    expect(firstAction({}, 0.2)).toBe('hop');
    expect(firstAction({ fatigue: 100 }, 0.2)).toBe('yawn');
  });

  it('does nothing on its own while saving power, but still dozes off', () => {
    const pet = new PetBehavior(0, fixed(0));
    pet.setSaving(true);
    const quiet = run(pet, 0, 30_000);
    expect(quiet.frame).toMatchObject({ mode: 'idle', gaze: null, expression: null, hop: false });
    expect(quiet.cues).toEqual([]);
    expect(run(pet, 30_100, DOZE_AFTER_MS + 200).frame.mode).toBe('dozing');
  });

  it('asks for a jump only when an edge is in reach, and leaps happily until it lands', () => {
    const pet = new PetBehavior(0, fixed(0, 0.99));
    // Nothing in reach: no jump cue however long it idles (last pick is the walk, weight 30).
    expect(run(pet, 0, 9000).cues).not.toContainEqual({ kind: 'jump' });

    const ready = new PetBehavior(0, fixed(0, 0.99));
    ready.setCanJump(true);
    // 0.99 of the total lands on the last weighted entry: the jump.
    const asked = run(ready, 0, 9000);
    expect(asked.cues).toContainEqual({ kind: 'jump' });

    ready.jumped(9000);
    ready.setGrounded(false, 9100);
    expect(ready.tick(9100).frame).toMatchObject({ mode: 'falling', expression: 'happy' });
    ready.setGrounded(true, 9900);
    expect(ready.tick(9900).frame).toMatchObject({ mode: 'reacting', expression: 'happy', hop: false });
  });

  it('glances after a window switch, but not too often', () => {
    const pet = new PetBehavior(0, fixed(0.9));
    pet.windowSwitched(1000);
    expect(pet.tick(1100).frame).toMatchObject({ mode: 'reacting', gaze: { x: 0.7, y: 0.05 } });
    expect(run(pet, 1200, 3000).frame.mode).toBe('idle');
    pet.windowSwitched(3500);
    expect(pet.tick(3600).frame.mode).toBe('idle');
    pet.windowSwitched(9500);
    expect(pet.tick(9600).frame.mode).toBe('reacting');
  });

  it('listens to music: relaxed face, head dips on the beat', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setIdleActions(false);
    pet.setMusic(true);
    expect(pet.tick(100).frame).toMatchObject({ mode: 'idle', expression: 'relaxed', gaze: null });
    pet.beat(200);
    expect(pet.tick(300).frame.gaze).toEqual({ x: 0, y: -0.55 });
    expect(pet.tick(500).frame.gaze).toBeNull();
    pet.setMusic(false);
    expect(pet.tick(600).frame.expression).toBeNull();
  });

  it('ignores music and glances while saving power', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setIdleActions(false);
    pet.setSaving(true);
    pet.setMusic(true);
    pet.beat(200);
    expect(pet.tick(300).frame).toMatchObject({ expression: null, gaze: null });
    pet.windowSwitched(400);
    expect(pet.tick(500).frame.mode).toBe('idle');
  });

  it('greets with a wave when the character writes on their own, also out of a doze', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setIdleActions(false);
    run(pet, 0, DOZE_AFTER_MS + 200);
    pet.announce(DOZE_AFTER_MS + 300);
    const woke = pet.tick(DOZE_AFTER_MS + 300);
    expect(woke.frame).toMatchObject({ mode: 'reacting', expression: 'happy', hop: true });
    expect(woke.cues).toContainEqual({ kind: 'gesture', role: 'greeting' });
  });

  it('asks for the loop of each state: asleep, in the air, speaking and dancing to music', () => {
    const sleepy = new PetBehavior(0, fixed(0.5));
    sleepy.setIdleActions(false);
    expect(run(sleepy, 0, DOZE_AFTER_MS + 200).frame.loop).toBe('sleep');

    const pet = new PetBehavior(0, fixed(0.5));
    pet.setIdleActions(false);
    pet.setGrounded(false, 100);
    expect(pet.tick(100).frame.loop).toBe('fall');
    pet.setGrounded(true, 500);
    const landed = pet.tick(500);
    expect(landed.cues).toContainEqual({ kind: 'gesture', role: 'land' });

    pet.dragStart(3000);
    expect(pet.tick(3000).frame.loop).toBe('fall');
    pet.dragEnd(3100);

    pet.say(5000, 2000);
    expect(pet.tick(5000).frame.loop).toBe('talk');

    pet.setMusic(true);
    expect(run(pet, 7200, 8000).frame.loop).toBe('dance');
  });

  it('counts 23:00 to 06:00 as night', () => {
    expect([22, 23, 0, 5, 6, 12].map(isNightHour)).toEqual([false, true, true, true, false, false]);
  });

  it('looks surprised while dragged and calms down after release', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.dragStart(1000);
    expect(pet.tick(1500).frame).toMatchObject({ mode: 'dragged', expression: 'surprised' });
    pet.dragEnd(2000);
    expect(pet.tick(2100).frame).toMatchObject({ mode: 'reacting', expression: 'relaxed' });
    expect(pet.tick(3100).frame.mode).toBe('idle');
  });

  it('blushes with lowered eyes when stroked on the head', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.pat(500, 'head');
    const { frame, cues } = pet.tick(600);
    expect(frame).toMatchObject({ mode: 'reacting', expression: 'blush', hop: false });
    expect(frame.gaze!.y).toBeLessThan(0);
    expect(cues).toEqual([{ kind: 'gesture', role: 'happy' }]);
  });

  it('startles with a jump when poked on the body', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.pat(500, 'body');
    expect(pet.tick(600).frame).toMatchObject({ mode: 'reacting', expression: 'surprised', hop: true });
    expect(pet.tick(1500).frame.mode).toBe('idle');
  });

  it('attends to a chat reply and does nothing random meanwhile', () => {
    const pet = new PetBehavior(0, fixed(0));
    pet.say(0, 15_000);
    const { frame, cues } = run(pet, 0, 14_000);
    expect(frame.mode).toBe('talking');
    expect(cues).toEqual([]);
    expect(run(pet, 15_100, 15_200).frame.mode).toBe('idle');
  });

  it('stays talking while the voice plays', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setSpeaking(true);
    expect(pet.tick(100).frame.mode).toBe('talking');
    pet.setSpeaking(false);
    expect(pet.tick(200).frame.mode).toBe('idle');
  });
});

describe('PetBehavior on the desktop floor', () => {
  // Random 0.99: longest pause (20 s), then the last weighted action (walk), to the right.
  it('walks along the floor, turned into the walking direction', () => {
    const pet = new PetBehavior(0, fixed(0.99));
    const { frame } = run(pet, 0, 21_000);
    expect(frame).toMatchObject({ mode: 'walking', walk: 1 });
    expect(frame.turn).toBeGreaterThan(0);
  });

  it('turns around at a wall', () => {
    const pet = new PetBehavior(0, fixed(0.99));
    run(pet, 0, 21_000);
    pet.bumped(1);
    const { frame } = pet.tick(21_100);
    expect(frame.walk).toBe(-1);
    expect(frame.turn).toBeLessThan(0);
  });

  it('sits on a window edge only with a sitting motion', () => {
    // Random 0.99 picks the last weighted action: sit once it is possible.
    const without = new PetBehavior(0, fixed(0.99));
    without.setOnWindow(true);
    expect(run(without, 0, 21_000).frame.mode).toBe('walking');

    const pet = new PetBehavior(0, fixed(0.99));
    pet.setOnWindow(true);
    pet.setSitMotion(true);
    const { frame } = run(pet, 0, 21_000);
    expect(frame).toMatchObject({ mode: 'sitting', loop: 'sit', walk: 0 });
    // Its window goes away: it stops sitting.
    pet.setOnWindow(false);
    expect(pet.tick(21_100).frame.loop).not.toBe('sit');
  });

  it('sits down on the ground now and then when the figure can (VRM pose, no motion needed)', () => {
    // Random 0.99 picks the last possible weighted action: sitting on the ground.
    const pet = new PetBehavior(0, fixed(0.99));
    pet.setFloorSit(true);
    const { frame } = run(pet, 0, 21_000);
    expect(frame).toMatchObject({ mode: 'sitting', seat: 'floor', loop: null, walk: 0 });
    // Seated it turns to one side (seen in profile).
    expect(Math.abs(frame.turn)).toBeCloseTo(SIT_TURN);
    // Another figure that cannot sit on the ground: it gets up (and goes on with something else).
    pet.setFloorSit(false);
    expect(pet.tick(21_100).frame.seat).toBeNull();
  });

  it('follows the posture chosen in the menu', () => {
    // Sitting stays, also while it talks; standing never walks or sits by itself.
    const seated = new PetBehavior(0, fixed(0.99));
    seated.setFloorSit(true);
    seated.setPose('sit');
    expect(run(seated, 0, 21_000).frame).toMatchObject({ seat: 'floor', walk: 0 });
    seated.setSpeaking(true);
    expect(seated.tick(21_100).frame).toMatchObject({ mode: 'talking', seat: 'floor' });

    const standing = new PetBehavior(0, fixed(0.99));
    standing.setFloorSit(true);
    standing.setPose('stand');
    const frames = Array.from({ length: 60 }, (_, i) => standing.tick(i * 1000).frame);
    expect(frames.some((f) => f.seat || f.walk !== 0)).toBe(false);

    // Back to "by itself": it may sit down again.
    standing.setPose('auto');
    expect(run(standing, 60_000, 90_000).frame.seat).toBe('floor');
  });

  it('sits on a window edge with the legs hanging (own pose), also without a sitting motion', () => {
    const pet = new PetBehavior(0, fixed(0.99));
    pet.setFloorSit(true);
    pet.setOnWindow(true);
    expect(run(pet, 0, 21_000).frame).toMatchObject({ mode: 'sitting', seat: 'edge', loop: null });
    // Its window goes away: no longer on an edge (on the ground it may sit down anew).
    pet.setOnWindow(false);
    expect(pet.tick(21_100).frame.seat).not.toBe('edge');
  });

  it('walks to the corner of the window first and sits there facing outward', () => {
    const pet = new PetBehavior(0, fixed(0.99));
    pet.setFloorSit(true);
    pet.setOnWindow(true);
    pet.setCorner({ toward: 1, outward: 1 });
    pet.setPose('sit');
    // Seated by the menu in the middle of the window: it walks to the right end first.
    expect(pet.tick(100).frame).toMatchObject({ mode: 'walking', walk: 1, seat: null });
    // At the seat (a thigh inside the end) it sits, turned outward.
    pet.setCorner({ toward: 0, outward: 1 });
    const frame = pet.tick(1600).frame;
    expect(frame).toMatchObject({ seat: 'edge', walk: 0 });
    expect(frame.turn).toBeGreaterThan(1);
    // Coasted a step past the seat: it sits there all the same, still facing out (right).
    const past = new PetBehavior(0, fixed(0.99));
    past.setFloorSit(true);
    past.setOnWindow(true);
    past.setCorner({ toward: 1, outward: 1 });
    past.setPose('sit');
    past.tick(100);
    past.setCorner({ toward: -1, outward: 1 });
    expect(past.tick(200).frame.turn).toBeGreaterThan(1);
    expect(past.tick(300).frame).toMatchObject({ seat: 'edge', walk: 0 });
    // Already at the left corner: it sits right away, turned to the left.
    const there = new PetBehavior(0, fixed(0.99));
    there.setFloorSit(true);
    there.setOnWindow(true);
    there.setCorner({ toward: 0, outward: -1 });
    there.setPose('sit');
    const seated = there.tick(100).frame;
    expect(seated.seat).toBe('edge');
    expect(seated.turn).toBeLessThan(-1);
  });

  it('picks random sitting postures for floor and edge and shifts pose on long sits', () => {
    const seenFloor = new Set<string>();
    const seenEdge = new Set<string>();
    for (const roll of [0.05, 0.35, 0.65, 0.92]) {
      const floorPet = new PetBehavior(0, fixed(roll));
      floorPet.setFloorSit(true);
      floorPet.setPose('sit');
      const floorFrame = floorPet.tick(100).frame;
      expect(floorFrame.seat).toBe('floor');
      expect(FLOOR_SEAT_POSES).toContain(floorFrame.seatPose);
      seenFloor.add(floorFrame.seatPose!);

      const edgePet = new PetBehavior(0, fixed(roll));
      edgePet.setFloorSit(true);
      edgePet.setOnWindow(true);
      edgePet.setPose('sit');
      const edgeFrame = edgePet.tick(100).frame;
      expect(edgeFrame.seat).toBe('edge');
      expect(EDGE_SEAT_POSES).toContain(edgeFrame.seatPose);
      seenEdge.add(edgeFrame.seatPose!);
    }
    expect(seenFloor.size).toBeGreaterThanOrEqual(3);
    expect(seenEdge.size).toBeGreaterThanOrEqual(2);

    // Langer Dauersitz wechselt irgendwann automatisch in eine andere zufällige Haltung.
    let step = 0;
    const shifting = new PetBehavior(0, () => {
      const vals = [0.05, 0.05, 0.05, 0.05, 0.9, 0.9, 0.9, 0.9];
      return vals[step++ % vals.length]!;
    });
    shifting.setFloorSit(true);
    // Only the seat's own changes draw from the scripted sequence.
    shifting.setIdleActions(false);
    shifting.setPose('sit');
    const first = shifting.tick(100).frame.seatPose;
    const later = run(shifting, 200, 75_000).frame.seatPose;
    expect(later).not.toBeNull();
    expect(later).not.toBe(first);
  });

  it('asks for the walking loop while walking', () => {
    const pet = new PetBehavior(0, fixed(0.99));
    expect(run(pet, 0, 21_000).frame.loop).toBe('walk');
  });

  it('does not walk without physics', () => {
    const pet = new PetBehavior(0, fixed(0.99));
    pet.setPhysics(false);
    const { frame } = run(pet, 0, 21_000);
    expect(frame.walk).toBe(0);
  });

  it('falls when it leaves the floor and lands surprised', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setGrounded(false, 100);
    expect(pet.tick(200).frame).toMatchObject({ mode: 'falling', expression: 'surprised', walk: 0 });
    pet.setGrounded(true, 900);
    expect(pet.tick(1000).frame).toMatchObject({ mode: 'reacting', expression: 'surprised', hop: true });
    expect(pet.tick(1700).frame.mode).toBe('idle');
  });

  it('walks to the pointer when called and greets on arrival', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    expect(pet.come(100, -1)).toBe(true);
    expect(pet.coming).toBe(true);
    expect(pet.tick(200).frame).toMatchObject({ mode: 'walking', walk: -1, loop: 'walk' });
    // Idle actions do not replace the walk, even long after the usual walking time.
    expect(pet.tick(15_000).frame.walk).toBe(-1);
    pet.arrived(15_100);
    expect(pet.coming).toBe(false);
    const { frame, cues } = pet.tick(15_200);
    expect(frame).toMatchObject({ walk: 0, hop: true });
    expect(cues).toContainEqual({ kind: 'gesture', role: 'greeting' });
  });

  it('stops at a wall instead of turning around when called', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.come(0, 1);
    pet.bumped(1, 500);
    expect(pet.coming).toBe(false);
    expect(pet.tick(600).frame.walk).toBe(0);
  });

  it('cannot walk over when called without physics or in the air', () => {
    const still = new PetBehavior(0, fixed(0.5));
    still.setPhysics(false);
    expect(still.come(100, 1)).toBe(false);
    const falling = new PetBehavior(0, fixed(0.5));
    falling.setGrounded(false, 50);
    expect(falling.come(100, 1)).toBe(false);
  });

  it('wakes up when called while dozing', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setIdleActions(false);
    expect(pet.tick(DOZE_AFTER_MS + 100).frame.mode).toBe('dozing');
    expect(pet.come(DOZE_AFTER_MS + 200, 1)).toBe(true);
    expect(pet.tick(DOZE_AFTER_MS + 300).frame.mode).toBe('walking');
  });

  it('stays dragged while held in the air and falls after release', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.dragStart(100);
    pet.setGrounded(false, 200);
    expect(pet.tick(300).frame.mode).toBe('dragged');
    pet.dragEnd(400);
    pet.setGrounded(false, 450);
    expect(pet.tick(500).frame.mode).toBe('falling');
  });
});

describe('hands', () => {
  it('a high five delights with a hop and a wave', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.highFive(100);
    const { frame, cues } = pet.tick(200);
    expect(frame).toMatchObject({ mode: 'reacting', expression: 'happy', hop: true });
    expect(cues).toContainEqual({ kind: 'gesture', role: 'greeting' });
    expect(pet.tick(1700).frame.mode).toBe('idle');
  });

  it('holds hands blushing until let go, then goes back to normal', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.holdHand(100);
    // Still holding long after any other reaction would have ended.
    expect(pet.tick(60_000).frame).toMatchObject({ mode: 'reacting', expression: 'blush', gaze: { x: 0, y: -0.45 } });
    pet.releaseHand(60_100);
    expect(pet.tick(60_200).frame).toMatchObject({ mode: 'reacting', expression: 'happy' });
    expect(pet.tick(61_400).frame.mode).toBe('idle');
    // Idle actions come back afterwards.
    expect(run(pet, 61_400, 90_000).frame.mode).not.toBe('reacting');
  });

  it('a drag ends holding hands', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.holdHand(100);
    pet.dragStart(200);
    expect(pet.tick(300).frame.mode).toBe('dragged');
    pet.dragEnd(400);
    expect(pet.tick(2000).frame.mode).toBe('idle');
  });
});

describe('bubbleSide', () => {
  it('leans towards the screen’s middle near an edge', () => {
    expect(bubbleSide(100, 0, 1920)).toBe('right');
    expect(bubbleSide(1800, 0, 1920)).toBe('left');
    expect(bubbleSide(960, 0, 1920)).toBe('center');
  });

  it('counts on the monitor the figure stands on', () => {
    // Second monitor to the right of the first.
    expect(bubbleSide(2000, 1920, 2560)).toBe('right');
    expect(bubbleSide(4400, 1920, 2560)).toBe('left');
    expect(bubbleSide(500, 0, 0)).toBe('center');
  });
});

describe('head zone', () => {
  it('uses the default framing until the figure reports its head', () => {
    expect(headZoneEnd(null)).toBe(HEAD_ZONE_END);
    expect(touchZoneAt(0.3, headZoneEnd(null))).toBe('head');
    expect(touchZoneAt(0.4, headZoneEnd(null))).toBe('body');
  });

  it('follows the figure’s own head line (a chibi head reaches further down)', () => {
    const chibi = headZoneEnd(0.55);
    expect(touchZoneAt(0.5, chibi)).toBe('head');
    expect(touchZoneAt(0.6, chibi)).toBe('body');
  });

  it('moves down while the figure sits lower in the window', () => {
    expect(headZoneEnd(0.34, 0.2)).toBeCloseTo(0.54);
    expect(touchZoneAt(0.45, headZoneEnd(0.34, 0.2))).toBe('head');
  });

  it('puts the eyes a little above the head line', () => {
    expect(eyeLine(HEAD_ZONE_END)).toBeCloseTo(0.272);
    expect(eyeLine(0.5)).toBeLessThan(0.5);
  });
});

describe('bubbleText', () => {
  it('drops markdown marks, think blocks and the emotion tag', () => {
    expect(bubbleText('<think>hmm</think>*lächelt* Hallo **du**!\n\n[emotion: joy]')).toBe('lächelt Hallo du!');
  });

  it('cuts long replies at a word boundary', () => {
    const text = bubbleText(`${'Wort '.repeat(60)}Ende`);
    expect(text.length).toBeLessThanOrEqual(181);
    expect(text.endsWith('Wort…')).toBe(true);
  });

  it('keeps a bubble readable for 4 to 12 seconds', () => {
    expect(bubbleMs('Hi')).toBe(4000);
    expect(bubbleMs('x'.repeat(500))).toBe(12_000);
  });

  it('reports events it may comment on: woken, thrown, landed', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    run(pet, 0, DOZE_AFTER_MS + 1000);
    pet.pointer(DOZE_AFTER_MS + 1100);
    expect(pet.tick(DOZE_AFTER_MS + 1200).cues).toContainEqual({ kind: 'event', event: 'woke' });

    const t = DOZE_AFTER_MS + 5000;
    pet.dragStart(t);
    pet.dragEnd(t + 100);
    expect(pet.tick(t + 200).cues).toContainEqual({ kind: 'event', event: 'thrown' });

    pet.setGrounded(false, t + 300);
    pet.tick(t + 350);
    pet.setGrounded(true, t + 800);
    expect(pet.tick(t + 850).cues).toContainEqual({ kind: 'event', event: 'landed' });
  });
});

describe('hanging and landing', () => {
  const hang = (grip: 'shoulder' | 'hip' | 'feet') => ({ grip, at: { x: -0.05, y: 0.5 }, anchor: { x: 0, y: 0.5 } });
  const hangingPet = (grip: 'shoulder' | 'hip' | 'feet') => {
    const pet = new PetBehavior(0, fixed(0.5));
    pet.setFloorSit(true);
    pet.dragStart(1000, hang(grip));
    return pet;
  };

  it('splits the figure into shoulders, hips and feet', () => {
    expect(gripAt(0.25, 0.2, 0.98)).toBe('shoulder');
    expect(gripAt(0.6, 0.2, 0.98)).toBe('hip');
    expect(gripAt(0.9, 0.2, 0.98)).toBe('feet');
  });

  it('hangs the feet at the top, so the head ends near the floor line', () => {
    const feet = hangAnchor('feet', { x: -0.1, y: 0.9 }, 0.2);
    expect(feet.x).toBe(0);
    expect(feet.y).toBeCloseTo(0.12);
    expect(hangAnchor('shoulder', { x: -0.1, y: 0.3 }, 0.2)).toEqual({ x: -0.1, y: 0.3 });
  });

  it('clamps extreme hang anchors so upturned toes and dangling legs stay inside the window', () => {
    expect(hangAnchor('feet', { x: -0.2, y: 0.9 }, 0.05).y).toBeCloseTo(0.1);
    expect(hangAnchor('shoulder', { x: -0.8, y: 0.85 }, 0.2)).toEqual({ x: -0.35, y: 0.36 });
    expect(hangAnchor('hip', { x: 0.4, y: 0.9 }, 0.2)).toEqual({ x: 0, y: 0.55 });
  });

  it('keeps hanging through the fall and lands on the head when held by the feet', () => {
    const pet = hangingPet('feet');
    expect(pet.tick(1100).frame.hang?.grip).toBe('feet');
    pet.dragEnd(1200);
    pet.setGrounded(false, 1250);
    expect(pet.tick(1300).frame.hang?.grip).toBe('feet');
    pet.setGrounded(true, 1900);
    const { frame, cues } = pet.tick(2000);
    expect(frame.hang).toBeNull();
    expect(frame.recover?.kind).toBe('head');
    expect(frame.hop).toBe(false);
    expect(cues).toContainEqual({ kind: 'event', event: 'landed' });
    expect(cues.some((cue) => cue.kind === 'gesture')).toBe(false);
    // Rubbing its head looks sad; afterwards it is itself again.
    expect(pet.tick(3500).frame.expression).toBe('sad');
    expect(pet.tick(1900 + RECOVER_MS('head') + 100).frame.recover).toBeNull();
  });

  it('turns sideways folded over the hand and lands on its backside', () => {
    const pet = hangingPet('hip');
    expect(Math.abs(pet.tick(1100).frame.turn)).toBeGreaterThan(1);
    pet.dragEnd(1200);
    pet.setGrounded(false, 1250);
    pet.setGrounded(true, 1600);
    expect(pet.tick(1700).frame.recover?.kind).toBe('back');
  });

  it('lands softly on the feet after a short drop from the shoulders', () => {
    const pet = hangingPet('shoulder');
    pet.dragEnd(1200);
    pet.setGrounded(false, 1250);
    pet.setGrounded(true, 1450);
    const { frame } = pet.tick(1500);
    expect(frame.recover).toBeNull();
    expect(frame.hang).toBeNull();
  });

  it('drops out of the hanging pose when let go on the ground', () => {
    const pet = hangingPet('feet');
    pet.dragEnd(1200);
    expect(pet.tick(1300).frame.hang?.grip).toBe('feet');
    expect(pet.tick(1600).frame.recover?.kind).toBe('head');
  });

  it('does not hang figures without the pose', () => {
    const pet = new PetBehavior(0, fixed(0.5));
    expect(pet.canHang).toBe(false);
  });
});
