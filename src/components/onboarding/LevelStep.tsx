import type { ReactNode } from 'react';
import { Check, Clock } from 'lucide-react';
import { useTranslation, type TranslationKey } from '../../i18n';
import { useStoreFields } from '../../store/useAppStore';
import { radioGroupKeyDown, radioTabIndex } from '../../utils/radioGroup';
import { EXPERIENCE_LEVELS, type ExperienceLevel } from '../../utils/experienceLevel';
import { illustration } from '../ui/illustrations';

const key = (level: ExperienceLevel, part: string) => `onboarding.level.${level}${part}` as TranslationKey;

/** Three illustrated cards: how much of the setup the user wants to see (roadmap B8). */
export const LevelStep = ({ heading }: { heading: ReactNode }) => {
  const { t } = useTranslation();
  const { experienceLevel, setExperienceLevel, uiStyle } = useStoreFields('experienceLevel', 'setExperienceLevel', 'uiStyle');

  return (
    <>
      <div className="space-y-1.5">
        {heading}
        <p className="text-sm text-slate-400">{t('onboarding.levelText')}</p>
      </div>
      <div
        role="radiogroup"
        aria-label={t('onboarding.stepLevel')}
        tabIndex={-1}
        className="grid grid-cols-1 gap-3 md:grid-cols-3"
        onKeyDown={(event) => radioGroupKeyDown(event, EXPERIENCE_LEVELS, experienceLevel, setExperienceLevel)}
      >
        {EXPERIENCE_LEVELS.map((level) => {
          const selected = experienceLevel === level;
          return (
            <button
              key={level}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={radioTabIndex(level, EXPERIENCE_LEVELS, experienceLevel)}
              data-radio-value={level}
              data-experience-level={level}
              aria-label={`${t(key(level, ''))} – ${t(key(level, 'Tag'))}`}
              onClick={() => setExperienceLevel(level)}
              className={`group flex flex-col overflow-hidden rounded-card border text-left transition-all outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400 ${
                selected ? 'border-accent-500/80 ring-1 ring-accent-500/40 ui-glow' : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <img
                src={illustration(`level-${level}`, uiStyle)}
                alt=""
                className="aspect-[2/1] w-full object-cover object-top max-md:hidden"
                draggable={false}
              />
              <span className="flex flex-1 flex-col gap-2 bg-app/60 p-3.5">
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block font-display text-base font-semibold text-slate-100">{t(key(level, ''))}</span>
                    <span className="block text-xs text-slate-400">{t(key(level, 'Tag'))}</span>
                  </span>
                  {selected && (
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent-500/20 text-accent-300">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </span>
                <ul className="space-y-1 text-xs text-slate-300">
                  {(['Point1', 'Point2', 'Point3'] as const).map((point) => (
                    <li key={point} className="flex gap-1.5">
                      <Check aria-hidden className="mt-0.5 h-3 w-3 shrink-0 text-accent-400" />
                      {t(key(level, point))}
                    </li>
                  ))}
                </ul>
                <span className="mt-auto flex items-center gap-1 pt-1 text-[11px] text-slate-400">
                  <Clock aria-hidden className="h-3 w-3" />
                  {t(key(level, 'Time'))}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
};
