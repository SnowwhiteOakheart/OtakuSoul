// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);
import { api } from '../services/api';
import { AccessoryPicker } from '../components/avatars/AccessoryPicker';
import { AccessoryShelf } from '../components/hub/AccessoryShelf';
import { loadWornAccessories, saveWornAccessories } from '../services/desktopPet';
import { useAppStore } from '../store/useAppStore';
import type { AccessoryItem } from '../types/generated/AccessoryItem';
import { resetApiMocks } from './mockApi';

const MODEL = 'C:/models/figure.vrm';
const hat = { id: 'witch-hat', name: 'Witch hat', author: 'A', license: 'CC0', license_url: '', size_bytes: 2048, path: 'C:/hat.glb' } as AccessoryItem;

beforeEach(() => {
  localStorage.clear();
  resetApiMocks();
  vi.mocked(api.getAccessories).mockResolvedValue([hat]);
  useAppStore.setState({ appLanguage: 'en', activeCharacter: null, activeVrmPath: MODEL });
});

describe('accessories in the hub', () => {
  it('are put on and taken off where they were loaded', async () => {
    const user = userEvent.setup();
    render(<AccessoryShelf />);
    await user.click(await screen.findByRole('button', { name: 'Put on “Witch hat”' }));
    expect(loadWornAccessories(MODEL)).toEqual(['witch-hat']);
    await user.click(screen.getByRole('button', { name: 'Take off “Witch hat”' }));
    expect(loadWornAccessories(MODEL)).toEqual([]);
  });

  it('come off every figure when deleted', async () => {
    saveWornAccessories(MODEL, ['halo', 'witch-hat']);
    saveWornAccessories('other.glb', ['witch-hat']);
    render(<AccessoryShelf />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Remove “Witch hat”' }));
    expect(api.deleteAccessory).toHaveBeenCalledWith('witch-hat');
    expect(loadWornAccessories(MODEL)).toEqual(['halo']);
    expect(loadWornAccessories('other.glb')).toEqual([]);
  });

  it('cannot be put on a figure without a 3D model', async () => {
    useAppStore.setState({ activeVrmPath: '' });
    render(<AccessoryShelf />);
    expect(await screen.findByText(/has no 3D model/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Put on/ })).toBeNull();
  });
});

describe('accessory picker', () => {
  it('takes everything off with one click', async () => {
    saveWornAccessories(MODEL, ['witch-hat']);
    render(<AccessoryPicker modelPath={MODEL} />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Take off accessories' }));
    expect(loadWornAccessories(MODEL)).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Take off accessories' })).toBeNull();
  });
});
