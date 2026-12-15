import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RotateCcw, X } from 'lucide-react';
import { useStoreFields, useAppStore } from '../../store/useAppStore';
import { useTranslation, translate } from '../../i18n';
import { api } from '../../services/api';
import { llmTarget } from '../../store/helpers';
import { languageCode, localizeCard } from '../../utils/cardI18n';
import { manualEmotion } from '../avatars/avatarMatch';
import { petCharacter } from '../companion/pet/petCard';
import { COLUMNS, ROWS, connectFour, landingRow, type ConnectFourState } from '../../games/connectFour';
import { DIFFICULTIES, playStyle, type Difficulty } from '../../games/playStyle';
import { addToRecord, loadGamePrefs, loadRecord, saveGamePrefs, type GamePrefs, type GameRecord } from '../../games/gamePrefs';
import { gameEmotion, gameLineKey } from '../../games/gameLines';
import { useGameStore } from '../../games/gameStore';
import type { GameMoment } from '../../types/generated/GameMoment';
import type { TranslationKey } from '../../i18n/types';

const GAME = 'connectFour';
/** The user plays player 0 or 1 by turns; the character the other. */
const HUMAN_STARTS_FIRST_GAME = true;
/** How long the character "thinks" before its piece drops (ms). */
const THINK_MS = 650;
/** Ordinary moves get a comment now and then, not every time. */
const MOVE_REMARK_CHANCE = 0.2;

interface Remark {
  text: string;
  pending: boolean;
}

/**
 * Connect Four against the chat's character, as a card above the messages. Rules and the
 * character's moves are code (`games/connectFour.ts`); the character only comments, with fixed
 * lines or, if the user wants, one model request per comment. Nothing is saved into the chat.
 */
export function ConnectFourCard() {
  const { activeChatId, activeCharacter } = useStoreFields('activeChatId', 'activeCharacter');
  const { chatId, closeGame } = useGameStore();
  if (!activeChatId || chatId !== activeChatId || !activeCharacter) return null;
  return <Board key={`${activeChatId}:${activeCharacter.id}`} onClose={closeGame} />;
}

const DIFFICULTY_LABELS: Record<Difficulty, TranslationKey> = {
  nature: 'games.difficulty.nature',
  easy: 'games.difficulty.easy',
  hard: 'games.difficulty.hard',
};

function Board({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { activeCharacter, activePersona, replyLanguage, setCurrentEmotion } = useStoreFields(
    'activeCharacter', 'activePersona', 'replyLanguage', 'setCurrentEmotion',
  );
  const character = activeCharacter!;
  const name = localizeCard(character.card.data, languageCode(replyLanguage)).name || character.card.data.name;
  const [prefs, setPrefs] = useState<GamePrefs>(loadGamePrefs);
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(GAME, character.id));
  const [humanStarts, setHumanStarts] = useState(HUMAN_STARTS_FIRST_GAME);
  const [state, setState] = useState<ConnectFourState>(() => connectFour.init(2));
  const [remark, setRemark] = useState<Remark | null>(null);
  const remarkSeq = useRef(0);
  const human = humanStarts ? 0 : 1;
  const result = connectFour.result(state);
  const characterTurn = !result && connectFour.current(state) !== human;

  const updatePrefs = (next: Partial<GamePrefs>) =>
    setPrefs((p) => {
      const merged = { ...p, ...next };
      saveGamePrefs(merged);
      return merged;
    });

  const comment = useCallback(
    (moment: GameMoment, byCharacter: boolean, recordNow: GameRecord) => {
      const seq = ++remarkSeq.current;
      const emotion = gameEmotion(moment, byCharacter);
      if (emotion) setCurrentEmotion(manualEmotion(emotion));
      const fixed = () => {
        if (seq === remarkSeq.current) setRemark({ text: translate(gameLineKey(moment, byCharacter)), pending: false });
      };
      const s = useAppStore.getState();
      const modelReady = s.selectedBackend === 'cloud' || s.serverStatus.state === 'running';
      if (!prefs.aiRemarks || s.isGenerating || !modelReady) {
        fixed();
        return;
      }
      setRemark({ text: '', pending: true });
      api
        .gameRemark({
          game: GAME,
          moment,
          by_character: byCharacter,
          char_name: name,
          char_description: character.card.data.description ?? '',
          char_personality: character.card.data.personality ?? '',
          user_name: s.activePersona.name,
          won: recordNow.won,
          lost: recordNow.lost,
          drawn: recordNow.drawn,
          language: s.replyLanguage,
          ...llmTarget(s),
        })
        .then((text) => {
          if (seq === remarkSeq.current) setRemark({ text, pending: false });
        })
        .catch(fixed);
    },
    [prefs.aiRemarks, name, character, setCurrentEmotion],
  );

  // A greeting for the first game (later ones greet from `again`).
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    comment('start', true, record);
  }, [comment, record]);

  const play = useCallback(
    (column: number) => {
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
      if (moment !== 'move' || Math.random() < MOVE_REMARK_CHANCE) comment(moment, byCharacter, recordNow);
    },
    [state, human, record, character.id, comment],
  );

  // The character's turn: the game AI picks, after a short pause.
  useEffect(() => {
    if (!characterTurn) return;
    const nature = petCharacter(character.id, character.card.data).nature;
    const style = playStyle(nature, prefs.difficulty);
    const timer = setTimeout(() => play(connectFour.chooseMove(state, style, Math.random)), THINK_MS);
    return () => clearTimeout(timer);
  }, [characterTurn, state, prefs.difficulty, character, play]);

  const again = () => {
    setHumanStarts((h) => !h);
    setState(connectFour.init(2));
    comment('start', true, record);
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

  return (
    <section
      className="shrink-0 border-b border-slate-800 bg-slate-900/70 px-4 py-3"
      data-game={GAME}
      aria-label={t('games.connectFour.title', { name })}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="mr-auto text-sm font-semibold text-slate-100">{t('games.connectFour.title', { name })}</h2>
        <span className="text-[11px] text-slate-400" data-game-record>
          {t('games.record', { name, won: record.won, lost: record.lost, drawn: record.drawn, user: activePersona.name })}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('games.close')}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-start gap-4">
        <div
          role="grid"
          aria-label={t('games.connectFour.board')}
          className="grid gap-1 rounded-lg bg-accent-900/40 p-1.5"
          style={{ gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: COLUMNS }, (_, column) => {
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

        <div className="min-w-[12rem] flex-1 space-y-2 text-sm">
          <p className="font-medium text-slate-200" aria-live="polite" data-game-status>
            {status}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className="inline-block h-3 w-3 rounded-full bg-accent-400" aria-hidden /> {t('games.you')}
            <span className="ml-2 inline-block h-3 w-3 rounded-full bg-rose-400" aria-hidden /> {name}
          </div>
          {remark && (
            <p className="rounded-lg bg-slate-800/70 px-3 py-2 text-slate-200" data-game-remark aria-live="polite">
              <span className="font-semibold text-rose-200">{name}: </span>
              {remark.pending ? <Loader2 className="inline h-3.5 w-3.5 animate-spin" aria-label={t('games.thinking')} /> : remark.text}
            </p>
          )}
          {result && (
            <button
              type="button"
              onClick={again}
              data-game-again
              className="flex items-center gap-1.5 rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('games.again')}
            </button>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-300">
            <label className="flex items-center gap-1.5">
              {t('games.difficulty')}
              <select
                value={prefs.difficulty}
                onChange={(e) => updatePrefs({ difficulty: e.target.value as Difficulty })}
                className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5"
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {t(DIFFICULTY_LABELS[d])}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5" title={t('games.aiRemarksHint')}>
              <input type="checkbox" checked={prefs.aiRemarks} onChange={(e) => updatePrefs({ aiRemarks: e.target.checked })} />
              {t('games.aiRemarks')}
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}
