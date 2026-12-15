// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }));

import { api } from '../services/api';
import { VroidHubPanel } from '../components/avatars/VroidHubPanel';
import { resetApiMocks } from './mockApi';
import type { VroidModel } from '../types/generated/VroidModel';

const model = (id: string, own: boolean): VroidModel => ({
  id,
  name: own ? 'Eigene Mika' : 'Gelikte Rin',
  character_name: '',
  author_name: own ? 'Ich' : 'Jemand',
  portrait_url: null,
  page_url: `https://hub.vroid.com/characters/x/models/${id}`,
  own,
  vrm_version: '1.0',
  size_mb: 12,
  conditions: [{ label: 'avatarUse', value: 'allow' }],
  credit_required: false,
  added: false,
});

beforeEach(() => {
  resetApiMocks();
  vi.mocked(api.vroidStatus).mockResolvedValue({
    configured: true,
    account: { id: '1', name: 'Tester', icon: null },
    cache_available: true,
  } as never);
  vi.mocked(api.vroidModels).mockResolvedValue([model('own', true), model('liked', false)]);
  vi.mocked(api.vroidAddModel).mockResolvedValue({ path: 'vroid:liked' } as never);
});

async function showModels() {
  render(<VroidHubPanel onAdded={vi.fn()} />);
  const load = await screen.findByRole('button', { name: /Modelle anzeigen/ });
  await act(async () => fireEvent.click(load));
  await screen.findByText('Gelikte Rin');
}

describe('VroidHubPanel', () => {
  it('shows the conditions of use of a liked model before adding it', async () => {
    await showModels();
    fireEvent.click(document.querySelector('[data-vroid-add="liked"]')!);
    expect(api.vroidAddModel).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Model Data Conditions of Use');
    expect(dialog).toHaveTextContent('Avatar use');

    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.vroidAddModel).not.toHaveBeenCalled();

    fireEvent.click(document.querySelector('[data-vroid-add="liked"]')!);
    await act(async () => fireEvent.click(document.querySelector('[data-vroid-confirm-add]')!));
    expect(api.vroidAddModel).toHaveBeenCalledWith('liked');
  });

  it('adds an own model without asking', async () => {
    await showModels();
    await act(async () => fireEvent.click(document.querySelector('[data-vroid-add="own"]')!));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.vroidAddModel).toHaveBeenCalledWith('own');
  });
});
