import type React from 'react';
import { useId } from 'react';
import type { TranslationKey } from '../../i18n';
import { PET_FOODS, type PetFood } from '../companion/petFood';
import type { PetCardEntry, PetCharacter } from '../companion/pet/petCard';
import { natureWords } from '../companion/pet/PetStatusCard';
import { leaning, TEMPERAMENTS, type Temperament } from '../companion/pet/petTemperament';

interface PetNatureFieldsProps {
  entry: PetCardEntry;
  /** What it is without an entry (read from the card's text). */
  auto: PetCharacter;
  onChange: (entry: PetCardEntry) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const FIELD = 'w-full px-3 py-2 bg-app border border-slate-800 rounded-xl text-slate-200 focus:outline-hidden focus:border-accent-500 disabled:opacity-50';
const LABEL = 'block text-xs font-semibold text-slate-300 mb-1';
/** Share of the main temperament beside a second one. */
const MAIN_SHARE = 0.7;

/** The character's nature and tastes as a desktop pet (`extensions.otakusoul_pet`). */
export const PetNatureFields: React.FC<PetNatureFieldsProps> = ({ entry, auto, onChange, t }) => {
  const id = useId();
  const [main, also] = entry.nature ? leaning(entry.nature) : [null, null];
  const setNature = (next: Temperament | null, second: Temperament | null) => {
    if (!next) onChange({ ...entry, nature: undefined });
    else if (!second || second === next) onChange({ ...entry, nature: { [next]: 1 } });
    else onChange({ ...entry, nature: { [next]: MAIN_SHARE, [second]: 1 - MAIN_SHARE } });
  };
  const word = (temperament: Temperament) => t(`pet.temperament.${temperament}`);
  const food = (key: 'favorite' | 'disliked', label: TranslationKey) => {
    const other = entry[key === 'favorite' ? 'disliked' : 'favorite'];
    return (
      <div>
        <label className={LABEL} htmlFor={`${id}-${key}`}>{t(label)}</label>
        <select
          id={`${id}-${key}`}
          value={entry[key] ?? ''}
          onChange={(e) => onChange({ ...entry, [key]: (e.target.value || undefined) as PetFood['id'] | undefined })}
          className={FIELD}
          data-pet-food={key}
        >
          <option value="">{t('editor.petFoodAuto', { food: t(`pet.food.${auto.tastes[key]}`) })}</option>
          {PET_FOODS.filter((one) => one.id !== other).map((one) => (
            <option key={one.id} value={one.id}>{one.emoji} {t(`pet.food.${one.id}`)}</option>
          ))}
        </select>
      </div>
    );
  };

  return (
    <div data-pet-nature-fields>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={LABEL} htmlFor={`${id}-main`}>{t('editor.petNature')}</label>
          <select id={`${id}-main`} value={main ?? ''} onChange={(e) => setNature((e.target.value || null) as Temperament | null, also)} className={FIELD} data-pet-nature="main">
            <option value="">{t('editor.petNatureAuto', { nature: natureWords(auto.nature, t) })}</option>
            {TEMPERAMENTS.map((one) => <option key={one} value={one}>{word(one)}</option>)}
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor={`${id}-also`}>{t('editor.petNatureAlso')}</label>
          <select id={`${id}-also`} value={also ?? ''} disabled={!main} onChange={(e) => setNature(main, (e.target.value || null) as Temperament | null)} className={FIELD} data-pet-nature="also">
            <option value="">{t('editor.petNatureAlsoNone')}</option>
            {TEMPERAMENTS.filter((one) => one !== main).map((one) => <option key={one} value={one}>{word(one)}</option>)}
          </select>
        </div>
        {food('favorite', 'editor.petFavorite')}
        {food('disliked', 'editor.petDisliked')}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">{t('editor.petNatureHint')}</p>
    </div>
  );
};
