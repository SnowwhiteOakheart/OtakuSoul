import { Check, Crown, Download, Loader2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { translate, useTranslation } from '../../i18n';
import type { AccessoryItem } from '../../types/generated/AccessoryItem';
import { errorMessage } from '../../utils/errors';
import { toast } from '../ui/feedback';

/**
 * Hub category "Zubehör": accessories for 3D figures (halo, hat, glasses …) from the data
 * repository. One click loads the file (checked by SHA-256); the desktop pet puts it on from its
 * menu ("Kleidung & Zubehör").
 */
export const AccessoryShelf = () => {
  const { t, currentLanguage } = useTranslation();
  const [items, setItems] = useState<AccessoryItem[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api
      .getAccessories(currentLanguage)
      .then((list) => setItems(list ?? []))
      .catch((e) => console.warn('Zubehör nicht lesbar:', e));
  }, [currentLanguage]);

  const run = async (item: AccessoryItem, remove: boolean) => {
    setBusy(item.id);
    try {
      if (remove) await api.deleteAccessory(item.id);
      else {
        await api.downloadAccessory(item.id, currentLanguage);
        toast.success(translate('accessories.loaded', { name: item.name }));
      }
      setItems((await api.getAccessories(currentLanguage)) ?? []);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  if (items.length === 0) return null;
  return (
    <section className="space-y-2" aria-labelledby="accessories-title" data-accessory-shelf>
      <h4 id="accessories-title" className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
        <Crown className="w-3.5 h-3.5 text-amber-300" aria-hidden />
        {t('accessories.title')}
      </h4>
      <p className="text-xs text-slate-400">{t('accessories.intro')}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.id} className="rounded-lg border border-slate-800 bg-app p-3 text-xs space-y-1" data-accessory={item.id}>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-100 flex-1">
                {item.name} <span className="font-normal text-slate-500">· {item.author}</span>
              </span>
              {item.path && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void run(item, true)}
                  className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-red-300 hover:bg-slate-800 disabled:opacity-40"
                  aria-label={t('accessories.remove', { name: item.name })}
                  title={t('accessories.remove', { name: item.name })}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden />
                </button>
              )}
              <button
                type="button"
                disabled={!!item.path || busy !== null}
                onClick={() => void run(item, false)}
                className="px-3 py-1 rounded-lg bg-accent-600 hover:bg-accent-500 disabled:bg-slate-800 disabled:text-slate-400 text-white flex items-center gap-1.5"
              >
                {busy === item.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                ) : item.path ? (
                  <Check className="w-3.5 h-3.5" aria-hidden />
                ) : (
                  <Download className="w-3.5 h-3.5" aria-hidden />
                )}
                {t(busy === item.id ? 'accessories.loading' : item.path ? 'accessories.installed' : 'accessories.load')}
              </button>
            </div>
            <p className="text-slate-500">
              {item.license_url ? (
                <a href={item.license_url} target="_blank" rel="noreferrer" className="underline hover:text-slate-300">
                  {t('motions.packLicense', { license: item.license })}
                </a>
              ) : (
                t('motions.packLicense', { license: item.license })
              )}
              {' · '}
              {t('motions.packSize', { size: Math.max(1, Math.round(item.size_bytes / 1024)) })}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
};
