/**
 * The own games (B17, step 2): the shipped template, the files in the games folder and games
 * from the hub. Each one's description is read once in the sandbox; a game that fails is listed
 * with the reason, so its author sees what to fix.
 */
import { create } from 'zustand';
import { api } from '../../services/api';
import ticTacToe from '../../../presets/games/tic-tac-toe.js?raw';
import { readMeta } from './runtime';
import type { Localized } from './validate';

export type ScriptSource = 'bundled' | 'folder' | 'hub';
export type ScriptGameId = `script:${string}`;

export interface ScriptGameInfo {
  id: ScriptGameId;
  source: ScriptSource;
  file: string;
  code: string;
  name: Localized;
  hint: Localized;
}

export interface ScriptGameProblem {
  source: ScriptSource;
  file: string;
  error: string;
}

interface ScriptGamesStore {
  games: ScriptGameInfo[];
  problems: ScriptGameProblem[];
  loaded: boolean;
  loading: boolean;
  /** Reads all games anew (after the user changed the folder or installed one). */
  load: () => Promise<void>;
}

export const isScriptGame = (id: string | null | undefined): id is ScriptGameId => !!id && id.startsWith('script:');

let running: Promise<void> | null = null;

export const useScriptGames = create<ScriptGamesStore>((set) => ({
  games: [],
  problems: [],
  loaded: false,
  loading: false,
  load: () => {
    running ??= (async () => {
      set({ loading: true });
      const files: { source: ScriptSource; file: string; code: string }[] = [{ source: 'bundled', file: 'tic-tac-toe.js', code: ticTacToe }];
      try {
        for (const file of await api.listScriptGames()) files.push({ source: file.source === 'hub' ? 'hub' : 'folder', file: file.file, code: file.code });
      } catch {
        // Without the folder the shipped game still plays.
      }
      const games: ScriptGameInfo[] = [];
      const problems: ScriptGameProblem[] = [];
      for (const { source, file, code } of files) {
        const meta = await readMeta(code);
        if (!meta.ok) {
          problems.push({ source, file, error: meta.error });
          continue;
        }
        const id: ScriptGameId = `script:${meta.value.id}`;
        const same = games.findIndex((g) => g.id === id);
        const entry = { id, source, file, code, name: meta.value.name, hint: meta.value.hint };
        // The user's own file wins over the shipped one and the hub's.
        if (same >= 0 && source === 'folder') games[same] = entry;
        else if (same >= 0) problems.push({ source, file, error: `game.id "${meta.value.id}" is used twice` });
        else games.push(entry);
      }
      set({ games, problems, loaded: true, loading: false });
    })().finally(() => {
      running = null;
    });
    return running;
  },
}));
