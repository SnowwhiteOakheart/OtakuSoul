// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const win = vi.hoisted(() => ({
  width: 218,
  setSize: vi.fn(),
  setPosition: vi.fn(async () => {}),
  setFocus: vi.fn(async () => {}),
}));
vi.mock('@tauri-apps/api/window', () => ({
  LogicalSize: class {
    constructor(public width: number, public height: number) {}
  },
  PhysicalPosition: class {},
  currentMonitor: async () => null,
  getCurrentWindow: () => ({
    outerPosition: async () => ({ x: 500, y: 500 }),
    innerSize: async () => ({ width: win.width, height: 320 }),
    scaleFactor: async () => 1,
    setSize: async (size: { width: number }) => {
      win.setSize(size.width);
      win.width = size.width;
    },
    setPosition: win.setPosition,
    setFocus: win.setFocus,
    onFocusChanged: async () => () => {},
  }),
}));

import type { PetBehavior } from '../components/companion/petBehavior';
import { SETTINGS_WIDTH } from '../components/companion/pet/PetMenuLayer';
import { usePetMenuWindow } from '../components/companion/pet/usePetMenuWindow';

describe('a card opened from the native menu (no room for the ring)', () => {
  it('widens the pet, holds it, and going back closes it instead of showing a ring', async () => {
    Object.assign(window, { innerWidth: 218, innerHeight: 320 });
    const behavior = { attend: vi.fn(), endAttend: vi.fn() } as unknown as PetBehavior;
    const holdWindow = vi.fn();
    const awayRef = { current: false };
    const resizeTo = vi.fn(async () => {});
    const syncWindow = vi.fn(async () => {});
    const { result } = renderHook(() => usePetMenuWindow({ behavior, holdWindow, resizeTo, syncWindow, awayRef, away: false }));

    await act(() => result.current.openCard('alarms'));
    expect(result.current.overlay).toBe('alarms');
    expect(result.current.spread).toMatchObject({ baseWidth: 218, width: SETTINGS_WIDTH });
    expect(holdWindow).toHaveBeenLastCalledWith(true);
    expect(win.setFocus).toHaveBeenCalled();

    await act(async () => {
      result.current.backToRing();
      await vi.waitFor(() => expect(holdWindow).toHaveBeenLastCalledWith(false));
    });
    expect(result.current.overlay).toBeNull();
    expect(result.current.spreadRef.current).toBeNull();
    expect(win.setSize).toHaveBeenLastCalledWith(218);
    expect(behavior.endAttend).toHaveBeenCalled();
  });
});
