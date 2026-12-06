import { useState } from 'react';
import { Box, Feather, FolderOpen, Smile } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { api } from '../../services/api';
import { toast } from '../ui/feedback';
import { errorMessage } from '../../utils/errors';
import type { AvatarKind } from '../../types';
import { AvatarMotionsSettings } from '../settings/AvatarMotionsSettings';
import { ModelFaceSettings } from '../settings/ModelFaceSettings';
import { AvatarActions } from '../settings/AvatarActions';
import { importInochi2dFromDialog, importLive2dFromDialog, importVrmFromDialog } from './avatarImport';

/**
 * Default avatars (3D, Live2D, Inochi2D) with import, motions and face settings. Lived in
 * Settings → General before; the avatar tab is now the one place for avatars.
 */
export const AvatarDefaults = () => {
  const { t } = useTranslation();
  const {
    scannedVrms, activeVrmPath, setActiveVrmPath, refreshVrmModels, scannedLive2ds, activeLive2dPath,
    setActiveLive2dPath, refreshLive2dModels, scannedInochi2ds, activeInochi2dPath, setActiveInochi2dPath, refreshInochi2dModels,
  } = useStoreFields(
    'scannedVrms', 'activeVrmPath', 'setActiveVrmPath', 'refreshVrmModels', 'scannedLive2ds', 'activeLive2dPath',
    'setActiveLive2dPath', 'refreshLive2dModels', 'scannedInochi2ds', 'activeInochi2dPath', 'setActiveInochi2dPath', 'refreshInochi2dModels',
  );

  // Avatars removed a moment ago (undo still possible) are left out of the lists.
  const [hidden, setHidden] = useState<string[]>([]);
  // The avatar imported last gets its name field opened once.
  const [justImported, setJustImported] = useState<string | null>(null);
  const vrms = scannedVrms.filter((vrm) => !hidden.includes(vrm.path));
  const live2ds = scannedLive2ds.filter((l2d) => !hidden.includes(l2d.model_path));
  const selectedVrm = vrms.find((vrm) => vrm.path === activeVrmPath);
  const selectedLive2d = live2ds.find((l2d) => l2d.model_path === activeLive2dPath);
  const inochi2ds = scannedInochi2ds.filter((m) => !hidden.includes(m.model_path));
  const selectedInochi2d = inochi2ds.find((m) => m.model_path === activeInochi2dPath);
  // Removing the chosen avatar picks another one; undo returns to it.
  const hideAvatar = (kind: AvatarKind, path: string) => {
    setHidden((list) => [...list, path]);
    if (kind === 'vrm' && activeVrmPath === path) setActiveVrmPath(vrms.find((v) => v.path !== path)?.path ?? null);
    if (kind === 'live2d' && activeLive2dPath === path) {
      setActiveLive2dPath(live2ds.find((l) => l.model_path !== path)?.model_path ?? null);
    }
    if (kind === 'inochi2d' && activeInochi2dPath === path) {
      setActiveInochi2dPath(inochi2ds.find((m) => m.model_path !== path)?.model_path ?? null);
    }
  };
  const unhideAvatar = (kind: AvatarKind, path: string) => {
    setHidden((list) => list.filter((p) => p !== path));
    if (kind === 'vrm') setActiveVrmPath(path);
    else if (kind === 'live2d') setActiveLive2dPath(path);
    else setActiveInochi2dPath(path);
  };

  const handleBrowseInochi2d = async () => {
    const path = await importInochi2dFromDialog();
    if (!path) return;
    setActiveInochi2dPath(path);
    setJustImported(path);
  };

  const handleBrowseVrm = async () => {
    const path = await importVrmFromDialog();
    if (!path) return;
    setActiveVrmPath(path);
    setJustImported(path);
  };

  const handleBrowseLive2d = async () => {
    const path = await importLive2dFromDialog();
    if (!path) return;
    setActiveLive2dPath(path);
    setJustImported(path);
  };

  return (
    <section className="shrink-0 space-y-4 border-t border-slate-800 pt-4" aria-labelledby="setting-avatars">
      <h2 id="setting-avatars" className="text-sm font-semibold text-slate-200">{t('settings.avatarDefaults')}</h2>
      {/* 3D Avatar (VRM) Standard-Auswahl */}
      <div className="rounded-card ui-card p-4 space-y-3">
        <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
          <Box className="w-3.5 h-3.5 text-accent2-400" />
          <span>{t('settings.vrmDefault')}</span>
        </h3>
        <div className="flex gap-2 text-xs">
          <select
            aria-label={t('settings.vrmDefault')}
            value={activeVrmPath || ''}
            onChange={(e) => setActiveVrmPath(e.target.value || null)}
            className="flex-1 bg-app border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-hidden focus:border-accent-500"
          >
            {vrms.map((vrm, idx) => (
              <option key={idx} value={vrm.path}>
                {vrm.name} ({vrm.format === 'mmd' ? 'MMD, ' : vrm.format === 'gltf' ? 'glTF, ' : ''}{vrm.size_mb.toFixed(0)} MB)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleBrowseVrm}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center gap-1.5 transition-colors border border-slate-700"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">{t('settings.importVrm')}</span>
          </button>
        </div>
        <AvatarActions
          key={`vrm:${selectedVrm?.path}:${justImported === selectedVrm?.path}`}
          startEditing={!!selectedVrm && justImported === selectedVrm.path}
          kind="vrm"
          entry={selectedVrm}
          refresh={refreshVrmModels}
          hide={(path) => hideAvatar('vrm', path)}
          unhide={(path) => unhideAvatar('vrm', path)}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <p className="max-w-xl">{t('settings.avatarPackHint')}</p>
          <button
            type="button"
            onClick={() => void api.openAvatarFolder().catch((e) => toast.error(errorMessage(e)))}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800/60 hover:bg-slate-800 text-slate-200 flex items-center gap-1.5 transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">{t('settings.openAvatarFolder')}</span>
          </button>
        </div>
      </div>

      <AvatarMotionsSettings />
      <ModelFaceSettings />

      {/* 2D Live2D Standard-Auswahl & Import */}
      <div className="rounded-card ui-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <Smile className="w-3.5 h-3.5 text-accent-400" />
            <span>{t('settings.live2dDefault')}</span>
          </h3>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <select
            aria-label={t('settings.live2dDefault')}
            value={activeLive2dPath || ''}
            onChange={(e) => setActiveLive2dPath(e.target.value || null)}
            className="flex-1 min-w-[200px] bg-app border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-hidden focus:border-accent-500"
          >
            {live2ds.map((l2d, idx) => (
              <option key={idx} value={l2d.model_path}>
                {l2d.name} ({l2d.id})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleBrowseLive2d}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center gap-1.5 transition-colors border border-slate-700"
            title={t('settings.importLive2dHint')}
          >
            <FolderOpen className="w-3.5 h-3.5 text-accent-400" />
            <span className="whitespace-nowrap">{t('settings.importLive2d')}</span>
          </button>
        </div>
        <AvatarActions
          key={`live2d:${selectedLive2d?.model_path}:${justImported === selectedLive2d?.model_path}`}
          startEditing={!!selectedLive2d && justImported === selectedLive2d.model_path}
          kind="live2d"
          entry={selectedLive2d && { name: selectedLive2d.name, path: selectedLive2d.model_path, removable: selectedLive2d.removable }}
          refresh={refreshLive2dModels}
          hide={(path) => hideAvatar('live2d', path)}
          unhide={(path) => unhideAvatar('live2d', path)}
        />
      </div>

      {/* Inochi2D: freie 2D-Puppen (.inp/.inx) */}
      <div className="rounded-card ui-card p-4 space-y-3" id="setting-inochi2d">
        <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
          <Feather className="w-3.5 h-3.5 text-accent-400" />
          <span>{t('settings.inochi2dDefault')}</span>
        </h3>
        <div className="flex flex-wrap gap-2 text-xs">
          <select
            aria-label={t('settings.inochi2dDefault')}
            value={activeInochi2dPath || ''}
            onChange={(e) => setActiveInochi2dPath(e.target.value || null)}
            className="flex-1 min-w-[200px] bg-app border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-hidden focus:border-accent-500"
          >
            {inochi2ds.length === 0 && <option value="">{t('settings.inochi2dNone')}</option>}
            {inochi2ds.map((m) => (
              <option key={m.model_path} value={m.model_path}>
                {m.name} ({m.id})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleBrowseInochi2d}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center gap-1.5 transition-colors border border-slate-700"
            title={t('settings.importInochi2dHint')}
          >
            <FolderOpen className="w-3.5 h-3.5 text-accent-400" />
            <span className="whitespace-nowrap">{t('settings.importInochi2d')}</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-500">{t('settings.inochi2dHint')}</p>
        <AvatarActions
          key={`inochi2d:${selectedInochi2d?.model_path}:${justImported === selectedInochi2d?.model_path}`}
          startEditing={!!selectedInochi2d && justImported === selectedInochi2d.model_path}
          kind="inochi2d"
          entry={selectedInochi2d && { name: selectedInochi2d.name, path: selectedInochi2d.model_path, removable: selectedInochi2d.removable }}
          refresh={refreshInochi2dModels}
          hide={(path) => hideAvatar('inochi2d', path)}
          unhide={(path) => unhideAvatar('inochi2d', path)}
        />
      </div>
    </section>
  );
};
