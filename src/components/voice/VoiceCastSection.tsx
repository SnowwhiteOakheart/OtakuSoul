import { useEffect, useState } from 'react';
import { Loader2, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import { downloadTtsModelTask } from '../../services/downloadTasks';
import { translate, useTranslation } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import { confirmDialog, toast } from '../ui/feedback';
import type { TtsModelInfo, VoiceCast, VoiceCastProgress, VoiceConfig } from '../../types';

/** The model that clones the feeling references (`tts_local::CAST_CLONER`). */
export const CAST_CLONER = 'qwen3-tts-1.7b';
/** Feelings with a reference of their own (`casting::CAST_FEELINGS`). */
const FEELING_COUNT = 7;

type Props = {
  config: VoiceConfig;
  /** The selected VoiceDesign model. */
  modelId: string;
  /** The description the voice is designed from (designed voice or the character's own). */
  description: string;
  models: TtsModelInfo[];
  onChange: (config: VoiceConfig) => void;
  /** A model was downloaded (the model list changed). */
  onModelsChanged: () => void;
};

/**
 * Feelings for a VoiceDesign voice: VoiceDesign speaks candidate lines per feeling with the
 * unchanged description, the cloning model keeps the references whose clones sound most like
 * the voice; sentences are then spoken with the reference of their feeling.
 */
export const VoiceCastSection = ({ config, modelId, description, models, onChange, onModelsChanged }: Props) => {
  const { t } = useTranslation();
  const [cast, setCast] = useState<VoiceCast | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<VoiceCastProgress | null>(null);
  const cloner = models.find((m) => m.id === CAST_CLONER);
  const emotion = config.local_emotion ?? true;
  const empty = !description.trim();

  useEffect(() => {
    let current = true;
    // The description changes while typing: look the casting up once it rests.
    const timer = setTimeout(() => {
      api
        .getVoiceCast(modelId, config.voice_id, description)
        .then((found) => {
          if (current) setCast(found);
        })
        .catch(() => {
          if (current) setCast(null);
        });
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [modelId, config.voice_id, description]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    api
      .onVoiceCastProgress(setProgress)
      .then((fn) => (unlisten = fn))
      .catch(() => {});
    return () => unlisten?.();
  }, []);

  const runCasting = async () => {
    if (!cloner) return;
    if (!cloner.installed) {
      const confirmed = await confirmDialog({
        title: translate('localTts.castDownloadTitle', { name: cloner.name }),
        message: translate('localTts.castDownloadText', { size: (cloner.missing_bytes / 1024 ** 3).toFixed(1) }),
        confirmLabel: translate('localTts.castDownloadConfirm'),
      });
      if (!confirmed) return;
    }
    setBusy(true);
    setProgress(null);
    try {
      if (!cloner.installed) {
        await downloadTtsModelTask(cloner.id, cloner.name);
        onModelsChanged();
      }
      const result = await api.castVoiceFeelings(modelId, config.voice_id, description);
      setCast(result);
      toast.success(translate('localTts.castDone', { count: result.feelings.length, total: FEELING_COUNT }));
    } catch (e) {
      toast.error(translate('localTts.castFailed', { error: errorMessage(e) }));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const removeCasting = async () => {
    try {
      await api.deleteVoiceCast(modelId, config.voice_id, description);
      setCast(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="rounded-lg border border-slate-800 bg-app/40 p-3 space-y-2 text-xs" data-voice-cast>
      <label className="flex items-start gap-2 text-slate-300">
        <input
          type="checkbox"
          checked={emotion}
          onChange={(e) => onChange({ ...config, local_emotion: e.target.checked })}
          className="mt-0.5 accent-accent-500"
        />
        <span>
          {t('localTts.castEmotion')}
          <span className="block text-slate-400">{t('localTts.castHint')}</span>
        </span>
      </label>

      {cast ? (
        <p className="text-emerald-300/90" data-voice-cast-state="ready">
          {t('localTts.castReady', {
            count: cast.feelings.length,
            total: FEELING_COUNT,
            date: new Date(cast.created_at).toLocaleDateString(),
          })}
          {!emotion && <span className="block text-slate-400">{t('localTts.castOff')}</span>}
        </p>
      ) : (
        <p className="text-slate-400" data-voice-cast-state="none">
          {t('localTts.castNone')}
        </p>
      )}

      {busy && (
        <div className="space-y-1" role="status">
          <p className="flex items-center gap-1.5 text-slate-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            {progress ? t('localTts.castProgress', { done: progress.done, total: progress.total }) : t('localTts.castPreparing')}
          </p>
          {progress && progress.total > 0 && (
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-accent-500" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void runCasting()}
          disabled={busy || empty || !cloner || !cloner.allowed}
          className="inline-flex items-center gap-1.5 rounded-lg border border-accent-500/50 px-2.5 py-1.5 text-accent-200 hover:bg-accent-900/30 disabled:opacity-50"
          data-voice-cast-run
        >
          <Sparkles className="w-3.5 h-3.5" />
          {cast ? t('localTts.castAgain') : t('localTts.castRun')}
        </button>
        {cast && !busy && (
          <button
            type="button"
            onClick={() => void removeCasting()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t('localTts.castRemove')}
          </button>
        )}
      </div>
      {cloner && !cloner.installed && !cast && (
        <p className="text-[11px] text-slate-400">{t('localTts.castNeedsModel', { name: cloner.name, size: (cloner.missing_bytes / 1024 ** 3).toFixed(1) })}</p>
      )}
    </div>
  );
};
