import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { X } from 'lucide-react';
import type { TranslationKey } from '../../../i18n';
import type { MotionRole } from '../../../utils/avatarGestures';
import { HANDS, chooseHand, loadHands, outcome, rememberHand, type Hand } from '../../../games/rps';
import {
  afterMatch,
  announce,
  cheatHand,
  decider,
  habit,
  lastTime,
  mainTemper,
  matchOver,
  newMatch,
  roundStyle,
  sulking,
  tellsHabit,
  type Announcement,
  type MatchVerdict,
  type RpsMatch,
  type RpsRivalry,
} from '../../../games/rpsMood';
import rockImage from '../../../assets/games/hand-rock.webp';
import paperImage from '../../../assets/games/hand-paper.webp';
import scissorsImage from '../../../assets/games/hand-scissors.webp';
import { addToRecord, loadRecord, overturnWin } from '../../../games/gamePrefs';
import { playStyle } from '../../../games/playStyle';
import type { Nature } from './petTemperament';
import { RPS_BEAT_S, type RpsShape } from '../../avatar/handTimeline';

const GAME = 'rps';
const HAND_NAME: Record<Hand, TranslationKey> = { rock: 'games.rps.rock', paper: 'games.rps.paper', scissors: 'games.rps.scissors' };
const HAND_IMAGE: Record<Hand, string> = { rock: rockImage, paper: paperImage, scissors: scissorsImage };
const LINES: Record<'win' | 'lose' | 'draw' | 'late', TranslationKey[]> = {
  win: ['pet.rps.win1', 'pet.rps.win2'],
  lose: ['pet.rps.lose1', 'pet.rps.lose2'],
  draw: ['pet.rps.draw1', 'pet.rps.draw2'],
  late: ['pet.rps.late1', 'pet.rps.late2'],
};
/** The count's words, from three down to one. */
const COUNT_LINES: Record<number, TranslationKey> = { 3: 'pet.rps.count3', 2: 'pet.rps.count2', 1: 'pet.rps.count1' };
/** What it says after a match, by what it mostly is. */
const MATCH_LINE = {
  won: { curious: 'pet.rps.matchWon.curious', lazy: 'pet.rps.matchWon.lazy', playful: 'pet.rps.matchWon.playful', cuddly: 'pet.rps.matchWon.cuddly', shy: 'pet.rps.matchWon.shy' },
  lost: { curious: 'pet.rps.matchLost.curious', lazy: 'pet.rps.matchLost.lazy', playful: 'pet.rps.matchLost.playful', cuddly: 'pet.rps.matchLost.cuddly', shy: 'pet.rps.matchLost.shy' },
} as const satisfies Record<'won' | 'lost', Record<string, TranslationKey>>;
const VERDICT_LINE: Record<Exclude<MatchVerdict, 'done'>, TranslationKey> = {
  revenge: 'pet.rps.verdict.revenge',
  again: 'pet.rps.verdict.again',
  quit: 'pet.rps.verdict.quit',
  tired: 'pet.rps.verdict.tired',
};

/** One beat of the count (ms; the figure's fist pumps as fast). */
export const RPS_BEAT_MS = RPS_BEAT_S * 1000;
/** How long you have to show a hand after the count (ms). */
export const RPS_PICK_MS = 5000;
/** After a draw the next count starts by itself after this long (ms), as face to face. */
export const RPS_DRAW_AGAIN_MS = 1800;
/** A swap a moment too late: the first hand shows this long before it changes (ms). */
export const RPS_SWAP_MS = 450;
/** The promised dance after a lost match starts this long after its words (ms). */
const DANCE_DELAY_MS = 2500;
/** How long the pet keeps its face after a round (ms). */
const REACT_FACE_MS = 4000;
/** How long the figure holds its hand out after a round (ms). */
const HAND_HOLD_MS = 3000;

/** How the pet reacts: its face (VRM expression) and gesture. */
const REACTION: Record<'win' | 'lose' | 'draw' | 'late' | 'quit' | 'tired' | 'caught', { face: string; gesture: MotionRole }> = {
  win: { face: 'happy', gesture: 'happy' },
  lose: { face: 'sad', gesture: 'sad' },
  draw: { face: 'surprised', gesture: 'surprised' },
  late: { face: 'angry', gesture: 'thinking' },
  quit: { face: 'angry', gesture: 'angry' },
  tired: { face: 'relaxed', gesture: 'yawn' },
  caught: { face: 'surprised', gesture: 'thinking' },
};

type Outcome = 'win' | 'lose' | 'draw';
type Phase =
  | { kind: 'ready' }
  | { kind: 'count'; n: number }
  | { kind: 'pick' }
  /** `first`: the hand it showed before swapping it a moment too late; `called` once caught. */
  | { kind: 'reveal'; mine: Hand; theirs: Hand; result: Outcome; first?: Hand; called?: boolean }
  | { kind: 'late' }
  /** The last round's hands stay in view. */
  | { kind: 'over'; verdict: MatchVerdict; petWon: boolean; mine: Hand; theirs: Hand }
  /** It quit in frustration a while ago and does not want to yet. */
  | { kind: 'sulk' };

interface PetRpsPanelProps {
  characterId: string;
  characterName: string;
  nature: Nature;
  /** What it remembers of playing with the user (kept in the bond) and how to keep it. */
  rivalry: RpsRivalry;
  saveRivalry: (rivalry: RpsRivalry, played: boolean) => void;
  playGesture: (role: MotionRole) => void;
  /** The pet's face for a while (VRM expression; null: back to its own). */
  showFace?: (face: string | null, ms?: number) => void;
  /** Says a line of the game out loud in the character's voice (where it has one). */
  speak?: (text: string) => void;
  /** The figure's own hand (3D models): the fist counting, the hand shown; null puts it down. */
  showHand?: (shape: RpsShape | null) => void;
  onClose: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  /** Chance for its moods and tricks (tests pass a fixed one). */
  random?: () => number;
}

/**
 * Rock-paper-scissors with the desktop pet, played like face to face: you both count down from
 * three with the fists pumping, then you have `RPS_PICK_MS` to show a hand and both hands come
 * out at once; a draw is played again at once. A match goes to two won rounds. The pet reacts
 * with its face, a gesture and (with a voice) out loud, and lives the evening by its temperament
 * (`games/rpsMood.ts`): wants a rematch, gets cocky, quits and sulks after too many lost
 * matches, announces its hand (honestly or as a bluff), now and then swaps it a moment too late,
 * comments on the hand you hover and on habits it noticed, and remembers the last evening. It
 * remembers your hands (on this device) and plays against your habits (`games/rps.ts`).
 */
export const PetRpsPanel: React.FC<PetRpsPanelProps> = ({
  characterId,
  characterName,
  nature,
  rivalry: givenRivalry,
  saveRivalry,
  playGesture,
  showFace,
  speak,
  showHand,
  onClose,
  t,
  random = Math.random,
}) => {
  const [record, setRecord] = useState(() => loadRecord(GAME, characterId));
  const [rivalry, setRivalry] = useState(givenRivalry);
  const [match, setMatch] = useState<RpsMatch>(newMatch);
  const [phase, setPhase] = useState<Phase>(() => (sulking(givenRivalry, Date.now()) ? { kind: 'sulk' } : { kind: 'ready' }));
  const [line, setLine] = useState(() => openingLine(givenRivalry, characterId, nature, t, random));
  /** False while a swapped hand still shows the first one. */
  const [swapped, setSwapped] = useState(true);
  /** Counts the rounds, so the same hands pop out again. */
  const [roundNo, setRoundNo] = useState(0);
  /** What it announced for this round (its hand is fixed before the count), and the hand you hover. */
  const told = useRef<Announcement | null>(null);
  const hovered = useRef<Hand | null>(null);
  const callbacks = useRef({ playGesture, showFace, speak, showHand, t, saveRivalry, random });
  useEffect(() => {
    callbacks.current = { playGesture, showFace, speak, showHand, t, saveRivalry, random };
  });

  // Still cross when opened: it shows it. The pet's own face again when the game closes, its hand down.
  useEffect(() => {
    if (sulking(givenRivalry, Date.now())) {
      callbacks.current.showFace?.('angry', REACT_FACE_MS);
      callbacks.current.playGesture('angry');
    }
    return () => {
      callbacks.current.showFace?.(null);
      callbacks.current.showHand?.(null);
    };
    // Only when the game opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const react = (kind: keyof typeof REACTION, text: string) => {
    const { face, gesture } = REACTION[kind];
    setLine(text);
    callbacks.current.playGesture(gesture);
    callbacks.current.showFace?.(face, REACT_FACE_MS);
    callbacks.current.speak?.(text);
  };
  const pickLine = (kind: keyof typeof LINES, vars?: Record<string, string>) => {
    const pool = LINES[kind];
    return callbacks.current.t(pool[Math.floor(callbacks.current.random() * pool.length)]!, vars);
  };

  const start = () => {
    if (phase.kind === 'sulk' || (phase.kind === 'over' && (phase.verdict === 'quit' || phase.verdict === 'tired'))) return;
    const current = matchOver(match) ? newMatch() : match;
    if (current !== match) setMatch(current);
    hovered.current = null;
    const said = announce(nature, callbacks.current.random);
    told.current = said;
    setRoundNo((n) => n + 1);
    setSwapped(true);
    setPhase({ kind: 'count', n: 3 });
    // Focused while counting (a hard look in the deciding round); it nods along at the start.
    callbacks.current.showFace?.(decider(current) ? 'angry' : 'relaxed', RPS_BEAT_MS * 3 + RPS_PICK_MS);
    callbacks.current.playGesture('nod');
    callbacks.current.showHand?.('fist');
    if (said) callbacks.current.speak?.(callbacks.current.t('pet.rps.announce', { hand: callbacks.current.t(HAND_NAME[said.said]) }));
  };
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });

  // The count, then the time to show a hand; a draw starts again by itself.
  useEffect(() => {
    if (phase.kind === 'count') {
      const said = phase.n === 3 ? told.current : null;
      setLine(said ? callbacks.current.t('pet.rps.announce', { hand: callbacks.current.t(HAND_NAME[said.said]) }) : callbacks.current.t(COUNT_LINES[phase.n]!));
      const timer = setTimeout(() => {
        if (phase.n > 1) setPhase({ kind: 'count', n: phase.n - 1 });
        else {
          setPhase({ kind: 'pick' });
          setLine(callbacks.current.t('pet.rps.now'));
        }
      }, RPS_BEAT_MS);
      return () => clearTimeout(timer);
    }
    if (phase.kind === 'pick') {
      const timer = setTimeout(() => {
        setPhase({ kind: 'late' });
        callbacks.current.showHand?.(null);
        react('late', pickLine('late'));
      }, RPS_PICK_MS);
      return () => clearTimeout(timer);
    }
    if (phase.kind === 'reveal') {
      const timers = [setTimeout(() => callbacks.current.showHand?.(null), HAND_HOLD_MS)];
      if (phase.first && !swapped) {
        timers.push(
          setTimeout(() => {
            setSwapped(true);
            callbacks.current.showHand?.(phase.theirs);
          }, RPS_SWAP_MS),
        );
      }
      if (phase.result === 'draw') timers.push(setTimeout(() => startRef.current(), RPS_DRAW_AGAIN_MS));
      return () => timers.forEach(clearTimeout);
    }
    return undefined;
    // `react` and `pickLine` only read the refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, swapped]);

  /** The match is decided: its mood, what it wants next, the stake. */
  const finishMatch = (petWon: boolean, mine: Hand, theirs: Hand) => {
    const { rivalry: next, verdict } = afterMatch(rivalry, petWon, nature, Date.now(), callbacks.current.random);
    setRivalry(next);
    callbacks.current.saveRivalry(next, true);
    setPhase({ kind: 'over', verdict, petWon, mine, theirs });
    const tr = callbacks.current.t;
    const temper = mainTemper(nature);
    const quitKey: TranslationKey = temper === 'shy' ? 'pet.rps.verdict.quitShy' : VERDICT_LINE.quit;
    const words = [
      tr(MATCH_LINE[petWon ? 'won' : 'lost'][temper]),
      verdict === 'quit' ? null : tr(petWon ? 'pet.rps.owe' : 'pet.rps.payDance'),
      verdict === 'done' ? null : tr(verdict === 'quit' ? quitKey : VERDICT_LINE[verdict]),
    ].filter(Boolean);
    react(verdict === 'quit' ? 'quit' : verdict === 'tired' ? 'tired' : petWon ? 'win' : 'lose', words.join(' '));
    // A promise is a promise: losing the match, it dances for the user.
    if (!petWon && verdict !== 'quit') setTimeout(() => callbacks.current.playGesture('dance'), DANCE_DELAY_MS);
  };

  const play = (mine: Hand) => {
    if (phase.kind !== 'pick') return;
    const history = loadHands(characterId);
    const style = roundStyle(playStyle(nature, 'nature'), rivalry, match, nature, callbacks.current.random);
    const chosen = told.current?.plays ?? chooseHand(history, style, callbacks.current.random);
    // Losing this round, a rascal swaps its hand a moment too late.
    const swap = cheatHand(nature, chosen, mine, match, callbacks.current.random);
    const theirs = swap ?? chosen;
    rememberHand(characterId, mine);
    const result = outcome(theirs, mine);
    const kind: Outcome = result === 1 ? 'win' : result === -1 ? 'lose' : 'draw';
    setRecord(addToRecord(GAME, characterId, result === 0 ? null : result === 1));
    const now = { pet: match.pet + (kind === 'win' ? 1 : 0), you: match.you + (kind === 'lose' ? 1 : 0) };
    setMatch(now);
    setPhase({ kind: 'reveal', mine, theirs, result: kind, ...(swap && { first: chosen }) });
    setSwapped(!swap);
    callbacks.current.showHand?.(swap ? chosen : theirs);
    if (matchOver(now)) finishMatch(kind === 'win', mine, theirs);
    else if (swap) react('win', t('pet.rps.cheatGrin', { hand: t(HAND_NAME[theirs]) }));
    else react(kind, pickLine(kind, { hand: t(HAND_NAME[theirs]) }));
  };

  /** "You cheated!": it owns up, the round goes to the user. */
  const callCheat = () => {
    if (phase.kind !== 'reveal' || !phase.first || phase.called) return;
    setRecord(overturnWin(GAME, characterId));
    const now = { pet: match.pet - 1, you: match.you + 1 };
    setMatch(now);
    setPhase({ ...phase, result: 'lose', called: true });
    if (matchOver(now)) finishMatch(false, phase.mine, phase.theirs);
    else react('caught', t('pet.rps.caught'));
  };

  const hover = (hand: Hand) => {
    if (phase.kind !== 'pick' || hovered.current === hand) return;
    // Only words (no voice): a voice would not keep up with the pointer.
    setLine(hovered.current ? t('pet.rps.hoverSwitch') : t('pet.rps.hover', { hand: t(HAND_NAME[hand]) }));
    hovered.current = hand;
  };

  const counting = phase.kind === 'count';
  const shown = phase.kind === 'reveal' || phase.kind === 'over' ? phase : null;
  const swap = phase.kind === 'reveal' ? phase : null;
  const petShows = shown ? (swapped || !swap?.first ? shown.theirs : swap.first) : null;
  const done = phase.kind === 'sulk' || (phase.kind === 'over' && (phase.verdict === 'quit' || phase.verdict === 'tired'));
  const idle = phase.kind === 'ready' || phase.kind === 'reveal' || phase.kind === 'late' || phase.kind === 'over';
  const startLabel =
    phase.kind === 'ready' ? t('pet.rps.go') : phase.kind === 'over' ? t(phase.verdict === 'revenge' ? 'pet.rps.revengeGo' : 'pet.rps.newMatch') : t('games.again');

  return (
    <div
      data-pet-solid
      data-pet-rps
      data-pet-rps-phase={phase.kind}
      data-pet-rps-verdict={phase.kind === 'over' ? phase.verdict : undefined}
      className="absolute top-2 inset-x-2 space-y-1 rounded-2xl bg-app/95 border border-accent-500/40 p-2 shadow-xl"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1.5">
        {phase.kind !== 'ready' && phase.kind !== 'sulk' && (
          <span className="flex shrink-0 items-center" data-pet-rps-round={shown && petShows ? `${shown.mine}:${petShows}` : undefined}>
            {/* While counting and choosing both fists stay closed; then both hands come out together. */}
            <img
              key={`mine-${roundNo}-${counting ? phase.n : phase.kind}`}
              src={HAND_IMAGE[shown?.mine ?? 'rock']}
              alt={shown ? `${t('games.you')}: ${t(HAND_NAME[shown.mine])}` : ''}
              className={`h-8 w-8 -scale-x-100 ${counting ? 'pet-rps-pump' : shown ? 'pet-rps-show' : ''}`}
              draggable={false}
            />
            <span className="w-4 text-center text-sm font-bold text-accent-300" aria-hidden data-pet-rps-count>
              {counting ? phase.n : ':'}
            </span>
            <img
              key={`theirs-${roundNo}-${counting ? phase.n : phase.kind}-${swapped}`}
              src={HAND_IMAGE[petShows ?? 'rock']}
              alt={shown && petShows ? `${characterName}: ${t(HAND_NAME[petShows])}` : ''}
              className={`h-8 w-8 ${counting ? 'pet-rps-pump' : shown ? 'pet-rps-show' : ''}`}
              draggable={false}
            />
          </span>
        )}
        <p className="flex-1 text-xs text-slate-100" aria-live="polite" data-pet-rps-line>
          {line}
        </p>
        <button
          type="button"
          onClick={onClose}
          title={t('common.close')}
          aria-label={t('common.close')}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      {match.pet + match.you > 0 && (
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold text-slate-200" data-pet-rps-match>
            {t('pet.rps.match', { you: match.you, pet: match.pet })}
          </span>
          {decider(match) && (
            <span className="rounded-full bg-rose-600/80 px-1.5 font-bold text-white" data-pet-rps-decider>
              {t('pet.rps.decider')}
            </span>
          )}
        </div>
      )}
      {swap?.first && !swap.called && swapped && (
        <button
          type="button"
          onClick={callCheat}
          data-pet-rps-call
          className="w-full rounded-xl bg-rose-700/80 border border-rose-500 py-1 text-xs font-semibold text-white hover:bg-rose-600"
        >
          {t('pet.rps.callCheat')}
        </button>
      )}
      {done ? null : idle ? (
        <button
          type="button"
          onClick={start}
          disabled={swap?.result === 'draw'}
          data-pet-rps-start
          className="w-full rounded-xl bg-accent-600/90 border border-accent-500 py-1.5 text-xs font-semibold text-white hover:bg-accent-500 disabled:opacity-50"
        >
          {startLabel}
        </button>
      ) : (
        <>
          <div className="flex gap-1.5">
            {HANDS.map((hand) => (
              <button
                key={hand}
                type="button"
                onClick={() => play(hand)}
                onPointerEnter={() => hover(hand)}
                disabled={phase.kind !== 'pick'}
                data-pet-rps-hand={hand}
                title={t(HAND_NAME[hand])}
                aria-label={t(HAND_NAME[hand])}
                className="flex flex-1 justify-center rounded-xl bg-slate-900/90 border border-slate-700 py-0.5 enabled:hover:border-accent-500 disabled:opacity-40"
              >
                <img src={HAND_IMAGE[hand]} alt="" className="h-7 w-7" draggable={false} />
              </button>
            ))}
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-slate-800" aria-hidden>
            {phase.kind === 'pick' && (
              <div
                className="pet-rps-time h-full bg-accent-500"
                style={{ '--pet-rps-time': `${RPS_PICK_MS}ms` } as React.CSSProperties}
                data-pet-rps-timer
              />
            )}
          </div>
        </>
      )}
      <p className="text-[10px] text-slate-400" data-pet-rps-score>
        {t('pet.rps.score', { you: record.lost, name: characterName, pet: record.won, draws: record.drawn })}
      </p>
      {rivalry.won + rivalry.lost > 0 && (
        <p className="text-[10px] text-slate-400" data-pet-rps-matches>
          {t('pet.rps.matches', { you: rivalry.lost, name: characterName, pet: rivalry.won })}
        </p>
      )}
    </div>
  );
};

/** What it says when the game opens: still cross, last evening's score, a habit it noticed, or ready. */
function openingLine(rivalry: RpsRivalry, characterId: string, nature: Nature, t: PetRpsPanelProps['t'], random: () => number): string {
  const now = Date.now();
  if (sulking(rivalry, now)) return t('pet.rps.sulking');
  const last = lastTime(rivalry, now);
  if (last) return t(last.who === 'you' ? 'pet.rps.lastYou' : 'pet.rps.lastPet', { you: last.you, pet: last.pet });
  const seen = habit(loadHands(characterId));
  if (seen && tellsHabit(nature, random)) return t('pet.rps.habit', { after: t(HAND_NAME[seen.after]), next: t(HAND_NAME[seen.next]) });
  return t('pet.rps.ready');
}
