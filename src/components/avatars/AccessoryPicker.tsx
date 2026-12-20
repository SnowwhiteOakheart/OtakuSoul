import { Check, Compass, Crown, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../i18n';
import {
  type AccessoryFit,
  DEFAULT_FIT,
  FIT_LIMITS,
  loadAccessoryFit,
  loadWornAccessories,
  onWornAccessoriesChange,
  saveAccessoryFit,
  saveWornAccessories,
  toggledPart,
} from '../../services/desktopPet';
import { useAppStore } from '../../store/useAppStore';
import type { AccessoryItem } from '../../types/generated/AccessoryItem';
import { installedAccessories } from '../avatar/wornAccessories';

const FIT_FIELDS = [
  { key: 'lift', label: 'avatars.fitLift', step: 0.02 },
  { key: 'forward', label: 'avatars.fitForward', step: 0.02 },
  { key: 'size', label: 'avatars.fitSize', step: 0.05 },
] as const;

/** Moves one worn accessory on this model (a hat onto tall hair, glasses onto the eyes). */
const FitControls = ({ modelPath, item }: { modelPath: string; item: AccessoryItem }) => {
  const { t } = useTranslation();
  const [fit, setFit] = useState(() => loadAccessoryFit(modelPath, item.id));
  // Two quick moves before a render must not undo each other.
  const latest = useRef(fit);
  const change = (next: AccessoryFit) => {
    latest.current = next;
    setFit(next);
    saveAccessoryFit(modelPath, item.id, next);
  };
  const changed = fit.lift !== DEFAULT_FIT.lift || fit.forward !== DEFAULT_FIT.forward || fit.size !== DEFAULT_FIT.size;
  return (
    <details className="rounded-lg border border-slate-800 px-2.5 py-1.5" data-avatar-accessory-fit={item.id}>
      <summary className="cursor-pointer text-xs text-slate-300">{t('avatars.fitTitle', { name: item.name })}</summary>
      <div className="mt-2 space-y-2">
        {FIT_FIELDS.map(({ key, label, step }) => (
          <label key={key} className="grid grid-cols-[7rem_1fr_3rem] items-center gap-2 text-xs text-slate-300">
            {t(label)}
            <input
              type="range"
              min={FIT_LIMITS[key][0]}
              max={FIT_LIMITS[key][1]}
              step={step}
              value={fit[key]}
              onChange={(event) => change({ ...latest.current, [key]: Number(event.target.value) })}
              data-fit={key}
            />
            <span className="text-right tabular-nums text-slate-400">
              {key === 'size' ? `${Math.round(fit.size * 100)} %` : fit[key].toFixed(2)}
            </span>
          </label>
        ))}
        <button
          type="button"
          disabled={!changed}
          onClick={() => change(DEFAULT_FIT)}
          className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-0.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          {t('avatars.fitReset')}
        </button>
      </div>
    </details>
  );
};

/**
 * What a 3D model wears (halo, hat, glasses … from the hub): in the chat, in the preview here and
 * as desktop pet alike. Without any loaded, a way to the hub.
 */
export const AccessoryPicker = ({ modelPath }: { modelPath: string }) => {
  const { t, currentLanguage } = useTranslation();
  const [items, setItems] = useState<AccessoryItem[] | null>(null);
  const [worn, setWorn] = useState(() => loadWornAccessories(modelPath));

  useEffect(() => {
    let live = true;
    void installedAccessories(currentLanguage).then((list) => {
      if (live) setItems(list);
    });
    return () => {
      live = false;
    };
  }, [currentLanguage]);

  // Changed in the pet menu, too (a new model mounts anew: `key`).
  useEffect(() => {
    return onWornAccessoriesChange(() => setWorn(loadWornAccessories(modelPath)));
  }, [modelPath]);

  if (items === null) return null;
  const toggle = (id: string) => saveWornAccessories(modelPath, toggledPart(worn, id));
  const openHub = () => {
    const store = useAppStore.getState();
    store.setHubSubTab('avatars');
    store.setActiveTab('hub');
  };

  return (
    <fieldset className="space-y-2" data-avatar-accessories>
      <legend className="flex items-center gap-1.5 text-sm font-semibold text-slate-200">
        <Crown className="h-4 w-4 text-amber-300" aria-hidden />
        {t('avatars.accessories')}
      </legend>
      {items.length === 0 ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          {t('avatars.accessoriesNone')}
          <button
            type="button"
            onClick={openHub}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-0.5 text-accent-300 hover:bg-slate-800"
          >
            <Compass className="h-3.5 w-3.5" aria-hidden />
            {t('avatars.hubHintOpen')}
          </button>
        </p>
      ) : (
        <>
          <p className="text-xs text-slate-400">{t('avatars.accessoriesHint')}</p>
          <div className="flex flex-wrap gap-1.5">
            {items.map((item) => {
              const on = worn.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(item.id)}
                  data-avatar-accessory={item.id}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition ${
                    on ? 'border-accent-400 bg-accent-600 text-white' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {on && <Check className="h-3 w-3" aria-hidden />}
                  {item.name}
                </button>
              );
            })}
            {items.some((item) => worn.includes(item.id)) && (
              <button
                type="button"
                onClick={() => saveWornAccessories(modelPath, [])}
                data-avatar-accessories-off
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-slate-300 underline hover:text-slate-100"
              >
                <X className="h-3 w-3" aria-hidden />
                {t('accessories.takeOffAll')}
              </button>
            )}
          </div>
          {items
            .filter((item) => worn.includes(item.id))
            .map((item) => (
              <FitControls key={item.id} modelPath={modelPath} item={item} />
            ))}
          {worn.length > 0 && <p className="text-xs text-slate-500">{t('avatars.fitHint')}</p>}
        </>
      )}
    </fieldset>
  );
};
