import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);
import { AvatarMotionPlayer } from '../components/avatar/vrmMotions';
import { PetBehavior } from '../components/companion/petBehavior';
import type { MotionRole } from '../utils/avatarGestures';
import { danceLabel, danceMs } from '../utils/dances';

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
