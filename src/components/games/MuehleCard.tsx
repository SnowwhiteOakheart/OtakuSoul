import { useState } from 'react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { POINT_XY, muehle, type MuehleMove } from '../../games/muehle';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useDuel } from './useDuel';

const GAME = 'muehle';
const UNIT = 38;
const PAD = 14;
const SIDE = UNIT * 6 + PAD * 2;
const LINES: [number, number, number, number][] = [
  [0, 0, 6, 0], [6, 0, 6, 6], [6, 6, 0, 6], [0, 6, 0, 0],
  [1, 1, 5, 1], [5, 1, 5, 5], [5, 5, 1, 5], [1, 5, 1, 1],
  [2, 2, 4, 2], [4, 2, 4, 4], [4, 4, 2, 4], [2, 4, 2, 2],
  [3, 0, 3, 2], [3, 4, 3, 6], [0, 3, 2, 3], [4, 3, 6, 3],
];
const at = (v: number) => PAD + v * UNIT;

/**
 * Mühle against the chat's character. Placing: click a point. Moving: click your stone, then
 * where it goes. After a mill, click the stone of the character to take.
 */
export function MuehleCard({ character, onClose }: { character: CharacterProfile; onClose: () => void }) {
  const { t } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const duel = useDuel(GAME, muehle, character, { thinkMs: 700 });
  const { state, human, result, characterTurn, play, record } = duel;
  const name = duel.nameOf(character);
  const [selected, setSelected] = useState<number | null>(null);
  const [pending, setPending] = useState<{ from: number | null; to: number } | null>(null);
  const moves: MuehleMove[] = result || characterTurn ? [] : muehle.legalMoves(state);
  const placing = moves.some((m) => m.from === null);

  const commit = (move: MuehleMove) => {
    setSelected(null);
    setPending(null);
    play(move);
  };
  const goTo = (from: number | null, to: number) => {
    const fitting = moves.filter((m) => m.from === from && m.to === to);
    if (fitting.length === 0) return false;
    if (fitting[0]!.remove === null) commit(fitting[0]!);
    else setPending({ from, to });
    return true;
  };
  const click = (point: number) => {
    if (pending) {
      const take = moves.find((m) => m.from === pending.from && m.to === pending.to && m.remove === point);
      if (take) commit(take);
      return;
    }
    if (placing) {
      goTo(null, point);
      return;
    }
    if (state.board[point] === human && moves.some((m) => m.from === point)) {
      setSelected(point === selected ? null : point);
      return;
    }
    if (selected !== null) goTo(selected, point);
  };

  const removable = pending ? moves.filter((m) => m.from === pending.from && m.to === pending.to).map((m) => m.remove) : [];
  const targets = selected !== null ? moves.filter((m) => m.from === selected).map((m) => m.to) : placing && !pending ? moves.map((m) => m.to) : [];
  const shown = state.board.slice();
  if (pending) {
    if (pending.from !== null) shown[pending.from] = null;
    shown[pending.to] = human;
  }
  const lastMove = state.last;

  const board = (
    <div className="relative rounded-lg bg-amber-950/50" style={{ width: SIDE, height: SIDE }} role="grid" aria-label={t('games.board')}>
      <svg width={SIDE} height={SIDE} className="absolute inset-0" aria-hidden>
        {LINES.map(([x1, y1, x2, y2], i) => (
          <line key={i} x1={at(x1)} y1={at(y1)} x2={at(x2)} y2={at(y2)} stroke="rgb(253 230 138 / 0.45)" strokeWidth={2} />
        ))}
      </svg>
      {POINT_XY.map(([x, y], point) => {
        const owner = shown[point];
        const active = targets.includes(point) || removable.includes(point) || (owner === human && !placing && !pending && moves.some((m) => m.from === point));
        return (
          <button
            key={point}
            type="button"
            role="gridcell"
            disabled={!active}
            onClick={() => click(point)}
            aria-label={t('games.muehle.point', { point: point + 1 })}
            data-muehle-point={point}
            data-muehle-owner={owner === null ? 'empty' : owner === human ? 'you' : 'character'}
            className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full disabled:cursor-default"
            style={{ left: at(x), top: at(y) }}
          >
            {owner === null ? (
              <span className={`block rounded-full ${targets.includes(point) ? 'h-3 w-3 bg-amber-200/80' : 'h-2 w-2 bg-amber-200/50'}`} />
            ) : (
              <span
                className={`block h-6 w-6 rounded-full border ${owner === human ? 'border-accent-200 bg-accent-400' : 'border-rose-200 bg-rose-400'} ${
                  removable.includes(point) ? 'ring-2 ring-red-400' : point === selected ? 'ring-2 ring-amber-300' : lastMove && (lastMove.to === point) ? 'ring-1 ring-amber-200' : ''
                }`}
              />
            )}
          </button>
        );
      })}
    </div>
  );

  const hint = pending
    ? t('games.muehle.take', { name })
    : placing
      ? t('games.muehle.place')
      : selected !== null
        ? t('games.muehle.whereTo')
        : t('games.muehle.pick');
  return (
    <GameFrame
      game={GAME}
      title={t('games.muehle.title', { name })}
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
                : hint}
          </p>
          <p className="text-[11px] text-slate-400" data-muehle-hand>
            {t('games.muehle.inHand', { you: state.inHand[human === 0 ? 0 : 1], name, them: state.inHand[human === 0 ? 1 : 0] })}
          </p>
          <p className="text-[11px] text-slate-500">{t('games.muehle.rules')}</p>
        </>
      }
      remark={duel.remark}
      onAgain={
        result
          ? () => {
              setSelected(null);
              setPending(null);
              duel.again();
            }
          : null
      }
      prefs={duel.prefs}
      updatePrefs={duel.updatePrefs}
    />
  );
}
