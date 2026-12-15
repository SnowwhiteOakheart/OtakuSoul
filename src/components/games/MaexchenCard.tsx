import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { MAEXCHEN, callable, maexchen, rollDice, valueOf, type MaexchenMove, type MaexchenState } from '../../games/maexchen';
import { addToRecord, loadRecord, type GameRecord } from '../../games/gamePrefs';
import type { CharacterProfile } from '../../types';
import type { GameMoment } from '../../types/generated/GameMoment';
import { GameFrame } from './GameFrame';
import { useGameTable } from './useGameTable';

const GAME = 'maexchen';
/** The user is player 0, the characters follow in the order of the chat. */
const HUMAN = 0;
const THINK_MS = 900;
/** After a doubt the table shows what lay under the cup a little longer. */
const REVEAL_MS = 2000;
const DICE = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

/** The two dice behind a value (higher first; Mäxchen as 2 and 1). */
const diceOf = (value: number): [number, number] => [Math.floor(value / 10), value % 10];

/**
 * Mäxchen with every character of the chat (one in a plain chat, all of a group). Rolls, calls,
 * bluffs and doubts of the characters come from `games/maexchen.ts`; they only comment.
 */
export function MaexchenCard({ characters: joined, onClose }: { characters: CharacterProfile[]; onClose: () => void }) {
  // The players of this game (the card starts over when they change, see `GameArea`).
  const [characters] = useState(joined);
  const { t } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const { prefs, updatePrefs, remark, comment, nameOf, styleOf } = useGameTable(GAME);
  const players = characters.length + 1;
  const [round, setRound] = useState(0);
  const [state, setState] = useState<MaexchenState>(() => maexchen.init(players));
  const [choice, setChoice] = useState<number | null>(null);
  const host = characters[0]!;
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(GAME, host.id));
  const charOf = (player: number) => characters[player - 1]!;
  const playerName = (player: number) => (player === HUMAN ? t('games.you') : nameOf(charOf(player)));
  const result = maexchen.result(state);
  const myTurn = !result && state.turn === HUMAN;

  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    comment({ moment: 'start', speaker: host, byCharacter: true, record });
  }, [comment, host, record]);

  /** Who comments a moment: the character who did it, else the one it happened to. */
  const remarkOn = (moment: GameMoment, actor: number, other: number, recordFor: (c: CharacterProfile) => GameRecord) => {
      const speakerIndex = actor !== HUMAN ? actor : other !== HUMAN ? other : 1;
      const speaker = charOf(speakerIndex);
      const counterpart = actor !== HUMAN ? other : actor;
      comment({
        moment,
        speaker,
        byCharacter: actor !== HUMAN,
        opponent: counterpart !== HUMAN && counterpart !== speakerIndex ? nameOf(charOf(counterpart)) : undefined,
        record: recordFor(speaker),
      });
  };

  const act = (move: MaexchenMove) => {
      const before = state;
      const after = maexchen.apply(before, move);
      if (after === before) return;
      const moment = maexchen.describe(before, move, after);
      const records = new Map<string, GameRecord>();
      if (after.winner !== null) {
        if (after.winner === HUMAN) for (const c of characters) records.set(c.id, addToRecord(GAME, c.id, false));
        else records.set(charOf(after.winner).id, addToRecord(GAME, charOf(after.winner).id, true));
        if (records.has(host.id)) setRecord(records.get(host.id)!);
      }
      const recordFor = (c: CharacterProfile) => records.get(c.id) ?? loadRecord(GAME, c.id);
      setState(after);
      setChoice(null);
      const reveal = after.reveal;
      if (moment === 'win') remarkOn('win', after.winner!, after.winner === HUMAN ? 1 : HUMAN, recordFor);
      else if (moment === 'maexchen') remarkOn('maexchen', before.turn, after.turn, recordFor);
      else if (moment === 'caught' && reveal) remarkOn('caught', reveal.doubter, reveal.caller, recordFor);
      else if (moment === 'honest' && reveal) remarkOn('honest', reveal.caller, reveal.doubter, recordFor);
  };

  // The characters' turns, one step at a time. Only a new state restarts the pause (a comment
  // or another re-render must not hold the character back).
  const characterMove = useEffectEvent(() => act(maexchen.chooseMove(state, styleOf(charOf(state.turn)), Math.random)));
  useEffect(() => {
    if (state.winner !== null || state.turn === HUMAN) return;
    const pause = state.phase === 'roll' && state.reveal ? REVEAL_MS : THINK_MS;
    const timer = setTimeout(characterMove, pause);
    return () => clearTimeout(timer);
  }, [state]);

  const again = () => {
    const next = round + 1;
    setRound(next);
    setState({ ...maexchen.init(players), turn: next % players });
    comment({ moment: 'start', speaker: host, byCharacter: true, record });
  };

  const label = (value: number) => (value === MAEXCHEN ? t('games.maexchen.mia') : String(value));
  const options = myTurn && state.phase === 'call' ? callable(state) : [];
  const truth = state.dice ? valueOf(...state.dice) : null;
  const picked = choice ?? (truth !== null && options.includes(truth) ? truth : options[0] ?? null);

  const table = (
    <div className="min-w-[13rem] space-y-1.5 rounded-lg bg-emerald-950/40 p-2.5" data-maexchen-table>
      {Array.from({ length: players }, (_x, p) => (
        <div
          key={p}
          data-maexchen-player={p}
          className={`flex items-center gap-2 rounded-md px-2 py-1 text-xs ${state.turn === p && !result ? 'bg-accent-500/20 text-slate-100' : 'text-slate-300'} ${
            state.lives[p]! <= 0 ? 'opacity-40 line-through' : ''
          }`}
        >
          <span className="mr-auto truncate">{playerName(p)}</span>
          <span className="flex gap-0.5" aria-label={t('games.maexchen.lives', { count: state.lives[p]! })}>
            {Array.from({ length: 3 }, (_h, i) => (
              <Heart key={i} className={`h-3 w-3 ${i < state.lives[p]! ? 'fill-rose-400 text-rose-400' : 'text-slate-600'}`} aria-hidden />
            ))}
          </span>
        </div>
      ))}
    </div>
  );

  const lastReveal = state.reveal && state.phase === 'roll' && !state.call ? state.reveal : null;
  const status = (
    <>
      <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
        {result
          ? result.winner === HUMAN
            ? t('games.youWon')
            : t('games.characterWon', { name: playerName(result.winner!) })
          : myTurn
            ? t('games.yourTurn')
            : t('games.characterTurn', { name: playerName(state.turn) })}
      </p>
      {state.call && (
        <p className="text-sm text-slate-200" data-maexchen-call>
          {t('games.maexchen.called', { name: playerName(state.call.player), value: label(state.call.value) })}
        </p>
      )}
      {lastReveal && (
        <p className="text-sm text-slate-300" data-maexchen-reveal>
          <span className="mr-1 text-2xl leading-none text-amber-200" aria-hidden>
            {diceOf(lastReveal.actual).map((d) => DICE[d - 1]).join('')}
          </span>
          {t(lastReveal.lied ? 'games.maexchen.revealLie' : 'games.maexchen.revealTrue', {
            caller: playerName(lastReveal.caller),
            called: label(lastReveal.called),
            actual: label(lastReveal.actual),
            loser: playerName(lastReveal.loser),
          })}
        </p>
      )}
      {myTurn && state.phase === 'roll' && (
        <button type="button" onClick={() => act({ kind: 'roll', dice: rollDice(Math.random) })} data-maexchen-roll className="rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500">
          {t('games.maexchen.roll')}
        </button>
      )}
      {myTurn && state.phase === 'react' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => act({ kind: 'doubt' })} data-maexchen-doubt className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500">
            {t('games.maexchen.doubt')}
          </button>
          {state.call?.value !== MAEXCHEN && (
            <button type="button" onClick={() => act({ kind: 'roll', dice: rollDice(Math.random) })} data-maexchen-believe className="rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500">
              {t('games.maexchen.believe')}
            </button>
          )}
        </div>
      )}
      {myTurn && state.phase === 'call' && state.dice && picked !== null && (
        <div className="space-y-1.5">
          <p className="text-xs text-slate-300">
            <span className="mr-1.5 text-3xl leading-none text-amber-200" data-maexchen-dice aria-label={t('games.maexchen.yourRoll', { value: label(truth!) })}>
              {state.dice.map((d) => DICE[d - 1]).join('')}
            </span>
            {t('games.maexchen.yourRoll', { value: label(truth!) })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={picked}
              onChange={(e) => setChoice(Number(e.target.value))}
              aria-label={t('games.maexchen.callValue')}
              data-maexchen-value
              className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs"
            >
              {options.map((v) => (
                <option key={v} value={v}>
                  {label(v)}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => act({ kind: 'call', value: picked })} data-maexchen-announce className="rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500">
              {t('games.maexchen.announce')}
            </button>
            {picked !== truth && <span className="text-[11px] text-amber-300">{t('games.maexchen.bluffing')}</span>}
          </div>
        </div>
      )}
      <p className="text-[11px] text-slate-500">{t('games.maexchen.rules')}</p>
    </>
  );

  return (
    <GameFrame
      game={GAME}
      title={characters.length === 1 ? t('games.maexchen.title', { name: nameOf(host) }) : t('games.maexchen.titleGroup')}
      record={characters.length === 1 ? t('games.record', { name: nameOf(host), won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name }) : ''}
      onClose={onClose}
      board={table}
      status={status}
      remark={remark}
      onAgain={result ? again : null}
      prefs={prefs}
      updatePrefs={updatePrefs}
    />
  );
}
