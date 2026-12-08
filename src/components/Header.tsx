import { useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useTranslation } from '../i18n';
import popIconUrl from '../assets/illustrations/icon-pop.webp';
import { TopNav } from './nav/TopNav';
import type { UiStyle } from '../services/theme';
import { APP_NAME } from '../constants/branding';
import { AboutDialog } from './AboutDialog';
import { HelpDialog } from './HelpDialog';
import { FeedbackDialog } from './FeedbackDialog';
import { PersonaAvatar } from './characters/PersonaAvatar';
import { TaskCenter } from './TaskCenter';
import { Cpu, AlertCircle, Loader2, Info, Terminal, Sparkles, Command, CircleHelp } from 'lucide-react';

const FOCUS = 'outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-accent-400';

/** Look of the header's chips and buttons per interface style. */
const CHROME: Record<UiStyle, { header: string; chip: string; action: string; gap: string }> = {
  glow: {
    header: 'h-16 px-6',
    gap: 'gap-2.5',
    chip: 'rounded-full border border-white/10 bg-white/6 backdrop-blur-md',
    action: 'rounded-full border border-white/10 bg-white/6 p-2 backdrop-blur-md',
  },
  pop: {
    header: 'h-[4.5rem] px-5',
    gap: 'gap-1.5',
    chip: 'rounded-full ui-surface ui-press',
    action: 'rounded-control ui-surface ui-press p-2',
  },
};

interface HeaderProps {
  onOpenCommandPalette: () => void;
  /** Glow leaves the brand to the navigation rail; Pop carries the tab bar in the header. */
  variant?: UiStyle;
}

export const Header = ({ onOpenCommandPalette, variant = 'glow' }: HeaderProps) => {
  const chrome = CHROME[variant];
  // Pop shares the header with the tab bar, which needs the room: the chips keep only dot and
  // avatar, their text stays for screen readers and in the tooltip.
  const roomy = variant === 'pop' ? 'sr-only' : '';
  const ACTION_BUTTON_CLASS = `flex items-center gap-1.5 ${chrome.action} text-xs text-slate-400 hover:border-accent-500/40 hover:text-accent-200 ${FOCUS}`;
  const [showAbout, setShowAbout] = useState(false);
  const { t } = useTranslation();
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const hardware = useAppStore((s) => s.hardware);
  const serverStatus = useAppStore((s) => s.serverStatus);
  const setIsLogViewerOpen = useAppStore((s) => s.setIsLogViewerOpen);
  const setIsUpdaterOpen = useAppStore((s) => s.setIsUpdaterOpen);
  const activePersona = useAppStore((s) => s.activePersona);
  const setIsPersonaManagerOpen = useAppStore((s) => s.setIsPersonaManagerOpen);
  const openSettingsSection = useAppStore((s) => s.openSettingsSection);
  // The chat uses one backend; a stopped local server says nothing about a working cloud chat.
  const isCloud = useAppStore((s) => s.selectedBackend === 'cloud');
  const cloudModel = useAppStore((s) => s.cloudModel);
  const expertMode = useAppStore((s) => s.expertMode);
  const isHelpOpen = useAppStore((s) => s.isHelpOpen);
  const setIsHelpOpen = useAppStore((s) => s.setIsHelpOpen);
  const isFeedbackOpen = useAppStore((s) => s.isFeedbackOpen);
  const setIsFeedbackOpen = useAppStore((s) => s.setIsFeedbackOpen);
  // Until the settings are loaded the backend isn't known; showing "server stopped" would be wrong for cloud.
  const settingsLoaded = useAppStore((s) => s.settingsLoaded);

  const gpu = hardware?.gpus[0];
  const backendLabel = isCloud
    ? [t('header.cloud'), cloudModel].filter(Boolean).join(' · ')
    : serverStatus.state === 'running'
      ? `${t('header.serverRunning')} :${serverStatus.port}`
      : serverStatus.state === 'starting'
        ? t('header.serverStarting')
        : serverStatus.state === 'failed'
          ? t('header.serverFailed')
          : t('header.serverStopped');
  const backendTitle = `${backendLabel} – ${isCloud ? t('header.openCloudSettings') : t('header.openServerSettings')}`;

  return (
    <>
      <header className={`relative ${chrome.header} shrink-0 flex items-center justify-between gap-4 select-none z-50`}>
        {variant === 'glow' ? (
          <span aria-hidden />
        ) : (
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            aria-label={t('header.home')}
            className={`flex shrink-0 items-center gap-2.5 rounded-control ${FOCUS}`}
          >
            <img src={popIconUrl} alt="" className="h-10 w-10 -rotate-6 rounded-xl ui-press" />
            <span className="hidden min-[1800px]:inline font-display text-xl font-extrabold text-accent-300 whitespace-nowrap">{APP_NAME}</span>
          </button>
        )}

        {variant === 'pop' && (
          <div className="flex min-w-0 flex-1 justify-center">
            <TopNav />
          </div>
        )}

        <div className={`flex shrink-0 items-center ${chrome.gap} min-w-0`}>
          {expertMode && gpu && gpu.total_vram_mb > 0 && (
            <div
              title={t('header.gpuTooltip', {
                name: gpu.name,
                free: gpu.free_vram_mb.toLocaleString(),
                total: gpu.total_vram_mb.toLocaleString(),
              })}
              className={`hidden ${variant === 'pop' ? 'xl:flex' : 'md:flex'} items-center gap-2 px-2.5 py-1 ${chrome.chip} text-xs text-slate-300 whitespace-nowrap`}
            >
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              <span className="font-semibold text-slate-200 hidden lg:inline">
                {gpu.name.replace(/^NVIDIA\s+GeForce\s+/i, '').replace(/^NVIDIA\s+/i, '') || 'GPU'}
              </span>
              <span
                className={`font-medium ${
                  gpu.free_vram_mb / gpu.total_vram_mb < 0.15
                    ? 'text-rose-400'
                    : gpu.free_vram_mb / gpu.total_vram_mb < 0.35
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              >
                {(gpu.free_vram_mb / 1024).toFixed(1)}GB
              </span>
              <span className="text-slate-400">/</span>
              <span className="text-slate-400">{(gpu.total_vram_mb / 1024).toFixed(1)}GB</span>
            </div>
          )}

          {settingsLoaded && (
            <button
              type="button"
              onClick={() => openSettingsSection(isCloud ? 'providers' : 'server')}
              title={backendTitle}
              data-backend-status={isCloud ? 'cloud' : serverStatus.state}
              className={`flex items-center gap-2 ${variant === 'pop' ? 'p-3' : 'px-2.5 py-1'} ${chrome.chip} text-xs whitespace-nowrap hover:border-slate-600 ${FOCUS} min-w-0`}
            >
              {isCloud && (
                <>
                  <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                  <span className={`text-sky-300 font-medium ${roomy}`}>{t('header.cloud')}</span>
                  {cloudModel && <span className={`text-slate-400 truncate max-w-48 ${roomy}`}>{cloudModel}</span>}
                </>
              )}
              {!isCloud && serverStatus.state === 'running' && (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse motion-reduce:animate-none" />
                  <span className={`text-emerald-400 font-medium ${roomy}`}>{t('header.serverRunning')}</span>
                  <span className={`text-slate-400 ${roomy}`}>:{serverStatus.port}</span>
                </>
              )}
              {!isCloud && serverStatus.state === 'starting' && (
                <>
                  <Loader2 className="w-3 h-3 text-amber-400 animate-spin" />
                  <span className="text-amber-400 font-medium">{t('header.serverStarting')}</span>
                </>
              )}
              {!isCloud && serverStatus.state === 'stopped' && (
                <>
                  <span className="w-2 h-2 rounded-full bg-slate-500" />
                  <span className={`text-slate-400 ${roomy}`}>{t('header.serverStopped')}</span>
                </>
              )}
              {!isCloud && serverStatus.state === 'failed' && (
                <>
                  <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                  <span className="text-rose-400 font-medium">{t('header.serverFailed')}</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsPersonaManagerOpen(true)}
            title={t('header.persona', { name: activePersona.name })}
            aria-label={t('header.persona', { name: activePersona.name })}
            className={`flex items-center gap-2 ${chrome.chip} p-0.5 ${variant === 'pop' ? '' : 'pr-2.5'} text-xs text-slate-300 hover:border-accent-500/40 hover:text-accent-200 ${FOCUS} min-w-0`}
          >
            <PersonaAvatar persona={activePersona} className={variant === 'pop' ? 'w-8 h-8 text-xs' : 'w-6 h-6 text-[11px]'} />
            <span className={`${roomy || 'hidden sm:inline'} max-w-32 truncate font-medium`}>{activePersona.name}</span>
          </button>

          <TaskCenter />

          <button
            type="button"
            onClick={onOpenCommandPalette}
            className={ACTION_BUTTON_CLASS}
            title={t('palette.open')}
            aria-label={t('palette.open')}
          >
            <Command className="h-4 w-4" />
          </button>

          {expertMode && (
          <button
            type="button"
            onClick={() => setIsLogViewerOpen(true)}
            className={ACTION_BUTTON_CLASS}
            title={t('header.logs')}
            aria-label={t('header.logs')}
          >
            <Terminal className="h-4 w-4" />
          </button>
          )}

          <button
            type="button"
            onClick={() => setIsUpdaterOpen(true)}
            className={ACTION_BUTTON_CLASS}
            title={t('header.update')}
            aria-label={t('header.update')}
          >
            <Sparkles className="h-4 w-4 text-accent-400" />
          </button>

          <button
            type="button"
            onClick={() => setIsHelpOpen(true)}
            className={ACTION_BUTTON_CLASS}
            title={t('help.open')}
            aria-label={t('help.open')}
          >
            <CircleHelp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowAbout(true)}
            className={ACTION_BUTTON_CLASS}
            title={t('header.about')}
            aria-label={t('header.about')}
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </header>

      {showAbout && <AboutDialog onClose={() => setShowAbout(false)} />}
      {isHelpOpen && <HelpDialog onClose={() => setIsHelpOpen(false)} />}
      {isFeedbackOpen && <FeedbackDialog onClose={() => setIsFeedbackOpen(false)} />}
    </>
  );
};
