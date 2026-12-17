import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { TranslationKey } from '../../i18n/types';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { addToRecord, loadRecord, type GameRecord } from '../../games/gamePrefs';
import { wordLang } from '../../games/words/things';
import { showLetter } from '../../games/words/letters';
import { giveUp, options, playCharacter, playWord, startChain, type ChainProblem, type WordChain } from '../../games/words/wordChain';
import type { CharacterProfile } from '../../types';
import { GameFrame } from './GameFrame';
import { useGameTable } from './useGameTable';
import { humanPause } from './useDuel';

const GAME = 'wordChain';
const button = 'rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50';

/**
 * A word chain with country names against the chat's character: each starts with the last letter
 * of the one before. The code checks every name; the character's names come from the same list
 * (`games/words/wordChain.ts`), and like a person it sometimes cannot think of one.
 */
export function WordChainCard({ character, onClose }: { character: CharacterProfile; onClose: () => void }) {
  const { t, currentLanguage } = useTranslation();
  const { activePersona } = useStoreFields('activePersona');
  const table = useGameTable(GAME);
  const { comment, nameOf, styleOf } = table;
  const name = nameOf(character);
  const lang = wordLang(currentLanguage);
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(GAME, character.id));
  const [chain, setChain] = useState<WordChain>(() => startChain(lang, Math.random() < 0.5 ? 0 : 1));
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<ChainProblem | null>(null);
  const [hint, setHint] = useState(false);
  const end = useRef<HTMLLIElement | null>(null);

  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    comment({ moment: 'start', speaker: character, byCharacter: true, record });
  }, [comment, character, record]);

  // Braces: newer browsers return a promise from scrollIntoView, React would take it for a cleanup.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [chain.words.length]);

  const finish = (next: WordChain) => {
    const characterWon = next.winner === 1;
    const now = addToRecord(GAME, character.id, characterWon);
    setRecord(now);
    // Whoever ran out of countries (or gave up) is "stuck"; the character sounds like the loser or the winner.
    comment({ moment: 'stuck', speaker: character, byCharacter: !characterWon, record: now });
  };

  // The character's turn: it thinks a moment (longer when few countries fit).
  const characterMove = useEffectEvent((before: WordChain, left: number) => {
    const next = playCharacter(before, styleOf(character), Math.random);
    setChain(next);
    if (next.winner !== null) finish(next);
    else if (left <= 2) comment({ moment: 'strong', speaker: character, byCharacter: true, record });
    else if (Math.random() < 0.15) comment({ moment: 'move', speaker: character, byCharacter: true, record });
  });
  useEffect(() => {
    if (chain.winner !== null || chain.turn !== 1) return;
    const left = options(chain).length;
    const timer = setTimeout(() => characterMove(chain, left), humanPause(Math.max(1, 20 - left), 900));
    return () => clearTimeout(timer);
  }, [chain]);

  const submit = () => {
    if (chain.turn !== 0 || chain.winner !== null) return;
    const next = playWord(chain, typed);
    if (typeof next === 'string') {
      setProblem(next);
      if (next !== 'unknown') comment({ moment: 'miss', speaker: character, byCharacter: false, record });
      return;
    }
    setProblem(null);
    setHint(false);
    setTyped('');
    setChain(next);
    if (next.winner !== null) finish(next);
    else if (options(next).length <= 2) comment({ moment: 'threat', speaker: character, byCharacter: false, record });
  };

  const surrender = () => {
    const next = giveUp(chain);
    setChain(next);
    finish(next);
  };

  const again = () => {
    setChain(startChain(lang, chain.words[0]?.by === 0 ? 1 : 0));
    setTyped('');
    setProblem(null);
    setHint(false);
    comment({ moment: 'start', speaker: character, byCharacter: true, record });
  };

  const myTurn = chain.turn === 0 && chain.winner === null;
  const need = chain.need ? showLetter(chain.need) : null;
  const status =
    chain.winner !== null && chain.ending === 'n'
      ? t(chain.winner === 0 ? 'games.wordChain.endN.won' : 'games.wordChain.endN.lost', { name })
      : chain.winner !== null && chain.ending === 'none'
        ? t(chain.winner === 0 ? 'games.wordChain.none.won' : 'games.wordChain.none.lost', { name, letter: need ?? '' })
        : chain.winner === 0
          ? t('games.wordChain.youWon', { name })
          : chain.winner === 1
            ? t('games.wordChain.youLost', { name })
        : myTurn
          ? need
            ? t('games.wordChain.yourLetter', { letter: need })
            : t('games.wordChain.youStart')
          : t('games.characterTurn', { name });

  const board = (
    <div className="w-full max-w-md space-y-2">
      <ol className="flex max-h-40 flex-wrap gap-1 overflow-y-auto" data-chain-words>
        {chain.words.map((w, i) => (
          <li
            key={w.code}
            ref={i === chain.words.length - 1 ? end : undefined}
            data-chain-by={w.by === 0 ? 'you' : 'character'}
            className={`rounded-full px-2.5 py-1 text-xs ${w.by === 0 ? 'bg-accent-900/70 text-accent-100' : 'bg-rose-950/70 text-rose-100'}`}
          >
            {w.name}
          </li>
        ))}
      </ol>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setProblem(null);
          }}
          disabled={!myTurn}
          placeholder={need ? t('games.wordChain.placeholderLetter', { letter: need }) : t('games.wordChain.placeholder')}
          aria-label={t('games.wordChain.placeholder')}
          data-chain-input
          className="min-w-[12rem] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100"
        />
        <button type="submit" disabled={!myTurn || !typed.trim()} className={`${button} bg-accent-600 text-white enabled:hover:bg-accent-500`}>
          {t('games.wordChain.say')}
        </button>
        <button type="button" disabled={!myTurn} onClick={surrender} className={`${button} border border-slate-700 text-slate-300 enabled:hover:bg-slate-800`} data-chain-giveup>
          {t('games.wordChain.giveUp')}
        </button>
      </form>
      {problem && (
        <p className="text-xs text-amber-200" data-chain-problem={problem}>
          {t(`games.wordChain.problem.${problem}` as TranslationKey, { letter: need ?? '' })}
        </p>
      )}
    </div>
  );

  return (
    <GameFrame
      game={GAME}
      title={t('games.wordChain.title', { name })}
      record={t('games.record', { name, won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name })}
      onClose={onClose}
      board={board}
      status={
        <>
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {status}
          </p>
          {myTurn && chain.words.length > 0 && (
            <button type="button" onClick={() => setHint(true)} className="text-[11px] text-slate-500 underline hover:text-slate-300">
              {hint ? t('games.wordChain.hintCount', { count: options(chain).length }) : t('games.wordChain.tip')}
            </button>
          )}
          <p className="text-[11px] text-slate-500">{t('games.wordChain.rules')}</p>
        </>
      }
      remark={table.remark}
      onAgain={chain.winner !== null ? again : null}
      prefs={table.prefs}
      updatePrefs={table.updatePrefs}
    />
  );
}
