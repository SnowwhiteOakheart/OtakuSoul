// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);
import { api } from '../services/api';
import { AutostartToggle } from '../components/settings/AutostartToggle';
import { useWindowShown } from '../hooks/useWindowShown';
import { isWindowShown } from '../services/windowShown';
import { useAppStore } from '../store/useAppStore';
import { resetApiMocks } from './mockApi';

beforeEach(() => {
  resetApiMocks();
  useAppStore.setState({ appLanguage: 'en' });
});

describe('start with Windows', () => {
  it('shows what the system says and switches it', async () => {
    vi.mocked(api.autostartState).mockResolvedValue(false);
    vi.mocked(api.setAutostart).mockResolvedValue(true);
    render(<AutostartToggle />);
    const toggle = await screen.findByRole('switch', { name: /Start with Windows/ });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    await userEvent.click(toggle);
    expect(api.setAutostart).toHaveBeenCalledWith(true);
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
    // Switched off in the Task Manager.
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'));
  });

  it('is not there where the system does not offer it', async () => {
    vi.mocked(api.autostartState).mockResolvedValue(null);
    const { container } = render(<AutostartToggle />);
    await act(async () => {});
    expect(container.innerHTML).toBe('');
  });

  it('learns at the start that the window is in the tray', async () => {
    vi.mocked(api.onMainWindowShown).mockResolvedValue(() => {});
    vi.mocked(api.isMainWindowShown).mockResolvedValue(false);
    const { unmount } = renderHook(() => useWindowShown());
    await waitFor(() => expect(isWindowShown()).toBe(false));
    unmount();
    expect(isWindowShown()).toBe(true);
  });
});
