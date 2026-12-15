import { useState } from 'react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation, type TranslationKey } from '../../i18n';
import { BONUS, BONUS_AT, CATEGORIES, ROLLS, dice, rollValues, scoreFor, total, upperSum, type Category } from '../../games/dice';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { HUMAN, useGroupGame } from './useGroupGame';

const GAME = 'dice';
const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const LABEL = Object.fromEntries(CATEGORIES.map((c) => [c, `games.dice.box.${c}`])) as Record<Category, TranslationKey>;

/**
 * The five-dice game with every character of the chat: roll up to three times, click dice to
 * hold them, then click a free box of your column. The characters play their turns step by step.
 */
export function DiceCard({ characters: joined, onClose }: { characters: CharacterProfile[]; onClose: () => void }) {
  const { t } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const game = useGroupGame(GAME, dice, joined, { thinkMs: 900 });
  const { state, result, myTurn, play, playerName, record, host } = game;
  const [held, setHeld] = useState<boolean[]>(() => state.held);
  const rolled = state.rollsLeft < ROLLS;
  // Holding only counts between rolls of your own turn; the shown state follows the game.
  const shownHeld = myTurn && rolled ? held : state.held;
  const you = t('games.you');

  const roll = () => {
    const keep = rolled ? held : state.held.map(() => false);
    setHeld(keep);
    play({ kind: 'roll', held: keep, values: rollValues(keep, state.dice, Math.random) });
  };
  const score = (category: Category) => {
    setHeld(state.held.map(() => false));
    play({ kind: 'score', category });
  };

  const board = (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5" data-dice-row>
        {state.dice.map((value, i) => (
          <button
            key={i}
            type="button"
            disabled={!myTurn || !rolled || state.rollsLeft === 0}
            onClick={() => setHeld((h) => h.map((x, j) => (j === i ? !x : x)))}
            aria-pressed={shownHeld[i]}
            aria-label={t(shownHeld[i] ? 'games.dice.heldDie' : 'games.dice.die', { value })}
            data-dice-die={value}
            data-dice-held={shownHeld[i] ? 'true' : 'false'}
            className={`flex h-11 w-11 items-center justify-center rounded-lg border text-3xl leading-none disabled:cursor-default ${
              shownHeld[i] ? 'border-amber-300 bg-amber-500/20 text-amber-100' : 'border-slate-700 bg-slate-900 text-slate-100'
            } ${rolled ? '' : 'opacity-40'}`}
          >
            {FACES[value - 1]}
          </button>
        ))}
        <button
          type="button"
          disabled={!myTurn || state.rollsLeft === 0}
          onClick={roll}
          data-dice-roll
          className="ml-2 rounded-lg bg-accent-600 px-3 py-2 text-xs font-medium text-white enabled:hover:bg-accent-500 disabled:opacity-40"
        >
          {t('games.dice.roll', { left: state.rollsLeft })}
        </button>
      </div>
      <table className="text-[11px] text-slate-300" data-dice-card>
        <thead>
          <tr>
            <th className="pr-3 text-left font-normal text-slate-500" scope="col">
              {t('games.dice.boxHeader')}
            </th>
            {state.card.map((_row, p) => (
              <th key={p} scope="col" className={`px-1.5 text-center font-medium ${p === state.turn && !result ? 'text-accent-300' : 'text-slate-400'}`}>
                {playerName(p, you)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CATEGORIES.map((category, i) => (
            <tr key={category} className={i === 6 ? 'border-t border-slate-700' : ''}>
              <th scope="row" className="pr-3 text-left font-normal text-slate-400">
                {t(LABEL[category])}
              </th>
              {state.card.map((row, p) => {
                const value = row[i];
                const open = value === null && p === HUMAN && myTurn && rolled;
                return (
                  <td key={p} className="px-1 text-center">
                    {open ? (
                      <button
                        type="button"
                        onClick={() => score(category)}
                        data-dice-box={category}
                        aria-label={t('games.dice.take', { box: t(LABEL[category]), points: scoreFor(state.dice, category) })}
                        className="w-8 rounded bg-accent-900/50 text-accent-200 hover:bg-accent-700/60"
                      >
                        {scoreFor(state.dice, category)}
                      </button>
                    ) : (
                      <span className={state.last?.player === p && state.last.category === category ? 'font-semibold text-amber-200' : ''}>{value ?? '·'}</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="border-t border-slate-700">
            <th scope="row" className="pr-3 text-left font-normal text-slate-400">
              {t('games.dice.bonus', { at: BONUS_AT, bonus: BONUS })}
            </th>
            {state.card.map((row, p) => (
              <td key={p} className="px-1 text-center text-slate-400">
                {upperSum(row)}/{BONUS_AT}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className="pr-3 text-left font-semibold text-slate-200">
              {t('games.dice.total')}
            </th>
            {state.card.map((row, p) => (
              <td key={p} className="px-1 text-center font-semibold text-slate-100" data-dice-total={p}>
                {total(row)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );

  const hostName = game.nameOf(host);
  return (
    <GameFrame
      game={GAME}
      title={t('games.dice.title')}
      record={t('games.record', { name: hostName, won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name })}
      onClose={onClose}
      board={board}
      status={
        <>
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {result
              ? result.winner === null
                ? t('games.draw')
                : result.winner === HUMAN
                  ? t('games.youWon')
                  : t('games.characterWon', { name: playerName(result.winner, you) })
              : myTurn
                ? rolled
                  ? t('games.dice.yourChoice')
                  : t('games.yourTurn')
                : t('games.characterTurn', { name: playerName(state.turn, you) })}
          </p>
          <p className="text-[11px] text-slate-500">{t('games.dice.rules')}</p>
        </>
      }
      remark={game.remark}
      onAgain={result ? game.again : null}
      prefs={game.prefs}
      updatePrefs={game.updatePrefs}
    />
  );
}
