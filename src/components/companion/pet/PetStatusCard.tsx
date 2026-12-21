import type React from 'react';
import { Camera, Clipboard, Flame, Heart, MessageCircle, Moon, Smile, X, Zap } from 'lucide-react';
import type { TranslationKey } from '../../../i18n';
import type { CompanionState } from '../../../types/generated/CompanionState';
import { bondProgress } from '../petBond';
import type { FigureCan } from '../petUnlocks';
import { PetUnlockList } from '../PetUnlockList';
import { favoriteSpot, favoriteThing, usualArrival, type PetHabits } from '../petHabits';
import type { Moment, Urges } from './petMind';
import { leaning, type Nature } from './petTemperament';

/** The bond, its needs, what it thinks and what it last lived through. */
interface BondInfo {
  /** What the figure allows (some unlocks need its poses or its head bone). */
  can: FigureCan;
  points: number;
  days: number;
  hunger: number;
  boredom: number;
  habits: PetHabits;
  /** Null while its inner life is off. */
  urges: Urges | null;
  thought: TranslationKey | null;
  last: Moment | null;
}

interface PetStatusCardProps {
  characterName?: string;
  emotion: string;
  bubble: string | null;
  /** What it is like by nature (its own plans and pace). */
  nature: Nature;
  hormones?: CompanionState['hormones'];
  /** The bond with the user and its needs right now (null for the guest). */
  bond?: BondInfo | null;
  onClose: () => void;
  onCompose: () => void;
  onPat: () => void;
  onLook: () => void;
  onReadClipboard: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  tEmotion: (emotion: string) => string;
  tOptional: (key: string, fallback: string) => string;
}

/** "shy, a little curious". */
export function natureWords(nature: Nature, t: PetStatusCardProps['t']): string {
  const [main, also] = leaning(nature);
  const name = t(`pet.temperament.${main}`);
  return also ? t('pet.temperament.mix', { main: name, also: t(`pet.temperament.${also}`) }) : name;
}

export const PetStatusCard: React.FC<PetStatusCardProps> = ({
  characterName,
  emotion,
  bubble,
  nature,
  hormones,
  bond = null,
  onClose,
  onCompose,
  onPat,
  onLook,
  onReadClipboard,
  t,
  tEmotion,
  tOptional,
}) => (
  <div
    data-pet-solid
    className="absolute top-2 inset-x-2 rounded-2xl bg-app/90 border border-accent-500/40 p-3 space-y-2 text-xs shadow-xl"
    onPointerDown={(e) => e.stopPropagation()}
  >
    <div className="flex items-center justify-between gap-2">
      <span className="font-semibold text-accent-300 truncate">{characterName}</span>
      <button
        onClick={onClose}
        title={t('pet.hideStatus')}
        aria-label={t('pet.hideStatus')}
        className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
    <p className="text-slate-300">
      {t('pet.feeling')} <strong>{tEmotion(emotion)}</strong>
      {hormones?.mood_label ? ` • ${tOptional(`mood.${hormones.mood_label}`, hormones.mood_label)}` : ''}
    </p>
    <p className="text-slate-300">
      {t('pet.temperament')} <strong data-pet-nature={leaning(nature).join('+')}>{natureWords(nature, t)}</strong>
    </p>
    {bubble && <p className="italic text-slate-200">{bubble}</p>}
    {bond && <BondView bond={bond} t={t} />}
    {hormones && (
      <div className="grid grid-cols-4 gap-1 font-mono text-[11px]">
        <span className="flex flex-col items-center rounded-lg bg-slate-900/90 p-1 text-amber-300" title={t('comp.dopamine')}>
          <Zap className="w-3 h-3" aria-hidden />
          {Math.round(hormones.dopamine)}%
        </span>
        <span className="flex flex-col items-center rounded-lg bg-slate-900/90 p-1 text-rose-300" title={t('comp.cortisol')}>
          <Flame className="w-3 h-3" aria-hidden />
          {Math.round(hormones.cortisol)}%
        </span>
        <span className="flex flex-col items-center rounded-lg bg-slate-900/90 p-1 text-accent2-300" title={t('comp.oxytocin')}>
          <Heart className="w-3 h-3" aria-hidden />
          {Math.round(hormones.oxytocin)}%
        </span>
        <span className="flex flex-col items-center rounded-lg bg-slate-900/90 p-1 text-indigo-300" title={t('comp.fatigue')}>
          <Moon className="w-3 h-3" aria-hidden />
          {Math.round(hormones.fatigue)}%
        </span>
      </div>
    )}
    <div className="grid grid-cols-4 gap-1.5">
      <button
        onClick={onCompose}
        title={t('pet.compose')}
        aria-label={t('pet.compose')}
        className="flex items-center justify-center rounded-xl border border-accent-500/30 bg-accent-950/40 py-1.5 text-accent-300 hover:bg-accent-900/50"
      >
        <MessageCircle className="w-3 h-3" aria-hidden />
      </button>
      <button
        onClick={onPat}
        className="flex items-center justify-center gap-1 rounded-xl border border-accent2-500/30 bg-accent2-950/40 py-1.5 text-accent2-300 hover:bg-accent2-900/50"
      >
        <Smile className="w-3 h-3" aria-hidden />
        {t('pet.pat')}
      </button>
      <button
        onClick={onLook}
        title={t('pet.lookAtScreen')}
        aria-label={t('pet.lookAtScreen')}
        className="flex items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-950/40 py-1.5 text-cyan-300 hover:bg-cyan-900/50"
      >
        <Camera className="w-3 h-3" aria-hidden />
      </button>
      <button
        onClick={onReadClipboard}
        title={t('pet.readClipboard')}
        aria-label={t('pet.readClipboard')}
        className="flex items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-950/40 py-1.5 text-indigo-300 hover:bg-indigo-900/50"
      >
        <Clipboard className="w-3 h-3" aria-hidden />
      </button>
    </div>
  </div>
);

/** The bond's level with a bar to the next one, the days together, and hunger and boredom. */
function BondView({
  bond,
  t,
}: {
  bond: BondInfo;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}) {
  const { level, share } = bondProgress(bond.points);
  const usual = usualArrival(bond.habits);
  const spot = favoriteSpot(bond.habits);
  const thing = favoriteThing(bond.habits);
  const known = [
    usual !== null && t('pet.habitArrival', { time: `${String(Math.floor(usual / 60)).padStart(2, '0')}:${String(usual % 60).padStart(2, '0')}` }),
    spot !== null && t(spot < 0.35 ? 'pet.habitSpotLeft' : spot > 0.65 ? 'pet.habitSpotRight' : 'pet.habitSpotMiddle'),
    thing && t(`pet.habitThing.${thing}`),
  ].filter(Boolean);
  const bar = (value: number, color: string, label: string) => (
    <div className="flex items-center gap-1.5">
      <span className="w-20 shrink-0 truncate text-slate-400">{label}</span>
      <div
        className="h-1.5 flex-1 rounded-full bg-slate-800"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
      >
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
    </div>
  );
  return (
    <div className="space-y-1" data-pet-bond={level}>
      <p className="text-slate-300">
        <Heart className="mr-1 inline w-3 h-3 text-pink-400" aria-hidden />
        {t(`pet.bondTitle${level}` as TranslationKey)} • {t('pet.bondDays', { days: bond.days })}
      </p>
      {bar(share, 'bg-pink-400', t('pet.bondLevel', { level }))}
      <PetUnlockList points={bond.points} can={bond.can} compact t={t} />
      {bar(bond.hunger, 'bg-amber-400', t('pet.needHunger'))}
      {bond.urges ? (
        <>
          {bar(bond.urges.rest, 'bg-indigo-400', t('pet.needRest'))}
          {bar(bond.urges.curiosity, 'bg-emerald-400', t('pet.needCuriosity'))}
          {bar(bond.urges.closeness, 'bg-rose-400', t('pet.needCloseness'))}
          {bar(bond.urges.play, 'bg-sky-400', t('pet.needPlay'))}
        </>
      ) : (
        bar(bond.boredom, 'bg-sky-400', t('pet.needBoredom'))
      )}
      {bond.thought && (
        <p className="italic text-slate-200" data-pet-thought>
          💭 {t(bond.thought)}
        </p>
      )}
      {bond.urges && bond.last && (
        <p className="text-[11px] text-slate-400" data-pet-moment={bond.last.kind}>
          {t('pet.lastMoment')} {t(`pet.moment.${bond.last.kind}`)}
        </p>
      )}
      {known.length > 0 && (
        <p className="text-[11px] text-slate-400" data-pet-habits>
          {known.join(' • ')}
        </p>
      )}
    </div>
  );
}
