import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useTranslation } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import { addToRecord, loadRecord, type GameRecord } from '../../games/gamePrefs';
import { wordLang } from '../../games/words/things';
import { showLetter } from '../../games/words/letters';
import { CATEGORIES, characterAnswers, judge, playableLetters, scoreAll, total, type Category } from '../../games/words/categories';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useGameTable } from './useGameTable';

const GAME = 'categories';
export const ROUNDS = 3;
/** Seconds until the first character calls "Stop!". */
export const ROUND_SECONDS = 90;
const button = 'rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50';
const empty = (): Record<Category, string> => ({ country: '', animal: '', food: '' });

interface Round {
  letter: string;
  yours: Record<Category, string>;
  theirs: Record<Category, string>[];
  accepted: Category[];
}

/**
 * A categories game (country, animal, food) with everyone in the chat: one letter per round,
 * three rounds. The code checks the words and finds the characters' ones (`games/words/
 * categories.ts`); a word it does not know counts when you say so. When you take too long, a
 * character calls "Stop!" like at a real table.
 */
export function CategoriesCard({ characters: joined, onClose }: { characters: CharacterProfile[]; onClose: () => void }) {
  const { t, currentLanguage } = useTranslation();
  const [characters] = useState(joined);
  const host = characters[0]!;
  const table = useGameTable(GAME);
  const { comment, nameOf, styleOf } = table;
  const lang = wordLang(currentLanguage);
  const letters = useMemo(() => playableLetters(lang), [lang]);
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(GAME, host.id));
  const draw = (used: string[]) => {
    const free = letters.filter((l) => !used.includes(l));
    const pool = free.length ? free : letters;
    return pool[Math.floor(Math.random() * pool.length)]!;
  };
  const [rounds, setRounds] = useState<Round[]>([]);
  const [letter, setLetter] = useState(() => draw([]));
  const [typed, setTyped] = useState(empty);
  const [secondsLeft, setSecondsLeft] = useState(ROUND_SECONDS);
  const [caller, setCaller] = useState<number | null>(null);
  /** Writing (the clock runs) or looking at the round's result. */
  const [open, setOpen] = useState(true);
  /** Set once you looked at the last round and confirmed the result. */
  const [done, setDone] = useState(false);
  const lastRound = rounds.length >= ROUNDS;

  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    comment({ moment: 'start', speaker: host, byCharacter: true, record });
  }, [comment, host, record]);

  // Points of every player over all rounds: [you, ...characters].
  const pointsOf = (round: Round) => scoreAll(lang, round.letter, [round.yours, ...round.theirs], round.accepted);
  const totals = useMemo(() => {
    const sums = Array<number>(characters.length + 1).fill(0);
    for (const round of rounds) scoreAll(lang, round.letter, [round.yours, ...round.theirs], round.accepted).forEach((p, i) => (sums[i] = sums[i]! + total(p)));
    return sums;
  }, [rounds, characters.length, lang]);

  const close = (calledBy: number | null) => {
    const theirs = characters.map((c) => characterAnswers(lang, letter, styleOf(c), Math.random));
    const next = [...rounds, { letter, yours: typed, theirs, accepted: [] }];
    setRounds(next);
    setOpen(false);
    setCaller(calledBy);
    const points = scoreAll(lang, letter, [typed, ...theirs], []).map(total);
    const mine = points[0]!;
    const best = points.slice(1).reduce((top, p, i) => (p > top.points ? { i, points: p } : top), { i: 0, points: -1 });
    if (best.points > mine) comment({ moment: 'strong', speaker: characters[best.i]!, byCharacter: true, record });
    else if (mine > best.points) comment({ moment: 'strong', speaker: host, byCharacter: false, record });
  };

  /**
   * The game is over once you confirmed the last round: each character's record counts its
   * points against yours, and the best one (or the host) has the last word.
   */
  const finishGame = () => {
    setDone(true);
    const you = totals[0]!;
    const best = Math.max(...totals.slice(1));
    let now = record;
    characters.forEach((c, i) => {
      const theirs = totals[i + 1]!;
      const after = addToRecord(GAME, c.id, theirs === you ? null : theirs > you);
      if (c.id === host.id) now = after;
    });
    setRecord(now);
    const top = characters[Math.max(0, totals.slice(1).indexOf(best))]!;
    if (best === you) comment({ moment: 'draw', speaker: host, byCharacter: true, record: now });
    else comment({ moment: 'win', speaker: best > you ? top : host, byCharacter: best > you, record: now });
  };

  // The clock: at zero the quickest character calls "Stop!".
  const timeUp = useEffectEvent(() => close(Math.floor(Math.random() * characters.length)));
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => (secondsLeft <= 1 ? timeUp() : setSecondsLeft((s) => s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [open, secondsLeft]);

  const nextRound = () => {
    setLetter(draw(rounds.map((r) => r.letter)));
    setTyped(empty());
    setSecondsLeft(ROUND_SECONDS);
    setCaller(null);
    setOpen(true);
  };

  const accept = (category: Category) => {
    setRounds((all) => all.map((r, i) => (i === all.length - 1 ? { ...r, accepted: [...r.accepted, category] } : r)));
    comment({ moment: 'miss', speaker: host, byCharacter: false, record });
  };

  const again = () => {
    setDone(false);
    setRounds([]);
    setLetter(draw([]));
    setTyped(empty());
    setSecondsLeft(ROUND_SECONDS);
    setCaller(null);
    setOpen(true);
    comment({ moment: 'start', speaker: host, byCharacter: true, record });
  };

  const last = rounds.at(-1);
  const showResult = !open && last;
  const catName = (c: Category) => t(`games.categories.cat.${c}` as TranslationKey);

  const board = (
    <div className="w-full max-w-xl space-y-2">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-xl bg-accent-700 text-2xl font-bold text-white" data-categories-letter>
          {showLetter(open ? letter : (last?.letter ?? letter))}
        </span>
        <span className="text-xs text-slate-400">{t('games.categories.round', { round: rounds.length + (open ? 1 : 0), rounds: ROUNDS })}</span>
        {open && (
          <span className={`ml-auto text-sm tabular-nums ${secondsLeft <= 15 ? 'text-amber-300' : 'text-slate-400'}`} data-categories-clock>
            {secondsLeft}s
          </span>
        )}
      </div>
      {open ? (
        <form
          className="grid gap-2 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            close(null);
          }}
        >
          {CATEGORIES.map((c) => (
            <label key={c} className="text-xs text-slate-400">
              {catName(c)}
              <input
                value={typed[c]}
                onChange={(e) => setTyped((all) => ({ ...all, [c]: e.target.value }))}
                data-categories-input={c}
                className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100"
              />
            </label>
          ))}
          <button type="submit" className={`${button} bg-accent-600 text-white enabled:hover:bg-accent-500 sm:col-span-3`} data-categories-stop>
            {t('games.categories.stop')}
          </button>
        </form>
      ) : (
        last && (
          <table className="w-full text-left text-xs" data-categories-result>
            <thead>
              <tr className="text-slate-400">
                <th className="py-1 pr-2 font-medium">{t('games.categories.player')}</th>
                {CATEGORIES.map((c) => (
                  <th key={c} className="py-1 pr-2 font-medium">
                    {catName(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[null, ...characters].map((c, row) => {
                const answers = c ? last.theirs[row - 1]! : last.yours;
                const got = pointsOf(last)[row]!;
                return (
                  <tr key={c?.id ?? 'you'} className="border-t border-slate-800" data-categories-row={c ? 'character' : 'you'}>
                    <td className="py-1 pr-2 font-medium text-slate-200">{c ? nameOf(c) : t('games.you')}</td>
                    {CATEGORIES.map((cat) => {
                      const word = answers[cat];
                      const verdict = judge(cat, lang, last.letter, word);
                      return (
                        <td key={cat} className="py-1 pr-2">
                          <span className={got[cat] ? 'text-emerald-300' : 'text-slate-500 line-through'}>{word || '—'}</span>
                          <span className="ml-1 text-[10px] text-slate-500">{got[cat]}</span>
                          {!c && verdict === 'unknown' && !last.accepted.includes(cat) && (
                            <button type="button" onClick={() => accept(cat)} className="ml-1 text-[10px] text-accent-300 underline" data-categories-accept={cat}>
                              {t('games.categories.counts')}
                            </button>
                          )}
                          {!c && verdict === 'letter' && <span className="ml-1 text-[10px] text-amber-300">{t('games.categories.wrongLetter')}</span>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )
      )}
    </div>
  );

  const standing = [t('games.you'), ...characters.map(nameOf)].map((n, i) => `${n} ${totals[i]}`).join(' · ');
  const top = Math.max(...totals);
  const status = open
    ? t('games.categories.write')
    : done
      ? totals[0] === top && totals.filter((x) => x === top).length === 1
        ? t('games.categories.youWon')
        : totals.filter((x) => x === top).length > 1
          ? t('games.categories.tie')
          : t('games.categories.theyWon', { name: nameOf(characters[totals.slice(1).indexOf(top)]!) })
      : caller !== null
        ? t('games.categories.called', { name: nameOf(characters[caller]!) })
        : t('games.categories.compare');

  return (
    <GameFrame
      game={GAME}
      title={t('games.categories.title')}
      record={characters.length === 1 ? t('games.record', { name: nameOf(host), won: record.won, lost: record.lost, drawn: record.drawn, user: t('games.you') }) : ''}
      onClose={onClose}
      board={board}
      status={
        <>
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {status}
          </p>
          <p className="text-xs text-slate-400" data-categories-standing>
            {standing}
          </p>
          {showResult && !done && !lastRound && (
            <button type="button" onClick={nextRound} className={`${button} bg-accent-600 text-white enabled:hover:bg-accent-500`} data-categories-next>
              {t('games.categories.next')}
            </button>
          )}
          {showResult && !done && lastRound && (
            <button type="button" onClick={finishGame} className={`${button} bg-accent-600 text-white enabled:hover:bg-accent-500`} data-categories-finish>
              {t('games.categories.finish')}
            </button>
          )}
          <p className="text-[11px] text-slate-500">{t('games.categories.rules')}</p>
        </>
      }
      remark={table.remark}
      onAgain={done ? again : null}
      prefs={table.prefs}
      updatePrefs={table.updatePrefs}
    />
  );
}

