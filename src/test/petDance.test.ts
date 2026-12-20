import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);
import { AvatarMotionPlayer } from '../components/avatar/vrmMotions';
import { PetBehavior } from '../components/companion/petBehavior';
import type { MotionRole } from '../utils/avatarGestures';
import { danceLabel, DanceFollower, danceMs, type DanceCall } from '../utils/dances';

const clip = (name: string, seconds: number) =>
  new THREE.AnimationClip(name, seconds, [new THREE.NumberKeyframeTrack('.position[x]', [0, seconds], [0, 1])]);

const playerWith = (...dances: THREE.AnimationClip[]) => {
  const player = new AvatarMotionPlayer(new THREE.Object3D());
  const played: string[] = [];
  player.watchLoops((name) => played.push(name));
  player.setClips(new Map<MotionRole, THREE.AnimationClip[]>([['idle', [clip('idle', 2)]], ['dance', dances]]));
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.1) player.update(0.1);
  };
  return { player, played, run };
};

afterEach(() => vi.restoreAllMocks());

describe('dances of a figure', () => {
  it('change at the end of a round while nothing was chosen', () => {
    const { player, played, run } = playerWith(clip('a', 5), clip('b', 5));
    expect(player.dances).toEqual([{ name: 'a', seconds: 5 }, { name: 'b', seconds: 5 }]);
    player.setLoopState('dance');
    run(14);
    expect(played).toHaveLength(1);
    run(8);
    expect(played).toHaveLength(2);
    expect(played[1]).not.toBe(played[0]);
  });

  it('leave a very long one in the middle', () => {
    const { player, played, run } = playerWith(clip('a', 200), clip('b', 200));
    player.setLoopState('dance');
    run(70);
    expect(played).toHaveLength(1);
    run(10);
    expect(played).toHaveLength(2);
  });

  it('stay with the chosen one, until another is asked for', () => {
    const { player, played, run } = playerWith(clip('a', 5), clip('b', 5), clip('c', 5));
    player.setDance('b');
    player.setLoopState('dance');
    run(100);
    expect(played).toEqual(['b']);
    player.setDance('c');
    expect(played).toEqual(['b', 'c']);
    // The choice ran out: the running dance is left alone.
    player.setDance(null, false);
    expect(played).toHaveLength(2);
    player.setDance(null);
    expect(played).toHaveLength(3);
    expect(played[2]).not.toBe('c');
    player.setLoopState(null);
    expect(played[3]).toBe('');
  });

  it('go on with a single one', () => {
    const { player, played, run } = playerWith(clip('a', 5));
    player.setLoopState('dance');
    run(100);
    expect(played).toEqual(['a']);
  });

  it('last whole rounds, have readable names', () => {
    expect(danceMs(null)).toBe(60_000);
    expect(danceMs({ name: 'a', seconds: 12 })).toBe(36_000);
    expect(danceMs({ name: 'a', seconds: 180 })).toBe(180_000);
    expect(danceMs({ name: 'a', seconds: 900 })).toBe(300_000);
    expect(danceMs({ name: 'a', seconds: 0 })).toBe(60_000);
    expect(danceLabel('ual_dance.vrma')).toBe('Dance');
    expect(danceLabel('Hip_Hop-Dancing.fbx')).toBe('Hip Hop Dancing');
    expect(danceLabel('.vmd')).toBe('.vmd');
  });
});

describe('two figures dancing together', () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => void vi.useRealTimers());
  const step = (seconds: number, ...players: { player: AvatarMotionPlayer; speed?: number }[]) => {
    for (let t = 0; t < seconds - 1e-9; t += 0.05) {
      vi.advanceTimersByTime(50);
      for (const { player, speed = 1 } of players) player.update(0.05 * speed);
    }
  };
  /** How far apart the two are in their round (s). */
  const apart = (a: AvatarMotionPlayer, b: AvatarMotionPlayer, length: number) => {
    const gap = Math.abs(a.beat()!.at - b.beat()!.at) / 1000 % length;
    return Math.min(gap, length - gap);
  };

  it('play the same clip in step, whatever the second one would have chosen', () => {
    const lead = playerWith(clip('a', 5), clip('b', 4));
    const guest = playerWith(clip('a', 5), clip('b', 4));
    lead.player.setDance('b');
    lead.player.setLoopState('dance');
    step(1.5, lead);
    guest.player.setDance('a');
    guest.player.setLoopState('dance');
    guest.player.follow(lead.player.beat());
    expect(guest.played.at(-1)).toBe('b');
    step(0.1, lead, guest);
    expect(apart(lead.player, guest.player, 4)).toBeLessThan(0.06);
    // No change of its own while it follows, however long it goes on.
    for (let i = 0; i < 100; i += 1) {
      step(1, lead, guest);
      guest.player.follow(lead.player.beat());
    }
    expect(guest.player.beat()!.clip).toBe('b');
    expect(apart(lead.player, guest.player, 4)).toBeLessThan(0.06);
  });

  it('keep the beat although one of them runs a little slow', () => {
    const lead = playerWith(clip('a', 5));
    const guest = playerWith(clip('a', 5));
    for (const { player } of [lead, guest]) player.setLoopState('dance');
    for (let i = 0; i < 60; i += 1) {
      guest.player.follow(lead.player.beat());
      step(0.5, lead, { ...guest, speed: 0.95 });
    }
    expect(apart(lead.player, guest.player, 5)).toBeLessThan(0.06);
  });

  it('dance a dance of their own where the other one’s is missing', () => {
    const guest = playerWith(clip('mine', 5));
    guest.player.setLoopState('dance');
    guest.player.follow({ clip: 'a', at: Date.now() });
    step(2, guest);
    expect(guest.played).toEqual(['mine']);
  });

  it('go on in step after a word, but begin a newly chosen dance at its start', () => {
    const { player } = playerWith(clip('a', 8));
    player.setDance('a');
    player.setLoopState('dance');
    step(2, { player });
    const before = player.beat()!.at;
    player.setLoopState(null);
    step(1, { player });
    player.setLoopState('dance');
    expect(player.beat()!.at % 8000).toBeCloseTo(before % 8000, -2);
    player.setLoopState(null);
    player.setDance('a');
    player.setLoopState('dance');
    expect(player.beat()!.at).toBe(Date.now());
  });

  it('the guest joins a dance on request, sits out when told, and joins the next one', () => {
    const guest = new PetBehavior(0, () => 0.5);
    const { player } = playerWith(clip('a', 5));
    const follower = new DanceFollower();
    const asked: DanceCall = { dancing: true, asked: true, beat: { clip: 'a', at: 0 } };
    const still: DanceCall = { dancing: false, asked: false, beat: null };
    let now = 0;
    const run = (call: DanceCall, ms: number) => {
      let loop = null;
      for (const end = now + ms; now < end; now += 250) {
        follower.hear(now, call, guest, player);
        loop = guest.tick(now).frame.loop;
      }
      return loop;
    };
    expect(run(asked, 10_000)).toBe('dance');
    // While the pet says something in between, the guest dances on.
    expect(run({ ...asked, beat: null }, 3000)).toBe('dance');
    guest.stopDance(now);
    expect(run(asked, 5000)).not.toBe('dance');
    expect(run(still, 500)).not.toBe('dance');
    expect(run(asked, 1000)).toBe('dance');
    expect(run(still, 500)).not.toBe('dance');
    // Told to stop while music plays: the guest, who hears it too, stops as well, until the next dance.
    guest.setMusic(true);
    expect(run(still, 1000)).toBe('dance');
    expect(run({ ...still, still: true }, 2000)).not.toBe('dance');
    expect(run(asked, 1000)).toBe('dance');
    guest.setMusic(false);
    expect(run(still, 1000)).not.toBe('dance');
    // The pet is gone in the middle of it: the guest ends its dance by itself.
    expect(run(asked, 1000)).toBe('dance');
    guest.tick(now + 2000);
    expect(guest.danceAsked).toBe(false);
  });
});

describe('PetBehavior asked to dance', () => {
  const run = (pet: PetBehavior, from: number, to: number) => {
    let last = pet.tick(from);
    for (let now = from; now <= to; now += 100) last = pet.tick(now);
    return last;
  };

  it('dances without music for as long as asked, and nothing else starts', () => {
    const pet = new PetBehavior(0, () => 0);
    expect(pet.dance(0, 240_000)).toBe(true);
    for (let now = 0; now < 240_000; now += 100) expect(pet.tick(now).frame).toMatchObject({ loop: 'dance', walk: 0, expression: 'happy' });
    expect(pet.tick(240_000).frame.loop).toBeNull();
    expect(pet.wantsDance).toBe(false);
  });

  it('answers in between and dances on', () => {
    const pet = new PetBehavior(0, () => 0.5);
    pet.dance(0, 30_000);
    pet.say(5000, 2000);
    expect(pet.tick(5000).frame.loop).toBe('talk');
    expect(run(pet, 5100, 8000).frame.loop).toBe('dance');
  });

  it('gets up for it when it is told to sit, and sits down again', () => {
    const pet = new PetBehavior(0, () => 0.5);
    pet.setFloorSit(true);
    pet.setPose('sit');
    expect(pet.tick(100).frame.seat).toBe('floor');
    pet.dance(200, 1000);
    expect(pet.tick(300).frame).toMatchObject({ seat: null, loop: 'dance' });
    expect(pet.tick(1300).frame.seat).toBe('floor');
  });

  it('stops when told, sitting out the music that plays; the next one moves it again', () => {
    const pet = new PetBehavior(0, () => 0.5);
    pet.setIdleActions(false);
    pet.setMusic(true);
    expect(pet.tick(100).frame.loop).toBe('dance');
    pet.stopDance(200);
    expect(pet.tick(300).frame).toMatchObject({ loop: null, expression: 'relaxed' });
    // A quiet passage or the gap between two songs is no new music.
    pet.setMusic(false);
    run(pet, 400, 5000);
    pet.setMusic(true);
    expect(pet.tick(5100).frame.loop).toBeNull();
    pet.setMusic(false);
    run(pet, 5200, 27_000);
    pet.setMusic(true);
    expect(pet.tick(27_100).frame.loop).toBe('dance');
  });

  it('keeps the choice over a short pause of the music', () => {
    const pet = new PetBehavior(0, () => 0.5);
    pet.setIdleActions(false);
    pet.setMusic(true);
    run(pet, 0, 1000);
    pet.setMusic(false);
    run(pet, 1100, 5000);
    expect(pet.danceOver(5000)).toBe(false);
    run(pet, 5100, 22_000);
    expect(pet.danceOver(22_000)).toBe(true);
    pet.setMusic(true);
    pet.tick(22_100);
    pet.stopDance(22_200);
    expect(pet.danceOver(22_200)).toBe(true);
  });

  it('leaves the dance for a ball the user throws', () => {
    const pet = new PetBehavior(0, () => 0.5);
    pet.dance(0, 60_000);
    pet.tick(100);
    expect(pet.fetch(200, [], 900, 300)).toBe(true);
    const cues = [300, 400, 500].flatMap((now) => pet.tick(now).cues);
    expect(cues).toContainEqual({ kind: 'walkTo', x: 900 });
  });

  it('does not dance while carried, and carrying it off ends the dance', () => {
    const pet = new PetBehavior(0, () => 0.5);
    pet.setIdleActions(false);
    pet.dragStart(100);
    expect(pet.dance(200, 1000)).toBe(false);
    pet.dragEnd(300);
    run(pet, 300, 3000);
    expect(pet.dance(3000, 60_000)).toBe(true);
    pet.dragStart(4000);
    pet.tick(4100);
    pet.dragEnd(4200);
    expect(run(pet, 4300, 8000).frame.loop).toBeNull();
  });
});
