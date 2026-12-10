import { useEffect, useState } from 'react';
import { Check, Download, Loader2, X } from 'lucide-react';
import { api } from '../../services/api';
import { useTranslation, type TranslationKey } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import type { WhisperModelInfo } from '../../types';

interface WhisperModelDownloadProps {
  /** The model path the voice settings use now. */
  current: string;
  /** Use this file (fills the whisper.cpp model field). */
  onPick: (path: string) => void;
}

const megabytes = (bytes: number) => Math.round(bytes / 1_000_000);

/**
 * Speech recognition without looking for files: the app's whisper.cpp models, downloaded from
 * the source on a click (checked by SHA-256), then used. Without a model yet and one already
 * downloaded, that one is taken over at once.
 */
export function WhisperModelDownload({ current, onPick }: WhisperModelDownloadProps) {
  const { t } = useTranslation();
  const [models, setModels] = useState<WhisperModelInfo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    void api
      .listWhisperModels()
      .then((list) => {
        if (!live) return;
        setModels(list);
        const ready = list.find((m) => m.path && m.recommended) ?? list.find((m) => m.path);
        if (!current.trim() && ready?.path) onPick(ready.path);
      })
      .catch(() => {});
    const progress = api.onWhisperModelProgress((p) => {
      if (live) setPercent(Math.min(100, Math.round((p.downloaded_bytes / Math.max(1, p.total_bytes)) * 100)));
    });
    return () => {
      live = false;
      void progress.then((stop) => stop());
    };
    // Only once when the tab opens; `current` and `onPick` change with every edit of the form.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const download = async (model: WhisperModelInfo) => {
    setError('');
    setBusy(model.id);
    setPercent(0);
    try {
      const path = await api.downloadWhisperModel(model.id);
      setModels((list) => list.map((m) => (m.id === model.id ? { ...m, path } : m)));
      onPick(path);
    } catch (reason) {
      setError(t('voiceCfg.whisperFailed', { error: errorMessage(reason) }));
    } finally {
      setBusy(null);
    }
  };

  if (models.length === 0) return null;
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-800 bg-app/40 p-3" data-whisper-models>
      <p className="text-xs text-slate-400">{t('voiceCfg.whisperGet')}</p>
      {models.map((model) => {
        const inUse = !!model.path && model.path === current;
        return (
          <div key={model.id} className="flex flex-wrap items-center justify-between gap-2" data-whisper-model={model.id}>
            <span className="text-sm text-slate-200">
              {t(`voiceCfg.whisperOption.${model.id}` as TranslationKey)}
              <span className="ml-2 text-xs text-slate-500">{t('voiceCfg.whisperSize', { size: megabytes(model.size_bytes) })}</span>
            </span>
            {busy === model.id ? (
              <span className="flex items-center gap-2 text-xs text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                {percent} %
                <button
                  onClick={() => void api.cancelWhisperDownload()}
                  className="rounded-lg border border-slate-700 px-2 py-1 hover:bg-slate-800"
                  aria-label={t('voiceCfg.whisperCancel')}
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </span>
            ) : inUse ? (
              <span className="flex items-center gap-1 text-xs text-emerald-300">
                <Check className="h-4 w-4" aria-hidden />
                {t('voiceCfg.whisperInUse')}
              </span>
            ) : model.path ? (
              <button onClick={() => onPick(model.path!)} className="rounded-lg border border-accent-500/40 px-3 py-1 text-sm text-accent-200 hover:bg-accent-950/40">
                {t('voiceCfg.whisperUse')}
              </button>
            ) : (
              <button
                onClick={() => void download(model)}
                disabled={busy !== null}
                className="flex items-center gap-1 rounded-lg border border-accent-500/40 px-3 py-1 text-sm text-accent-200 hover:bg-accent-950/40 disabled:opacity-40"
              >
                <Download className="h-4 w-4" aria-hidden />
                {t('voiceCfg.whisperDownload')}
              </button>
            )}
          </div>
        );
      })}
      {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
    </div>
  );
}
