import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);

import { api } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { resetApiMocks } from './mockApi';
import { resolveExperienceLevel } from '../utils/experienceLevel';

const initial = useAppStore.getState();

beforeEach(() => {
  resetApiMocks();
  useAppStore.setState({ ...initial, settingsLoaded: true }, true);
});

describe('experience level', () => {
  it('follows expert mode for settings from before the levels', () => {
    expect(resolveExperienceLevel('', false)).toBe('normal');
    expect(resolveExperienceLevel(undefined, true)).toBe('pro');
    expect(resolveExperienceLevel('beginner', false)).toBe('beginner');
    // Expert mode wins over a level that disagrees.
    expect(resolveExperienceLevel('beginner', true)).toBe('pro');
    expect(resolveExperienceLevel('pro', false)).toBe('normal');
  });

  it('keeps expert mode and level in step', () => {
    const store = useAppStore.getState();
    store.setExperienceLevel('pro');
    expect(useAppStore.getState().expertMode).toBe(true);
    store.setExpertMode(false);
    expect(useAppStore.getState().experienceLevel).toBe('normal');
    store.setExperienceLevel('beginner');
    store.setExpertMode(false);
    expect(useAppStore.getState().experienceLevel).toBe('beginner');
    store.setExpertMode(true);
    expect(useAppStore.getState().experienceLevel).toBe('pro');
    expect(api.saveSettings).toHaveBeenLastCalledWith(expect.objectContaining({ expert_mode: true, experience_level: 'pro' }));
  });
});
