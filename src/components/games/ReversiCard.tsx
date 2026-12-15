import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { PASS, SIZE, count, placesFor, reversi } from '../../games/reversi';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useDuel } from './useDuel';

const GAME = 'reversi';

/** Reversi against the chat's character; the places you may set show a small dot. */
export function ReversiCard({ character, onClose }: { character: CharacterProfile; onClose: () => void }) {
  const { t } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const duel = useDuel(GAME, reversi, character, { thinkMs: 700 });
  const { state, human, result, characterTurn, play, record } = duel;
  const name = duel.nameOf(character);
  const mine = characterTurn || result ? [] : placesFor(state.board, human);
  const mustPass = !result && !characterTurn && mine.length === 0;

  const board = (
    <div
      role="grid"
      aria-label={t('games.board')}
      className="grid gap-0.5 rounded-lg bg-emerald-950/70 p-1"
      style={{ gridTemplateColumns: `repeat(${SIZE}, auto)` }}
    >
      {state.board.map((owner, cell) => {
        const allowed = mine.includes(cell);
        const row = Math.floor(cell / SIZE);
        const col = cell % SIZE;
        return (
          <button
            key={cell}
            type="button"
            role="gridcell"
            disabled={!allowed}
            onClick={() => play(cell)}
            aria-label={t('games.cell', { cell: `${String.fromCharCode(65 + col)}${row + 1}` })}
            data-reversi-cell={owner === null ? (allowed ? 'allowed' : 'empty') : owner === human ? 'you' : 'character'}
            className="flex h-8 w-8 items-center justify-center rounded-[3px] bg-emerald-800/60 enabled:hover:bg-emerald-700/80 disabled:cursor-default"
          >
            {owner !== null ? (
              <span
                className={`block h-6 w-6 rounded-full border ${owner === human ? 'border-accent-200 bg-accent-400' : 'border-rose-200 bg-rose-400'} ${
                  cell === state.last ? 'ring-2 ring-amber-300' : state.flipped.includes(cell) ? 'ring-1 ring-amber-200/60' : ''
                }`}
              />
            ) : allowed ? (
              <span className="block h-1.5 w-1.5 rounded-full bg-emerald-200/70" />
            ) : null}
          </button>
        );
      })}
    </div>
  );

  const you = count(state.board, human);
  const them = count(state.board, 1 - human);
  return (
    <GameFrame
      game={GAME}
      title={t('games.reversi.title', { name })}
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
          <div className="flex items-center gap-2 text-[11px] text-slate-400" data-reversi-count>
            <span className="inline-block h-3 w-3 rounded-full bg-accent-400" aria-hidden /> {t('games.you')} {you}
            <span className="ml-2 inline-block h-3 w-3 rounded-full bg-rose-400" aria-hidden /> {name} {them}
          </div>
          {mustPass && (
            <div className="space-y-1">
              <p className="text-xs text-slate-300">{t('games.reversi.noMove')}</p>
              <button type="button" onClick={() => play(PASS)} data-reversi-pass className="rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500">
                {t('games.reversi.pass')}
              </button>
            </div>
          )}
          <p className="text-[11px] text-slate-500">{t('games.reversi.rules')}</p>
        </>
      }
      remark={duel.remark}
      onAgain={result ? duel.again : null}
      prefs={duel.prefs}
      updatePrefs={duel.updatePrefs}
    />
  );
}
