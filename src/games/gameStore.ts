import { create } from 'zustand';

/** Which chat has a mini-game open (one at a time). The game itself lives in its card. */
interface GameStore {
  chatId: string | null;
  openGame: (chatId: string) => void;
  closeGame: () => void;
}

export const useGameStore = create<GameStore>((set) => ({
  chatId: null,
  openGame: (chatId) => set({ chatId }),
  closeGame: () => set({ chatId: null }),
}));
