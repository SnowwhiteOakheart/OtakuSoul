import { useState } from 'react';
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

const GAME = 'rps';
const HAND_NAME: Record<Hand, TranslationKey> = { rock: 'games.rps.rock', paper: 'games.rps.paper', scissors: 'games.rps.scissors' };
const HAND_IMAGE: Record<Hand, string> = { rock: rockImage, paper: paperImage, scissors: scissorsImage };
const LINES: Record<'win' | 'lose' | 'draw', TranslationKey[]> = {
  win: ['pet.rps.win1', 'pet.rps.win2'],
  lose: ['pet.rps.lose1', 'pet.rps.lose2'],
  draw: ['pet.rps.draw1', 'pet.rps.draw2'],
};

interface PetRpsPanelProps {
  characterId: string;
  characterName: string;
  nature: Nature;
  playGesture: (role: MotionRole) => void;
  onClose: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

/**
 * Rock-paper-scissors with the desktop pet: you pick a hand, the pet shows its own (both side
 * by side in the panel) and cheers or sulks with a gesture. It remembers your hands (on this
 * device) and, the more skilled its temperament, the more it plays against your habits
 * (`games/rps.ts`).
 */
export const PetRpsPanel: React.FC<PetRpsPanelProps> = ({ characterId, characterName, nature, playGesture, onClose, t }) => {
  const [record, setRecord] = useState(() => loadRecord(GAME, characterId));
  const [line, setLine] = useState(() => t('pet.rps.prompt'));
  /** The last round: your hand and the pet's. */
  const [round, setRound] = useState<{ mine: Hand; theirs: Hand; n: number } | null>(null);

  const play = (mine: Hand) => {
    const theirs = chooseHand(loadHands(characterId), playStyle(nature, 'nature'), Math.random);
    rememberHand(characterId, mine);
    const result = outcome(theirs, mine);
    const kind = result === 1 ? 'win' : result === -1 ? 'lose' : 'draw';
    setRecord(addToRecord(GAME, characterId, result === 0 ? null : result === 1));
    const pool = LINES[kind];
    setLine(t(pool[Math.floor(Math.random() * pool.length)]!, { hand: t(HAND_NAME[theirs]) }));
    setRound((r) => ({ mine, theirs, n: (r?.n ?? 0) + 1 }));
    playGesture(kind === 'win' ? 'happy' : kind === 'lose' ? 'sad' : 'surprised');
  };

  return (
    <div
      data-pet-solid
      data-pet-rps
      className="absolute top-2 inset-x-2 space-y-1 rounded-2xl bg-app/95 border border-accent-500/40 p-2 shadow-xl"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1.5">
        {round && (
          <span className="flex shrink-0 items-center" data-pet-rps-round={`${round.mine}:${round.theirs}`}>
            <img src={HAND_IMAGE[round.mine]} alt={`${t('games.you')}: ${t(HAND_NAME[round.mine])}`} className="h-8 w-8 -scale-x-100" draggable={false} />
            <span className="px-0.5 text-[10px] text-slate-500" aria-hidden>:</span>
            <img key={round.n} src={HAND_IMAGE[round.theirs]} alt={`${characterName}: ${t(HAND_NAME[round.theirs])}`} className="h-8 w-8" draggable={false} />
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
      <div className="flex gap-1.5">
        {HANDS.map((hand) => (
          <button
            key={hand}
            type="button"
            onClick={() => play(hand)}
            data-pet-rps-hand={hand}
            title={t(HAND_NAME[hand])}
            aria-label={t(HAND_NAME[hand])}
            className="flex flex-1 justify-center rounded-xl bg-slate-900/90 border border-slate-700 py-0.5 hover:border-accent-500"
          >
            <img src={HAND_IMAGE[hand]} alt="" className="h-7 w-7" draggable={false} />
          </button>
        ))}
      </div>
      <p className="text-[10px] text-slate-400" data-pet-rps-score>
        {t('pet.rps.score', { you: record.lost, name: characterName, pet: record.won, draws: record.drawn })}
      </p>
    </div>
  );
};
