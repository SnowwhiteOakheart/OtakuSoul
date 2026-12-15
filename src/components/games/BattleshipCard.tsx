import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Shuffle } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { SIZE, battleship, knowledge, type BattleshipState } from '../../games/battleship';
import { addToRecord, loadRecord, type GameRecord } from '../../games/gamePrefs';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useGameTable } from './useGameTable';

const GAME = 'battleship';
/** The user is player 0, the character player 1; who fires first changes every game. */
const HUMAN = 0;
const CHARACTER = 1;
const THINK_MS = 700;
/** Hits and misses are many: only some get a comment (sinking and winning always do). */
const HIT_REMARK_CHANCE = 0.4;
const MISS_REMARK_CHANCE = 0.1;

const newGame = (characterStarts: boolean): BattleshipState => ({ ...battleship.init(2), turn: characterStarts ? CHARACTER : HUMAN });

/**
 * Battleship against the chat's character: your fleet on the left, its sea on the right. The
 * character's shots come from `games/battleship.ts` and only know what its shots revealed.
 */
export function BattleshipCard({ character, onClose }: { character: CharacterProfile; onClose: () => void }) {
  const { t } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const { prefs, updatePrefs, remark, comment, nameOf, styleOf } = useGameTable(GAME);
  const name = nameOf(character);
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(GAME, character.id));
  const [characterStarts, setCharacterStarts] = useState(false);
  const [state, setState] = useState<BattleshipState>(() => newGame(false));
  const result = battleship.result(state);
  const characterTurn = !result && state.turn === CHARACTER;
  const started = state.shots[0].length + state.shots[1].length > 0;

  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    comment({ moment: 'start', speaker: character, byCharacter: true, record });
  }, [comment, character, record]);

  const fire = (cell: number) => {
      const before = state;
      if (battleship.result(before) || !battleship.legalMoves(before).includes(cell)) return;
      const byCharacter = before.turn === CHARACTER;
      const after = battleship.apply(before, cell);
      const moment = battleship.describe(before, cell, after);
      let recordNow = record;
      if (after.winner !== null) {
        recordNow = addToRecord(GAME, character.id, after.winner === CHARACTER);
        setRecord(recordNow);
      }
      setState(after);
      const chance = moment === 'hit' ? HIT_REMARK_CHANCE : moment === 'move' ? MISS_REMARK_CHANCE : 1;
      if (Math.random() < chance) comment({ moment, speaker: character, byCharacter, record: recordNow });
  };

  const characterMove = useEffectEvent(() => fire(battleship.chooseMove(state, styleOf(character), Math.random)));
  useEffect(() => {
    if (!characterTurn) return;
    const timer = setTimeout(characterMove, THINK_MS);
    return () => clearTimeout(timer);
  }, [characterTurn, state]);

  const again = () => {
    const next = !characterStarts;
    setCharacterStarts(next);
    setState(newGame(next));
    comment({ moment: 'start', speaker: character, byCharacter: true, record });
  };

  // What the user sees of the character's sea: only their own shots (and all ships once it ends).
  const seen = knowledge(state, HUMAN);
  const theirShips = new Set(state.fleets[CHARACTER].flatMap((s) => s.cells));
  const ownShips = new Set(state.fleets[HUMAN].flatMap((s) => s.cells));
  const shotAtMe = new Set(state.shots[CHARACTER]);
  const left = (player: 0 | 1) =>
    state.fleets[player].filter((ship) => !ship.cells.every((c) => state.shots[player === 0 ? 1 : 0].includes(c))).length;

  const cellBase = 'flex h-6 w-6 items-center justify-center rounded-[3px] text-[11px] leading-none';
  const ownSea = (
    <div>
      <p className="mb-1 text-[11px] text-slate-400">{t('games.battleship.yourFleet', { count: left(HUMAN) })}</p>
      <div role="grid" aria-label={t('games.battleship.yourSea')} className="grid gap-0.5 rounded-lg bg-sky-950/60 p-1" style={{ gridTemplateColumns: `repeat(${SIZE}, auto)` }}>
        {Array.from({ length: SIZE * SIZE }, (_x, cell) => {
          const ship = ownShips.has(cell);
          const shot = shotAtMe.has(cell);
          return (
            <span
              key={cell}
              role="gridcell"
              data-own-cell={ship ? (shot ? 'hit' : 'ship') : shot ? 'miss' : 'water'}
              className={`${cellBase} ${ship ? (shot ? 'bg-rose-500 text-white' : 'bg-slate-400/80') : 'bg-sky-900/50 text-sky-300/70'} ${
                state.last?.player === CHARACTER && state.last.cell === cell ? 'ring-2 ring-amber-300' : ''
              }`}
            >
              {shot ? (ship ? '✕' : '•') : ''}
            </span>
          );
        })}
      </div>
    </div>
  );

  const theirSea = (
    <div>
      <p className="mb-1 text-[11px] text-slate-400">{t('games.battleship.theirFleet', { name, count: left(CHARACTER) })}</p>
      <div role="grid" aria-label={t('games.battleship.theirSea', { name })} className="grid gap-0.5 rounded-lg bg-sky-950/60 p-1" style={{ gridTemplateColumns: `repeat(${SIZE}, auto)` }}>
        {Array.from({ length: SIZE * SIZE }, (_x, cell) => {
          const row = Math.floor(cell / SIZE);
          const col = cell % SIZE;
          const hit = seen.hits.has(cell);
          const miss = seen.misses.has(cell);
          const sunk = seen.sunkCells.has(cell);
          const revealed = !!result && theirShips.has(cell) && !hit;
          const label = t('games.battleship.cell', { cell: `${String.fromCharCode(65 + col)}${row + 1}` });
          return (
            <button
              key={cell}
              type="button"
              role="gridcell"
              disabled={!!result || characterTurn || hit || miss}
              onClick={() => fire(cell)}
              aria-label={label}
              data-their-cell={sunk ? 'sunk' : hit ? 'hit' : miss ? 'miss' : 'unknown'}
              data-cell={cell}
              className={`${cellBase} ${
                sunk ? 'bg-rose-700 text-white' : hit ? 'bg-rose-500 text-white' : miss ? 'bg-sky-900/50 text-sky-300/70' : revealed ? 'bg-slate-500/50' : 'bg-sky-800/60 enabled:hover:bg-accent-500/60'
              } ${state.last?.player === HUMAN && state.last.cell === cell ? 'ring-2 ring-amber-300' : ''} disabled:cursor-default`}
            >
              {hit ? '✕' : miss ? '•' : ''}
            </button>
          );
        })}
      </div>
    </div>
  );

  const status = result
    ? result.winner === HUMAN
      ? t('games.youWon')
      : t('games.characterWon', { name })
    : characterTurn
      ? t('games.characterTurn', { name })
      : t('games.battleship.yourShot');

  return (
    <GameFrame
      game={GAME}
      title={t('games.battleship.title', { name })}
      record={t('games.record', { name, won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name })}
      onClose={onClose}
      board={
        <div className="flex flex-wrap gap-4">
          {ownSea}
          {theirSea}
        </div>
      }
      status={
        <>
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {status}
          </p>
          {state.last && !result && (
            <p className="text-xs text-slate-400" data-game-last>
              {t(
                state.last.sunk ? 'games.battleship.lastSunk' : state.last.hit ? 'games.battleship.lastHit' : 'games.battleship.lastMiss',
                { who: state.last.player === HUMAN ? t('games.you') : name },
              )}
            </p>
          )}
          {!started && !result && (
            <button
              type="button"
              onClick={() => setState((s) => battleship.reshuffle(s, HUMAN, Math.random))}
              data-game-reshuffle
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
            >
              <Shuffle className="h-3.5 w-3.5" />
              {t('games.battleship.reshuffle')}
            </button>
          )}
        </>
      }
      remark={remark}
      onAgain={result ? again : null}
      prefs={prefs}
      updatePrefs={updatePrefs}
    />
  );
}
