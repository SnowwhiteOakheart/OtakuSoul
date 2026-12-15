import { create } from 'zustand';

/** The mini-games of the chat (B17); the id is also the record key and the `game_remark` kind. */
export type GameId = 'connectFour' | 'battleship' | 'maexchen' | 'reversi' | 'gomoku' | 'muehle' | 'dame' | 'dice' | 'race';
export const GAME_IDS: GameId[] = ['connectFour', 'battleship', 'maexchen', 'dice', 'race', 'reversi', 'gomoku', 'muehle', 'dame'];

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
