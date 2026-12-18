import { describe, expect, it } from 'vitest';
import { resolveVrmPath, usesVrm } from '../components/avatars/avatarMatch';
import type { CharacterProfile } from '../types';

const character = (custom_vrm: string) => ({ card: { data: { extensions: { custom_vrm } } } }) as unknown as CharacterProfile;
const at = (...paths: string[]) => paths.map((path) => ({ path }));

describe('the 3D model a card names', () => {
  it('is found wherever the hub saved it', () => {
    const own = character('vrm/Finn Flinkfuß.vrm');
    const saved = 'C:\\Users\\a\\avatars\\Finn Flinkfuß.vrm';
    expect(usesVrm(own, { path: saved })).toBe(true);
    expect(resolveVrmPath(own, at('/x/Seed-san.vrm', saved), '/x/Seed-san.vrm')).toBe(saved);
    expect(resolveVrmPath(own, at('/x/Seed-san.vrm'), '/x/Seed-san.vrm')).toBe('/x/Seed-san.vrm');
  });

  it('prefers the exact place and keeps full paths apart', () => {
    expect(resolveVrmPath(character('vrm/A.vrm'), at('/user/avatars/A.vrm', '/app/vrm/A.vrm'), null)).toBe('/app/vrm/A.vrm');
    expect(usesVrm(character('C:/one/A.vrm'), { path: 'C:/two/A.vrm' })).toBe(false);
    expect(usesVrm(character('vroid:12'), { path: 'C:/two/12' })).toBe(false);
    expect(usesVrm(character(''), { path: 'C:/two/A.vrm' })).toBe(false);
  });
});

describe('a VRoid Hub model', () => {
  it('is only shown while it is listed (signed in)', () => {
    expect(resolveVrmPath(character(''), at('vroid:7', '/x/A.vrm'), 'vroid:7')).toBe('vroid:7');
    expect(resolveVrmPath(character('vroid:7'), at('vroid:7'), null)).toBe('vroid:7');
  });

  it('as the default does not stand in for others once signed out', () => {
    expect(resolveVrmPath(character(''), at('/x/A.vrm', '/x/B.vrm'), 'vroid:7')).toBe('/x/A.vrm');
    expect(resolveVrmPath(character('vrm/Missing.vrm'), at('/x/A.vrm'), 'vroid:7')).toBe('/x/A.vrm');
    expect(resolveVrmPath(character('vrm/B.vrm'), at('/x/A.vrm', '/x/B.vrm'), 'vroid:7')).toBe('/x/B.vrm');
    expect(resolveVrmPath(character(''), [], 'vroid:7')).toBe('');
    expect(resolveVrmPath(character('vroid:7'), [], null)).toBe('');
  });

  it('as a character’s own model gets a stand-in once signed out', () => {
    expect(resolveVrmPath(character('vroid:7'), at('/x/A.vrm'), null)).toBe('/x/A.vrm');
    expect(resolveVrmPath(character('vroid:7'), at('vroid:8', '/x/B.vrm'), null)).toBe('/x/B.vrm');
    expect(resolveVrmPath(character('vroid:7'), at('/x/A.vrm', '/x/B.vrm'), '/x/B.vrm')).toBe('/x/B.vrm');
  });
});
