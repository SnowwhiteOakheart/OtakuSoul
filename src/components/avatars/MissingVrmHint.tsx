import { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { translate, useTranslation } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { fileName } from './avatarMatch';
import { errorMessage } from '../../utils/errors';
import { toast } from '../ui/feedback';
import type { HubAvatar } from '../../types/generated/HubAvatar';

/**
 * A character card names a 3D model (`custom_vrm`) that is not here yet but that the hub has:
 * offers to load it (meanwhile the default avatar is shown).
 */
export function MissingVrmHint({ vrm }: { vrm: string }) {
  const { t, currentLanguage } = useTranslation();
  const [item, setItem] = useState<HubAvatar | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const wanted = fileName(vrm);
    api
      .getHubAvatars(currentLanguage)
      .then((items) => {
        if (!cancelled) setItem(items.find((i) => i.kind === 'vrm' && i.downloadable && !i.installed && fileName(i.entry) === wanted) ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [vrm, currentLanguage]);

  if (!item) return null;

  const load = async () => {
    setBusy(true);
    try {
      await api.downloadHubAvatar(item.id);
      await useAppStore.getState().refreshVrmModels();
      toast.success(translate('avatars.inochi2dDownloaded', { name: item.name }));
      setItem(null);
    } catch (e) {
      toast.error(translate('avatars.inochi2dDownloadFailed', { error: errorMessage(e) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="absolute top-14 inset-x-3 z-30 flex items-center gap-2 rounded-xl border border-accent-500/40 bg-slate-900/90 p-2.5 text-xs text-slate-200 shadow-lg backdrop-blur"
      data-missing-vrm={item.id}
    >
      <p className="min-w-0 flex-1">{t('avatar.vrmMissing', { name: item.name })}</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void load()}
        title={`${item.author} · ${item.license}`}
        className="flex shrink-0 items-center gap-1.5 rounded-lg bg-accent-600 px-2.5 py-1.5 font-medium text-white hover:bg-accent-500 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
        {t('avatars.inochi2dDownload', { name: item.name, size: (item.size_bytes / 1_000_000).toFixed(0) })}
      </button>
    </div>
  );
}
