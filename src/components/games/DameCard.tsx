import { useState } from 'react';
import { Crown } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { SIZE, dame, isDark, type DameMove } from '../../games/dame';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useDuel } from './useDuel';

const GAME = 'dame';

/**
 * Dame against the chat's character: click one of your pieces, then where it ends; a capture over
 * several pieces goes in one go. The user always plays from the bottom.
 */
export function DameCard({ character, onClose }: { character: CharacterProfile; onClose: () => void }) {
  const { t } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const duel = useDuel(GAME, dame, character, { thinkMs: 700 });
  const { state, human, result, characterTurn, play, record } = duel;
  const name = duel.nameOf(character);
  const [selected, setSelected] = useState<number | null>(null);
  const moves: DameMove[] = result || characterTurn ? [] : dame.legalMoves(state);
  const ends = selected !== null ? moves.filter((m) => m.from === selected).map((m) => m.path.at(-1)!) : [];
  // Player 0 starts at the bottom: when the character starts, turn the board so yours stays below.
  const flip = human === 1;
  const cells = Array.from({ length: SIZE * SIZE }, (_x, i) => (flip ? SIZE * SIZE - 1 - i : i));

  const click = (cell: number) => {
    const piece = state.board[cell];
    if (piece && piece.owner === human && moves.some((m) => m.from === cell)) {
      setSelected(cell === selected ? null : cell);
      return;
    }
    if (selected === null) return;
    const options = moves.filter((m) => m.from === selected && m.path.at(-1) === cell).sort((a, b) => b.captured.length - a.captured.length);
    if (options[0]) {
      setSelected(null);
      play(options[0]);
    }
  };

  const last = state.last;
  const board = (
    <div role="grid" aria-label={t('games.board')} className="grid rounded-lg border border-amber-900/60 p-0.5" style={{ gridTemplateColumns: `repeat(${SIZE}, auto)` }}>
      {cells.map((cell) => {
        const piece = state.board[cell];
        const dark = isDark(cell);
        const mine = piece && piece.owner === human;
        const movable = !!mine && moves.some((m) => m.from === cell);
        const target = ends.includes(cell);
        const row = Math.floor(cell / SIZE);
        const col = cell % SIZE;
        return (
          <button
            key={cell}
            type="button"
            role="gridcell"
            disabled={!movable && !target}
            onClick={() => click(cell)}
            aria-label={t('games.cell', { cell: `${String.fromCharCode(65 + col)}${SIZE - row}` })}
            data-dame-cell={cell}
            data-dame-piece={piece ? (mine ? 'you' : 'character') : 'empty'}
            className={`flex h-8 w-8 items-center justify-center disabled:cursor-default ${
              last && (last.from === cell || last.path.at(-1) === cell) ? 'bg-amber-600/80' : dark ? 'bg-amber-900/70' : 'bg-amber-100/15'
            } ${target ? 'outline-2 outline-amber-300 -outline-offset-2' : ''}`}
          >
            {piece && (
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full border ${mine ? 'border-accent-200 bg-accent-400' : 'border-rose-200 bg-rose-400'} ${
                  cell === selected ? 'ring-2 ring-amber-300' : movable ? 'ring-1 ring-white/40' : ''
                }`}
              >
                {piece.king && <Crown className="h-3.5 w-3.5 text-white" aria-label={t('games.dame.king')} />}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const mustCapture = moves.some((m) => m.captured.length > 0);
  return (
    <GameFrame
      game={GAME}
      title={t('games.dame.title', { name })}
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
                : mustCapture
                  ? t('games.dame.mustCapture')
                  : t('games.yourTurn')}
          </p>
          <p className="text-[11px] text-slate-500">{t('games.dame.rules')}</p>
        </>
      }
      remark={duel.remark}
      onAgain={
        result
          ? () => {
              setSelected(null);
              duel.again();
            }
          : null
      }
      prefs={duel.prefs}
      updatePrefs={duel.updatePrefs}
    />
  );
}
