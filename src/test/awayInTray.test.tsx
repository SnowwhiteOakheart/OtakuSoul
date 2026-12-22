// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TRAY_RELEASE_MS, useAwayInTray } from '../hooks/useAwayInTray';
import { setWindowShown } from '../services/windowShown';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  setWindowShown(true);
  vi.useRealTimers();
});

it('counts as away only after a while in the tray and is back at once', () => {
  const { result } = renderHook(() => useAwayInTray());
  act(() => setWindowShown(false));
  act(() => vi.advanceTimersByTime(TRAY_RELEASE_MS - 1));
  expect(result.current).toBe(false);
  act(() => setWindowShown(true));
  act(() => vi.advanceTimersByTime(TRAY_RELEASE_MS));
  expect(result.current).toBe(false);
  act(() => setWindowShown(false));
  act(() => vi.advanceTimersByTime(TRAY_RELEASE_MS));
  expect(result.current).toBe(true);
  act(() => setWindowShown(true));
  expect(result.current).toBe(false);
});
