// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-wasmfile-release-sync';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);

import { api } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { GameArea } from '../components/games/GameArea';
import { GamesView } from '../components/games/GamesView';
import { useGameStore } from '../games/gameStore';
import { useScriptGames } from '../games/script/catalog';
import { setGameTransport } from '../games/script/runtime';
import { ENTRY, GAME_LIMITS, PRELUDE } from '../games/script/host';
import { runCall } from '../services/scriptSandbox/runner';
import { loadRecord } from '../games/gamePrefs';
import { resetApiMocks } from './mockApi';
import type { CharacterProfile } from '../types';

const character = {
  id: 'ayu',
  card: { spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'Ayu', description: 'Schüchtern.', personality: 'shy', tags: [] } },
} as unknown as CharacterProfile;

beforeAll(async () => {
  const quickjs = await newQuickJSWASMModuleFromVariant(variant);
  setGameTransport(async (code, input) => runCall(quickjs, code, PRELUDE, ENTRY, input, GAME_LIMITS));
});
afterAll(() => setGameTransport(null));

beforeEach(() => {
  resetApiMocks();
  localStorage.clear();
  useScriptGames.setState({ games: [], problems: [], loaded: false, loading: false });
  useAppStore.setState({ activeChatId: 'chat-1', activeCharacter: character, appLanguage: 'de' });
  useGameStore.setState({ chatId: null, game: null });
});

const settle = async (ms = 50) => {
  for (let i = 0; i < 40; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
  }
};

describe('own games in the chat', () => {
  it('the picker lists the shipped example and a file from the folder, with the reason a broken one failed', async () => {
    vi.mocked(api.listScriptGames).mockResolvedValue([
      { file: 'mein.js', code: 'var game = { id: "mein", name: { de: "Mein Spiel", en: "My game" }, hint: "Probier es" };', source: 'folder' },
      { file: 'kaputt.js', code: 'var game = { id: "Kaputt!", name: "X" };', source: 'folder' },
    ]);
    useGameStore.setState({ chatId: 'chat-1', game: null });
    render(<GameArea />);
    expect(await screen.findByText('Drei in einer Reihe')).toBeInTheDocument();
    expect(await screen.findByText('Mein Spiel')).toBeInTheDocument();
    expect(screen.getByText('Eigenes Spiel')).toBeInTheDocument();
    expect(useScriptGames.getState().problems).toEqual([expect.objectContaining({ file: 'kaputt.js', error: expect.stringContaining('game.id') })]);
  });

  it('plays the example: your mark, then the character answers', async () => {
    useGameStore.setState({ chatId: 'chat-1', game: 'script:tic-tac-toe' });
    render(<GameArea />);
    expect(await screen.findByText('Drei in einer Reihe mit Ayu', {}, { timeout: 5000 })).toBeInTheDocument();
    await screen.findByText('Du bist dran.', {}, { timeout: 5000 });
    fireEvent.click(document.querySelector('[data-script-cell="4"]')!);
    await settle();
    expect(document.querySelectorAll('[data-game-cell="you"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-game-cell="character"]')).toHaveLength(1);
    expect(screen.getByText('Du bist dran.')).toBeInTheDocument();
    // A greeting or comment of the character (fixed line, no model).
    expect(document.querySelector('[data-game-remark]')).not.toBeNull();
  }, 15_000);

  it('a strong character never lets you win, and the record counts', async () => {
    useAppStore.setState({ activeCharacter: character });
    localStorage.setItem('otakusoul.gamePrefs', JSON.stringify({ aiRemarks: false, difficulty: 'hard' }));
    useGameStore.setState({ chatId: 'chat-1', game: 'script:tic-tac-toe' });
    render(<GameArea />);
    await screen.findByText('Du bist dran.', {}, { timeout: 5000 });
    for (let turn = 0; turn < 5 && !document.querySelector('[data-game-again]'); turn++) {
      const free = document.querySelector<HTMLButtonElement>('[data-script-cell]:not([disabled])');
      if (!free) break;
      fireEvent.click(free);
      await settle();
    }
    expect(document.querySelector('[data-game-again]')).not.toBeNull();
    const record = loadRecord('script:tic-tac-toe', 'ayu');
    expect(record.lost).toBe(0);
    expect(record.won + record.drawn).toBe(1);
  }, 30_000);

  it('a broken game stops with its error instead of freezing', async () => {
    useScriptGames.setState({
      loaded: true,
      games: [{ id: 'script:bad', source: 'folder', file: 'bad.js', code: 'var game = { id: "bad", name: "Bad", init: function () { throw new Error("kaputt"); } };', name: 'Bad', hint: '' }],
    });
    useGameStore.setState({ chatId: 'chat-1', game: 'script:bad' });
    render(<GameArea />);
    expect(await screen.findByText('Das Spiel hat einen Fehler und wurde angehalten.', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(document.querySelector('[data-script-error]')?.textContent).toContain('kaputt');
  });

  it('the games view shows where own games go', async () => {
    useAppStore.setState({ setActiveTab: vi.fn() } as never);
    render(<GamesView />);
    expect(screen.getByText('Eigene Spiele')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Spieleordner öffnen'));
    expect(api.openScriptGamesFolder).toHaveBeenCalled();
  });

  it('games from the hub: load one, then it is among the games; own files can be contributed', async () => {
    const item = { id: 'nim', name: 'Streichhölzer', hint: 'Wer das letzte nimmt, verliert.', author: 'OtakuSoul', license: 'CC0 1.0', license_url: '', size_bytes: 3393 };
    vi.mocked(api.getHubGames).mockResolvedValueOnce([{ ...item, installed: false, update: false }]).mockResolvedValue([{ ...item, installed: true, update: false }]);
    vi.mocked(api.installHubGame).mockResolvedValue({ ...item, installed: true, update: false });
    vi.mocked(api.listScriptGames).mockResolvedValue([{ file: 'mein.js', code: 'var game = { id: "mein", name: "Mein Spiel" };', source: 'folder' }]);
    vi.mocked(api.checkGameContribution).mockResolvedValue([]);
    useAppStore.setState({ setActiveTab: vi.fn() } as never);
    render(<GamesView />);
    fireEvent.click(await screen.findByText('Laden'));
    await screen.findByText('Bereit zum Spielen');
    expect(api.installHubGame).toHaveBeenCalledWith('nim', 'de');
    expect(api.listScriptGames).toHaveBeenCalled();
    fireEvent.click(await screen.findByText('Zum Hub beisteuern', {}, { timeout: 5000 }));
    await screen.findByText('Zum Hub beisteuern', { selector: 'h2' });
    expect(api.checkGameContribution).toHaveBeenCalledWith({ id: 'mein', name: { de: 'Mein Spiel' }, hint: {}, code: expect.stringContaining('Mein Spiel') });
  }, 15_000);
});
