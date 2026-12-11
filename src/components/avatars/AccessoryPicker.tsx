import { Compass, Crown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n';
import { loadWornAccessories, onWornAccessoriesChange, saveWornAccessories, toggledPart } from '../../services/desktopPet';
import { useAppStore } from '../../store/useAppStore';
import type { AccessoryItem } from '../../types/generated/AccessoryItem';
import { installedAccessories } from '../avatar/wornAccessories';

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
                  className={`rounded-full border px-3 py-1 text-xs transition ${
                    on ? 'border-accent-400 bg-accent-600 text-white' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {item.name}
                </button>
              );
            })}
          </div>
        </>
      )}
    </fieldset>
  );
};
