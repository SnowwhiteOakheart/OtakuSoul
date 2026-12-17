import { useState } from 'react';
import { FolderOpen, Gamepad2, RefreshCw, Share2 } from 'lucide-react';
import { api } from '../../services/api';
import { reportFailure } from '../../store/reportFailure';
import { useScriptGames, type ScriptGameInfo } from '../../games/script/catalog';
import { pickText, type Localized } from '../../games/script/validate';
import { ContributeDialog } from '../hub/ContributeDialog';
import { HubGamesList } from './HubGamesList';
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
        <OwnGames />
        <section aria-labelledby="games-hub">
          <h2 id="games-hub" className="text-sm font-semibold text-slate-100">
            {t('games.hub.title')}
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-slate-400">{t('games.hub.hint')}</p>
          <HubGamesList />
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
              { emoji: '🙈', title: t('pet.hide.menu'), hint: t('games.view.hideHint') },
            ].map((game) => (
              <div key={game.title} className="flex items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-800/30 p-2">
                <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-[#1a1025]">
                  {'image' in game ? (
                    <img src={game.image} alt="" className="h-14 w-14 object-contain" draggable={false} />
                  ) : (
                    <span className="text-4xl" aria-hidden="true">
                      {game.emoji}
                    </span>
                  )}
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

/** Own games as JavaScript files: where they go, how to start, and what failed to load. */
function OwnGames() {
  const { t, currentLanguage } = useTranslation();
  const { games, problems, loading, load } = useScriptGames();
  const [sharing, setSharing] = useState<ScriptGameInfo | null>(null);
  const mine = games.filter((g) => g.source === 'folder');
  const asMap = (text: Localized): Record<string, string> => (typeof text === 'string' ? (text ? { [currentLanguage]: text } : {}) : text);
  return (
    <section aria-labelledby="games-own" data-own-games>
      <h2 id="games-own" className="text-sm font-semibold text-slate-100">
        {t('games.view.own')}
      </h2>
      <p className="mt-1 max-w-2xl text-xs text-slate-400">{t('games.view.ownHint')}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => api.openScriptGamesFolder().catch((e) => reportFailure('Opening the games folder failed:', e))}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          {t('games.view.openFolder')}
        </button>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          data-own-games-reload
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-200 enabled:hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {t('games.view.reload')}
        </button>
      </div>
      {mine.length > 0 && (
        <ul className="mt-2 space-y-1" data-own-games-list>
          {mine.map((game) => (
            <li key={game.id} className="flex items-center gap-2 text-xs text-slate-300">
              <span className="font-medium text-slate-100">{pickText(game.name, currentLanguage)}</span>
              <span className="font-mono text-slate-500">{game.file}</span>
              <button
                type="button"
                onClick={() => setSharing(game)}
                data-own-game-share={game.id}
                className="ml-auto flex items-center gap-1 rounded-md px-2 py-0.5 text-accent-300 hover:bg-slate-800"
              >
                <Share2 className="h-3.5 w-3.5" />
                {t('games.view.share')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {sharing && (
        <ContributeDialog
          target={{
            kind: 'game',
            title: pickText(sharing.name, currentLanguage),
            game: { id: sharing.id.slice('script:'.length), name: asMap(sharing.name), hint: asMap(sharing.hint), code: sharing.code },
          }}
          onClose={() => setSharing(null)}
        />
      )}
      {problems.length > 0 && (
        <div className="mt-2 rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-xs" data-own-games-problems>
          <p className="font-medium text-rose-200">{t('games.view.problems')}</p>
          <ul className="mt-1 space-y-0.5 text-rose-100/90">
            {problems.map((p) => (
              <li key={`${p.source}:${p.file}`}>
                <span className="font-mono">{p.file}</span>: {p.error}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
