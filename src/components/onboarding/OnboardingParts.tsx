import { openUrl } from '@tauri-apps/plugin-opener';
import { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Download, Eye, Loader2, MessageCircle, PlugZap, RefreshCw, Wand2, XCircle } from 'lucide-react';
import { api } from '../../services/api';
import { ensureRuntime } from '../../services/runtimeSetup';
import { useStoreFields, useAppStore } from '../../store/useAppStore';
import { llmTarget } from '../../store/helpers';
import { translate, useTranslation } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import { downloadKey } from '../../store/slices/llmSlice';
import { RuntimeCard } from '../settings/sections/RuntimeCard';
import type { CharacterProfile, LlmProviderType, StarterModel } from '../../types';

const SECONDARY_BUTTON =
  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800/60 hover:bg-slate-800 text-slate-200 text-sm transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400 disabled:opacity-40 disabled:cursor-not-allowed';

type Check = { phase: 'idle' | 'running' } | { phase: 'ok'; text: string } | { phase: 'failed'; error: string };

const CheckResult = ({ check, okLabel }: { check: Check; okLabel: string }) => {
  if (check.phase === 'ok')
    return (
      <p role="status" className="flex items-start gap-1.5 text-xs text-emerald-300">
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {okLabel}
      </p>
    );
  if (check.phase === 'failed')
    return (
      <p role="alert" className="flex items-start gap-1.5 text-xs text-rose-300">
        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {check.error}
      </p>
    );
  return null;
};

interface CloudConnectionTestProps {
  provider: LlmProviderType;
  endpoint: string;
  apiKey: string;
  model: string;
}

/**
 * Sends one tiny request with the entered key and model, so a wrong key or model name shows
 * up here and not as the first failed chat. Remount (key) when the inputs change.
 */
export const CloudConnectionTest = ({ provider, endpoint, apiKey, model }: CloudConnectionTestProps) => {
  const { t } = useTranslation();
  const [check, setCheck] = useState<Check>({ phase: 'idle' });

  const run = async () => {
    setCheck({ phase: 'running' });
    try {
      const text = await api.quickReply({
        endpoint_url: endpoint,
        api_key: apiKey.trim() || null,
        model: model.trim() || null,
        provider,
        system: 'This is a connection test. Reply with the single word OK.',
        user: 'OK?',
        max_tokens: 16,
      });
      setCheck({ phase: 'ok', text });
    } catch (e) {
      setCheck({ phase: 'failed', error: errorMessage(e) });
    }
  };

  return (
    <div className="space-y-2 sm:col-span-2">
      <button type="button" onClick={() => void run()} disabled={!apiKey.trim() || check.phase === 'running'} className={SECONDARY_BUTTON}>
        {check.phase === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlugZap className="h-4 w-4" />}
        {check.phase === 'running' ? t('onboarding.testing') : t('onboarding.testConnection')}
      </button>
      <CheckResult check={check} okLabel={t('onboarding.connectionOk')} />
    </div>
  );
};

/** Quantisation and file details at the end of a GGUF name (`Q4_K_M`, `PQ2_0`, `F16` …). */
const QUANT_SUFFIX = /[-_. ](?:I?Q\d[A-Z0-9_]*|PQ\d[A-Z0-9_]*|B?F(?:16|32)|GGUF)$/i;

/** A model file name as people read it: without extension, quantisation and dashes. */
export function prettyModelName(name: string): string {
  let plain = name.replace(/\.gguf$/i, '');
  while (QUANT_SUFFIX.test(plain)) plain = plain.replace(QUANT_SUFFIX, '');
  return plain.replace(/[-_]+/g, ' ').trim() || name;
}

/** `fits`, `tight` or `too_big` for the graphics card (model + room for the conversation). */
export function modelFit(sizeMb: number, vramMb: number): 'fits' | 'tight' | 'too_big' {
  const need = sizeMb * 1.15 + 1024;
  if (need <= vramMb * 0.9) return 'fits';
  if (need <= vramMb * 1.2) return 'tight';
  return 'too_big';
}

const FIT_STYLE = {
  fits: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  tight: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  too_big: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
} as const;

/** Traffic light whether a model fits the detected graphics card (nothing without a GPU). */
export const ModelFit = ({ sizeMb }: { sizeMb: number }) => {
  const { t } = useTranslation();
  const hardware = useAppStore((s) => s.hardware);
  const gpu = hardware?.gpus.find((g) => g.total_vram_mb > 0);
  if (!gpu) return null;
  const fit = modelFit(sizeMb, gpu.total_vram_mb);
  return (
    <span data-model-fit={fit} title={t(`onboarding.fitHint.${fit}`)} className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] ${FIT_STYLE[fit]}`}>
      {t(`onboarding.fit.${fit}`)}
    </span>
  );
};

/** Remaining download time in words ("about 4 min"), empty while unknown. */
export function etaText(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return '';
  if (seconds < 60) return translate('onboarding.etaUnderMinute');
  return translate('onboarding.etaMinutes', { minutes: Math.ceil(seconds / 60) });
}

type Express = { phase: 'idle' | 'runtime' | 'model' | 'done' } | { phase: 'failed'; error: string };

/** Whether the model (or its vision file) of a starter is downloading right now. */
const useStarterBusy = () => {
  const activeDownloads = useAppStore((s) => s.activeDownloads);
  return (starter: StarterModel) =>
    Boolean(activeDownloads[downloadKey(starter.file.filename)] || (starter.mmproj && activeDownloads[downloadKey(starter.mmproj.filename)]));
};

/**
 * Downloads a starter (and its vision file unless the user does without). The store keeps track
 * of it, so leaving the page neither hides the progress nor allows a second start.
 */
export const downloadStarter = async (starter: StarterModel, withVision: boolean) => {
  const store = useAppStore.getState();
  // Selects the model when the download finished; errors land in `hfError`.
  await store.downloadGgufModel({ ...starter.file, runtime: starter.file.runtime === 'prism' ? 'prism' : 'standard' });
  const modelPath = useAppStore.getState().serverConfig.model_path;
  if (withVision && starter.mmproj && !starter.mmproj_installed && modelPath?.endsWith(starter.file.filename)) {
    await useAppStore.getState().downloadVisionProjector({ ...starter.mmproj, runtime: 'standard' }, modelPath);
  }
};

interface StarterModelListProps {
  starters: StarterModel[] | null;
  withVision: boolean;
  /** Called after a download or vision file finished, to reload the list. */
  onChanged: () => void;
  /** Starter ids shown elsewhere on the page. */
  exclude?: string[];
}

/** All starter models of the catalogue with fit, licence, download and progress. */
export const StarterModelList = ({ starters, withVision, onChanged, exclude = [] }: StarterModelListProps) => {
  const { t, currentLanguage } = useTranslation();
  const { scannedModels, serverConfig, selectLocalModel, downloadVisionProjector, downloadProgress, hfError } = useStoreFields(
    'scannedModels', 'serverConfig', 'selectLocalModel', 'downloadVisionProjector', 'downloadProgress', 'hfError',
  );
  const busyOf = useStarterBusy();
  const pathOf = (starter: StarterModel) => scannedModels.find((m) => m.path.endsWith(starter.file.filename))?.path;

  const download = async (starter: StarterModel) => {
    await downloadStarter(starter, withVision);
    onChanged();
  };

  /** An installed model gets its vision file afterwards (and is selected for it). */
  const addVision = async (starter: StarterModel, path: string) => {
    if (!starter.mmproj) return;
    await selectLocalModel(path);
    await downloadVisionProjector({ ...starter.mmproj, runtime: 'standard' }, path);
    onChanged();
  };

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-400">{t('onboarding.starterTitle')}</legend>
      {!starters ? (
        <p className="flex items-center gap-1.5 text-xs text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {t('onboarding.starterLoading')}
        </p>
      ) : (
        <ul className="space-y-2" aria-label={t('onboarding.starterTitle')}>
          {starters
            .filter((starter) => !exclude.includes(starter.id))
            .map((starter) => {
              const path = pathOf(starter);
              const selected = Boolean(path) && serverConfig.model_path === path;
              const busy = busyOf(starter);
              const progress =
                downloadProgress[downloadKey(starter.file.filename)] ??
                (starter.mmproj ? downloadProgress[downloadKey(starter.mmproj.filename)] : undefined);
              return (
                <li
                  key={starter.id}
                  data-starter={starter.id}
                  className={`rounded-xl border p-3 text-sm space-y-2 ${selected ? 'border-accent-500/70 bg-accent-500/10' : 'border-slate-800 bg-app/60'}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 basis-64">
                      <span className="font-semibold text-slate-100">{starter.name}</span>
                      {starter.recommended && (
                        <span className="ml-2 rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 text-[11px] text-emerald-300">
                          {t('onboarding.starterRecommended')}
                        </span>
                      )}
                      {starter.file.runtime === 'prism' && (
                        <span className="ml-2 rounded border border-cyan-500/30 bg-cyan-500/15 px-1.5 py-0.5 text-[11px] text-cyan-300">PrismML</span>
                      )}
                      <span className="block text-xs text-slate-400">
                        {t('onboarding.starterMeta', { size: starter.file.size_formatted, vram: (starter.vram_mb / 1024).toFixed(0), license: starter.license })}
                      </span>
                      {(starter.description[currentLanguage] || starter.description.en) && (
                        <span className="block text-xs text-slate-300" data-starter-description>
                          {starter.description[currentLanguage] || starter.description.en}
                        </span>
                      )}
                      {starter.license_kind !== 'open' && (
                        <span className="mt-1 block text-xs text-amber-200/90" data-starter-license={starter.license_kind}>
                          <span className="font-semibold">
                            {t(starter.license_kind === 'noncommercial' ? 'onboarding.licenseNoncommercial' : 'onboarding.licenseRestricted')}
                          </span>{' '}
                          {starter.license_note[currentLanguage] || starter.license_note.en || t('onboarding.licenseRestrictedHint')}{' '}
                          <button
                            type="button"
                            onClick={() => void openUrl(starter.license_url).catch(() => {})}
                            className="underline hover:text-amber-100"
                          >
                            {t('onboarding.licenseView')}
                          </button>
                        </span>
                      )}
                      {!starter.fits_gpu && <span className="block text-xs text-amber-300/90">{t('onboarding.starterTooBig')}</span>}
                    </span>
                    {path ? (
                      <span className="flex flex-wrap items-center gap-1.5">
                        {starter.mmproj && !starter.mmproj_installed && (
                          <button
                            type="button"
                            onClick={() => void addVision(starter, path)}
                            disabled={busy}
                            className={SECONDARY_BUTTON}
                            data-add-vision={starter.id}
                          >
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
                            {t('onboarding.addVision', { size: starter.mmproj.size_formatted })}
                          </button>
                        )}
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => void selectLocalModel(path)}
                          className={SECONDARY_BUTTON}
                        >
                          {selected ? <CheckCircle2 className="h-4 w-4 text-accent-300" /> : null}
                          {selected ? t('onboarding.starterSelected') : t('onboarding.starterUse')}
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void download(starter)}
                        disabled={busy}
                        aria-label={t('onboarding.starterDownloadLabel', { name: starter.name })}
                        className={SECONDARY_BUTTON}
                      >
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                        {busy ? t('settings.downloadRunning') : t('onboarding.starterDownload', { size: starter.file.size_formatted })}
                      </button>
                    )}
                  </div>
                  {busy && progress && !progress.finished && (
                    <div role="status" className="space-y-1 text-xs text-slate-400">
                      <span>
                        {t('onboarding.starterProgress', { percent: progress.percent.toFixed(0) })}
                        {etaText(progress.eta_seconds) && ` · ${etaText(progress.eta_seconds)}`}
                      </span>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full bg-accent-500 transition-all" style={{ width: `${progress.percent}%` }} />
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
        </ul>
      )}
      {hfError && <p role="alert" className="text-xs text-rose-300">{hfError}</p>}
    </fieldset>
  );
};

/**
 * The local path in one place: detected GPU, a one-click setup of the recommended starter
 * (runtime and model) and, for those who want to choose, the runtimes and all starter models.
 */
export const LocalModelSetup = ({ express: showExpress = true, simple = false }: { express?: boolean; simple?: boolean } = {}) => {
  const { t } = useTranslation();
  const { hardware, scannedModels, serverConfig, selectLocalModel, downloadVisionProjector, downloadProgress } = useStoreFields(
    'hardware', 'scannedModels', 'serverConfig', 'selectLocalModel', 'downloadVisionProjector', 'downloadProgress',
  );
  // Models that can see images bring their vision file along, unless the user does without.
  const [withVision, setWithVision] = useState(true);
  const [starters, setStarters] = useState<StarterModel[] | null>(null);
  const [express, setExpress] = useState<Express>({ phase: 'idle' });
  const busyOf = useStarterBusy();
  const gpu = hardware?.gpus.find((g) => g.total_vram_mb > 0);

  const refresh = () =>
    api
      .listStarterModels()
      .then(setStarters)
      .catch(() => setStarters([]));

  useEffect(() => {
    void refresh();
  }, []);

  const pathOf = (starter: StarterModel) => scannedModels.find((m) => m.path.endsWith(starter.file.filename))?.path;
  // Ternary Bonsai (PQ2_0) only runs on the PrismML runtime.
  const needsPrism = starters?.some(
    (s) => s.file.runtime === 'prism' && (s.recommended || (pathOf(s) !== undefined && pathOf(s) === serverConfig.model_path)),
  );

  const recommended = starters?.find((s) => s.recommended);
  const recommendedSelected = !!recommended && pathOf(recommended) === serverConfig.model_path && !!serverConfig.model_path;

  /** Installs what the recommended starter needs (runtimes not yet installed, the model) and selects it. */
  const setUpRecommended = async (starter: StarterModel) => {
    try {
      setExpress({ phase: 'runtime' });
      for (const kind of starter.file.runtime === 'prism' ? (['llama', 'prism'] as const) : (['llama'] as const)) {
        await ensureRuntime(kind);
      }
      setExpress({ phase: 'model' });
      const path = pathOf(starter);
      if (path) {
        await selectLocalModel(path);
        if (withVision && starter.mmproj && !starter.mmproj_installed) await downloadVisionProjector({ ...starter.mmproj, runtime: 'standard' }, path);
      } else {
        await downloadStarter(starter, withVision);
        void refresh();
      }
      const ready = useAppStore.getState().serverConfig.model_path;
      setExpress(ready ? { phase: 'done' } : { phase: 'failed', error: useAppStore.getState().hfError || t('onboarding.expressFailed') });
    } catch (e) {
      setExpress({ phase: 'failed', error: errorMessage(e) });
    }
  };
  // A download that runs on after the page was left counts as busy, too.
  const recommendedBusy = !!recommended && busyOf(recommended);
  const expressBusy = express.phase === 'runtime' || express.phase === 'model' || recommendedBusy;
  const expressProgress = recommended ? downloadProgress[downloadKey(recommended.file.filename)] : undefined;

  return (
    <div className="space-y-3">
      {showExpress && recommended && (
        <div className="rounded-xl border border-accent-500/40 bg-accent-500/10 p-4 space-y-2" data-express-setup={express.phase}>
          <p className="text-sm font-semibold text-slate-100">
            {t('onboarding.expressTitle', { name: recommended.name, size: recommended.file.size_formatted })}
          </p>
          <p className="text-xs text-slate-400">{t('onboarding.expressText')}</p>
          {recommended.mmproj && (
            <label className="flex items-start gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={withVision} onChange={(e) => setWithVision(e.target.checked)} className="mt-0.5 accent-accent-500" data-with-vision />
              <span>{t('onboarding.withVision', { size: recommended.mmproj.size_formatted })}</span>
            </label>
          )}
          {recommendedSelected || express.phase === 'done' ? (
            <p role="status" className="flex items-center gap-1.5 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              {t('onboarding.expressDone')}
            </p>
          ) : (
            <button
              type="button"
              disabled={expressBusy}
              onClick={() => void setUpRecommended(recommended)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent-600 px-4 py-2 text-sm font-semibold text-white hover:bg-accent-500 disabled:opacity-50"
            >
              {expressBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {express.phase === 'runtime'
                ? t('onboarding.expressRuntime')
                : express.phase === 'model' || recommendedBusy
                  ? `${t('onboarding.expressModel', { percent: (expressProgress?.percent ?? 0).toFixed(0) })}${etaText(expressProgress?.eta_seconds) ? ` · ${etaText(expressProgress?.eta_seconds)}` : ''}`
                  : t('onboarding.expressButton')}
            </button>
          )}
          {(express.phase === 'model' || recommendedBusy) && expressProgress && !expressProgress.finished && (
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-accent-500 transition-all" style={{ width: `${expressProgress.percent}%` }} />
            </div>
          )}
          {express.phase === 'failed' && <p role="alert" className="text-xs text-rose-300">{express.error}</p>}
        </div>
      )}

      {/* Beginners see the one-click card only: runtimes and model lists are behind "choose myself". */}
      {simple && starters === null && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {t('onboarding.starterLoading')}
        </p>
      )}
      {!simple && <details className="space-y-3" open={!recommended && showExpress}>
        <summary className="cursor-pointer text-xs font-semibold text-slate-300">{t('onboarding.chooseYourself')}</summary>
        <p className="flex items-center gap-1.5 text-xs text-slate-400">
          <Cpu className="h-3.5 w-3.5" />
          {gpu
            ? t('onboarding.gpuDetected', { name: gpu.name, vram: (gpu.total_vram_mb / 1024).toFixed(0) })
            : t('onboarding.noGpu')}
        </p>

        <RuntimeCard kind="llama" />
        {needsPrism && <RuntimeCard kind="prism" />}

        <StarterModelList starters={starters} withVision={withVision} onChanged={() => void refresh()} />
      </details>}
    </div>
  );
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The wizard ends with a real reply of the chosen character: it starts the local server if
 * needed and asks the model for a one-line greeting, so the setup is proven to work.
 */
export const FirstReply = ({ character }: { character: CharacterProfile }) => {
  const { t } = useTranslation();
  const [check, setCheck] = useState<Check>({ phase: 'idle' });
  const name = character.card.data.name;

  const run = async () => {
    setCheck({ phase: 'running' });
    try {
      const store = useAppStore.getState();
      if (store.selectedBackend !== 'cloud' && store.serverStatus.state !== 'running') {
        await store.startServer();
        // Loading a model takes a while; the status says when it is ready or failed.
        for (let i = 0; i < 240; i += 1) {
          await useAppStore.getState().fetchServerStatus();
          const state = useAppStore.getState().serverStatus.state;
          if (state === 'running') break;
          if (state === 'failed') throw new Error(t('onboarding.serverFailed'));
          await wait(1000);
        }
      }
      const current = useAppStore.getState();
      const card = character.card.data;
      const text = await api.quickReply({
        ...llmTarget(current),
        system: `You are ${name}. ${card.description}\n${card.personality}\nStay in character. Answer in ${current.replyLanguage || 'Deutsch'}.`,
        user: t('onboarding.firstReplyPrompt'),
        max_tokens: 160,
      });
      setCheck({ phase: 'ok', text });
    } catch (e) {
      setCheck({ phase: 'failed', error: errorMessage(e) });
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-app/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-300">{t('onboarding.firstReplyIntro', { name })}</p>
        <button type="button" onClick={() => void run()} disabled={check.phase === 'running'} className={SECONDARY_BUTTON}>
          {check.phase === 'running' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : check.phase === 'idle' ? (
            <MessageCircle className="h-4 w-4" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          {check.phase === 'running'
            ? t('onboarding.firstReplyRunning')
            : check.phase === 'idle'
              ? t('onboarding.firstReplyButton')
              : t('onboarding.firstReplyAgain')}
        </button>
      </div>
      {check.phase === 'ok' && (
        <figure className="rounded-xl border border-accent-500/30 bg-accent-500/10 p-3">
          <figcaption className="text-xs font-semibold text-accent-200">{name}</figcaption>
          <blockquote className="mt-1 whitespace-pre-wrap text-sm text-slate-100">{check.text}</blockquote>
        </figure>
      )}
      {check.phase === 'failed' && (
        <p role="alert" className="text-xs text-rose-300">
          {t('onboarding.firstReplyFailed', { error: check.error })}
        </p>
      )}
    </div>
  );
};
