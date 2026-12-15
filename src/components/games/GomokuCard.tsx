import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { SIZE, gomoku } from '../../games/gomoku';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useDuel } from './useDuel';

const GAME = 'gomoku';

/** Gomoku (five in a row) against the chat's character on a 15×15 board. */
export function GomokuCard({ character, onClose }: { character: CharacterProfile; onClose: () => void }) {
  const { t } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const duel = useDuel(GAME, gomoku, character, { thinkMs: 500 });
  const { state, human, result, characterTurn, play, record } = duel;
  const name = duel.nameOf(character);

  const board = (
    <div
      role="grid"
      aria-label={t('games.board')}
      className="grid gap-px rounded-lg bg-amber-950/60 p-1"
      style={{ gridTemplateColumns: `repeat(${SIZE}, auto)` }}
    >
      {state.board.map((owner, cell) => {
        const row = Math.floor(cell / SIZE);
        const col = cell % SIZE;
        const winning = state.line?.includes(cell);
        return (
          <button
            key={cell}
            type="button"
            role="gridcell"
            disabled={!!result || characterTurn || owner !== null}
            onClick={() => play(cell)}
            aria-label={t('games.cell', { cell: `${String.fromCharCode(65 + col)}${row + 1}` })}
            data-gomoku-cell={owner === null ? 'empty' : owner === human ? 'you' : 'character'}
            data-cell={cell}
            className="flex h-[19px] w-[19px] items-center justify-center bg-amber-800/40 enabled:hover:bg-amber-600/50 disabled:cursor-default"
          >
            {owner !== null && (
              <span
                className={`block h-[15px] w-[15px] rounded-full ${owner === human ? 'bg-accent-400' : 'bg-rose-400'} ${
                  winning ? 'ring-2 ring-amber-300' : cell === state.last ? 'ring-1 ring-amber-200' : ''
                }`}
              />
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <GameFrame
      game={GAME}
      title={t('games.gomoku.title', { name })}
      record={t('games.record', { name, won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name })}
      onClose={onClose}
      board={board}
      status={
        <>
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {result
              ? result.winner === null
                ? t('games.draw')
                : result.winner === human
                  ? t('games.youWon')
                  : t('games.characterWon', { name })
              : characterTurn
                ? t('games.characterTurn', { name })
                : t('games.yourTurn')}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className="inline-block h-3 w-3 rounded-full bg-accent-400" aria-hidden /> {t('games.you')}
            <span className="ml-2 inline-block h-3 w-3 rounded-full bg-rose-400" aria-hidden /> {name}
          </div>
          <p className="text-[11px] text-slate-500">{t('games.gomoku.rules')}</p>
        </>
      }
      remark={duel.remark}
      onAgain={result ? duel.again : null}
      prefs={duel.prefs}
      updatePrefs={duel.updatePrefs}
    />
  );
}
