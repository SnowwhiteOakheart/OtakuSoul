// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { FlatSway } from '../components/avatar/flatSway';
import { coversPoint, shapeFromAlpha } from '../components/avatar/pictureShape';
import { PictureSaver } from '../hooks/useDesktopPetBridge';
import { loadPetPrefs, petFigurePath, petFigurePaths, petPicture, type PetState } from '../services/desktopPet';

const all = {
  characterId: 'ayu',
  modelPath: 'C:/m/Girl.vrm',
  live2dPath: 'C:/m/haru.model3.json',
  pictures: { base: 'n.png', moods: { happy: 'h.png' } },
};

describe('kind of pet figure', () => {
  beforeEach(() => localStorage.clear());

  it('stays the 3D model until another kind is chosen, for this character only', () => {
    expect(petFigurePath(all, { figures: {} })).toBe(all.modelPath);
    expect(petFigurePath(all, { figures: { ayu: 'live2d' } })).toBe(all.live2dPath);
    expect(petFigurePath(all, { figures: { ayu: 'picture' } })).toBe('portrait:ayu');
    expect(petFigurePath({ ...all, characterId: 'mia' }, { figures: { ayu: 'live2d' } })).toBe(all.modelPath);
  });

  it('takes the next kind when the chosen one is missing, and nothing without any', () => {
    expect(petFigurePath({ ...all, live2dPath: '' }, { figures: { ayu: 'live2d' } })).toBe(all.modelPath);
    expect(petFigurePath({ ...all, modelPath: '', live2dPath: '' }, { figures: {} })).toBe('portrait:ayu');
    expect(petFigurePath({ ...all, modelPath: 'C:/m/Aka.inp', live2dPath: '', pictures: null }, { figures: {} })).toBe('');
    expect(petFigurePaths({ ...all, modelPath: 'C:/m/Aka.inp' })['3d']).toBe('');
  });

  it('drops unknown kinds from the stored choice', () => {
    expect(loadPetPrefs().figures).toEqual({});
    localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ figures: { ayu: 'live2d', mia: 'puppet' } }));
    expect(loadPetPrefs().figures).toEqual({ ayu: 'live2d' });
  });

  it('shows the picture of the first face it has one for', () => {
    expect(petPicture(all.pictures, [null, undefined, 'joy', 'happy'])).toBe('h.png');
    expect(petPicture(all.pictures, ['sad'])).toBe('n.png');
  });

  it('sends the pictures once, and again only when they change or are asked for', () => {
    const saver = new PictureSaver();
    const state = all as unknown as PetState;
    expect(saver.pack(state, false)).toMatchObject({ fresh: true, payload: { pictures: all.pictures } });
    const second = saver.pack(state, false);
    expect(second.fresh).toBe(false);
    expect('pictures' in second.payload).toBe(false);
    expect(saver.pack(state, true).payload.pictures).toEqual(all.pictures);
    expect(saver.pack({ ...state, pictures: null }, false)).toMatchObject({ fresh: true, payload: { pictures: null } });
  });
});

describe('shape of a picture', () => {
  // 10 × 10: a body in the middle down to the lower edge.
  const alpha = Array.from({ length: 100 }, (_, i) => (i % 10 >= 3 && i % 10 < 7 && i >= 20 ? 255 : 0));

  it('lets a cut-out figure stand free and take clicks only where it is drawn', () => {
    const shape = shapeFromAlpha(alpha, 10, 10, 500, 500);
    expect(shape.cutout).toMatchObject({ left: 0.3, top: 0.2, right: 0.7, bottom: 1 });
    expect(coversPoint(shape, 0.5, 0.5)).toBe(true);
    expect(coversPoint(shape, 0.1, 0.5)).toBe(false);
    expect(coversPoint(shape, 1, 0.5)).toBe(false);
  });

  it('frames a full picture and an empty one', () => {
    const full = shapeFromAlpha(Array.from({ length: 100 }, () => 255), 10, 10, 500, 500);
    expect(full.cutout).toBeNull();
    expect(coversPoint(full, 0.01, 0.01)).toBe(true);
    expect(shapeFromAlpha([], 10, 10, 500, 500).cutout).toBeNull();
  });
});

describe('sway of a flat figure', () => {
  const run = (sway: FlatSway, seconds: number, dx = 0, dy = 0) =>
    Array.from({ length: Math.round(seconds * 30) }, () => {
      sway.move(dx, dy);
      return sway.step(1 / 30);
    });

  it('rocks from side to side while walking and stands still afterwards', () => {
    const sway = new FlatSway();
    const tilts = run(sway, 3, 0.012).map((pose) => pose.tilt);
    expect(Math.max(...tilts)).toBeGreaterThan(0.02);
    expect(Math.min(...tilts)).toBeLessThan(-0.02);
    const rest = run(sway, 3).at(-1)!;
    expect(Math.abs(rest.tilt)).toBeLessThan(0.002);
    expect(rest.lift).toBeLessThan(0.002);
  });

  it('leans behind when dragged through the air, within bounds', () => {
    const poses = run(new FlatSway(), 1, 0.05, 0.05);
    expect(poses.at(-1)!.tilt).toBeLessThan(-0.05);
    for (const pose of run(new FlatSway(), 1, 3, 3)) expect(Math.abs(pose.tilt)).toBeLessThan(0.3);
  });
});
