import { Loader2, RotateCcw } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import type { ScriptGameInfo } from '../../games/script/catalog';
import { pickText, type BoardTone, type ScriptView, type ViewCell } from '../../games/script/validate';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useScriptDuel } from './useScriptDuel';

const BOARD: Record<BoardTone, string> = {
  wood: 'bg-amber-950/70',
  green: 'bg-emerald-950/70',
  blue: 'bg-sky-950/70',
  slate: 'bg-slate-950/70',
};
const CELL: Record<BoardTone, { light: string; dark: string }> = {
  wood: { light: 'bg-amber-700/50', dark: 'bg-amber-900/70' },
  green: { light: 'bg-emerald-700/50', dark: 'bg-emerald-900/70' },
  blue: { light: 'bg-sky-800/50', dark: 'bg-sky-950/80' },
  slate: { light: 'bg-slate-700/50', dark: 'bg-slate-800/80' },
};

/** Cell size by board width, so a 19 × 19 board still fits next to the comment. */
const cellSize = (cols: number) => (cols <= 8 ? 'h-10 w-10 text-base' : cols <= 12 ? 'h-8 w-8 text-sm' : 'h-6 w-6 text-[11px]');

/**
 * An own game (script) against the chat's character. The script only describes the board as a
 * grid of cells with pieces (`view`), the card draws it: no HTML from the script, all its texts
 * as plain text. A click plays the legal move of that cell.
 */
export function ScriptGameCard({ game, character, onClose }: { game: ScriptGameInfo; character: CharacterProfile; onClose: () => void }) {
  const { t, currentLanguage } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const title = pickText(game.name, currentLanguage);
  const duel = useScriptDuel(game, title, character);
  const { snapshot, human, result, characterTurn, busy, error, record } = duel;
  const name = duel.nameOf(character);
  const yourTurn = !!snapshot && !result && !characterTurn && !busy && !error;

  const status = error
    ? t('games.script.broken')
    : !snapshot
      ? t('games.script.loading')
      : result
        ? result.winner === null
          ? t('games.draw')
          : result.winner === human
            ? t('games.youWon')
            : t('games.characterWon', { name })
        : characterTurn
          ? t('games.characterTurn', { name })
          : t('games.yourTurn');

  const board = snapshot ? (
    <ScriptBoard view={snapshot.view} human={human} enabled={yourTurn} onMove={duel.move} />
  ) : (
    <div className="flex h-32 w-32 items-center justify-center rounded-lg bg-slate-950/60">
      <Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-label={t('games.script.loading')} />
    </div>
  );

  return (
    <GameFrame
      game={game.id}
      title={t('games.script.title', { game: title, name })}
      record={t('games.record', { name, won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name })}
      onClose={onClose}
      board={board}
      status={
        <>
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {status}
          </p>
          {error && (
            <div className="space-y-2" data-script-error>
              <p className="rounded-lg bg-rose-950/60 px-3 py-2 text-xs text-rose-200">{error}</p>
              <button
                type="button"
                onClick={duel.again}
                className="flex items-center gap-1.5 rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t('games.script.restart')}
              </button>
            </div>
          )}
          {snapshot && !error && (
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="inline-block h-3 w-3 rounded-full bg-accent-400" aria-hidden /> {t('games.you')}
              <span className="ml-2 inline-block h-3 w-3 rounded-full bg-rose-400" aria-hidden /> {name}
            </div>
          )}
          {snapshot?.view.text && (
            <p className="text-xs text-slate-300" data-script-text>
              {snapshot.view.text}
            </p>
          )}
          {snapshot && snapshot.view.buttons.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {snapshot.view.buttons.map((button) => (
                <button
                  key={button.move}
                  type="button"
                  disabled={!yourTurn}
                  onClick={() => duel.move(button.move)}
                  data-script-button={button.move}
                  className="rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white enabled:hover:bg-accent-500 disabled:opacity-50"
                >
                  {button.label}
                </button>
              ))}
            </div>
          )}
          {game.hint && <p className="text-[11px] text-slate-500">{pickText(game.hint, currentLanguage)}</p>}
        </>
      }
      remark={duel.remark}
      onAgain={result ? duel.again : null}
      prefs={duel.prefs}
      updatePrefs={duel.updatePrefs}
    />
  );
}

function ScriptBoard({ view, human, enabled, onMove }: { view: ScriptView; human: number; enabled: boolean; onMove: (move: number) => void }) {
  const { t } = useTranslation();
  const size = cellSize(view.cols);
  return (
    <div
      role="grid"
      aria-label={t('games.board')}
      className={`grid gap-0.5 rounded-lg p-1 ${BOARD[view.tone]}`}
      style={{ gridTemplateColumns: `repeat(${view.cols}, auto)` }}
      data-script-board
    >
      {view.cells.map((cell, index) => {
        const row = Math.floor(index / view.cols);
        const col = index % view.cols;
        const playable = enabled && cell.move !== undefined;
        return (
          <button
            key={index}
            type="button"
            role="gridcell"
            disabled={!playable}
            onClick={() => cell.move !== undefined && onMove(cell.move)}
            aria-label={t('games.cell', { cell: `${col < 26 ? String.fromCharCode(65 + col) : col + 1}${row + 1}` })}
            data-script-cell={index}
            data-game-cell={cell.piece === undefined ? 'empty' : cell.piece === human ? 'you' : 'character'}
            className={`flex ${size} items-center justify-center rounded-[3px] ${CELL[view.tone][cell.tone ?? 'light']} outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400 enabled:hover:brightness-125 disabled:cursor-default`}
          >
            <Piece cell={cell} human={human} />
          </button>
        );
      })}
    </div>
  );
}

function Piece({ cell, human }: { cell: ViewCell; human: number }) {
  const ring = cell.mark === 'win' ? 'ring-2 ring-amber-300' : cell.mark === 'last' ? 'ring-2 ring-amber-200/70' : '';
  if (cell.piece === undefined) {
    if (cell.label) return <span className={`font-semibold text-slate-200 ${ring}`}>{cell.label}</span>;
    return cell.mark === 'hint' ? <span className="block h-1.5 w-1.5 rounded-full bg-slate-200/70" /> : null;
  }
  const mine = cell.piece === human;
  return (
    <span
      className={`flex h-[80%] w-[80%] items-center justify-center rounded-full border font-bold text-slate-950 ${
        mine ? 'border-accent-200 bg-accent-400' : 'border-rose-200 bg-rose-400'
      } ${ring}`}
    >
      {cell.label}
    </span>
  );
}
