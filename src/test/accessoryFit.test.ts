// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_FIT,
  loadAccessoryFit,
  onWornAccessoriesChange,
  sanitizeFit,
  saveAccessoryFit,
} from '../services/desktopPet';

describe('Sitz des Zubehörs je Figur', () => {
  beforeEach(() => localStorage.clear());

  it('liefert ohne Eintrag den modellierten Sitz', () => {
    expect(loadAccessoryFit('a.vrm', 'hat')).toEqual(DEFAULT_FIT);
  });

  it('merkt sich den Sitz je Figur und Teil und meldet die Änderung', () => {
    const heard = vi.fn();
    const stop = onWornAccessoriesChange(heard);
    saveAccessoryFit('a.pmx', 'hat', { lift: -0.4, forward: 0.1, size: 1.3 });
    stop();
    expect(loadAccessoryFit('a.pmx', 'hat')).toEqual({ lift: -0.4, forward: 0.1, size: 1.3 });
    expect(loadAccessoryFit('a.pmx', 'halo')).toEqual(DEFAULT_FIT);
    expect(loadAccessoryFit('b.vrm', 'hat')).toEqual(DEFAULT_FIT);
    expect(heard).toHaveBeenCalledWith('a.pmx');
  });

  it('entfernt den Eintrag, wenn der Sitz zurückgesetzt wird', () => {
    saveAccessoryFit('a.vrm', 'hat', { lift: 0.5, forward: 0, size: 1 });
    saveAccessoryFit('a.vrm', 'hat', DEFAULT_FIT);
    expect(localStorage.getItem('otakusoul.desktopPetAccessoryFit')).toBe('{}');
  });

  it('begrenzt unsinnige Werte', () => {
    expect(sanitizeFit({ lift: 9, forward: -9, size: 'groß' })).toEqual({ lift: 1.5, forward: -0.6, size: 1 });
    expect(sanitizeFit(null)).toEqual(DEFAULT_FIT);
  });
});
