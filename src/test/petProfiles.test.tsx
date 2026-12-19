// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}), emitTo: vi.fn(async () => {}) }));
vi.mock('../components/companion/PetFramePreview', () => ({ PetFramePreview: () => null }));
import { emitTo } from '@tauri-apps/api/event';
import { DesktopPetTab } from '../components/companion/tabs/DesktopPetTab';
import { loadPetPrefs, petIsSetUp, savePetPrefs } from '../services/desktopPet';
import { PET_PROFILES, PROFILE_PREFS, profileOf } from '../services/petProfiles';
import { useAppStore } from '../store/useAppStore';
import { resetApiMocks } from './mockApi';

const toggleDesktopPet = vi.fn(async () => true);

beforeEach(() => {
  localStorage.clear();
  resetApiMocks();
  vi.clearAllMocks();
  useAppStore.setState({ appLanguage: 'en', toggleDesktopPet, companionState: null, selectedBackend: 'local', cloudProvider: 'open_router' });
});

describe('pet profiles', () => {
  it('are told apart by the switches alone', () => {
    const own = loadPetPrefs();
    expect(profileOf(own)).toBeNull();
    for (const profile of PET_PROFILES) expect(profileOf({ ...own, ...PROFILE_PREFS[profile] })).toBe(profile);
    expect(profileOf({ ...own, ...PROFILE_PREFS.chatty, commentPrograms: false })).toBeNull();
  });

  it('ask the model only in the chatty one, and leave no switch without what it needs', () => {
    for (const profile of PET_PROFILES) {
      // Worst case before: everything it needs was off.
      const p = { ...loadPetPrefs(), chatBubbles: false, physics: false, innerLife: false, ...PROFILE_PREFS[profile] };
      expect(p.eventRemarks || p.commentPrograms || p.knockMemories).toBe(profile === 'chatty');
      if (p.knockMemories) expect(p.idleActions && p.knocks && p.chatBubbles).toBe(true);
      if (p.thoughts) expect(p.idleActions && p.innerLife && p.chatBubbles).toBe(true);
      if (p.eventRemarks || p.commentPrograms) expect(p.chatBubbles).toBe(true);
      if (p.rideWindows || p.chasePointer) expect(p.physics).toBe(true);
    }
  });

  it('is asked before the first opening, then opens with the choice', async () => {
    const user = userEvent.setup();
    render(<DesktopPetTab />);
    await user.click(screen.getByRole('button', { name: 'Show desktop pet' }));
    expect(toggleDesktopPet).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    await user.click(dialog.querySelector<HTMLElement>('[data-pet-profile="lively"]')!);
    expect(profileOf(loadPetPrefs())).toBe('lively');
    expect(toggleDesktopPet).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    // Not a second time.
    await user.click(screen.getByRole('button', { name: 'Show desktop pet' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens as it comes when the choice is put off, and does not open on Escape', async () => {
    const user = userEvent.setup();
    render(<DesktopPetTab />);
    const show = screen.getByRole('button', { name: 'Show desktop pet' });
    await user.click(show);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toggleDesktopPet).not.toHaveBeenCalled();
    await user.click(show);
    await user.click(screen.getByRole('button', { name: 'Decide later' }));
    expect(toggleDesktopPet).toHaveBeenCalledWith(true);
    expect(petIsSetUp()).toBe(true);
    expect(profileOf(loadPetPrefs())).toBeNull();
  });

  it('changes an existing pet in the tab, keeps everything else and says where requests go', async () => {
    savePetPrefs({ ...loadPetPrefs(), weather: true, weatherCity: 'Ulm', sounds: 70, ignoredApps: ['game.exe'], openAtStart: true });
    useAppStore.setState({ selectedBackend: 'cloud' });
    const user = userEvent.setup();
    const { container } = render(<DesktopPetTab />);
    expect(container.querySelector('[data-pet-profile-privacy]')!.textContent).toContain('OpenRouter');
    const chatty = container.querySelector<HTMLElement>('[data-pet-profile="chatty"]')!;
    await user.click(chatty);
    await waitFor(() => expect(chatty.getAttribute('aria-pressed')).toBe('true'));
    expect(loadPetPrefs()).toMatchObject({ weather: true, weatherCity: 'Ulm', sounds: 70, ignoredApps: ['game.exe'], openAtStart: true, commentPrograms: true });
    expect(emitTo).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ knockMemories: true }));
    expect(toggleDesktopPet).not.toHaveBeenCalled();
  });
});
