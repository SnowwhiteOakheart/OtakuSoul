import { X } from 'lucide-react';
import connectFourCover from '../../assets/games/cover-connect-four.webp';
import battleshipCover from '../../assets/games/cover-battleship.webp';
import maexchenCover from '../../assets/games/cover-maexchen.webp';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import { chatSpeakers } from '../../utils/groupChat';
import { GAME_IDS, useGameStore, type GameId } from '../../games/gameStore';
import { ConnectFourCard } from './ConnectFourCard';
import { BattleshipCard } from './BattleshipCard';
import { MaexchenCard } from './MaexchenCard';

const GAMES: Record<GameId, { cover: string; title: TranslationKey; hint: TranslationKey }> = {
  connectFour: { cover: connectFourCover, title: 'games.connectFour.name', hint: 'games.connectFour.hint' },
  battleship: { cover: battleshipCover, title: 'games.battleship.name', hint: 'games.battleship.hint' },
  maexchen: { cover: maexchenCover, title: 'games.maexchen.name', hint: 'games.maexchen.hint' },
};

/**
 * The mini-game above the chat's messages (B17): the picker first, then the chosen game. Only in
 * the chat it was opened in; switching chats or characters starts over. Two-player games are
 * played against the chat's own character, Mäxchen with everyone in the chat.
 */
export function GameArea() {
  const { activeChatId, activeCharacter, chatSessions, availableCharacters } = useStoreFields(
    'activeChatId', 'activeCharacter', 'chatSessions', 'availableCharacters',
  );
  const { chatId, game, openGame, closeGame } = useGameStore();
  const players = chatSpeakers(activeCharacter, chatSessions.find((s) => s.id === activeChatId), availableCharacters).map((s) => s.character);
  // A new game when someone joins or leaves.
  const idsKey = players.map((c) => c.id).join('|');
  if (!activeChatId || chatId !== activeChatId || !activeCharacter) return null;
  const key = `${activeChatId}:${activeCharacter.id}:${game}`;
  if (game === 'connectFour') return <ConnectFourCard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'battleship') return <BattleshipCard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'maexchen') return <MaexchenCard key={`${key}:${idsKey}`} characters={players} onClose={closeGame} />;
  return <GamePicker onPick={(id) => openGame(activeChatId, id)} onClose={closeGame} />;
}

function GamePicker({ onPick, onClose }: { onPick: (game: GameId) => void; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="shrink-0 border-b border-slate-800 bg-slate-900/70 px-4 py-3" data-game-picker aria-label={t('games.pick')}>
      <div className="flex items-center gap-3">
        <h2 className="mr-auto text-sm font-semibold text-slate-100">{t('games.pick')}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('games.close')}
          title={t('games.close')}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {GAME_IDS.map((id) => {
          const { cover, title, hint } = GAMES[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => onPick(id)}
              data-game-pick={id}
              aria-label={t(title)}
              title={t(hint)}
              className="flex items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-800/50 p-2 text-left hover:border-accent-500/60 hover:bg-slate-800"
            >
              <img src={cover} alt="" className="h-16 w-16 shrink-0 rounded-lg" draggable={false} />
              <span>
                <span className="block text-sm font-medium text-slate-100">{t(title)}</span>
                <span className="block text-xs text-slate-400">{t(hint)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
