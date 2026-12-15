import type { ReactNode } from 'react';
import { Loader2, RotateCcw, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import { DIFFICULTIES, type Difficulty } from '../../games/playStyle';
import type { GamePrefs } from '../../games/gamePrefs';
import type { GameId } from '../../games/gameStore';
import type { Remark } from './useGameTable';

const DIFFICULTY_LABELS: Record<Difficulty, TranslationKey> = {
  nature: 'games.difficulty.nature',
  easy: 'games.difficulty.easy',
  hard: 'games.difficulty.hard',
};

interface GameFrameProps {
  game: GameId;
  title: string;
  /** The record line in the header (empty = none). */
  record: string;
  onClose: () => void;
  /** The board (left on wide screens). */
  board: ReactNode;
  /** Whose turn, the result, the buttons of the game (right). */
  status: ReactNode;
  remark: Remark | null;
  /** Shown once a game is over. */
  onAgain: (() => void) | null;
  prefs: GamePrefs;
  updatePrefs: (next: Partial<GamePrefs>) => void;
}

/** The card around every mini-game above the chat's messages: header, board, comment, settings. */
export function GameFrame({ game, title, record, onClose, board, status, remark, onAgain, prefs, updatePrefs }: GameFrameProps) {
  const { t } = useTranslation();
  // A cap on the height: big boards scroll inside the card, the messages and the input stay.
  return (
    <section className="max-h-[60vh] shrink-0 overflow-y-auto border-b border-slate-800 bg-slate-900/70 px-4 py-3" data-game={game} aria-label={title}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="mr-auto text-sm font-semibold text-slate-100">{title}</h2>
        {record && (
          <span className="text-[11px] text-slate-400" data-game-record>
            {record}
          </span>
        )}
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

      <div className="mt-2 flex flex-wrap items-start gap-4">
        {board}
        <div className="min-w-[12rem] flex-1 space-y-2 text-sm">
          {status}
          {remark && (
            <p className="rounded-lg bg-slate-800/70 px-3 py-2 text-slate-200" data-game-remark aria-live="polite">
              <span className="font-semibold text-rose-200">{remark.name}: </span>
              {remark.pending ? <Loader2 className="inline h-3.5 w-3.5 animate-spin" aria-label={t('games.thinking')} /> : remark.text}
            </p>
          )}
          {onAgain && (
            <button
              type="button"
              onClick={onAgain}
              data-game-again
              className="flex items-center gap-1.5 rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('games.again')}
            </button>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-300">
            <label className="flex items-center gap-1.5">
              {t('games.difficulty')}
              <select
                value={prefs.difficulty}
                onChange={(e) => updatePrefs({ difficulty: e.target.value as Difficulty })}
                className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5"
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {t(DIFFICULTY_LABELS[d])}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5" title={t('games.aiRemarksHint')}>
              <input type="checkbox" checked={prefs.aiRemarks} onChange={(e) => updatePrefs({ aiRemarks: e.target.checked })} />
              {t('games.aiRemarks')}
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}
