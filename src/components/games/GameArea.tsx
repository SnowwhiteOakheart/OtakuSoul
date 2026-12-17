import { useEffect } from 'react';
import { Gamepad2, Puzzle, X } from 'lucide-react';
import connectFourCover from '../../assets/games/cover-connect-four.webp';
import battleshipCover from '../../assets/games/cover-battleship.webp';
import maexchenCover from '../../assets/games/cover-maexchen.webp';
import reversiCover from '../../assets/games/cover-reversi.webp';
import gomokuCover from '../../assets/games/cover-gomoku.webp';
import muehleCover from '../../assets/games/cover-muehle.webp';
import dameCover from '../../assets/games/cover-dame.webp';
import diceCover from '../../assets/games/cover-dice.webp';
import raceCover from '../../assets/games/cover-race.webp';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import { chatSpeakers } from '../../utils/groupChat';
import { GAME_IDS, useGameStore, type BuiltinGameId, type GameId } from '../../games/gameStore';
import { ConnectFourCard } from './ConnectFourCard';
import { BattleshipCard } from './BattleshipCard';
import { MaexchenCard } from './MaexchenCard';
import { ReversiCard } from './ReversiCard';
import { GomokuCard } from './GomokuCard';
import { MuehleCard } from './MuehleCard';
import { DameCard } from './DameCard';
import { DiceCard } from './DiceCard';
import { RaceCard } from './RaceCard';
import { ScriptGameCard } from './ScriptGameCard';
import { WhoAmICard } from './WhoAmICard';
import { WordChainCard } from './WordChainCard';
import { CategoriesCard } from './CategoriesCard';
import { isScriptGame, useScriptGames } from '../../games/script/catalog';
import { pickText } from '../../games/script/validate';

/** The picker's tiles; a game without its own picture shows a gamepad. */
export const GAMES: Record<BuiltinGameId, { cover?: string; title: TranslationKey; hint: TranslationKey }> = {
  connectFour: { cover: connectFourCover, title: 'games.connectFour.name', hint: 'games.connectFour.hint' },
  battleship: { cover: battleshipCover, title: 'games.battleship.name', hint: 'games.battleship.hint' },
  maexchen: { cover: maexchenCover, title: 'games.maexchen.name', hint: 'games.maexchen.hint' },
  dice: { cover: diceCover, title: 'games.dice.name', hint: 'games.dice.hint' },
  race: { cover: raceCover, title: 'games.race.name', hint: 'games.race.hint' },
  reversi: { cover: reversiCover, title: 'games.reversi.name', hint: 'games.reversi.hint' },
  gomoku: { cover: gomokuCover, title: 'games.gomoku.name', hint: 'games.gomoku.hint' },
  muehle: { cover: muehleCover, title: 'games.muehle.name', hint: 'games.muehle.hint' },
  dame: { cover: dameCover, title: 'games.dame.name', hint: 'games.dame.hint' },
  whoAmI: { title: 'games.whoAmI.name', hint: 'games.whoAmI.hint' },
  wordChain: { title: 'games.wordChain.name', hint: 'games.wordChain.hint' },
  categories: { title: 'games.categories.name', hint: 'games.categories.hint' },
};
/** Most characters a group game takes (besides the user). */
const MAX_CHARACTERS: Partial<Record<BuiltinGameId, number>> = { dice: 4, race: 3, categories: 4 };

/**
 * The mini-game above the chat's messages (B17): the picker first, then the chosen game. Only in
 * the chat it was opened in; switching chats or characters starts over. Two-player games are
 * played against the chat's own character, the group games (Mäxchen, dice, race) with everyone in
 * the chat (the race with up to three characters, the dice with up to four).
 */
export function GameArea() {
  const { activeChatId, activeCharacter, chatSessions, availableCharacters } = useStoreFields(
    'activeChatId', 'activeCharacter', 'chatSessions', 'availableCharacters',
  );
  const { chatId, game, openGame, closeGame } = useGameStore();
  const scriptGames = useScriptGames();
  const { loaded: scriptsLoaded, load: loadScripts } = scriptGames;
  useEffect(() => {
    if (isScriptGame(game) && !scriptsLoaded) void loadScripts();
  }, [game, scriptsLoaded, loadScripts]);
  const players = chatSpeakers(activeCharacter, chatSessions.find((s) => s.id === activeChatId), availableCharacters).map((s) => s.character);
  // A new game when someone joins or leaves.
  const idsKey = players.map((c) => c.id).join('|');
  if (!activeChatId || chatId !== activeChatId || !activeCharacter) return null;
  const key = `${activeChatId}:${activeCharacter.id}:${game}`;
  if (game === 'connectFour') return <ConnectFourCard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'battleship') return <BattleshipCard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'maexchen') return <MaexchenCard key={`${key}:${idsKey}`} characters={players} onClose={closeGame} />;
  if (game === 'reversi') return <ReversiCard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'gomoku') return <GomokuCard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'muehle') return <MuehleCard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'dame') return <DameCard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'dice') return <DiceCard key={`${key}:${idsKey}`} characters={players.slice(0, MAX_CHARACTERS.dice)} onClose={closeGame} />;
  if (game === 'race') return <RaceCard key={`${key}:${idsKey}`} characters={players.slice(0, MAX_CHARACTERS.race)} onClose={closeGame} />;
  if (game === 'whoAmI') return <WhoAmICard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'wordChain') return <WordChainCard key={key} character={activeCharacter} onClose={closeGame} />;
  if (game === 'categories') return <CategoriesCard key={`${key}:${idsKey}`} characters={players.slice(0, MAX_CHARACTERS.categories)} onClose={closeGame} />;
  if (isScriptGame(game)) {
    const own = scriptGames.games.find((g) => g.id === game);
    if (own) return <ScriptGameCard key={`${key}:${own.source}:${own.file}`} game={own} character={activeCharacter} onClose={closeGame} />;
    if (!scriptsLoaded) return null;
  }
  return <GamePicker onPick={(id) => openGame(activeChatId, id)} onClose={closeGame} />;
}

function GamePicker({ onPick, onClose }: { onPick: (game: GameId) => void; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="max-h-[60vh] shrink-0 overflow-y-auto border-b border-slate-800 bg-slate-900/70 px-4 py-3" data-game-picker aria-label={t('games.pick')}>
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
      <GameTiles onPick={onPick} />
    </section>
  );
}

/** The games as tiles (picker above the chat, games view); own games follow the built-in ones. */
export function GameTiles({ onPick, disabled = false, large = false }: { onPick: (game: GameId) => void; disabled?: boolean; large?: boolean }) {
  const { t, currentLanguage } = useTranslation();
  const { games: own, loaded, load } = useScriptGames();
  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);
  const size = large ? 'h-20 w-20' : 'h-14 w-14';
  return (
    <div className={`mt-2 grid gap-2 ${large ? 'grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]'}`}>
      {GAME_IDS.map((id) => {
        const { cover, title, hint } = GAMES[id];
        return (
          <button
            key={id}
            type="button"
            disabled={disabled}
            onClick={() => onPick(id)}
            data-game-pick={id}
            aria-label={t(title)}
            title={t(hint)}
            className="flex items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-800/50 p-2 text-left enabled:hover:border-accent-500/60 enabled:hover:bg-slate-800 disabled:opacity-50"
          >
            {cover ? (
              <img src={cover} alt="" className={`${size} shrink-0 rounded-lg`} draggable={false} />
            ) : (
              <span className={`flex ${size} shrink-0 items-center justify-center rounded-lg bg-accent-900/40`} aria-hidden>
                <Gamepad2 className="h-6 w-6 text-accent-300" />
              </span>
            )}
            <span>
              <span className="block text-sm font-medium text-slate-100">{t(title)}</span>
              <span className="block text-xs text-slate-400">{t(hint)}</span>
            </span>
          </button>
        );
      })}
      {own.map((game) => {
        const title = pickText(game.name, currentLanguage);
        const hint = pickText(game.hint, currentLanguage);
        return (
          <button
            key={game.id}
            type="button"
            disabled={disabled}
            onClick={() => onPick(game.id)}
            data-game-pick={game.id}
            aria-label={title}
            title={hint || title}
            className="flex items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-800/50 p-2 text-left enabled:hover:border-accent-500/60 enabled:hover:bg-slate-800 disabled:opacity-50"
          >
            <span className={`flex ${size} shrink-0 items-center justify-center rounded-lg bg-slate-700/40`} aria-hidden>
              <Puzzle className="h-6 w-6 text-accent-300" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-100">{title}</span>
              <span className="block text-xs text-slate-400">{hint}</span>
              <span className="mt-0.5 inline-block rounded bg-slate-700/60 px-1.5 text-[10px] text-slate-300">{t(SOURCE_LABELS[game.source])}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const SOURCE_LABELS = {
  bundled: 'games.source.bundled',
  folder: 'games.source.folder',
  hub: 'games.source.hub',
} as const satisfies Record<string, TranslationKey>;
