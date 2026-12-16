import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { X } from 'lucide-react';
import type { TranslationKey } from '../../../i18n';
import type { MotionRole } from '../../../utils/avatarGestures';
import { CUPS, applySwap, planShuffle, type ShellsPlan } from '../../../games/shells';
import { addToRecord, loadRecord } from '../../../games/gamePrefs';
import { playStyle } from '../../../games/playStyle';
import type { Nature } from './petTemperament';
import cupImage from '../../../assets/games/shells-cup.webp';
import ballImage from '../../../assets/games/shells-ball.webp';

const GAME = 'shells';
const START = [0, 1, 2];
/** The picked cup wobbles this long before it lifts (ms). */
export const SHELLS_SUSPENSE_MS = 900;
/** Missed: the empty cup first, then the one with the ball after this (ms). */
export const SHELLS_SHOW_BALL_MS = 600;
/** How long the pet keeps its face after a round (ms). */
const REACT_FACE_MS = 4000;

const LINES = {
  found: ['pet.shells.found', 'pet.shells.found2'],
  missed: ['pet.shells.missed', 'pet.shells.missed2'],
  tease: ['pet.shells.tease1', 'pet.shells.tease2'],
} satisfies Record<string, TranslationKey[]>;

interface PetShellsPanelProps {
  characterId: string;
  characterName: string;
  nature: Nature;
  playGesture: (role: MotionRole) => void;
  /** The pet's face for a while (VRM expression; null: back to its own). */
  showFace?: (face: string | null, ms?: number) => void;
  /** Says a line of the game out loud in the character's voice (where it has one). */
  speak?: (text: string) => void;
  /** The figure's hands shuffling (seconds per swap); null puts them down. */
  shuffleHands?: (pace: number | null) => void;
  onClose: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

type Phase =
  | { kind: 'show' }
  | { kind: 'shuffle'; plan: ShellsPlan; step: number }
  | { kind: 'guess' }
  | { kind: 'lift'; picked: number }
  | { kind: 'reveal'; picked: number; ball: boolean };

/**
 * The shell game with the desktop pet: it shows the ball, swaps the three cups with its hands
 * (faster and more often the more skilled its temperament), teasing halfway, and you point at a
 * cup. The picked cup wobbles a moment before it lifts; missed, the ball's cup follows. It
 * reacts with its face, a gesture and (with a voice) out loud: impressed when you find the ball,
 * gleeful when you miss.
 */
export const PetShellsPanel: React.FC<PetShellsPanelProps> = ({ characterId, characterName, nature, playGesture, showFace, speak, shuffleHands, onClose, t }) => {
  const [record, setRecord] = useState(() => loadRecord(GAME, characterId));
  const [ball] = useState(() => Math.floor(Math.random() * CUPS));
  const [slots, setSlots] = useState(START);
  const [phase, setPhase] = useState<Phase>({ kind: 'show' });
  const [line, setLine] = useState(() => t('pet.shells.prompt'));
  const callbacks = useRef({ playGesture, showFace, speak, shuffleHands, t });
  useEffect(() => {
    callbacks.current = { playGesture, showFace, speak, shuffleHands, t };
  });

  // Its own face again when the game closes, the hands down.
  useEffect(
    () => () => {
      callbacks.current.showFace?.(null);
      callbacks.current.shuffleHands?.(null);
    },
    [],
  );

  const say = (text: string) => {
    setLine(text);
    callbacks.current.speak?.(text);
  };
  const pickLine = (kind: keyof typeof LINES) => {
    const pool = LINES[kind];
    return callbacks.current.t(pool[Math.floor(Math.random() * pool.length)]!);
  };

  useEffect(() => {
    const { t: tr, shuffleHands: hands, showFace: face, playGesture: gesture } = callbacks.current;
    if (phase.kind === 'shuffle') {
      const timer = setTimeout(() => {
        const swap = phase.plan.swaps[phase.step];
        if (!swap) {
          hands?.(null);
          setPhase({ kind: 'guess' });
          setLine(tr('pet.shells.guess'));
          return;
        }
        // Halfway it teases.
        if (phase.step === Math.floor(phase.plan.swaps.length / 2)) say(pickLine('tease'));
        setSlots((s) => applySwap(s, swap));
        setPhase({ ...phase, step: phase.step + 1 });
      }, phase.plan.stepMs);
      return () => clearTimeout(timer);
    }
    if (phase.kind === 'lift') {
      const timer = setTimeout(() => {
        const found = phase.picked === ball;
        setPhase({ kind: 'reveal', picked: phase.picked, ball: found });
        if (found) {
          say(pickLine('found'));
          face?.('surprised', REACT_FACE_MS);
          gesture('surprised');
        }
      }, SHELLS_SUSPENSE_MS);
      return () => clearTimeout(timer);
    }
    if (phase.kind === 'reveal' && !phase.ball) {
      const timer = setTimeout(() => {
        setPhase({ ...phase, ball: true });
        say(pickLine('missed'));
        face?.('happy', REACT_FACE_MS);
        gesture('happy');
      }, SHELLS_SHOW_BALL_MS);
      return () => clearTimeout(timer);
    }
    return undefined;
    // `say` and `pickLine` only read the refs; `ball` stays the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const start = () => {
    const plan = planShuffle(playStyle(nature, 'nature'), Math.random);
    setPhase({ kind: 'shuffle', plan, step: 0 });
    say(t('pet.shells.watch'));
    callbacks.current.shuffleHands?.(plan.stepMs / 1000);
    callbacks.current.showFace?.('relaxed', plan.stepMs * (plan.swaps.length + 1));
  };
  const pick = (cup: number) => {
    if (phase.kind !== 'guess') return;
    setRecord(addToRecord(GAME, characterId, cup !== ball));
    setPhase({ kind: 'lift', picked: cup });
    setLine(t('pet.shells.suspense'));
  };
  const again = () => {
    setPhase({ kind: 'show' });
    setLine(t('pet.shells.prompt'));
    callbacks.current.showFace?.(null);
  };

  const shuffling = phase.kind === 'shuffle';
  const lifted = (cup: number) =>
    phase.kind === 'show' ? cup === ball : phase.kind === 'reveal' && (cup === phase.picked || (phase.ball && cup === ball));
  const duration = shuffling ? phase.plan.stepMs * 0.85 : 250;

  return (
    <div
      data-pet-solid
      data-pet-shells
      data-pet-shells-phase={phase.kind}
      className="absolute top-2 inset-x-2 space-y-1 rounded-2xl bg-app/95 border border-accent-500/40 p-2 shadow-xl"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1.5">
        <p className="flex-1 text-xs text-slate-100" aria-live="polite" data-pet-shells-line>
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
      <div className="relative h-14">
        {START.map((cup) => (
          <button
            key={cup}
            type="button"
            disabled={phase.kind !== 'guess'}
            onClick={() => pick(cup)}
            aria-label={t('pet.shells.cup', { n: slots[cup]! + 1 })}
            data-pet-shells-cup={cup}
            data-pet-shells-slot={slots[cup]}
            className="absolute top-0 flex h-14 w-1/3 flex-col items-center justify-end disabled:cursor-default"
            style={{ left: `${(slots[cup]! * 100) / CUPS}%`, transition: `left ${duration}ms ease-in-out` }}
          >
            {cup === ball && lifted(cup) && <img src={ballImage} alt="" className="absolute bottom-0 z-10 h-3.5 w-3.5" data-pet-shells-ball draggable={false} />}
            <img
              src={cupImage}
              alt=""
              draggable={false}
              className={`block h-10 w-auto transition-transform duration-200 ${lifted(cup) ? '-translate-y-6' : ''} ${
                phase.kind === 'lift' && cup === phase.picked ? 'pet-shells-wobble' : ''
              } ${(phase.kind === 'reveal' || phase.kind === 'lift') && cup === phase.picked ? 'drop-shadow-[0_0_6px_rgb(216_180_254)]' : ''}`}
            />
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        {(phase.kind === 'show' || (phase.kind === 'reveal' && phase.ball)) && (
          <button
            type="button"
            onClick={phase.kind === 'show' ? start : again}
            data-pet-shells-start
            className="rounded-lg bg-accent-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-accent-500"
          >
            {phase.kind === 'show' ? t('pet.shells.start') : t('games.again')}
          </button>
        )}
        <p className="text-[10px] text-slate-400" data-pet-shells-score>
          {t('pet.shells.score', { you: record.lost, name: characterName, pet: record.won })}
        </p>
      </div>
    </div>
  );
};
