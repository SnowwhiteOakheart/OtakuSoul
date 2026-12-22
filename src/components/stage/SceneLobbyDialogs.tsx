import { Check, Folder, FolderPlus, History, Layers, Play, RotateCcw } from 'lucide-react';
import type { ScenePreview } from '../../types';
import { useTranslation } from '../../i18n';
import { ModalOverlay } from '../ui/ModalOverlay';

interface ResumeSceneDialogProps {
  scene: ScenePreview;
  onResume: () => void;
  onRestart: () => void;
  onClose: () => void;
}

/** A scene with saved progress: go on or start over. */
export const ResumeSceneDialog = ({ scene, onResume, onRestart, onClose }: ResumeSceneDialogProps) => {
  const { t } = useTranslation();
  return (
    <ModalOverlay onClose={onClose} className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
      <div className="w-full max-w-md bg-slate-900 border border-accent-500/50 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-accent-600/20 text-accent-400">
            <History className="w-6 h-6" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-100">{scene.title}</h4>
            <p className="text-xs text-slate-400">
              {t('lobby.savedProgress', { count: scene.turn_count || 1 })}
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          {t('lobby.resumeQuestion')}
        </p>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition"
          >
            {t('common.cancel')}
          </button>

          <button
            onClick={onRestart}
            className="px-3 py-1.5 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/40 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>{t('lobby.restart')}</span>
          </button>

          <button
            data-autofocus
            onClick={onResume}
            className="px-4 py-1.5 rounded-xl bg-accent-600 hover:bg-accent-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-accent-950/40 transition"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{t('lobby.continue')}</span>
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
};

interface NewFolderDialogProps {
  name: string;
  setName: (name: string) => void;
  onCreate: () => void;
  /** Closed by Escape or a click beside it: the typed name stays. */
  onClose: () => void;
  /** Cancelled: the typed name goes. */
  onCancel: () => void;
}

export const NewFolderDialog = ({ name, setName, onCreate, onClose, onCancel }: NewFolderDialogProps) => {
  const { t } = useTranslation();
  return (
    <ModalOverlay onClose={onClose} className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex items-center gap-2">
          <FolderPlus className="w-5 h-5 text-accent-400" />
          <h4 className="text-sm font-bold text-slate-100">{t('lobby.newFolderTitle')}</h4>
        </div>

        <input
          type="text"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onCreate()}
          placeholder={t('lobby.folderPlaceholder')}
          aria-label={t('lobby.newFolderTitle')}
          className="w-full px-3 py-2 bg-app border border-slate-800 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-hidden focus:border-accent-500"
        />

        <div className="flex items-center justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={onCreate}
            className="px-3.5 py-1.5 rounded-xl bg-accent-600 hover:bg-accent-500 text-white text-xs font-semibold transition"
          >
            {t('lobby.createFolder')}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
};

interface MoveSceneDialogProps {
  scene: ScenePreview;
  folders: string[];
  folderLabel: (folder: string) => string;
  onMove: (folder: string) => void;
  onClose: () => void;
}

export const MoveSceneDialog = ({ scene, folders, folderLabel, onMove, onClose }: MoveSceneDialogProps) => {
  const { t } = useTranslation();
  return (
    <ModalOverlay onClose={onClose} className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="w-5 h-5 text-accent-400" />
          <div>
            <h4 className="text-sm font-bold text-slate-100">{t('lobby.moveToFolder')}</h4>
            <p className="text-xs text-slate-400 line-clamp-1">{scene.title}</p>
          </div>
        </div>

        <p className="text-xs text-slate-300">{t('lobby.moveIntro')}</p>

        <div className="max-h-48 overflow-y-auto space-y-1.5">
          {folders.filter((f) => f !== 'Alle').map((f) => (
            <button
              key={f}
              onClick={() => onMove(f)}
              className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between border transition ${
                (scene.folder || 'Eigene Szenen').toLowerCase() === f.toLowerCase()
                  ? 'bg-accent-950/40 border-accent-500/50 text-accent-300 font-semibold'
                  : 'bg-app hover:bg-slate-800/80 border-slate-800 text-slate-200'
              }`}
            >
              <span className="flex items-center gap-2">
                <Folder className="w-3.5 h-3.5 text-accent-400" />
                <span>{folderLabel(f)}</span>
              </span>
              {(scene.folder || 'Eigene Szenen').toLowerCase() === f.toLowerCase() && (
                <Check className="w-3.5 h-3.5 text-accent-400" />
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition"
          >
            {t('common.cancel')}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
};
