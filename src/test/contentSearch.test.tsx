// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);

import { api } from '../services/api';
import { CommandPalette } from '../components/CommandPalette';
import { useAppStore } from '../store/useAppStore';
import type { CharacterProfile } from '../types';
import type { SearchHit } from '../types/generated/SearchHit';
import { resetApiMocks } from './mockApi';

const hina = ({ id: 'hina', card: { data: { name: 'Hina', description: '' } }, bound_lorebooks: [] }) as unknown as CharacterProfile;

const hit = (changes: Partial<SearchHit>): SearchHit => ({
  kind: 'chat', id: 'msg_1', owner_id: 'hina', chat_id: 'chat_1', title: 'Ausflug',
  snippet: 'Wir fahren morgen ans Meer.', created_at: 1, ...changes,
});

const Harness = () => {
  const [open, setOpen] = useState(true);
  return <CommandPalette open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} />;
};

const initial = useAppStore.getState();

describe('content search in the command palette', () => {
  beforeEach(() => {
    useAppStore.setState({
      ...initial, appLanguage: 'de', activeTab: 'home', activeCharacter: hina, availableCharacters: [hina],
      activeChatId: 'chat_1', chatSessions: [], chatJumpTarget: null, memoryFocus: null, isMemoryDrawerOpen: false,
    }, true);
  });
  afterEach(() => resetApiMocks());

  it('lists hits with the words marked and jumps to the chat message', async () => {
    vi.mocked(api.globalSearch).mockResolvedValue([
      hit({}),
      hit({ kind: 'memory', id: '7', chat_id: '', title: '', snippet: 'Mag das Meer.' }),
      hit({ kind: 'chat', id: 'msg_x', owner_id: 'gone', snippet: 'Meer von jemandem, den es nicht mehr gibt.' }),
    ]);
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('combobox', { name: 'Befehle und Inhalte durchsuchen' }), 'meer');

    const chat = await screen.findByRole('option', { name: /Hina – Ausflug/ });
    expect(api.globalSearch).toHaveBeenLastCalledWith('meer');
    expect(within(chat).getByText('Meer', { selector: 'mark' })).toBeInTheDocument();
    expect(screen.getByText('In Chats, Tagebüchern, Erinnerungen und Geschichten')).toBeInTheDocument();
    // Hits of characters that are not in the library are left out.
    expect(screen.getAllByRole('option', { name: /Hina/ })).toHaveLength(2);
    expect(screen.queryByText(/jemandem/)).not.toBeInTheDocument();

    await user.click(chat);
    await vi.waitFor(() => expect(useAppStore.getState().chatJumpTarget?.messageId).toBe('msg_1'));
    expect(useAppStore.getState().activeTab).toBe('chat');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the memory drawer on a diary hit', async () => {
    vi.mocked(api.globalSearch).mockResolvedValue([hit({ kind: 'diary', id: '42', chat_id: '', title: 'Am Strand' })]);
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('combobox', { name: 'Befehle und Inhalte durchsuchen' }), 'meer');
    await user.click(await screen.findByRole('option', { name: /Hina – Am Strand/ }));

    await vi.waitFor(() => expect(useAppStore.getState().isMemoryDrawerOpen).toBe(true));
    expect(useAppStore.getState().memoryFocus).toMatchObject({ tab: 'diary', id: '42', query: 'meer' });
  });

  it('does not search one letter', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('combobox', { name: 'Befehle und Inhalte durchsuchen' }), 'm');
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(api.globalSearch).not.toHaveBeenCalled();
  });
});
