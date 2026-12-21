import type React from 'react';
import type { TranslationKey } from '../../i18n';
import { bondLevel } from './petBond';
import { PET_UNLOCKS } from './petUnlocks';

interface PetUnlockListProps {
  points: number;
  /** A VRM figure; others lack the poses some of it needs. */
  vrm: boolean;
  /** One line (the pet's status card) instead of the whole list. */
  compact?: boolean;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

/** What the bond has brought and what each level still brings: nothing about it is a surprise. */
export const PetUnlockList: React.FC<PetUnlockListProps> = ({ points, vrm, compact = false, t }) => {
  const level = bondLevel(points);
  if (compact) {
    const own = PET_UNLOCKS.filter((unlock) => unlock.level <= level);
    const next = PET_UNLOCKS.find((unlock) => unlock.level > level);
    return (
      <p className="text-[11px] text-slate-400" data-pet-unlocked={own.map((unlock) => unlock.id).join(' ')}>
        {own.map((unlock) => (
          <span key={unlock.id} role="img" aria-label={t(`pet.unlock.${unlock.id}`)} title={t(`pet.unlock.${unlock.id}`)} className="mr-1">
            {unlock.glyph}
          </span>
        ))}
        {next && t('pet.unlock.next', { name: t(`pet.unlock.${next.id}`), level: next.level })}
      </p>
    );
  }
  return (
    <ul className="space-y-1">
      {PET_UNLOCKS.map((unlock) => {
        const has = unlock.level <= level;
        return (
          <li key={unlock.id} className="flex items-baseline gap-2 text-xs" data-pet-unlock={unlock.id} data-has={has}>
            <span aria-hidden className={has ? '' : 'opacity-50 grayscale'}>
              {unlock.glyph}
            </span>
            <span className={has ? 'text-slate-200' : 'text-slate-400'}>
              {t(`pet.unlock.${unlock.id}`)}
              <span className="text-slate-400">
                {' · '}
                {has ? t('pet.unlock.has') : t('pet.unlock.atLevel', { level: unlock.level, title: t(`pet.bondTitle${unlock.level}` as TranslationKey) })}
                {!vrm && unlock.needs === 'vrm' && ` · ${t('pet.unlock.needsVrm')}`}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
};
