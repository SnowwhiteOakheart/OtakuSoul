import { useEffect, useState } from 'react';
import { useAppStore, type SettingsSection, useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { Cpu, RefreshCw, Palette, Key, Sliders, FileText, Image as ImageIcon, AudioLines, Database, Smartphone } from 'lucide-react';
import { GeneralSettings } from './sections/GeneralSettings';
import { ServerSettings } from './sections/ServerSettings';
import { ProviderSettings } from './sections/ProviderSettings';
import { SamplerSettings } from './sections/SamplerSettings';
import { PromptSettings } from './sections/PromptSettings';
import { ModelHubSettings } from './sections/ModelHubSettings';
import { ImageSettings } from './sections/ImageSettings';
import { VoiceSettings } from './sections/VoiceSettings';
import { BackupTab } from '../integrations/tabs/BackupTab';
import { WebClientTab } from '../integrations/tabs/WebClientTab';
import { Button, Tabs, type TabItem } from '../ui';

/** `hub` (model downloads) is shown inside the "Local chat AI" tab. */
const shownSection = (section: SettingsSection): SettingsSection => (section === 'hub' ? 'server' : section);

export const SettingsView = () => {
  const { t } = useTranslation();
  const { fetchHardware, initApp, expertMode, setExpertMode } = useStoreFields('fetchHardware', 'initApp', 'expertMode', 'setExpertMode');

  // The model downloads are part of "Local chat AI" (V4): a jump to `hub` opens that tab at the downloads.
  const [hubJump, setHubJump] = useState(() => (useAppStore.getState().pendingSettingsSection === 'hub' ? 1 : 0));
  const [activeTab, setActiveTabRaw] = useState<SettingsSection>(
    () => shownSection(useAppStore.getState().pendingSettingsSection ?? 'server')
  );
  const setActiveTab = (section: SettingsSection) => {
    setActiveTabRaw(shownSection(section));
    if (section === 'hub') setHubJump((jump) => jump + 1);
  };
  // From the downloads back to the model choice ("Installed" → pick a model): the top of the tab.
  const navigateWithin = (section: SettingsSection) => {
    setActiveTab(section);
    if (section === 'server') document.getElementById('settings-panel-server')?.scrollIntoView({ block: 'start' });
  };
  useEffect(() => {
    if (hubJump > 0) document.getElementById('settings-model-hub')?.scrollIntoView({ block: 'start' });
  }, [hubJump]);
  // Jumps while the view is already open (command palette, header status). The section asked
  // for at opening is already shown (state initializer): here it is only marked as done.
  useEffect(() => {
    useAppStore.getState().consumePendingSettingsSection();
    return useAppStore.subscribe((state, previous) => {
      if (!state.pendingSettingsSection || state.pendingSettingsSection === previous.pendingSettingsSection) return;
      const section = useAppStore.getState().consumePendingSettingsSection();
      if (section) setActiveTab(section);
    });
  }, []);
  // The prompt editor is for experts; a jump to it (palette) still shows it.
  const expertOnly: SettingsSection[] = ['prompt'];
  const allTabs: TabItem<SettingsSection>[] = [
    { value: 'server', label: t('settings.tabServer'), icon: Cpu, panelId: 'settings-panel-server' },
    { value: 'providers', label: t('settings.tabProviders'), icon: Key, panelId: 'settings-panel-providers' },
    { value: 'sampler', label: t('settings.tabSampler'), icon: Sliders, panelId: 'settings-panel-sampler' },
    { value: 'prompt', label: t('settings.tabPrompt'), icon: FileText, panelId: 'settings-panel-prompt' },
    { value: 'image', label: t('settings.tabImage'), icon: ImageIcon, panelId: 'settings-panel-image' },
    { value: 'voice', label: t('settings.tabVoice'), icon: AudioLines, panelId: 'settings-panel-voice' },
    { value: 'data', label: t('settings.tabData'), icon: Database, panelId: 'settings-panel-data' },
    { value: 'connections', label: t('settings.tabConnections'), icon: Smartphone, panelId: 'settings-panel-connections' },
    { value: 'general', label: t('settings.appearance'), icon: Palette, panelId: 'settings-panel-general' },
  ];
  const settingsTabs = allTabs.filter((tab) => expertMode || !expertOnly.includes(tab.value) || tab.value === activeTab);

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-app space-y-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2">
              <Cpu className="w-5 h-5 text-accent-400" />
              {t('settings.title')}
            </h1>
            <p className="text-xs text-slate-400 mt-1">{t('settings.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-300" title={t('settings.expertModeHint')}>
              <input
                type="checkbox"
                id="setting-expert-mode"
                checked={expertMode}
                onChange={(e) => setExpertMode(e.target.checked)}
                className="accent-accent-500"
              />
              {t('settings.expertMode')}
            </label>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                fetchHardware();
                initApp();
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t('settings.refresh')}</span>
            </Button>
          </div>
        </div>
        {!expertMode && <p className="-mt-3 text-xs text-slate-500">{t('settings.simpleModeHint')}</p>}

        <Tabs
          idPrefix="settings"
          ariaLabel={t('settings.tabs')}
          items={settingsTabs}
          value={activeTab}
          onValueChange={setActiveTab}
        />

        <div
          id={`settings-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`settings-tab-${activeTab}`}
        >
          {activeTab === 'general' && <GeneralSettings />}
          {activeTab === 'server' && (
            <div className="space-y-8">
              <ServerSettings onNavigate={navigateWithin} />
              <section id="settings-model-hub" aria-label={t('settings.tabHub')} className="border-t border-slate-800 pt-6 scroll-mt-4">
                <ModelHubSettings onNavigate={navigateWithin} />
              </section>
            </div>
          )}
          {activeTab === 'providers' && <ProviderSettings />}
          {activeTab === 'sampler' && <SamplerSettings />}
          {activeTab === 'prompt' && <PromptSettings />}
          {activeTab === 'image' && <ImageSettings />}
          {activeTab === 'voice' && <VoiceSettings />}
          {/* Backup and device sync: the user's data, formerly under "Integrations". */}
          {activeTab === 'data' && <div className="space-y-6 text-sm"><BackupTab /></div>}
          {activeTab === 'connections' && (
            <div className="space-y-6 text-sm">
              <WebClientTab />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
