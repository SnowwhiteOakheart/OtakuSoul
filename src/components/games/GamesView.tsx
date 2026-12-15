import { Gamepad2 } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { useGameStore, type GameId } from '../../games/gameStore';
import handImage from '../../assets/games/hand-scissors.webp';
import cupImage from '../../assets/games/shells-cup.webp';
import { GameTiles } from './GameArea';

/**
 * All mini-games in one place (side bar „Spiele“). The games are played in the chat: a tile opens
 * the active chat with that game above the messages. The desktop pet's games are listed with a
 * hint where to find them.
 */
export function GamesView() {
  const { t } = useTranslation();
  const { activeChatId, activeCharacter, setActiveTab } = useStoreFields('activeChatId', 'activeCharacter', 'setActiveTab');
  const openGame = useGameStore((s) => s.openGame);
  const ready = !!activeChatId && !!activeCharacter;
  const name = activeCharacter?.card.data.name ?? '';

  const play = (game: GameId) => {
    if (!activeChatId) return;
    openGame(activeChatId, game);
    setActiveTab('chat');
  };

  return (
    <div className="flex h-full flex-1 flex-col overflow-hidden bg-app" data-testid="games-view">
      <div className="flex select-none items-center gap-3 border-b border-slate-800 bg-slate-900/60 px-6 py-4 backdrop-blur">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent-500/40 bg-linear-to-tr from-accent-600/30 to-rose-600/30 text-accent-300">
          <Gamepad2 className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-base font-bold text-slate-100">{t('games.view.title')}</h1>
          <p className="text-xs text-slate-400">{t('games.view.subtitle')}</p>
        </div>
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
        <section aria-labelledby="games-chat">
          <h2 id="games-chat" className="text-sm font-semibold text-slate-100">
            {t('games.view.inChat')}
          </h2>
          <p className="mt-1 text-xs text-slate-400" data-games-partner>
            {ready ? t('games.view.partner', { name }) : t('games.view.noChat')}
          </p>
          {!ready && (
            <button
              type="button"
              onClick={() => setActiveTab('characters')}
              className="mt-2 rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500"
            >
              {t('games.view.pickCharacter')}
            </button>
          )}
          <GameTiles onPick={play} disabled={!ready} large />
        </section>
        <section aria-labelledby="games-pet">
          <h2 id="games-pet" className="text-sm font-semibold text-slate-100">
            {t('games.view.atPet')}
          </h2>
          <p className="mt-1 text-xs text-slate-400">{t('games.view.atPetHint')}</p>
          <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-2">
            {[
              { image: handImage, title: t('pet.rps'), hint: t('games.view.rpsHint') },
              { image: cupImage, title: t('pet.shells'), hint: t('games.view.shellsHint') },
            ].map((game) => (
              <div key={game.title} className="flex items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-800/30 p-2">
                <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-[#1a1025]">
                  <img src={game.image} alt="" className="h-14 w-14 object-contain" draggable={false} />
                </span>
                <span>
                  <span className="block text-sm font-medium text-slate-100">{game.title}</span>
                  <span className="block text-xs text-slate-400">{game.hint}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
