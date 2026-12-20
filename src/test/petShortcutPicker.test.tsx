// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const { set } = vi.hoisted(() => ({ set: vi.fn<(key: string, keys: string) => Promise<unknown>>() }));
vi.mock('../services/api', () => ({
  api: {
    getPetShortcut: async () => ({ shortcut: 'Control+Alt+KeyZ', default: 'CommandOrControl+Alt+Shift+M', registered: true }),
    setPetShortcut: set,
  },
}));

import { PetShortcutPicker } from '../components/companion/PetShortcutPicker';

afterEach(cleanup);

it('says in words why a combination was refused', async () => {
  set.mockRejectedValueOnce('{"code":"backend.pet.shortcutSame","params":{}}');
  await act(async () => {
    render(<PetShortcutPicker shortcutKey="talk" label="Reden" hint="" fallback="" />);
  });
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button')[0]!);
  });
  await act(async () => {
    fireEvent.keyDown(window, { code: 'KeyP', key: 'p', ctrlKey: true, altKey: true, shiftKey: true });
  });
  expect(set.mock.calls[0]![0]).toBe('talk');
  const alert = screen.getByRole('alert').textContent!;
  expect(alert).not.toContain('backend.');
  expect(alert).not.toContain('{');
});
