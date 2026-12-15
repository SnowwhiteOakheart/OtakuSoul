// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);

import { useAppStore } from '../store/useAppStore';
import { GameArea } from '../components/games/GameArea';
import { PetShellsPanel } from '../components/companion/pet/PetShellsPanel';
import { GamesView } from '../components/games/GamesView';
import { useGameStore, type GameId } from '../games/gameStore';
import { loadRecord } from '../games/gamePrefs';
import { translate } from '../i18n';
import { resetApiMocks } from './mockApi';
import type { CharacterProfile } from '../types';

const character = {
  id: 'ayu',
  card: { spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'Ayu', description: 'Schüchtern.', personality: 'shy', tags: [] } },
} as unknown as CharacterProfile;

const open = (game: GameId) => {
  useGameStore.setState({ chatId: 'chat-1', game });
  render(<GameArea />);
};
/** The character's move(s): separate steps so the state settles in between. */
const wait = async (steps = 1) => {
  for (let i = 0; i < steps; i++)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
};
const count = (selector: string) => document.querySelectorAll(selector).length;

beforeEach(() => {
  resetApiMocks();
  localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  useAppStore.setState({ activeChatId: 'chat-1', activeCharacter: character });
});
afterEach(() => {
  vi.useRealTimers();
  useGameStore.setState({ chatId: null, game: null });
});

describe('more games in the chat', () => {
  it('the picker offers all games', () => {
    open(null as unknown as GameId);
    for (const id of ['connectFour', 'battleship', 'maexchen', 'dice', 'race', 'reversi', 'gomoku', 'muehle', 'dame'])
      expect(document.querySelector(`[data-game-pick="${id}"]`)).not.toBeNull();
  });

  it('reversi: a stone turns one, the character answers', async () => {
    open('reversi');
    expect(screen.getByText('Reversi mit Ayu')).toBeInTheDocument();
    expect(count('[data-reversi-cell="allowed"]')).toBe(4);
    fireEvent.click(document.querySelector('[data-reversi-cell="allowed"]')!);
    expect(count('[data-reversi-cell="you"]')).toBe(4);
    await wait();
    expect(count('[data-reversi-cell="character"]')).toBeGreaterThanOrEqual(2);
    expect(count('[data-reversi-cell="allowed"]')).toBeGreaterThan(0);
  });

  it('gomoku: a stone and the answer next to it', async () => {
    open('gomoku');
    fireEvent.click(document.querySelector('[data-cell="112"]')!);
    await wait();
    expect(count('[data-gomoku-cell="you"]')).toBe(1);
    expect(count('[data-gomoku-cell="character"]')).toBe(1);
  });

  it('muehle: placing a stone, the character places one too', async () => {
    open('muehle');
    expect(screen.getByText('Setz einen Stein auf einen freien Punkt.')).toBeInTheDocument();
    fireEvent.click(document.querySelector('[data-muehle-point="4"]')!);
    await wait();
    expect(count('[data-muehle-owner="you"]')).toBe(1);
    expect(count('[data-muehle-owner="character"]')).toBe(1);
  });

  it('dame: pick a piece, then its square; the character moves', async () => {
    open('dame');
    const piece = [...document.querySelectorAll<HTMLButtonElement>('[data-dame-piece="you"]')].find((b) => !b.disabled)!;
    fireEvent.click(piece);
    const target = [...document.querySelectorAll<HTMLButtonElement>('[data-dame-piece="empty"]')].find((b) => !b.disabled)!;
    fireEvent.click(target);
    expect(target.getAttribute('data-dame-piece')).toBe('you');
    await wait();
    expect(screen.queryByText('Ayu überlegt …')).toBeNull();
  });

  it('five dice: roll, hold, score, then the character plays its turn', async () => {
    open('dice');
    fireEvent.click(document.querySelector('[data-dice-roll]')!);
    expect(count('[data-dice-box]')).toBe(13);
    fireEvent.click(document.querySelector('[data-dice-die]')!);
    expect(document.querySelector('[data-dice-held="true"]')).not.toBeNull();
    fireEvent.click(document.querySelector('[data-dice-box="chance"]')!);
    expect(screen.getByText('Ayu überlegt …')).toBeInTheDocument();
    await wait(4);
    expect(screen.getByText('Du bist dran.')).toBeInTheDocument();
    // The character filled exactly one box.
    const filled = [...document.querySelectorAll('[data-dice-card] tbody tr')].slice(0, 13).filter((r) => r.lastElementChild?.textContent !== '·');
    expect(filled).toHaveLength(1);
  });

  it('race: rolling until the turn passes on to the character and back', async () => {
    open('race');
    expect(count('[data-race-roll-button]')).toBe(1);
    for (let i = 0; i < 40 && document.querySelector('[data-race-roll-button]'); i++) {
      fireEvent.click(document.querySelector('[data-race-roll-button]')!);
      const piece = document.querySelector<HTMLButtonElement>('[data-race-piece]');
      if (piece) fireEvent.click(piece);
      else if (document.querySelector('[data-race-pass]')) fireEvent.click(document.querySelector('[data-race-pass]')!);
      if (!document.querySelector('[data-race-roll-button]')) break;
    }
    expect(screen.getByText('Ayu überlegt …')).toBeInTheDocument();
    await wait(30);
    expect(document.querySelector('[data-race-roll-button]')).not.toBeNull();
  });
});

describe('PetShellsPanel', () => {
  it('shows the ball, shuffles, and counts the guess', async () => {
    const playGesture = vi.fn();
    render(<PetShellsPanel characterId="ayu" characterName="Ayu" nature="curious" playGesture={playGesture} onClose={vi.fn()} t={translate} />);
    expect(document.querySelector('[data-pet-shells-ball]')).not.toBeNull();
    fireEvent.click(document.querySelector('[data-pet-shells-start]')!);
    expect(document.querySelector('[data-pet-shells-ball]')).toBeNull();
    for (let i = 0; i < 20 && document.querySelector('[data-pet-shells-phase="shuffle"]'); i++) await wait();
    expect(screen.getByText('Wo ist die Kugel?')).toBeInTheDocument();
    fireEvent.click(document.querySelector('[data-pet-shells-cup="0"]')!);
    expect(document.querySelector('[data-pet-shells-ball]')).not.toBeNull();
    expect(['happy', 'sad']).toContain(playGesture.mock.calls[0]![0]);
    const record = loadRecord('shells', 'ayu');
    expect(record.won + record.lost).toBe(1);
  });
});

describe('GamesView', () => {
  it('opens the chosen game in the active chat', () => {
    useAppStore.setState({ activeTab: 'games' });
    useGameStore.setState({ chatId: null, game: null });
    render(<GamesView />);
    expect(screen.getByText(/Du spielst mit Ayu/)).toBeInTheDocument();
    fireEvent.click(document.querySelector('[data-game-pick="dame"]')!);
    expect(useGameStore.getState()).toMatchObject({ chatId: 'chat-1', game: 'dame' });
    expect(useAppStore.getState().activeTab).toBe('chat');
  });

  it('asks for a character without a chat', () => {
    useAppStore.setState({ activeChatId: null });
    render(<GamesView />);
    expect(screen.getByText(/Wähl zuerst eine Figur/)).toBeInTheDocument();
    expect(document.querySelector<HTMLButtonElement>('[data-game-pick="dame"]')!.disabled).toBe(true);
  });
});
