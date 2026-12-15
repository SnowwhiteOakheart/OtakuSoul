// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);

import { api } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { ConnectFourCard } from '../components/games/ConnectFourCard';
import { useGameStore } from '../games/gameStore';
import { loadRecord } from '../games/gamePrefs';
import { playStyle } from '../games/playStyle';
import { resetApiMocks } from './mockApi';
import type { CharacterProfile } from '../types';

const character = {
  id: 'ayu',
  card: { spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'Ayu', description: 'Schüchtern.', personality: 'shy', tags: [] } },
} as unknown as CharacterProfile;

beforeEach(() => {
  resetApiMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  useAppStore.setState({ activeChatId: 'chat-1', activeCharacter: character });
  useGameStore.setState({ chatId: 'chat-1' });
});
afterEach(() => {
  vi.useRealTimers();
  useGameStore.setState({ chatId: null });
});

const cells = (who: 'you' | 'character') => document.querySelectorAll(`[data-game-cell="${who}"]`).length;

describe('ConnectFourCard', () => {
  it('shows only for the chat it was opened in', () => {
    useGameStore.setState({ chatId: 'other-chat' });
    const { container } = render(<ConnectFourCard />);
    expect(container.innerHTML).toBe('');
  });

  it('lets the user drop a piece and the character answer, with fixed lines by default', async () => {
    render(<ConnectFourCard />);
    expect(screen.getByText('Vier gewinnt mit Ayu')).toBeInTheDocument();
    expect(document.querySelector('[data-game-remark]')).not.toBeNull();
    fireEvent.click(screen.getByRole('gridcell', { name: 'Spalte 4' }));
    expect(cells('you')).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(cells('character')).toBe(1);
    // Comments are fixed lines unless the user switches the model on.
    expect(api.gameRemark).not.toHaveBeenCalled();
  });

  it('counts a finished game in the record', async () => {
    localStorage.clear();
    render(<ConnectFourCard />);
    // Four in the first column wins unless the character blocks; play until the game ends.
    for (let turn = 0; turn < 30 && !document.querySelector('[data-game-again]'); turn++) {
      const open = [...document.querySelectorAll<HTMLButtonElement>('[data-game-column]')].find((b) => !b.disabled);
      if (open) fireEvent.click(open);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
    expect(document.querySelector('[data-game-again]')).not.toBeNull();
    const record = loadRecord('connectFour', 'ayu');
    expect(record.won + record.lost + record.drawn).toBe(1);
  });

  it('asks the model only when AI comments are on and a model is ready', async () => {
    localStorage.setItem('otakusoul.gamePrefs', JSON.stringify({ aiRemarks: true, difficulty: 'nature' }));
    useAppStore.setState({ selectedBackend: 'cloud', isGenerating: false });
    vi.mocked(api.gameRemark).mockResolvedValue('Na warte!');
    render(<ConnectFourCard />);
    expect(await screen.findByText('Na warte!')).toBeInTheDocument();
    expect(vi.mocked(api.gameRemark).mock.calls[0]![0]).toMatchObject({ game: 'connectFour', moment: 'start', char_name: 'Ayu' });
  });
});

describe('playStyle', () => {
  it('follows the temperament and the chosen strength', () => {
    expect(playStyle('curious', 'nature').skill).toBeGreaterThan(playStyle('lazy', 'nature').skill);
    expect(playStyle('playful', 'nature').risk).toBeGreaterThan(playStyle('shy', 'nature').risk);
    expect(playStyle({ shy: 0.5, playful: 0.5 }, 'nature').risk).toBeCloseTo(0.475);
    expect(playStyle('curious', 'easy').skill).toBeLessThan(0.2);
    expect(playStyle('lazy', 'hard').skill).toBe(1);
  });
});
