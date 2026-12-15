import { useEffect, useState } from 'react';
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

interface PetShellsPanelProps {
  characterId: string;
  characterName: string;
  nature: Nature;
  playGesture: (role: MotionRole) => void;
  onClose: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

type Phase = { kind: 'show' } | { kind: 'shuffle'; plan: ShellsPlan; step: number } | { kind: 'guess' } | { kind: 'reveal'; picked: number };

/**
 * The shell game with the desktop pet: it shows the ball, swaps the three cups (faster and more
 * often the more skilled its temperament) and you point at a cup. It cheers when you miss.
 */
export const PetShellsPanel: React.FC<PetShellsPanelProps> = ({ characterId, characterName, nature, playGesture, onClose, t }) => {
  const [record, setRecord] = useState(() => loadRecord(GAME, characterId));
  const [ball] = useState(() => Math.floor(Math.random() * CUPS));
  const [slots, setSlots] = useState(START);
  const [phase, setPhase] = useState<Phase>({ kind: 'show' });
  const [line, setLine] = useState(() => t('pet.shells.prompt'));

  useEffect(() => {
    if (phase.kind !== 'shuffle') return;
    const timer = setTimeout(() => {
      const swap = phase.plan.swaps[phase.step];
      if (!swap) {
        setPhase({ kind: 'guess' });
        setLine(t('pet.shells.guess'));
        return;
      }
      setSlots((s) => applySwap(s, swap));
      setPhase({ ...phase, step: phase.step + 1 });
    }, phase.plan.stepMs);
    return () => clearTimeout(timer);
  }, [phase, t]);

  const start = () => {
    setPhase({ kind: 'shuffle', plan: planShuffle(playStyle(nature, 'nature'), Math.random), step: 0 });
    setLine(t('pet.shells.watch'));
  };
  const pick = (cup: number) => {
    const found = cup === ball;
    setRecord(addToRecord(GAME, characterId, !found));
    setPhase({ kind: 'reveal', picked: cup });
    setLine(t(found ? 'pet.shells.found' : 'pet.shells.missed'));
    playGesture(found ? 'sad' : 'happy');
  };
  const again = () => {
    setPhase({ kind: 'show' });
    setLine(t('pet.shells.prompt'));
  };

  const shuffling = phase.kind === 'shuffle';
  const lifted = (cup: number) => phase.kind === 'show' ? cup === ball : phase.kind === 'reveal' && (cup === ball || cup === phase.picked);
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
                phase.kind === 'reveal' && cup === phase.picked ? 'drop-shadow-[0_0_6px_rgb(216_180_254)]' : ''
              }`}
            />
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        {(phase.kind === 'show' || phase.kind === 'reveal') && (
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
