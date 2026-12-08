import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Download, ExternalLink, Loader2 } from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import { AvatarSkeleton } from '../ui';
import {
  getLive2dCoreState,
  installLive2dCore,
  LIVE2D_LICENSE_URL,
  subscribeLive2dCore,
} from '../../services/live2dRuntime';

/**
 * Shows a Live2D viewer only once the Cubism Core is there. Until then it explains why the core is
 * not shipped and loads it from Live2D after the user agrees to Live2D's license.
 */
export function Live2dCoreGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(subscribeLive2dCore, getLive2dCoreState, () => 'checking' as const);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state === 'ready') return <>{children}</>;
  if (state === 'checking') return <AvatarSkeleton label={t('avatar.live2dLoading')} />;

  const install = async () => {
    setBusy(true);
    setError(null);
    try {
      await installLive2dCore();
    } catch (e) {
      setError(t('live2dCore.failed', { error: errorMessage(e) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full items-center justify-center p-4" data-live2d-core="missing">
      <div className="max-w-sm space-y-3 rounded-xl border border-accent-500/30 bg-slate-900/90 p-4 text-xs text-slate-300 shadow-lg">
        <p className="text-sm font-semibold text-slate-100">{t('live2dCore.title')}</p>
        <p>{t('live2dCore.text')}</p>
        <button
          type="button"
          onClick={() => void openUrl(LIVE2D_LICENSE_URL).catch(() => {})}
          className="flex items-center gap-1 text-accent-300 hover:text-accent-200 underline-offset-2 hover:underline"
        >
          {t('live2dCore.license')} <ExternalLink className="h-3 w-3" aria-hidden />
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void install()}
          data-live2d-core-install
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent-600 px-3 py-2 font-semibold text-white hover:bg-accent-500 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Download className="h-3.5 w-3.5" aria-hidden />}
          {busy ? t('live2dCore.loading') : t('live2dCore.agree')}
        </button>
        {error && <p role="alert" className="text-rose-300">{error}</p>}
      </div>
    </div>
  );
}
