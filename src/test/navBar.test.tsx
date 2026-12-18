// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);
import { api } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { NavRail } from '../components/nav/NavRail';
import { TopNav } from '../components/nav/TopNav';
import { GeneralSettings } from '../components/settings/sections/GeneralSettings';
import { resetApiMocks } from './mockApi';

const initial = useAppStore.getState();
const bar = () => screen.getByRole('navigation');
const tab = (name: string) => [...bar().querySelectorAll('button')].find((b) => b.textContent === name)!;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  resetApiMocks();
  vi.useFakeTimers();
  useAppStore.setState({ ...initial, appLanguage: 'de', settingsLoaded: true, activeTab: 'home' }, true);
});
afterEach(() => vi.useRealTimers());

describe.each([['Glow', NavRail], ['Pop', TopNav]] as const)('navigation bar in %s', (_style, Bar) => {
  it('opens on hover after a moment and closes again', () => {
    render(<Bar />);
    expect(bar()).toHaveAttribute('data-nav-expanded', 'false');
    fireEvent.pointerEnter(bar());
    expect(bar()).toHaveAttribute('data-nav-expanded', 'false');
    wait(150);
    expect(bar()).toHaveAttribute('data-nav-expanded', 'true');
    fireEvent.pointerLeave(bar());
    wait(250);
    expect(bar()).toHaveAttribute('data-nav-expanded', 'false');
  });

  it('closes once a view is chosen', () => {
    render(<Bar />);
    fireEvent.pointerEnter(bar());
    wait(150);
    fireEvent.click(tab('Charaktere'));
    expect(bar()).toHaveAttribute('data-nav-expanded', 'false');
  });

  it('stays small when hover is switched off', () => {
    useAppStore.setState({ navHover: false });
    render(<Bar />);
    fireEvent.pointerEnter(bar());
    wait(1000);
    expect(bar()).toHaveAttribute('data-nav-expanded', 'false');
    expect(bar()).toHaveAttribute('data-nav-mode', 'compact');
  });

  it('is pinned and saved by the pin, and goes back to the behaviour from before', () => {
    useAppStore.setState({ navHover: false });
    render(<Bar />);
    fireEvent.click(screen.getByRole('button', { name: 'Navigationsleiste anheften' }));
    expect(bar()).toHaveAttribute('data-nav-mode', 'pinned');
    expect(api.saveSettings).toHaveBeenLastCalledWith(expect.objectContaining({ nav_pinned: true, nav_hover: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Navigationsleiste lösen' }));
    expect(bar()).toHaveAttribute('data-nav-mode', 'compact');
  });

  it.each([true, false])('keeps name and tooltip of every tab (pinned: %s)', (navPinned) => {
    useAppStore.setState({ navPinned });
    render(<Bar />);
    expect(tab('Charaktere')).toHaveAttribute('title', expect.stringMatching(/^Charaktere/));
    expect(tab('Start')).toHaveAttribute('aria-current', 'page');
    const label = tab('Charaktere').querySelector('span')!;
    expect(label.classList.contains('sr-only')).toBe(!navPinned);
    fireEvent.click(tab('Charaktere'));
    expect(useAppStore.getState().activeTab).toBe('characters');
  });
});

it('chooses the behaviour in the settings', () => {
  render(<GeneralSettings />);
  const option = (name: string) => screen.getByRole('button', { name });
  expect(option('Beim Darüberfahren')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(option('Angeheftet'));
  expect(useAppStore.getState()).toMatchObject({ navPinned: true, navHover: true });
  fireEvent.click(option('Klein'));
  expect(useAppStore.getState()).toMatchObject({ navPinned: false, navHover: false });
});
