import { create } from 'zustand';

import type { ScriptGameId } from './script/catalog';

/** The built-in mini-games of the chat (B17); the id is also the record key and the `game_remark` kind. */
export type BuiltinGameId =
  | 'connectFour'
  | 'battleship'
  | 'maexchen'
  | 'reversi'
  | 'gomoku'
  | 'muehle'
  | 'dame'
  | 'dice'
  | 'race'
  | 'whoAmI'
  | 'wordChain'
  | 'categories';
export const GAME_IDS: BuiltinGameId[] = [
  'connectFour',
  'battleship',
  'maexchen',
  'dice',
  'race',
  'reversi',
  'gomoku',
  'muehle',
  'dame',
  'whoAmI',
  'wordChain',
  'categories',
];
/** A built-in game or an own game script (`script:<id>`, see `script/catalog.ts`). */
export type GameId = BuiltinGameId | ScriptGameId;

/**
 * Which chat has a mini-game open (one at a time) and which game: `null` shows the picker. The
 * game itself lives in its card and ends with it.
 */
interface GameStore {
  chatId: string | null;
  game: GameId | null;
  openGame: (chatId: string, game?: GameId | null) => void;
  closeGame: () => void;
}

export const useGameStore = create<GameStore>((set) => ({
  chatId: null,
  game: null,
  openGame: (chatId, game = null) => set({ chatId, game }),
  closeGame: () => set({ chatId: null, game: null }),
}));
