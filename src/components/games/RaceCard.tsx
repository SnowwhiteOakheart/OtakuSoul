import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { GOAL, OUT, PIECES, TRACK, race, raceVictim, square } from '../../games/race';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { HUMAN, useGroupGame } from './useGroupGame';

const GAME = 'race';
const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
/** Colour per player: you violet, the characters rose, amber, sky. */
const COLORS = ['#a855f7', '#fb7185', '#fbbf24', '#38bdf8'];
const SIDE = 300;
const C = SIDE / 2;
const R = 106;

const angleOf = (sq: number) => (sq / TRACK) * Math.PI * 2 - Math.PI / 2;
const polar = (angle: number, radius: number): [number, number] => [C + Math.cos(angle) * radius, C + Math.sin(angle) * radius];

/** Where a piece is drawn: out (beside its start), on the track or in its goal lane. */
function spot(seat: number, walked: number, piece: number): [number, number] {
  const start = angleOf(square(seat, 0));
  if (walked === OUT) {
    const a = start - 0.13 + (piece % 2) * 0.13;
    return polar(a, R + 16 + Math.floor(piece / 2) * 13);
  }
  if (walked < TRACK) return polar(angleOf(square(seat, walked)), R);
  // The goal lane runs inwards from the square before the start.
  const lane = angleOf(square(seat, TRACK - 1));
  return polar(lane, R - 20 - (walked - TRACK) * 18);
}

/**
 * The race game for up to four: roll, then click one of your pieces that may move (they glow).
 * The characters play their own turns.
 */
export function RaceCard({ characters: joined, onClose }: { characters: CharacterProfile[]; onClose: () => void }) {
  const { t } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const game = useGroupGame(GAME, race, joined, { thinkMs: 700, victim: (_b, _m, after) => raceVictim(after) });
  const { state, result, myTurn, play, playerName, record, host } = game;
  const you = t('games.you');
  const moves = myTurn ? race.legalMoves(state) : [];
  const movable = moves.flatMap((m) => (m.kind === 'move' ? [m.piece] : []));
  const mustPass = moves.some((m) => m.kind === 'pass');

  const board = (
    <svg width={SIDE} height={SIDE} viewBox={`0 0 ${SIDE} ${SIDE}`} role="img" aria-label={t('games.board')} className="rounded-lg bg-slate-950/60">
      {Array.from({ length: TRACK }, (_x, sq) => {
        const [x, y] = polar(angleOf(sq), R);
        const seat = sq % (TRACK / 4) === 0 ? state.seats.indexOf(sq / (TRACK / 4)) : -1;
        return <circle key={sq} cx={x} cy={y} r={7} fill={seat >= 0 ? `${COLORS[seat]}55` : '#1e293b'} stroke="#475569" strokeWidth={1} />;
      })}
      {state.seats.map((seat, player) =>
        Array.from({ length: GOAL }, (_x, g) => {
          const [x, y] = spot(seat, TRACK + g, 0);
          return <circle key={`${player}-${g}`} cx={x} cy={y} r={7} fill={`${COLORS[player]}22`} stroke={COLORS[player]} strokeWidth={1} />;
        }),
      )}
      {state.pieces.map((row, player) =>
        row.map((walked, piece) => {
          const [x, y] = spot(state.seats[player]!, walked, piece);
          const can = player === HUMAN && movable.includes(piece);
          const just = state.last?.player === player && state.last.piece === piece;
          return (
            <g key={`${player}-${piece}`}>
              <circle cx={x} cy={y} r={6} fill={COLORS[player]} stroke={can ? '#fde68a' : just ? '#ffffff' : '#0f172a'} strokeWidth={can ? 2.5 : 1.5} />
              {can && (
                // A transparent button over a piece you may move.
                <foreignObject x={x - 11} y={y - 11} width={22} height={22}>
                  <button
                    type="button"
                    onClick={() => play({ kind: 'move', piece })}
                    aria-label={t('games.race.piece', { n: piece + 1 })}
                    data-race-piece={piece}
                    className="h-full w-full cursor-pointer rounded-full"
                  />
                </foreignObject>
              )}
            </g>
          );
        }),
      )}
      {state.roll !== null && (
        <text x={C} y={C + 14} textAnchor="middle" fontSize={40} fill={COLORS[state.turn]} data-race-roll={state.roll}>
          {FACES[state.roll - 1]}
        </text>
      )}
    </svg>
  );

  const hostName = game.nameOf(host);
  return (
    <GameFrame
      game={GAME}
      title={t('games.race.title')}
      record={t('games.record', { name: hostName, won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name })}
      onClose={onClose}
      board={board}
      status={
        <>
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {result
              ? result.winner === HUMAN
                ? t('games.youWon')
                : t('games.characterWon', { name: playerName(result.winner ?? 0, you) })
              : myTurn
                ? state.roll === null
                  ? t('games.yourTurn')
                  : mustPass
                    ? t('games.race.noMove')
                    : t('games.race.pick')
                : t('games.characterTurn', { name: playerName(state.turn, you) })}
          </p>
          {myTurn && state.roll === null && (
            <button
              type="button"
              onClick={() => play({ kind: 'roll', value: 1 + Math.floor(Math.random() * 6) })}
              data-race-roll-button
              className="rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500"
            >
              {state.tries > 1 ? t('games.race.rollTries', { tries: state.tries }) : t('games.race.roll')}
            </button>
          )}
          {mustPass && (
            <button type="button" onClick={() => play({ kind: 'pass' })} data-race-pass className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs text-slate-100 hover:bg-slate-600">
              {t('games.race.next')}
            </button>
          )}
          <ul className="space-y-0.5 text-[11px] text-slate-400">
            {state.pieces.map((row, player) => (
              <li key={player} className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLORS[player] }} aria-hidden />
                {t('games.race.home', { name: playerName(player, you), home: row.filter((p) => p >= TRACK).length, all: PIECES })}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-slate-500">{t('games.race.rules')}</p>
        </>
      }
      remark={game.remark}
      onAgain={result ? game.again : null}
      prefs={game.prefs}
      updatePrefs={game.updatePrefs}
    />
  );
}
