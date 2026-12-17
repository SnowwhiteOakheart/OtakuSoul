import { useEffect, useMemo, useRef, useState } from 'react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import type { TranslationKey } from '../../i18n/types';
import { addToRecord, loadRecord, type GameRecord } from '../../games/gamePrefs';
import { QUESTIONS, THINGS, wordLang, type Question, type ThingKind } from '../../games/words/things';
import { normalize } from '../../games/words/letters';
import {
  MAX_QUESTIONS,
  ask,
  guess,
  reply,
  fitting,
  startCharacterGuesses,
  startYouGuess,
  thingById,
  used,
  type CharacterGuesses,
  type YouGuess,
} from '../../games/words/whoAmI';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useGameTable } from './useGameTable';
import { humanPause } from './useDuel';

const GAME = 'whoAmI';
const KINDS: ThingKind[] = ['animal', 'food', 'object'];
const button = 'rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50';
const primary = `${button} bg-accent-600 text-white enabled:hover:bg-accent-500`;
const secondary = `${button} border border-slate-700 bg-slate-800/60 text-slate-200 enabled:hover:bg-slate-800`;

type Mode = 'youGuess' | 'characterGuesses';

/**
 * "Who am I?" with the chat's character, both ways round: it thinks of something and answers
 * your yes/no questions, or you think of something and it asks. Answers and the character's
 * questions are code (`games/words/whoAmI.ts`); it pauses like someone thinking and comments.
 */
export function WhoAmICard({ character, onClose }: { character: CharacterProfile; onClose: () => void }) {
  const { t, tPlural, currentLanguage } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const table = useGameTable(GAME);
  const { comment, nameOf, styleOf } = table;
  const name = nameOf(character);
  const lang = wordLang(currentLanguage);
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(GAME, character.id));
  const [mode, setMode] = useState<Mode | null>(null);
  const [mine, setMine] = useState<YouGuess | null>(null);
  const [theirs, setTheirs] = useState<CharacterGuesses | null>(null);
  const [thinking, setThinking] = useState(false);
  const [lastAnswer, setLastAnswer] = useState<{ yes: boolean; n: number } | null>(null);
  const [typed, setTyped] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [reveal, setReveal] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    comment({ moment: 'start', speaker: character, byCharacter: true, record });
  }, [comment, character, record]);

  const later = (fn: () => void, options = 6) => {
    setThinking(true);
    timer.current = setTimeout(() => {
      setThinking(false);
      fn();
    }, humanPause(options));
  };

  const finish = (characterWon: boolean) => {
    const now = addToRecord(GAME, character.id, characterWon);
    setRecord(now);
    return now;
  };

  /** Stops an answer still on its way (a new game, the other way round). */
  const stopThinking = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setThinking(false);
  };

  const begin = (next: Mode) => {
    stopThinking();
    setMode(next);
    setLastAnswer(null);
    setTyped('');
    setNotFound(false);
    setReveal('');
    if (next === 'youGuess') {
      setTheirs(null);
      setMine(startYouGuess(Math.random));
    } else {
      setMine(null);
      setTheirs(startCharacterGuesses(styleOf(character), Math.random));
    }
  };

  // You ask, it answers after a moment.
  const askQuestion = (question: Question) => {
    if (!mine || thinking) return;
    later(() => {
      const next = ask(mine, question);
      const yes = next.asked.at(-1)!.yes;
      setLastAnswer({ yes, n: Math.floor(Math.random() * 3) + 1 });
      setMine(next);
      if (next.winner === 'character') comment({ moment: 'win', speaker: character, byCharacter: true, record: finish(true) });
    });
  };

  const names = useMemo(() => THINGS.map((thing) => ({ id: thing.id, name: thing.names[lang], key: normalize(thing.names[lang], lang) })), [lang]);
  const tryGuess = () => {
    if (!mine || thinking) return;
    const key = normalize(typed, lang);
    const thing = names.find((n) => n.key === key);
    if (!thing) {
      setNotFound(true);
      return;
    }
    setNotFound(false);
    setTyped('');
    later(() => {
      const next = guess(mine, thing.id);
      setMine(next);
      setLastAnswer(null);
      if (next.winner === 'you') comment({ moment: 'win', speaker: character, byCharacter: false, record: finish(false) });
      else if (next.winner === 'character') comment({ moment: 'win', speaker: character, byCharacter: true, record: finish(true) });
      else comment({ moment: 'miss', speaker: character, byCharacter: false, record });
    });
  };

  // It asks, you answer.
  const answerIt = (yes: boolean) => {
    if (!theirs?.pending || thinking) return;
    const wasGuess = theirs.pending.kind === 'guess';
    later(() => {
      const next = reply(theirs, yes, styleOf(character), Math.random);
      setTheirs(next);
      if (next.winner === 'character') comment({ moment: 'win', speaker: character, byCharacter: true, record: finish(true) });
      else if (next.winner === 'you') comment({ moment: 'win', speaker: character, byCharacter: false, record: finish(false) });
      else if (next.winner === 'unknown') comment({ moment: 'stuck', speaker: character, byCharacter: true, record });
      else if (wasGuess) comment({ moment: 'miss', speaker: character, byCharacter: true, record });
      else if (Math.random() < 0.15) comment({ moment: 'move', speaker: character, byCharacter: true, record });
    }, fitting(theirs).length);
  };

  const thingName = (id: string) => thingById(id)?.names[lang] ?? id;
  const q = (question: Question) => t(`games.whoAmI.q.${question}` as TranslationKey);
  const over = mine?.winner ?? theirs?.winner ?? null;

  const status = !mode
    ? t('games.whoAmI.pickMode')
    : thinking
      ? t('games.characterTurn', { name })
      : mode === 'youGuess'
        ? mine?.winner === 'you'
          ? t('games.whoAmI.youFound', { thing: thingName(mine.secret) })
          : mine?.winner === 'character'
            ? t('games.whoAmI.youLost', { thing: thingName(mine.secret) })
            : tPlural('games.whoAmI.left', MAX_QUESTIONS - used(mine!))
        : theirs?.winner === 'character'
          ? t('games.whoAmI.itFound', { name })
          : theirs?.winner === 'you'
            ? t('games.whoAmI.itLost', { name })
            : theirs?.winner === 'unknown'
              ? t('games.whoAmI.unknown', { name })
              : tPlural('games.whoAmI.left', MAX_QUESTIONS - used(theirs!));

  const board = !mode ? (
    <div className="flex max-w-md flex-col gap-2" data-whoami-modes>
      <button type="button" onClick={() => begin('youGuess')} className={primary} data-whoami-mode="youGuess">
        {t('games.whoAmI.modeYouGuess', { name })}
      </button>
      <button type="button" onClick={() => begin('characterGuesses')} className={secondary} data-whoami-mode="characterGuesses">
        {t('games.whoAmI.modeItGuesses', { name })}
      </button>
    </div>
  ) : mode === 'youGuess' && mine ? (
    <div className="w-full max-w-xl space-y-2">
      <div className="flex flex-wrap gap-1" role="group" aria-label={t('games.whoAmI.questions')}>
        {QUESTIONS.map((question) => {
          const asked = mine.asked.find((a) => a.question === question);
          return (
            <button
              key={question}
              type="button"
              disabled={!!asked || thinking || !!mine.winner}
              onClick={() => askQuestion(question)}
              data-whoami-question={question}
              className={`rounded-full border px-2.5 py-1 text-xs ${
                asked ? (asked.yes ? 'border-emerald-600 bg-emerald-950/60 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-500 line-through') : 'border-slate-600 bg-slate-800/70 text-slate-200 enabled:hover:border-accent-400'
              }`}
            >
              {q(question)}
            </button>
          );
        })}
      </div>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          tryGuess();
        }}
      >
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          list="whoami-things"
          disabled={thinking || !!mine.winner}
          placeholder={t('games.whoAmI.guessPlaceholder')}
          aria-label={t('games.whoAmI.guessPlaceholder')}
          data-whoami-guess
          className="min-w-[12rem] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100"
        />
        <datalist id="whoami-things">
          {names.map((n) => (
            <option key={n.id} value={n.name}>
              {n.name}
            </option>
          ))}
        </datalist>
        <button type="submit" disabled={!typed.trim() || thinking || !!mine.winner} className={primary}>
          {t('games.whoAmI.guess')}
        </button>
      </form>
      {notFound && <p className="text-xs text-amber-200">{t('games.whoAmI.notInList')}</p>}
    </div>
  ) : theirs ? (
    <div className="max-w-xl space-y-2">
      {!theirs.winner && theirs.pending && !thinking && (
        <div className="rounded-lg bg-slate-800/70 px-3 py-2" data-whoami-asks>
          <p className="text-sm text-slate-100">
            {theirs.pending.kind === 'question'
              ? t('games.whoAmI.itAsks', { name, question: q(theirs.pending.question) })
              : t('games.whoAmI.itGuesses', { name, thing: thingName(theirs.pending.thing) })}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => answerIt(true)} className={primary} data-whoami-answer="yes">
              {t('games.whoAmI.yes')}
            </button>
            <button type="button" onClick={() => answerIt(false)} className={secondary} data-whoami-answer="no">
              {t('games.whoAmI.no')}
            </button>
          </div>
        </div>
      )}
      {(theirs.winner === 'unknown' || theirs.winner === 'you') && (
        <label className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          {t('games.whoAmI.whatWasIt')}
          <select value={reveal} onChange={(e) => setReveal(e.target.value)} aria-label={t('games.whoAmI.whatWasIt')} data-whoami-reveal className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5">
            <option value="">…</option>
            {names.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
          {reveal && <span className="text-slate-200">{t('games.whoAmI.remember', { name, thing: thingName(reveal) })}</span>}
        </label>
      )}
      <details className="text-xs text-slate-400">
        <summary className="cursor-pointer">{t('games.whoAmI.listHint', { name })}</summary>
        {KINDS.map((kind) => (
          <p key={kind} className="mt-1">
            <span className="font-medium text-slate-300">{q(kind)}</span>{' '}
            {THINGS.filter((thing) => thing.kind === kind)
              .map((thing) => thing.names[lang])
              .join(' · ')}
          </p>
        ))}
      </details>
    </div>
  ) : null;

  const log = mode === 'youGuess' ? mine?.asked : theirs?.asked;
  return (
    <GameFrame
      game={GAME}
      title={t('games.whoAmI.title', { name })}
      record={t('games.record', { name, won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name })}
      onClose={onClose}
      board={board}
      status={
        <>
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {status}
          </p>
          {mode === 'youGuess' && lastAnswer && !thinking && !over && (
            <p className="text-sm text-slate-100" data-whoami-reply>
              {name}: {t(`games.whoAmI.${lastAnswer.yes ? 'yes' : 'no'}${lastAnswer.n}` as TranslationKey)}
            </p>
          )}
          {log && log.length > 0 && (
            <ol className="max-h-32 space-y-0.5 overflow-y-auto text-[11px] text-slate-400" data-whoami-log>
              {log.map((a) => (
                <li key={a.question}>
                  {q(a.question)} – <span className={a.yes ? 'text-emerald-300' : 'text-slate-500'}>{a.yes ? t('games.whoAmI.yes') : t('games.whoAmI.no')}</span>
                </li>
              ))}
            </ol>
          )}
          {mode && !over && (
            <button
              type="button"
              onClick={() => {
                stopThinking();
                setMode(null);
              }}
              className="text-[11px] text-slate-500 underline hover:text-slate-300">
              {t('games.whoAmI.switch')}
            </button>
          )}
        </>
      }
      remark={table.remark}
      onAgain={
        over
          ? () => {
              comment({ moment: 'start', speaker: character, byCharacter: true, record });
              begin(mode === 'youGuess' ? 'characterGuesses' : 'youGuess');
            }
          : null
      }
      prefs={table.prefs}
      updatePrefs={table.updatePrefs}
    />
  );
}
