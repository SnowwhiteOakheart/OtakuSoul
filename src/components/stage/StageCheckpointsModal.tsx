import { useCallback, useEffect, useState } from 'react';
import { Bookmark, Brain, RotateCcw, Trash2, X } from 'lucide-react';
import { api } from '../../services/api';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import { ModalOverlay } from '../ui/ModalOverlay';
import { confirmDialog, toast } from '../ui/feedback';
import type { StageCheckpointInfo } from '../../types/generated/StageCheckpointInfo';

/** Named save points of the open story: keep the current state, go back to one, delete one. */
export function StageCheckpointsModal({ sceneId, onClose }: { sceneId: string; onClose: () => void }) {
  const { t, currentLanguage } = useTranslation();
  const busy = useAppStore((s) => s.isProcessingStageTurn);
  const [list, setList] = useState<StageCheckpointInfo[] | null>(null);
  const [name, setName] = useState('');
  const [working, setWorking] = useState(false);

  const reload = useCallback(() => {
    api.listStageCheckpoints(sceneId).then(setList).catch(() => setList([]));
  }, [sceneId]);
  useEffect(reload, [reload]);

  const run = async (action: () => Promise<void>) => {
    setWorking(true);
    try {
      await action();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setWorking(false);
    }
  };

  const save = () =>
    run(async () => {
      const info = await api.createStageCheckpoint(sceneId, name);
      setName('');
      toast.success(t('stage.checkpoints.saved', { name: info.name }));
      reload();
    });

  const remember = () =>
    run(async () => {
      // The lines count as remembered once handed over, so the model has to be there.
      await useAppStore.getState().ensureLocalAi();
      const names = await api.syncStageMemoryNow(sceneId);
      if (names.length) toast.success(t('stage.checkpoints.remembering', { names: names.join(', ') }));
      else toast.info(t('stage.checkpoints.nothingNew'));
    });

  const restore = async (cp: StageCheckpointInfo) => {
    const ok = await confirmDialog({
      title: t('stage.checkpoints.restore'),
      message: t('stage.checkpoints.restoreConfirm', { name: cp.name }),
      confirmLabel: t('stage.checkpoints.restore'),
      tone: 'danger',
    });
    if (!ok) return;
    await run(async () => {
      const state = await api.restoreStageCheckpoint(sceneId, cp.id);
      useAppStore.setState({ stageState: state });
      void useAppStore.getState().refreshStageCombatOptions();
      toast.success(t('stage.checkpoints.restored', { name: cp.name }));
      onClose();
    });
  };

  const remove = async (cp: StageCheckpointInfo) => {
    const ok = await confirmDialog({
      title: t('stage.checkpoints.delete', { name: cp.name }),
      message: t('stage.checkpoints.deleteConfirm', { name: cp.name }),
      tone: 'danger',
    });
    if (!ok) return;
    await run(async () => {
      await api.deleteStageCheckpoint(sceneId, cp.id);
      reload();
    });
  };

  const disabled = busy || working;
  const when = (ms: number) => new Date(ms).toLocaleString(currentLanguage, { dateStyle: 'short', timeStyle: 'short' });

  return (
    <ModalOverlay
      onClose={onClose}
      closeOnBackdrop
      aria-labelledby="stage-checkpoints-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
    >
      <div
        data-testid="stage-checkpoints"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-panel ui-panel p-5 space-y-4 text-sm text-slate-200 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="stage-checkpoints-title" className="flex items-center gap-2 text-lg font-bold text-slate-100">
            <Bookmark className="w-5 h-5 text-accent-400" /> {t('stage.checkpoints.title')}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-1 rounded-lg text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p id="stage-checkpoints-intro" className="text-xs text-slate-300">{t('stage.checkpoints.intro')}</p>

        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!disabled) void save();
          }}
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="stage-checkpoint-name" className="block text-xs text-slate-400 mb-1">
              {t('stage.checkpoints.nameLabel')}
            </label>
            <input
              id="stage-checkpoint-name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('stage.checkpoints.namePlaceholder')}
              aria-describedby="stage-checkpoints-intro"
              className="w-full rounded-lg border border-slate-700 bg-app px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={disabled}
            data-checkpoint-save
            className="rounded-lg bg-accent-600 hover:bg-accent-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {t('stage.checkpoints.save')}
          </button>
        </form>

        <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-app p-3">
          <p id="stage-remember-hint" className="min-w-0 flex-1 text-[11px] text-slate-400">{t('stage.checkpoints.rememberHint')}</p>
          <button
            type="button"
            disabled={disabled}
            onClick={() => void remember()}
            aria-describedby="stage-remember-hint"
            data-stage-remember
            className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            <Brain className="w-3.5 h-3.5" /> {t('stage.checkpoints.remember')}
          </button>
        </div>

        {list && list.length === 0 && <p className="text-xs text-slate-400">{t('stage.checkpoints.empty')}</p>}
        <ul className="space-y-2">
          {(list ?? []).map((cp) => (
            <li key={cp.id} data-checkpoint={cp.id} className="flex items-center gap-2 rounded-xl border border-slate-800 bg-app px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-100">{cp.name}</p>
                <p className="text-[11px] text-slate-400">
                  {when(cp.created_at)} · {t('stage.checkpoints.lines', { count: cp.turns })}
                </p>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => void restore(cp)}
                data-checkpoint-restore
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" /> {t('stage.checkpoints.restore')}
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => void remove(cp)}
                aria-label={t('stage.checkpoints.delete', { name: cp.name })}
                title={t('stage.checkpoints.delete', { name: cp.name })}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </ModalOverlay>
  );
}
