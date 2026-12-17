// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);

import { useAppStore } from '../store/useAppStore';
import { GameArea } from '../components/games/GameArea';
import { PetShellsPanel, SHELLS_SET_DOWN_MS } from '../components/companion/pet/PetShellsPanel';
import { PLACE_MS } from '../games/shells';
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
  it('shows the ball, shuffles with its hands, keeps you waiting, and reacts to the guess', async () => {
    const playGesture = vi.fn();
    const showFace = vi.fn();
    const speak = vi.fn();
    const shuffleHands = vi.fn();
    const { unmount } = render(
      <PetShellsPanel
        characterId="ayu"
        characterName="Ayu"
        nature="curious"
        playGesture={playGesture}
        showFace={showFace}
        speak={speak}
        shuffleHands={shuffleHands}
        onClose={vi.fn()}
        t={translate}
      />,
    );
    expect(document.querySelector('[data-pet-shells-ball]')).not.toBeNull();
    fireEvent.click(document.querySelector('[data-pet-shells-start]')!);
    expect(document.querySelector('[data-pet-shells-ball]')).toBeNull();
    expect(speak).toHaveBeenCalledWith('Gut aufpassen …');
    expect(shuffleHands.mock.calls[0]![0]).toBeGreaterThan(0);
    for (let i = 0; i < 20 && document.querySelector('[data-pet-shells-phase="shuffle"]'); i++) await wait();
    expect(screen.getByText('Wo ist die Kugel?')).toBeInTheDocument();
    expect(shuffleHands).toHaveBeenLastCalledWith(null);
    // Teased once halfway.
    expect(speak).toHaveBeenCalledTimes(2);
    fireEvent.click(document.querySelector('[data-pet-shells-cup="0"]')!);
    expect(document.querySelector('[data-pet-shells-phase="lift"]')).not.toBeNull();
    expect(document.querySelector('[data-pet-shells-ball]')).toBeNull();
    await wait(2);
    expect(document.querySelector('[data-pet-shells-ball]')).not.toBeNull();
    expect(['happy', 'surprised']).toContain(playGesture.mock.calls.at(-1)![0]);
    expect(['happy', 'surprised']).toContain(showFace.mock.calls.at(-1)![0]);
    expect(speak).toHaveBeenCalledTimes(3);
    const record = loadRecord('shells', 'ayu');
    expect(record.won + record.lost).toBe(1);
    unmount();
    expect(showFace).toHaveBeenLastCalledWith(null);
  });
});

describe('PetShellsPanel on the ground', () => {
  it('sits down, sets the cups down and carries them with the hands', () => {
    vi.useFakeTimers();
    try {
      const shuffleHands = vi.fn();
      const { unmount } = render(
        <PetShellsPanel
          characterId="ayu"
          characterName="Ayu"
          nature="curious"
          playGesture={vi.fn()}
          shuffleHands={shuffleHands}
          floor={{ headTop: 0.1, feetLine: 0.98, height: 440 }}
          onClose={vi.fn()}
          t={translate}
        />,
      );
      // No cups in the panel; on the ground only once they are set down.
      expect(document.querySelector('[data-pet-shells-floor]')).not.toBeNull();
      expect(document.querySelector('[data-pet-shells-cup]')).toBeNull();
      expect(document.querySelector<HTMLButtonElement>('[data-pet-shells-start]')!.disabled).toBe(true);
      act(() => vi.advanceTimersByTime(SHELLS_SET_DOWN_MS));
      expect(document.querySelectorAll('[data-pet-shells-ground] [data-pet-shells-cup]')).toHaveLength(3);
      // It holds the ball up in its hand, the ball shown above the ground.
      expect(shuffleHands.mock.calls.at(-1)![1]).toMatchObject({ swap: null, ball: { hold: true } });
      expect(document.querySelector('[data-pet-shells-hand-ball]')).not.toBeNull();
      fireEvent.click(document.querySelector('[data-pet-shells-start]')!);
      // First the hand puts the ball under its cup, then the shuffle starts.
      expect(document.querySelector('[data-pet-shells-phase="place"]')).not.toBeNull();
      expect(shuffleHands.mock.calls.at(-1)![1]).toMatchObject({ ball: { hold: false } });
      act(() => vi.advanceTimersByTime(PLACE_MS));
      expect(document.querySelector('[data-pet-shells-phase="shuffle"]')).not.toBeNull();
      const [pace, carried] = shuffleHands.mock.calls.at(-1)!;
      expect(pace).toBeGreaterThan(0);
      expect(carried.step).toBe(0);
      expect(Math.abs(carried.swap[0] - carried.swap[1])).toBe(1);
      for (let i = 0; i < 40 && document.querySelector('[data-pet-shells-phase="shuffle"]'); i++) act(() => vi.advanceTimersByTime(600));
      expect(document.querySelector('[data-pet-shells-phase="guess"]')).not.toBeNull();
      // Waiting for the guess the hands stay by the cups.
      expect(shuffleHands.mock.calls.at(-1)![1].swap).toBeNull();
      fireEvent.click(document.querySelector('[data-pet-shells-cup="0"]')!);
      expect(document.querySelector('[data-pet-shells-phase="lift"]')).not.toBeNull();
      unmount();
      expect(shuffleHands).toHaveBeenLastCalledWith(null);
    } finally {
      vi.useRealTimers();
    }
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
