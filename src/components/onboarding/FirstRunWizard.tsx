import React, { useEffect, useRef, useState } from 'react';
import { radioGroupKeyDown, radioTabIndex } from '../../utils/radioGroup';
import { useShallow } from 'zustand/react/shallow';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
  Compass,
  Cpu,
  Dice5,
  Download,
  ExternalLink,
  Import,
  MessageSquare,
  Image,
  Languages,
  Mic,
  Palette,
  Sparkles,
  TriangleAlert,
  UserRound,
  Wand2,
} from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation, type TranslationKey } from '../../i18n';
import { ModalOverlay } from '../ui/ModalOverlay';
import { APP_THEMES } from '../settings/themes';
import type { LlmProviderType } from '../../types';
import { CloudConnectionTest, FirstReply, LocalModelSetup, ModelFit, prettyModelName } from './OnboardingParts';
import { OpenRouterLoginButton } from '../settings/OpenRouterLoginButton';
import { CharacterVoiceModal } from '../voice/CharacterVoiceModal';
import { ImageSettings } from '../settings/sections/ImageSettings';
import { SetupBundle } from './SetupBundle';
import { applyPendingVoice, useSetupBundle } from './setupBundleStore';
import { UiStylePicker } from '../settings/UiStylePicker';
import { LevelStep } from './LevelStep';
import { BeginnerModelStep } from './BeginnerModelStep';
import { ProCloudFields, ProTools } from './ProExtras';
import { illustration } from './illustrations';
import type { ExperienceLevel } from '../../utils/experienceLevel';

type Step = 'welcome' | 'level' | 'model' | 'character' | 'media' | 'done';

/** Beginners skip voice and images, pros set up the connection only (characters come after). */
const STEPS_BY_LEVEL: Record<ExperienceLevel, readonly Step[]> = {
  beginner: ['welcome', 'level', 'model', 'character', 'done'],
  normal: ['welcome', 'level', 'model', 'character', 'media', 'done'],
  pro: ['welcome', 'level', 'model', 'done'],
};

/** The wizard offers the two new styles; each brings its own colour mode. */
const WIZARD_STYLES = ['glow', 'pop'] as const;

const STEP_LABEL_KEYS = {
  welcome: 'onboarding.stepWelcome',
  level: 'onboarding.stepLevel',
  model: 'onboarding.stepModel',
  character: 'onboarding.stepCharacter',
  media: 'onboarding.stepMedia',
  done: 'onboarding.stepDone',
} as const;

/** Cloud providers with a short note and where to get a key (`keyUrl`). */
const CLOUD_PROVIDERS: { id: LlmProviderType; labelKey: TranslationKey; keyUrl?: string }[] = [
  { id: 'open_router', labelKey: 'settings.providerOpenRouter', keyUrl: 'https://openrouter.ai/keys' },
  { id: 'anthropic', labelKey: 'settings.providerAnthropic', keyUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'open_ai', labelKey: 'settings.providerOpenAi', keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'deep_seek', labelKey: 'settings.providerDeepSeek', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'gemini', labelKey: 'settings.providerGemini', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'mistral', labelKey: 'settings.providerMistral', keyUrl: 'https://console.mistral.ai/api-keys' },
  { id: 'custom', labelKey: 'settings.providerCustom' },
];
const PROVIDER_IDS = CLOUD_PROVIDERS.map((p) => p.id);
/** Graphics memory from which the local way is recommended (smaller cards: cloud). */
const LOCAL_RECOMMENDED_VRAM_MB = 6 * 1024;

const CHOICE_CARD =
  'flex gap-3 rounded-xl border text-left transition-all outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400';
const choiceState = (selected: boolean) =>
  selected
    ? 'border-accent-500/80 bg-accent-500/10 text-slate-100'
    : 'border-slate-800 bg-app/60 text-slate-300 hover:border-slate-700 hover:bg-slate-900/60';
const INPUT =
  'w-full bg-app border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-hidden focus:border-accent-500';
const PRIMARY_BUTTON =
  'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent-600 hover:bg-accent-500 text-white text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed outline-hidden focus-visible:ring-2 focus-visible:ring-accent-300';
const SECONDARY_BUTTON =
  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800/60 hover:bg-slate-800 text-slate-200 text-sm transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400';

/** Shown once on a fresh install: language → model source → first character. */
export const FirstRunWizard: React.FC = () => {
  const { t } = useTranslation();
  const store = useAppStore(
    useShallow((s) => ({
      appLanguage: s.appLanguage,
      setAppLanguage: s.setAppLanguage,
      availableLanguages: s.availableLanguages,
      theme: s.theme,
      setTheme: s.setTheme,
      uiStyle: s.uiStyle,
      setColorMode: s.setColorMode,
      experienceLevel: s.experienceLevel,
      setExperienceLevel: s.setExperienceLevel,
      scannedModels: s.scannedModels,
      serverConfig: s.serverConfig,
      selectLocalModel: s.selectLocalModel,
      selectedBackend: s.selectedBackend,
      setSelectedBackend: s.setSelectedBackend,
      cloudProvider: s.cloudProvider,
      setCloudProvider: s.setCloudProvider,
      cloudApiKey: s.cloudApiKey,
      setCloudApiKey: s.setCloudApiKey,
      cloudModel: s.cloudModel,
      setCloudModel: s.setCloudModel,
      cloudEndpoint: s.cloudEndpoint,
      availableCharacters: s.availableCharacters,
      activeCharacter: s.activeCharacter,
      selectCharacter: s.selectCharacter,
      setCharacterWizardOpen: s.setCharacterWizardOpen,
      setActiveTab: s.setActiveTab,
      openSettingsSection: s.openSettingsSection,
      startServer: s.startServer,
      completeOnboarding: s.completeOnboarding,
      hardware: s.hardware,
      activeDownloads: s.activeDownloads,
    }))
  );

  const [step, setStep] = useState<Step>('welcome');
  const [apiKeyDraft, setApiKeyDraft] = useState(store.cloudApiKey);
  const [modelDraft, setModelDraft] = useState(store.cloudModel);
  const [startServerNow, setStartServerNow] = useState(true);
  const [modelSelectionPending, setModelSelectionPending] = useState(false);
  const [mediaTab, setMediaTab] = useState<'voice' | 'images'>('voice');
  const headingRef = useRef<HTMLHeadingElement>(null);

  const steps = STEPS_BY_LEVEL[store.experienceLevel];
  const stepIndex = steps.indexOf(step);
  const isBeginner = store.experienceLevel === 'beginner';
  const isPro = store.experienceLevel === 'pro';
  const isCloud = store.selectedBackend === 'cloud';
  const hasLocalModel = store.scannedModels.length > 0;
  const localModel = store.scannedModels.find((m) => m.path === store.serverConfig.model_path);
  const gpu = store.hardware?.gpus.find((g) => g.total_vram_mb > 0);
  const hardwareKnown = !!store.hardware;
  const recommendLocal = (gpu?.total_vram_mb ?? 0) >= LOCAL_RECOMMENDED_VRAM_MB;
  // Beginners get one way only; while the hardware is unknown the local one.
  const beginnerLocal = !hardwareKnown || recommendLocal;
  const providerInfo = CLOUD_PROVIDERS.find((p) => p.id === store.cloudProvider);
  const cloudProviderLabel = t(CLOUD_PROVIDERS.find((p) => p.id === store.cloudProvider)?.labelKey ?? 'settings.providerCustom');

  // Move focus to the new step's heading so screen readers announce it.
  useEffect(() => {
    if (step !== 'welcome') headingRef.current?.focus();
  }, [step]);

  const commitCloudDrafts = () => {
    if (!isCloud) return;
    if (apiKeyDraft !== store.cloudApiKey) store.setCloudApiKey(apiKeyDraft.trim());
    if (modelDraft !== store.cloudModel) store.setCloudModel(modelDraft.trim());
  };

  const goTo = (target: Step) => {
    if (step === 'model') commitCloudDrafts();
    // The character is chosen: it gets the downloaded speech model (shown in the voice step).
    if (step === 'character') void applyPendingVoice().catch((e) => console.error('Failed to apply the voice:', e));
    // A beginner's model step offers one way; the backend follows it.
    if (target === 'model' && step === 'level' && isBeginner) {
      const backend = beginnerLocal ? 'local' : 'cloud';
      if (store.selectedBackend !== backend) store.setSelectedBackend(backend);
    }
    setStep(target);
  };

  const finish = (after?: () => void) => {
    commitCloudDrafts();
    void applyPendingVoice().catch((e) => console.error('Failed to apply the voice:', e));
    store.completeOnboarding();
    after?.();
  };
  const bundleRunning = useSetupBundle((s) => s.running);
  const bundleChatPhase = useSetupBundle((s) => s.status.chat.phase);
  // A chat model still on its way: it is selected once the download finished.
  const chatModelDownloading =
    !isCloud &&
    !localModel &&
    (Object.keys(store.activeDownloads).length > 0 || bundleChatPhase === 'runtime' || bundleChatPhase === 'download');
  const localModelMissing = !isCloud && !localModel && !chatModelDownloading;

  /** Closes the wizard on a tab and starts the local server if wished. */
  const finishTo = (tab: 'chat' | 'stage' | 'hub') =>
    finish(() => {
      store.setActiveTab(tab);
      if (!isCloud && localModel && startServerNow) void store.startServer().catch(() => {});
    });

  const handleProviderChange = (provider: LlmProviderType) => {
    store.setCloudProvider(provider);
    // The store fills in the provider's default endpoint and model.
    setModelDraft(useAppStore.getState().cloudModel);
  };

  const canContinue = !modelSelectionPending && (step !== 'model' || !isCloud || apiKeyDraft.trim().length > 0);

  const heading = (key: TranslationKey) => (
    <h2 ref={headingRef} tabIndex={-1} id="onboarding-title" className="text-lg font-semibold text-slate-100 outline-hidden">
      {t(key)}
    </h2>
  );

  return (
    <ModalOverlay
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      {/* No backdrop filter of its own: the overlay blurs already, and a filter would make the panel the
          containing block of the fixed menus inside (voice and image settings). */}
      <div
        className={`ui-surface-strong rounded-panel w-full ${step === 'welcome' || step === 'level' ? 'max-w-4xl' : 'max-w-2xl'} max-h-full shadow-2xl flex flex-col overflow-hidden`}
        style={{ backdropFilter: 'none' }}
        data-onboarding-level={store.experienceLevel}
      >
        {/* Progress */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <ol className="flex min-w-0 items-center gap-2 text-xs" aria-label={t('onboarding.stepProgress', { current: stepIndex + 1, total: steps.length })}>
            {steps.map((s, index) => {
              const done = index < stepIndex;
              const active = index === stepIndex;
              return (
                <li key={s} className="flex items-center gap-2" aria-current={active ? 'step' : undefined} title={t(STEP_LABEL_KEYS[s])}>
                  {index > 0 && <span aria-hidden className={`h-px w-5 ${done || active ? 'bg-accent-500/60' : 'bg-slate-700'}`} />}
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-full border text-xs ${
                      active
                        ? 'border-accent-400 bg-accent-600 text-white'
                        : done
                          ? 'border-accent-500/40 bg-accent-500/15 text-accent-300'
                          : 'border-slate-700 bg-slate-800 text-slate-400'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : index + 1}
                  </span>
                  {/* Only the current step is named: five labels and "skip" do not fit the dialog's width. */}
                  <span className={active ? 'hidden sm:inline whitespace-nowrap text-slate-100 font-medium' : 'sr-only'}>
                    {t(STEP_LABEL_KEYS[s])}
                  </span>
                </li>
              );
            })}
          </ol>
          {step !== 'done' && (
            <button
              type="button"
              onClick={() => finish()}
              className="shrink-0 whitespace-nowrap text-xs text-slate-400 hover:text-slate-200 rounded px-1.5 py-1 outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400"
            >
              {t('onboarding.skip')}
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {step === 'welcome' && (
            <>
              <div className="flex items-center gap-4">
                <img src={illustration('mascot-hello', store.uiStyle)} alt="" className="h-24 w-24 shrink-0 object-contain" draggable={false} />
                <div className="space-y-1.5">
                  {heading('onboarding.welcomeTitle')}
                  <p className="text-sm text-slate-400">{t('onboarding.welcomeText')}</p>
                </div>
              </div>

              <fieldset className="space-y-2">
                <legend className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Languages className="h-3.5 w-3.5" />
                  {t('onboarding.languageLabel')}
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {store.availableLanguages.map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      lang={lang.id}
                      aria-pressed={store.appLanguage === lang.id}
                      onClick={() => store.setAppLanguage(lang.id)}
                      className={`${CHOICE_CARD} ${choiceState(store.appLanguage === lang.id)} justify-center p-3.5 text-sm font-medium`}
                    >
                      {lang.name}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t('onboarding.styleLabel')}
                </legend>
                <UiStylePicker
                  options={WIZARD_STYLES}
                  onPick={(style) => store.setColorMode(style === 'pop' ? 'light' : 'dark')}
                />
              </fieldset>

              <fieldset>
                <legend className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Palette className="h-3.5 w-3.5" />
                  {t('onboarding.themeLabel')}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {APP_THEMES.map((theme) => {
                    const selected = store.theme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        aria-pressed={selected}
                        title={t(`settings.theme.${theme.id}`)}
                        onClick={() => store.setTheme(theme.id)}
                        className={`${CHOICE_CARD} ${choiceState(selected)} items-center px-3 py-2 text-xs`}
                      >
                        <span className="flex -space-x-1" aria-hidden>
                          <span className="h-4 w-4 rounded-full border border-white/10" style={{ backgroundColor: theme.bg }} />
                          <span className="h-4 w-4 rounded-full border border-white/10" style={{ backgroundColor: theme.primary }} />
                          <span className="h-4 w-4 rounded-full border border-white/10" style={{ backgroundColor: theme.accent }} />
                        </span>
                        {theme.name}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </>
          )}

          {step === 'level' && <LevelStep heading={heading('onboarding.levelTitle')} />}

          {step === 'model' && isBeginner && (
            <BeginnerModelStep
              heading={heading('onboarding.beginnerModelTitle')}
              local={beginnerLocal}
              connected={isCloud && apiKeyDraft.trim().length > 0}
              onLogin={(login) => {
                setApiKeyDraft(login.key);
                if (login.model) setModelDraft(login.model);
              }}
              onChooseMyself={() => store.setExperienceLevel('normal')}
            />
          )}

          {step === 'model' && !isBeginner && (
            <>
              <div className="space-y-1.5">
                {heading('onboarding.modelTitle')}
                <p className="text-sm text-slate-400">{t('onboarding.modelText')}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  aria-pressed={!isCloud}
                  onClick={() => store.setSelectedBackend('local')}
                  className={`${CHOICE_CARD} ${choiceState(!isCloud)} items-start p-3.5`}
                >
                  <Cpu className="mt-0.5 h-5 w-5 shrink-0 text-accent-300" />
                  <span>
                    <span className="block text-sm font-semibold">
                      {t('onboarding.localTitle')}
                      {recommendLocal && <span className="ml-2 rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-normal text-emerald-300">{t('onboarding.recommendedForYou')}</span>}
                    </span>
                    <span className="block text-xs text-slate-400">{t('onboarding.localHint')}</span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={isCloud}
                  onClick={() => store.setSelectedBackend('cloud')}
                  className={`${CHOICE_CARD} ${choiceState(isCloud)} items-start p-3.5`}
                >
                  <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
                  <span>
                    <span className="block text-sm font-semibold">
                      {t('onboarding.cloudTitle')}
                      {hardwareKnown && !recommendLocal && <span className="ml-2 rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-normal text-emerald-300">{t('onboarding.recommendedForYou')}</span>}
                    </span>
                    <span className="block text-xs text-slate-400">{t('onboarding.cloudHint')}</span>
                  </span>
                </button>
              </div>

              {!isCloud && (
                <>
                  {hasLocalModel && (
                    <fieldset className="space-y-2">
                    <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      {t('onboarding.installedModels')}
                    </legend>
                    {store.scannedModels.map((model) => (
                      <label
                        key={model.path}
                        className={`${CHOICE_CARD} ${choiceState(store.serverConfig.model_path === model.path)} items-center p-3.5 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-400`}
                      >
                        <input
                          type="radio"
                          name="onboarding-model"
                          checked={store.serverConfig.model_path === model.path}
                          onChange={() => {
                            setModelSelectionPending(true);
                            void store.selectLocalModel(model.path).finally(() => setModelSelectionPending(false));
                          }}
                          className="accent-accent-500"
                        />
                        <span className="min-w-0 flex-1 truncate text-sm" title={model.name}>{prettyModelName(model.name)}</span>
                        <ModelFit sizeMb={model.size_mb} />
                        <span className="shrink-0 text-xs text-slate-400">{(model.size_mb / 1024).toFixed(1)} GB</span>
                      </label>
                    ))}
                  </fieldset>
                  )}
                  <SetupBundle />
                  <LocalModelSetup express={false} />
                  <div className="space-y-1">
                    <button type="button" onClick={() => finish(() => store.openSettingsSection('hub'))} className={SECONDARY_BUTTON}>
                      <Download className="h-4 w-4" />
                      {t('onboarding.openModelHub')}
                    </button>
                    <p className="text-xs text-slate-400">{t('onboarding.openModelHubHint')}</p>
                  </div>
                </>
              )}

              {isCloud && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <fieldset className="space-y-2 sm:col-span-2">
                    <legend className="mb-1 text-xs font-medium text-slate-300">{t('onboarding.providerLabel')}</legend>
                    <div
                      role="radiogroup"
                      aria-label={t('onboarding.providerLabel')}
                      tabIndex={-1}
                      className="grid grid-cols-2 sm:grid-cols-3 gap-2"
                      onKeyDown={(event) => radioGroupKeyDown(event, PROVIDER_IDS, store.cloudProvider, handleProviderChange)}
                    >
                      {CLOUD_PROVIDERS.map((provider) => (
                        <button
                          key={provider.id}
                          type="button"
                          role="radio"
                          aria-checked={store.cloudProvider === provider.id}
                          tabIndex={radioTabIndex(provider.id, PROVIDER_IDS, store.cloudProvider)}
                          data-radio-value={provider.id}
                          onClick={() => handleProviderChange(provider.id)}
                          className={`${CHOICE_CARD} ${choiceState(store.cloudProvider === provider.id)} flex-col gap-0.5 p-2.5`}
                        >
                          <span className="text-sm font-semibold">{t(provider.labelKey)}</span>
                          <span className="text-[11px] text-slate-400">{t(`onboarding.providerNote.${provider.id}` as TranslationKey)}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <div className="space-y-1.5">
                    <label htmlFor="onboarding-model-id" className="text-xs font-medium text-slate-300">
                      {t('onboarding.modelIdLabel')}
                    </label>
                    <input
                      id="onboarding-model-id"
                      type="text"
                      value={modelDraft}
                      onChange={(e) => setModelDraft(e.target.value)}
                      className={`${INPUT} font-mono`}
                    />
                  </div>
                  {store.cloudProvider === 'open_router' && (
                    <div className="space-y-1.5 sm:col-span-2 rounded-lg border border-accent-500/30 bg-accent-500/5 p-3">
                      <OpenRouterLoginButton
                        onDone={(login) => {
                          setApiKeyDraft(login.key);
                          if (login.model) setModelDraft(login.model);
                        }}
                      />
                      <p className="text-xs text-slate-400">{t('openrouter.hint')}</p>
                    </div>
                  )}
                  <div className="space-y-1.5 sm:col-span-2">
                    <label htmlFor="onboarding-api-key" className="text-xs font-medium text-slate-300">
                      {t('onboarding.apiKeyLabel')}
                    </label>
                    <input
                      id="onboarding-api-key"
                      type="password"
                      autoComplete="off"
                      value={apiKeyDraft}
                      onChange={(e) => setApiKeyDraft(e.target.value)}
                      aria-describedby="onboarding-api-key-hint"
                      className={`${INPUT} font-mono`}
                    />
                    <p id="onboarding-api-key-hint" className="text-xs text-slate-400">
                      {apiKeyDraft.trim() ? t('onboarding.apiKeyHint') : t('onboarding.apiKeyMissing')}
                    </p>
                    {providerInfo?.keyUrl && (
                      <button
                        type="button"
                        onClick={() => void openUrl(providerInfo.keyUrl!)}
                        className="inline-flex items-center gap-1 text-xs text-accent-300 hover:text-accent-200"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {t('onboarding.whereKey', { provider: cloudProviderLabel })}
                      </button>
                    )}
                  </div>
                  {/* Remounted when the inputs change, so an old result doesn't stick to new values. */}
                  <CloudConnectionTest
                    key={`${store.cloudProvider}|${store.cloudEndpoint}|${apiKeyDraft}|${modelDraft}`}
                    provider={store.cloudProvider}
                    endpoint={store.cloudEndpoint}
                    apiKey={apiKeyDraft}
                    model={modelDraft}
                  />
                  {isPro && (
                    <div className="sm:col-span-2">
                      <ProCloudFields />
                    </div>
                  )}
                </div>
              )}

              {isPro && (
                <ProTools
                  onImportCards={() => finish(() => store.setActiveTab('characters'))}
                  onServer={() => finish(() => store.openSettingsSection('server'))}
                  onPresets={() => finish(() => store.openSettingsSection('prompt'))}
                />
              )}
            </>
          )}

          {step === 'character' && (
            <>
              <div className="space-y-1.5">
                {heading('onboarding.characterTitle')}
                <p className="text-sm text-slate-400">{t('onboarding.characterText')}</p>
              </div>

              {store.availableCharacters.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {store.availableCharacters.map((character) => {
                    const selected = store.activeCharacter?.id === character.id;
                    return (
                      <button
                        key={character.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => void store.selectCharacter(character)}
                        className={`${CHOICE_CARD} ${choiceState(selected)} items-center p-2.5`}
                      >
                        {character.avatar_data_url ? (
                          <img src={character.avatar_data_url} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                        ) : (
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-800 text-slate-400">
                            <UserRound className="h-5 w-5" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{character.card.data.name}</span>
                        {selected && <Check className="h-4 w-4 shrink-0 text-accent-300" />}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-xl border border-slate-800 bg-app/60 p-4 text-sm text-slate-400">{t('onboarding.noCharacters')}</p>
              )}

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => finish(() => store.setCharacterWizardOpen(true))} className={SECONDARY_BUTTON}>
                  <Wand2 className="h-4 w-4" />
                  {t('onboarding.createWithAi')}
                </button>
                <button type="button" onClick={() => finish(() => store.setActiveTab('characters'))} className={SECONDARY_BUTTON}>
                  <Import className="h-4 w-4" />
                  {t('onboarding.importCharacter')}
                </button>
              </div>
              <p className="text-xs text-slate-400">{t('onboarding.hubHint')}</p>
            </>
          )}

          {step === 'media' && (
            <>
              <div className="space-y-1.5">
                {heading('onboarding.mediaTitle')}
                <p className="text-sm text-slate-400">{t('onboarding.mediaText')}</p>
              </div>
              <div role="tablist" aria-label={t('onboarding.stepMedia')} className="flex gap-2">
                {([['voice', Mic, 'onboarding.mediaVoice'], ['images', Image, 'onboarding.mediaImages']] as const).map(([id, Icon, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    data-media-tab={id}
                    aria-selected={mediaTab === id}
                    onClick={() => setMediaTab(id)}
                    className={`${CHOICE_CARD} ${choiceState(mediaTab === id)} items-center px-3.5 py-2 text-sm font-medium`}
                  >
                    <Icon className="h-4 w-4" />
                    {t(label)}
                  </button>
                ))}
              </div>
              {mediaTab === 'voice' ? (
                store.activeCharacter ? (
                  <div data-testid="onboarding-voice" className="space-y-2">
                    <p className="text-xs text-slate-400">{t('onboarding.mediaVoiceFor', { name: store.activeCharacter.card.data.name })}</p>
                    <CharacterVoiceModal
                      key={store.activeCharacter.id}
                      target={{ id: store.activeCharacter.id, name: store.activeCharacter.card.data.name }}
                      embedded
                      autoSave
                    />
                  </div>
                ) : (
                  <p className="rounded-xl border border-slate-800 bg-app/60 p-4 text-sm text-slate-400">{t('onboarding.mediaNoCharacter')}</p>
                )
              ) : (
                <div data-testid="onboarding-images">
                  <ImageSettings autoSave />
                </div>
              )}
              <p className="text-xs text-slate-500">{t('onboarding.mediaLater')}</p>
            </>
          )}

          {step === 'done' && (
            <>
              <div className="flex items-center gap-4">
                <img src={illustration('mascot-cheer', store.uiStyle)} alt="" className="h-24 w-24 shrink-0 object-contain" draggable={false} />
                <div className="space-y-1.5">
                  {heading('onboarding.doneTitle')}
                  <p className="text-sm text-slate-400">{t('onboarding.doneText')}</p>
                </div>
              </div>

              <dl className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-app/60 text-sm">
                {[
                  { label: t('onboarding.summaryLanguage'), value: store.availableLanguages.find((l) => l.id === store.appLanguage)?.name },
                  {
                    label: t('onboarding.summaryModel'),
                    value: isCloud ? `${cloudProviderLabel} · ${store.cloudModel}` : localModel && prettyModelName(localModel.name),
                  },
                  { label: t('onboarding.summaryCharacter'), value: store.activeCharacter?.card.data.name },
                  { label: t('onboarding.summaryLevel'), value: t(`onboarding.level.${store.experienceLevel}`) },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-4 px-4 py-2.5">
                    <dt className="text-slate-400">{row.label}</dt>
                    <dd className={`truncate ${row.value ? 'text-slate-100' : 'text-slate-400 italic'}`}>
                      {row.value || t('onboarding.summaryNone')}
                    </dd>
                  </div>
                ))}
              </dl>

              {chatModelDownloading && (
                <p role="status" className="rounded-xl border border-accent-500/30 bg-accent-500/10 p-3 text-xs text-accent-100" data-chat-model-pending>
                  {t('onboarding.chatModelPending')}
                </p>
              )}

              {localModelMissing && (
                <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3" data-local-model-missing>
                  <TriangleAlert className="h-4 w-4 shrink-0 text-amber-300" />
                  <p className="min-w-48 flex-1 text-xs text-amber-100">{t('onboarding.noModelWarning')}</p>
                  <button type="button" onClick={() => goTo('model')} className={SECONDARY_BUTTON}>
                    <ArrowLeft className="h-4 w-4" />
                    {t('onboarding.backToModel')}
                  </button>
                </div>
              )}

              {bundleRunning && !chatModelDownloading && (
                <p role="status" className="rounded-xl border border-accent-500/30 bg-accent-500/10 p-3 text-xs text-accent-100" data-setup-background>
                  {t('setup.background')}
                </p>
              )}

              {store.activeCharacter && (isCloud ? store.cloudApiKey.trim() : localModel) && (
                <FirstReply key={store.activeCharacter.id} character={store.activeCharacter} />
              )}

              {!isCloud && localModel && (
                <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={startServerNow}
                    onChange={(e) => setStartServerNow(e.target.checked)}
                    className="accent-accent-500"
                  />
                  {t('onboarding.startServer')}
                </label>
              )}

              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-app/60 p-3" data-onboarding-hub>
                <Compass className="h-4 w-4 shrink-0 text-accent-300" />
                <p className="min-w-48 flex-1 text-xs text-slate-300">{t('home.discoverHint')}</p>
                <button type="button" onClick={() => finishTo('hub')} className={SECONDARY_BUTTON}>
                  {t('home.discover')}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-800 bg-app/70 flex items-center justify-between gap-3">
          {stepIndex > 0 ? (
            <button type="button" onClick={() => goTo(steps[stepIndex - 1]!)} className={SECONDARY_BUTTON}>
              <ArrowLeft className="h-4 w-4" />
              {t('onboarding.back')}
            </button>
          ) : (
            <span />
          )}
          {step === 'done' ? (
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => finishTo('stage')}
                className={SECONDARY_BUTTON}
              >
                <Dice5 className="h-4 w-4" />
                {t('onboarding.finishStory')}
              </button>
              <button
                type="button"
                onClick={() => finishTo('chat')}
                className={PRIMARY_BUTTON}
              >
                <MessageSquare className="h-4 w-4" />
                {t('onboarding.finish')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button type="button" disabled={!canContinue} onClick={() => goTo(steps[stepIndex + 1]!)} className={PRIMARY_BUTTON}>
              {t('onboarding.next')}
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </ModalOverlay>
  );
};
