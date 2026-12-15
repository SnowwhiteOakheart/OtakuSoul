import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { COLUMNS, ROWS, connectFour, landingRow, type ConnectFourState } from '../../games/connectFour';
import { addToRecord, loadRecord, type GameRecord } from '../../games/gamePrefs';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useGameTable } from './useGameTable';

const GAME = 'connectFour';
/** How long the character "thinks" before its piece drops (ms). */
const THINK_MS = 650;
/** Ordinary moves get a comment now and then, not every time. */
const MOVE_REMARK_CHANCE = 0.2;

/**
 * Connect Four against the chat's character. Rules and the character's moves are code
 * (`games/connectFour.ts`); the character only comments. Nothing is saved into the chat.
 */
export function ConnectFourCard({ character, onClose }: { character: CharacterProfile; onClose: () => void }) {
  const { t } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const { prefs, updatePrefs, remark, comment, nameOf, styleOf } = useGameTable(GAME);
  const name = nameOf(character);
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(GAME, character.id));
  // The user plays player 0 or 1 by turns; the character the other.
  const [humanStarts, setHumanStarts] = useState(true);
  const [state, setState] = useState<ConnectFourState>(() => connectFour.init(2));
  const human = humanStarts ? 0 : 1;
  const result = connectFour.result(state);
  const characterTurn = !result && connectFour.current(state) !== human;

  // A greeting for the first game (later ones greet from `again`).
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    comment({ moment: 'start', speaker: character, byCharacter: true, record });
  }, [comment, character, record]);

  const play = (column: number) => {
      const before = state;
      if (connectFour.result(before) || !connectFour.legalMoves(before).includes(column)) return;
      const byCharacter = connectFour.current(before) !== human;
      const after = connectFour.apply(before, column);
      const moment = connectFour.describe(before, column, after);
      let recordNow = record;
      const end = connectFour.result(after);
      if (end) {
        recordNow = addToRecord(GAME, character.id, end.winner === null ? null : end.winner !== human);
        setRecord(recordNow);
      }
      setState(after);
      if (moment !== 'move' || Math.random() < MOVE_REMARK_CHANCE) comment({ moment, speaker: character, byCharacter, record: recordNow });
  };

  // The character's turn: the game AI picks, after a short pause.
  const characterMove = useEffectEvent(() => play(connectFour.chooseMove(state, styleOf(character), Math.random)));
  useEffect(() => {
    if (!characterTurn) return;
    const timer = setTimeout(characterMove, THINK_MS);
    return () => clearTimeout(timer);
  }, [characterTurn, state]);

  const again = () => {
    setHumanStarts((h) => !h);
    setState(connectFour.init(2));
    comment({ moment: 'start', speaker: character, byCharacter: true, record });
  };

  const status = result
    ? result.winner === null
      ? t('games.draw')
      : result.winner === human
        ? t('games.youWon')
        : t('games.characterWon', { name })
    : characterTurn
      ? t('games.characterTurn', { name })
      : t('games.yourTurn');

  const board = (
    <div
      role="grid"
      aria-label={t('games.connectFour.board')}
      className="grid gap-1 rounded-lg bg-accent-900/40 p-1.5"
      style={{ gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: COLUMNS }, (_col, column) => {
        const full = landingRow(state.board, column) < 0;
        return (
          <button
            key={column}
            type="button"
            role="gridcell"
            disabled={!!result || characterTurn || full}
            onClick={() => play(column)}
            aria-label={t('games.connectFour.column', { column: column + 1 })}
            data-game-column={column}
            className="group flex flex-col gap-1 rounded-md p-0.5 outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400 enabled:hover:bg-white/5 disabled:cursor-default"
          >
            {Array.from({ length: ROWS }, (_cell, row) => {
              const cell = row * COLUMNS + column;
              const owner = state.board[cell];
              const winning = state.line?.includes(cell);
              return (
                <span
                  key={row}
                  data-game-cell={owner === null ? 'empty' : owner === human ? 'you' : 'character'}
                  className={`block h-7 w-7 rounded-full border ${
                    owner === null
                      ? 'border-slate-700 bg-slate-950/70'
                      : owner === human
                        ? 'border-accent-300 bg-accent-400'
                        : 'border-rose-300 bg-rose-400'
                  } ${winning ? 'ring-2 ring-amber-300' : ''} ${cell === state.last ? 'scale-105' : ''}`}
                />
              );
            })}
          </button>
        );
      })}
    </div>
  );

  return (
    <GameFrame
      game={GAME}
      title={t('games.connectFour.title', { name })}
      record={t('games.record', { name, won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name })}
      onClose={onClose}
      board={board}
      status={
        <>
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {status}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className="inline-block h-3 w-3 rounded-full bg-accent-400" aria-hidden /> {t('games.you')}
            <span className="ml-2 inline-block h-3 w-3 rounded-full bg-rose-400" aria-hidden /> {name}
          </div>
        </>
      }
      remark={remark}
      onAgain={result ? again : null}
      prefs={prefs}
      updatePrefs={updatePrefs}
    />
  );
}
