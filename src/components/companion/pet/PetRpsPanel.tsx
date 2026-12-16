import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { X } from 'lucide-react';
import type { TranslationKey } from '../../../i18n';
import type { MotionRole } from '../../../utils/avatarGestures';
import { HANDS, chooseHand, loadHands, outcome, rememberHand, type Hand } from '../../../games/rps';
import rockImage from '../../../assets/games/hand-rock.webp';
import paperImage from '../../../assets/games/hand-paper.webp';
import scissorsImage from '../../../assets/games/hand-scissors.webp';
import { addToRecord, loadRecord } from '../../../games/gamePrefs';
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

/** One beat of the count (ms; the figure's fist pumps as fast). */
export const RPS_BEAT_MS = RPS_BEAT_S * 1000;
/** How long you have to show a hand after the count (ms). */
export const RPS_PICK_MS = 5000;
/** How long the pet keeps its face after a round (ms). */
const REACT_FACE_MS = 4000;
/** How long the figure holds its hand out after a round (ms). */
const HAND_HOLD_MS = 3000;

/** How the pet reacts to a round: its face (VRM expression) and gesture. */
const REACTION: Record<'win' | 'lose' | 'draw' | 'late', { face: string; gesture: MotionRole }> = {
  win: { face: 'happy', gesture: 'happy' },
  lose: { face: 'sad', gesture: 'sad' },
  draw: { face: 'surprised', gesture: 'surprised' },
  late: { face: 'angry', gesture: 'thinking' },
};

type Outcome = 'win' | 'lose' | 'draw';
type Phase =
  | { kind: 'ready' }
  | { kind: 'count'; n: number }
  | { kind: 'pick' }
  | { kind: 'reveal'; mine: Hand; theirs: Hand; result: Outcome }
  | { kind: 'late' };

interface PetRpsPanelProps {
  characterId: string;
  characterName: string;
  nature: Nature;
  playGesture: (role: MotionRole) => void;
  /** The pet's face for a while (VRM expression; null: back to its own). */
  showFace?: (face: string | null, ms?: number) => void;
  /** Says a line of the game out loud in the character's voice (where it has one). */
  speak?: (text: string) => void;
  /** The figure's own hand (3D models): the fist counting, the hand shown; null puts it down. */
  showHand?: (shape: RpsShape | null) => void;
  onClose: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

/**
 * Rock-paper-scissors with the desktop pet, played like face to face: you both count down from
 * three with the fists pumping, then you have `RPS_PICK_MS` to show a hand and both hands come
 * out at once. The pet reacts with its face, a gesture and (with a voice) out loud. It remembers
 * your hands (on this device) and, the more skilled its temperament, the more it plays against
 * your habits (`games/rps.ts`).
 */
export const PetRpsPanel: React.FC<PetRpsPanelProps> = ({ characterId, characterName, nature, playGesture, showFace, speak, showHand, onClose, t }) => {
  const [record, setRecord] = useState(() => loadRecord(GAME, characterId));
  const [line, setLine] = useState(() => t('pet.rps.ready'));
  const [phase, setPhase] = useState<Phase>({ kind: 'ready' });
  /** Counts the rounds, so the same hands pop out again. */
  const [roundNo, setRoundNo] = useState(0);
  const callbacks = useRef({ playGesture, showFace, speak, showHand, t });
  useEffect(() => {
    callbacks.current = { playGesture, showFace, speak, showHand, t };
  });

  // The pet's own face again when the game closes, its hand down.
  useEffect(
    () => () => {
      callbacks.current.showFace?.(null);
      callbacks.current.showHand?.(null);
    },
    [],
  );

  const react = (kind: keyof typeof REACTION, text: string) => {
    const { face, gesture } = REACTION[kind];
    setLine(text);
    callbacks.current.playGesture(gesture);
    callbacks.current.showFace?.(face, REACT_FACE_MS);
    callbacks.current.speak?.(text);
  };
  const pickLine = (kind: keyof typeof LINES, vars?: Record<string, string>) => {
    const pool = LINES[kind];
    return callbacks.current.t(pool[Math.floor(Math.random() * pool.length)]!, vars);
  };

  // The count, then the time to show a hand.
  useEffect(() => {
    if (phase.kind === 'count') {
      setLine(callbacks.current.t(COUNT_LINES[phase.n]!));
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
      const timer = setTimeout(() => callbacks.current.showHand?.(null), HAND_HOLD_MS);
      return () => clearTimeout(timer);
    }
    return undefined;
    // `react` and `pickLine` only read the refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const start = () => {
    setRoundNo((n) => n + 1);
    setPhase({ kind: 'count', n: 3 });
    // Focused while counting; it nods along at the start.
    callbacks.current.showFace?.('relaxed', RPS_BEAT_MS * 3 + RPS_PICK_MS);
    callbacks.current.playGesture('nod');
    callbacks.current.showHand?.('fist');
  };

  const play = (mine: Hand) => {
    if (phase.kind !== 'pick') return;
    const theirs = chooseHand(loadHands(characterId), playStyle(nature, 'nature'), Math.random);
    rememberHand(characterId, mine);
    const result = outcome(theirs, mine);
    const kind: Outcome = result === 1 ? 'win' : result === -1 ? 'lose' : 'draw';
    setRecord(addToRecord(GAME, characterId, result === 0 ? null : result === 1));
    setPhase({ kind: 'reveal', mine, theirs, result: kind });
    callbacks.current.showHand?.(theirs);
    react(kind, pickLine(kind, { hand: t(HAND_NAME[theirs]) }));
  };

  const counting = phase.kind === 'count';
  const shown = phase.kind === 'reveal' ? phase : null;
  const idle = phase.kind === 'ready' || phase.kind === 'reveal' || phase.kind === 'late';

  return (
    <div
      data-pet-solid
      data-pet-rps
      data-pet-rps-phase={phase.kind}
      className="absolute top-2 inset-x-2 space-y-1 rounded-2xl bg-app/95 border border-accent-500/40 p-2 shadow-xl"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1.5">
        {phase.kind !== 'ready' && (
          <span className="flex shrink-0 items-center" data-pet-rps-round={shown ? `${shown.mine}:${shown.theirs}` : undefined}>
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
              key={`theirs-${roundNo}-${counting ? phase.n : phase.kind}`}
              src={HAND_IMAGE[shown?.theirs ?? 'rock']}
              alt={shown ? `${characterName}: ${t(HAND_NAME[shown.theirs])}` : ''}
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
      {idle ? (
        <button
          type="button"
          onClick={start}
          data-pet-rps-start
          className="w-full rounded-xl bg-accent-600/90 border border-accent-500 py-1.5 text-xs font-semibold text-white hover:bg-accent-500"
        >
          {phase.kind === 'ready' ? t('pet.rps.go') : t('games.again')}
        </button>
      ) : (
        <>
          <div className="flex gap-1.5">
            {HANDS.map((hand) => (
              <button
                key={hand}
                type="button"
                onClick={() => play(hand)}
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
    </div>
  );
};
