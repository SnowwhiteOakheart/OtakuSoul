import { useEffect, useMemo, useRef, useState } from 'react';
import { fieldClass, labelClass } from './voiceForm';
import { RvcTab } from './RvcTab';
import { SttTab } from './SttTab';
import { OptionHint } from '../settings/OptionHint';
import { open } from '@tauri-apps/plugin-dialog';
import { Download, FolderOpen, Headphones, Mic, Play, Save, SlidersHorizontal, Users, Wand2, X } from 'lucide-react';
import { VoiceEffectsPanel } from './VoiceEffectsPanel';
import { useAppStore, useStoreFields } from '../../store/useAppStore';
import { api } from '../../services/api';
import { KokoroDownloadProgress, ScannedVoice, TtsEngine, TtsFilterMode, VoiceConfig } from '../../types';
import { audioPlayer, gainFromVoiceVolume } from '../../services/audioPlayer';
import { ModalOverlay } from '../ui/ModalOverlay';
import { LocalTtsSettings } from './LocalTtsSettings';
import { VoiceGallery } from './VoiceGallery';
import { DEFAULT_VOICE_ID, asDefaultVoice, loadCharacterVoiceConfig } from '../../services/characterVoice';
import { languageCode } from '../../utils/cardI18n';
import { translate, useTranslation } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import { toast } from '../ui/feedback';
import { STAGE_NARRATOR_VOICE_ID } from '../../services/narratorVoice';

interface CharacterVoiceModalProps {
  onClose?: () => void;
  /** Whose voice to edit; default is the active chat character (e.g. the Soul Stage narrator). */
  target?: { id: string; name: string };
  /** Shown inside a page (settings) instead of a dialog: no close button, saving keeps it open. */
  embedded?: boolean;
  /** Saves every change by itself (first-run wizard), so nothing is lost without "Save". */
  autoSave?: boolean;
}

/** Local speech servers with an OpenAI-compatible `/v1/audio/speech`, at their default ports. */
const SPEECH_SERVERS = [
  { name: 'Kokoro-FastAPI', endpoint: 'http://localhost:8880/v1/audio/speech', model: 'kokoro' },
  { name: 'AllTalk v2', endpoint: 'http://localhost:7851/v1/audio/speech', model: 'tts-1' },
  { name: 'openedai-speech (XTTS, Piper)', endpoint: 'http://localhost:8000/v1/audio/speech', model: 'tts-1-hd' },
] as const;

const DEFAULT_CONFIG: VoiceConfig = {
  engine: 'edge',
  voice_id: 'de-DE-KatjaNeural',
  rate: '+0%',
  pitch: '+0Hz',
  volume: '+0%',
  filter_mode: 'strip_actions',
  custom_regex: '',
  elevenlabs_api_key: '',
  openai_endpoint: 'http://localhost:8880/v1/audio/speech',
  openai_api_key: '',
  openai_model: 'tts-1',
  openai_instructions: '',
  kokoro: {
    model_path: '',
    voices_path: '',
  },
  local_model_id: null,
  output_device_id: '',
  rvc: {
    enabled: false,
    endpoint: '',
    api_key: '',
    model: '',
    pitch: 0,
    index_rate: 0.75,
    protect: 0.33,
  },
  stt: {
    engine: 'disabled',
    whisper_model_path: '',
    endpoint: 'http://localhost:8080/v1/audio/transcriptions',
    api_key: '',
    model: 'whisper-1',
    language: '',
    prompt: '',
    vad_threshold: 0.025,
    vad_silence_ms: 900,
    input_device_id: '',
    barge_in: true,
    speech_model: true,
  },
  narrator_for_actions: false,
  local_style: '',
  local_emotion: true,
};

type VoiceTab = 'tts' | 'effects' | 'stt' | 'rvc';


function signedValue(value: number, suffix: '%' | 'Hz') {
  return `${value >= 0 ? '+' : ''}${value}${suffix}`;
}

function numericValue(value: string) {
  return Number.parseInt(value.replace(/[%+]|Hz/g, ''), 10) || 0;
}

function testText(config: VoiceConfig) {
  if (config.engine !== 'kokoro') {
    return translate('voiceCfg.testText');
  }
  return 'Hello! How are you today? This is a test of my voice.';
}

export function CharacterVoiceModal({ onClose, target, embedded = false, autoSave = false }: CharacterVoiceModalProps) {
  const { t } = useTranslation();
  const { activeCharacter, activeVoiceConfig, saveVoiceConfigForCharacter, expertMode, replyLanguage } = useStoreFields(
    'activeCharacter', 'activeVoiceConfig', 'saveVoiceConfigForCharacter', 'expertMode', 'replyLanguage',
  );
  const [tab, setTab] = useState<VoiceTab>('tts');
  // The narrator's own voice settings, opened from the "read actions with the narrator" option.
  const [showNarrator, setShowNarrator] = useState(false);
  const [draft, setDraft] = useState<VoiceConfig>(activeVoiceConfig ?? DEFAULT_CONFIG);
  const [availableVoices, setAvailableVoices] = useState<ScannedVoice[]>([]);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [isLoadingVoices, setIsLoadingVoices] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isInstallingKokoro, setIsInstallingKokoro] = useState(false);
  const [kokoroProgress, setKokoroProgress] = useState<KokoroDownloadProgress | null>(null);
  const [error, setError] = useState('');

  // Set by the first edit; a profile loaded later must not overwrite what the user changed.
  const touched = useRef(false);
  /* oxlint-disable react/set-state-in-effect -- A newly loaded character voice profile replaces the modal draft. */
  // By id, so a parent passing a fresh object each render doesn't reload over the user's edits.
  const targetId = target?.id;
  useEffect(() => {
    if (!targetId && activeVoiceConfig && !touched.current) setDraft(activeVoiceConfig);
  }, [activeVoiceConfig, targetId]);
  /* oxlint-enable react/set-state-in-effect */
  // The saved profile is read directly: right after the start the store may not have the active
  // character's voice yet, and a draft from the defaults would overwrite it on saving.
  const loadId = targetId ?? activeCharacter?.id;
  useEffect(() => {
    if (!loadId) return;
    let subscribed = true;
    // The cards are read once at loading time; a changed library must not reload over the draft.
    const { activeCharacter: active, availableCharacters: characters } = useAppStore.getState();
    loadCharacterVoiceConfig(loadId, [active, ...characters]).then((config) => {
      if (subscribed && config && !touched.current) setDraft(config);
    }).catch(() => {});
    return () => {
      subscribed = false;
    };
  }, [loadId]);

  useEffect(() => {
    // Local voices come with the model catalog (LocalTtsSettings).
    if (draft.engine === 'disabled' || draft.engine === 'local') {
      return;
    }
    const timeout = window.setTimeout(() => {
      setIsLoadingVoices(true);
      api.listAvailableVoices(draft.engine, draft.elevenlabs_api_key, draft.kokoro.voices_path)
        .then((voices) => setAvailableVoices(voices ?? []))
        .catch((reason) => setError(errorMessage(reason)))
        .finally(() => setIsLoadingVoices(false));
    }, draft.engine === 'elevenlabs' ? 450 : 0);
    return () => window.clearTimeout(timeout);
  }, [draft.engine, draft.elevenlabs_api_key, draft.kokoro.voices_path]);

  useEffect(() => {
    if (draft.engine !== 'kokoro' || draft.kokoro.model_path || draft.kokoro.voices_path) return;
    void api.getKokoroInstallation().then((installation) => {
      if (!installation) return;
      setDraft((current) => current.engine === 'kokoro'
        ? {
            ...current,
            voice_id: installation.installed_voices.some((voice) => voice.id === current.voice_id)
              ? current.voice_id
              : installation.installed_voices[0]?.id ?? 'af_heart',
            kokoro: {
              model_path: installation.model_path,
              voices_path: installation.voices_path,
            },
          }
        : current);
    }).catch(() => undefined);
  }, [draft.engine, draft.kokoro.model_path, draft.kokoro.voices_path]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void api.onKokoroDownloadProgress(setKokoroProgress).then((cleanup) => {
      unlisten = cleanup;
    });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    void navigator.mediaDevices?.enumerateDevices().then(setDevices).catch(() => undefined);
  }, []);

  const inputDevices = useMemo(() => devices.filter((device) => device.kind === 'audioinput'), [devices]);
  const outputDevices = useMemo(() => devices.filter((device) => device.kind === 'audiooutput'), [devices]);

  const edit = (next: VoiceConfig | ((current: VoiceConfig) => VoiceConfig)) => {
    touched.current = true;
    setDraft(next);
  };

  // Auto-save: a short pause after the user's last change writes the voice.
  const autoSaveId = target?.id ?? activeCharacter?.id;
  useEffect(() => {
    if (!autoSave || !touched.current || !autoSaveId) return;
    const timeout = window.setTimeout(() => {
      saveVoiceConfigForCharacter(autoSaveId, draft).catch((reason) => setError(errorMessage(reason)));
    }, 600);
    return () => window.clearTimeout(timeout);
  }, [autoSave, autoSaveId, draft, saveVoiceConfigForCharacter]);

  const update = <K extends keyof VoiceConfig>(key: K, value: VoiceConfig[K]) => {
    edit((current) => ({ ...current, [key]: value }));
  };

  const updateStt = <K extends keyof VoiceConfig['stt']>(key: K, value: VoiceConfig['stt'][K]) => {
    edit((current) => ({ ...current, stt: { ...current.stt, [key]: value } }));
  };

  const updateRvc = <K extends keyof VoiceConfig['rvc']>(key: K, value: VoiceConfig['rvc'][K]) => {
    edit((current) => ({ ...current, rvc: { ...current.rvc, [key]: value } }));
  };

  const updateKokoro = <K extends keyof VoiceConfig['kokoro']>(key: K, value: VoiceConfig['kokoro'][K]) => {
    edit((current) => ({ ...current, kokoro: { ...current.kokoro, [key]: value } }));
  };

  const changeEngine = (engine: TtsEngine) => {
    edit((current) => {
      let voiceId = current.voice_id;
      if (engine === 'kokoro' && !/^[a-z]{2}_/i.test(voiceId)) voiceId = 'af_heart';
      if (engine === 'edge' && !voiceId.endsWith('Neural')) voiceId = 'de-DE-KatjaNeural';
      if (engine === 'openai' && (voiceId.endsWith('Neural') || /^[a-z]{2}_/i.test(voiceId))) voiceId = 'nova';
      if (engine === 'local' && !/^(preset|clone):/.test(voiceId)) voiceId = 'preset:default';
      return { ...current, engine, voice_id: voiceId };
    });
    setError('');
  };

  const refreshDevices = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setDevices(await navigator.mediaDevices.enumerateDevices());
    } catch (reason) {
      setError(translate('voiceCfg.devicesFailed', { error: String(reason) }));
    }
  };

  const selectKokoroModel = async () => {
    const selected = await open({
      multiple: false,
      directory: false,
      filters: [{ name: translate('voiceCfg.onnxFilter'), extensions: ['onnx'] }],
    });
    if (typeof selected === 'string') updateKokoro('model_path', selected);
  };

  const selectKokoroVoices = async () => {
    const selected = await open({ multiple: false, directory: true });
    if (typeof selected === 'string') updateKokoro('voices_path', selected);
  };

  const installKokoro = async () => {
    setIsInstallingKokoro(true);
    setKokoroProgress(null);
    setError('');
    try {
      const installation = await api.installKokoroModel();
      setAvailableVoices(installation.installed_voices);
      setDraft((current) => ({
        ...current,
        voice_id: installation.installed_voices.some((voice) => voice.id === current.voice_id)
          ? current.voice_id
          : installation.installed_voices.find((voice) => voice.id === 'af_heart')?.id
            ?? installation.installed_voices[0]?.id
            ?? 'af_heart',
        kokoro: {
          model_path: installation.model_path,
          voices_path: installation.voices_path,
        },
      }));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setIsInstallingKokoro(false);
    }
  };

  // Saves this voice also as the default for every character without a voice of its own.
  const saveAsDefault = async () => {
    setError('');
    try {
      await saveVoiceConfigForCharacter(DEFAULT_VOICE_ID, asDefaultVoice(draft));
      toast.success(t('voiceCfg.defaultSaved'));
    } catch (reason) {
      setError(errorMessage(reason));
    }
  };
  const voiceId = target?.id ?? activeCharacter?.id;
  const canBeDefault = !!voiceId && voiceId !== STAGE_NARRATOR_VOICE_ID && voiceId !== DEFAULT_VOICE_ID;

  const handleSave = async () => {
    const id = target?.id ?? activeCharacter?.id;
    if (!id) return;
    setError('');
    try {
      await saveVoiceConfigForCharacter(id, draft);
      if (embedded) toast.success(t('voiceCfg.saved'));
      else onClose?.();
    } catch (reason) {
      setError(errorMessage(reason));
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setError('');
    try {
      const audioUrl = await api.synthesizeSpeech(
        testText(draft),
        draft,
      );
      await audioPlayer.playDataUrl(
        audioUrl,
        gainFromVoiceVolume(draft.volume),
        draft.output_device_id,
        draft.effects,
      );
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setIsTesting(false);
    }
  };

  const panel = (
      <div
        className={`bg-slate-900 border border-slate-700/60 rounded-xl flex flex-col overflow-hidden ${
          embedded ? 'w-full' : 'shadow-2xl w-full max-w-3xl max-h-[92vh]'
        }`}
      >
        <div className="p-4 border-b border-slate-800 flex justify-between items-center">
          <div>
            <h2 id="voice-config-title" className="text-xl font-semibold text-slate-100">{t('voiceCfg.title')}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{target?.name ?? activeCharacter?.card.data.name ?? t('voiceCfg.characterFallback')}</p>
          </div>
          {!embedded && (
            <button onClick={onClose} title={t('common.close')} aria-label={t('common.close')} className="p-2 hover:bg-slate-800 rounded-lg text-slate-400">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div role="tablist" aria-label={t('voiceCfg.tabs')} className="flex border-b border-slate-800 px-4 gap-1">
          {([
            ['tts', Headphones, t('voiceCfg.tabTts')],
            ['effects', Wand2, t('voiceCfg.tabEffects')],
            ['stt', Mic, t('voiceCfg.tabStt')],
            ['rvc', SlidersHorizontal, 'RVC'],
          ] as const).filter(([id]) => expertMode || id !== 'rvc' || tab === 'rvc').map(([id, Icon, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 px-3 py-2.5 text-xs border-b-2 transition-colors ${
                tab === id ? 'border-accent-400 text-accent-200' : 'border-transparent text-slate-400 hover:text-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {tab === 'tts' && (
            <>
              <VoiceGallery
                draft={draft}
                language={languageCode(replyLanguage)}
                sampleText={testText}
                gain={(config) => gainFromVoiceVolume(config.volume)}
                onPick={(config) => {
                  edit((current) => ({
                    ...current,
                    engine: config.engine,
                    voice_id: config.voice_id,
                    local_model_id: config.local_model_id,
                    kokoro: config.kokoro,
                  }));
                  setError('');
                }}
              />
              <div className="grid sm:grid-cols-2 gap-4">
                <label>
                  <span className={labelClass}>{t('voiceCfg.ttsEngine')}</span>
                  <select value={draft.engine} onChange={(event) => changeEngine(event.target.value as TtsEngine)} className={fieldClass} aria-describedby="voice-engine-hint">
                    <option value="disabled">{t('voiceCfg.disabled')}</option>
                    <option value="edge">Edge-TTS</option>
                    <option value="local">{t('voiceCfg.local')}</option>
                    <option value="kokoro">{t('voiceCfg.kokoro')}</option>
                    <option value="elevenlabs">ElevenLabs</option>
                    <option value="openai">{t('voiceCfg.openaiCompatible')}</option>
                  </select>
                  <OptionHint id="voice-engine-hint">{t('voiceCfg.ttsEngineHint')}</OptionHint>
                </label>
                <label>
                  <span className={labelClass}>{t('voiceCfg.outputDevice')}</span>
                  <select value={draft.output_device_id} onChange={(event) => update('output_device_id', event.target.value)} className={fieldClass} aria-describedby="voice-output-hint">
                    <option value="">{t('voiceCfg.systemDefault')}</option>
                    {outputDevices.map((device, index) => (
                      <option key={device.deviceId} value={device.deviceId}>{device.label || t('voiceCfg.outputN', { n: index + 1 })}</option>
                    ))}
                  </select>
                  <OptionHint id="voice-output-hint">{t('voiceCfg.outputDeviceHint')}</OptionHint>
                </label>
              </div>

              {draft.engine !== 'disabled' && (
                <>
                  {draft.engine === 'elevenlabs' && (
                    <label>
                      <span className={labelClass}>{t('voiceCfg.elevenKey')}</span>
                      <input type="password" value={draft.elevenlabs_api_key} onChange={(event) => update('elevenlabs_api_key', event.target.value)} className={fieldClass} placeholder="xi-api-key" />
                    </label>
                  )}

                  {draft.engine === 'local' && <LocalTtsSettings config={draft} onChange={edit} />}

                  {draft.engine === 'kokoro' && (
                    <div className="space-y-4 rounded-lg border border-emerald-500/25 bg-emerald-950/10 p-4">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-emerald-200">{t('voiceCfg.kokoroTitle')}</p>
                          <p className="text-xs text-slate-400 mt-1">{t('voiceCfg.kokoroText')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void installKokoro()}
                          disabled={isInstallingKokoro}
                          className="shrink-0 flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium"
                        >
                          <Download className="w-4 h-4" />
                          {isInstallingKokoro ? t('voiceCfg.installing') : t('voiceCfg.installDefault')}
                        </button>
                      </div>

                      {kokoroProgress && (isInstallingKokoro || kokoroProgress.finished) && (
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs text-slate-400">
                            <span className="truncate pr-3">{kokoroProgress.finished ? t('voiceCfg.kokoroInstalled') : kokoroProgress.filename}</span>
                            <span>{kokoroProgress.file_index}/{kokoroProgress.total_files}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, kokoroProgress.percent)}%` }} />
                          </div>
                        </div>
                      )}

                      <div className="space-y-3">
                        <label>
                          <span className={labelClass}>{t('voiceCfg.onnxModel')}</span>
                          <div className="flex gap-2">
                            <input value={draft.kokoro.model_path} onChange={(event) => updateKokoro('model_path', event.target.value)} className={fieldClass} placeholder="model_quantized.onnx" />
                            <button type="button" onClick={() => void selectKokoroModel()} className="px-3 rounded-lg border border-emerald-500/40 text-emerald-200 hover:bg-emerald-950/40" title={t('voiceCfg.chooseOnnx')}><FolderOpen className="w-4 h-4" /></button>
                          </div>
                        </label>
                        <label>
                          <span className={labelClass}>{t('voiceCfg.voicesDir')}</span>
                          <div className="flex gap-2">
                            <input value={draft.kokoro.voices_path} onChange={(event) => updateKokoro('voices_path', event.target.value)} className={fieldClass} placeholder="voices/ (af_heart.bin …)" />
                            <button type="button" onClick={() => void selectKokoroVoices()} className="px-3 rounded-lg border border-emerald-500/40 text-emerald-200 hover:bg-emerald-950/40" title={t('voiceCfg.chooseVoicesDir')}><FolderOpen className="w-4 h-4" /></button>
                          </div>
                        </label>
                      </div>

                      <p className="text-xs text-amber-300/80">{t('voiceCfg.kokoroNote')}</p>
                    </div>
                  )}

                  {draft.engine !== 'local' && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <label>
                      <span className={labelClass}>{t('voiceCfg.foundVoice')} {isLoadingVoices && t('voiceCfg.loading')}</span>
                      <select value={draft.voice_id} onChange={(event) => update('voice_id', event.target.value)} className={fieldClass} aria-describedby="voice-found-hint">
                        <option value={draft.voice_id}>{draft.voice_id || t('voiceCfg.chooseVoice')}</option>
                        {availableVoices.filter((voice) => voice.id !== draft.voice_id).map((voice) => (
                          <option key={voice.id} value={voice.id}>{voice.name} · {voice.locale} · {voice.gender}</option>
                        ))}
                      </select>
                      <OptionHint id="voice-found-hint">{t('voiceCfg.foundVoiceHint')}</OptionHint>
                    </label>
                    {expertMode && (
                      <label>
                        <span className={labelClass}>{t('voiceCfg.voiceId')}</span>
                        <input value={draft.voice_id} onChange={(event) => update('voice_id', event.target.value)} className={fieldClass} placeholder={draft.engine === 'kokoro' ? 'af_heart' : 'de-DE-KatjaNeural'} />
                      </label>
                    )}
                  </div>
                  )}

                  {draft.engine === 'openai' && (
                    <div className="space-y-4 rounded-lg border border-slate-800 bg-app/40 p-4">
                      <p className="text-xs text-slate-400">{t('voiceCfg.openaiText')}</p>
                      {/* Common local servers with an OpenAI-compatible speech endpoint (default ports). */}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label={t('voiceCfg.serverPresets')}>
                        <span className="text-slate-400">{t('voiceCfg.serverPresets')}</span>
                        {SPEECH_SERVERS.map((server) => (
                          <button
                            key={server.name}
                            type="button"
                            onClick={() => edit((current) => ({ ...current, openai_endpoint: server.endpoint, openai_model: server.model }))}
                            title={server.endpoint}
                            className="rounded-lg border border-slate-700 px-2 py-0.5 text-slate-300 hover:bg-slate-800"
                          >
                            {server.name}
                          </button>
                        ))}
                      </div>
                      <label>
                        <span className={labelClass}>{t('voiceCfg.speechEndpoint')}</span>
                        <input value={draft.openai_endpoint} onChange={(event) => update('openai_endpoint', event.target.value)} className={fieldClass} placeholder="http://localhost:8880/v1/audio/speech" />
                      </label>
                      <div className="grid sm:grid-cols-2 gap-4">
                        <label><span className={labelClass}>{t('voiceCfg.model')}</span><input value={draft.openai_model} onChange={(event) => update('openai_model', event.target.value)} className={fieldClass} placeholder="tts-1" /></label>
                        <label><span className={labelClass}>{t('voiceCfg.apiKeyOptional')}</span><input type="password" value={draft.openai_api_key} onChange={(event) => update('openai_api_key', event.target.value)} className={fieldClass} /></label>
                      </div>
                      <label>
                        <span className={labelClass}>{t('voiceCfg.instructions')}</span>
                        <textarea value={draft.openai_instructions} onChange={(event) => update('openai_instructions', event.target.value)} className={`${fieldClass} min-h-20 resize-y`} placeholder={t('voiceCfg.instructionsPlaceholder')} />
                      </label>
                    </div>
                  )}

                  <div className="grid sm:grid-cols-3 gap-4">
                    {([
                      ['rate', t('voiceCfg.rate'), '%', -50, 50, t('voiceCfg.rateHint')],
                      ['pitch', t('voiceCfg.pitch'), 'Hz', -20, 20, t('voiceCfg.pitchHint')],
                      ['volume', t('voiceCfg.volume'), '%', -100, 100, t('voiceCfg.volumeHint')],
                    ] as const).map(([key, label, suffix, min, max, hint]) => (
                      <label key={key}>
                        <span className={`${labelClass} flex justify-between`}><span>{label}</span><span>{draft[key]}</span></span>
                        <input type="range" min={min} max={max} value={numericValue(draft[key])} onChange={(event) => update(key, signedValue(Number(event.target.value), suffix))} disabled={(draft.engine === 'kokoro' || draft.engine === 'local') && key === 'pitch'} aria-describedby={`voice-${key}-hint`} className="w-full accent-accent-500 disabled:opacity-35" />
                        <OptionHint id={`voice-${key}-hint`}>{hint}</OptionHint>
                      </label>
                    ))}
                  </div>

                  {draft.engine === 'kokoro' && (
                    <p className="text-xs text-slate-400">{t('voiceCfg.kokoroRateNote')}</p>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <label>
                      <span className={labelClass}>{t('voiceCfg.filter')}</span>
                      <select value={draft.filter_mode} onChange={(event) => update('filter_mode', event.target.value as TtsFilterMode)} className={fieldClass} aria-describedby="voice-filter-hint">
                        <option value="all">{t('voiceCfg.filterAll')}</option>
                        <option value="dialogue_only">{t('voiceCfg.filterDialogue')}</option>
                        <option value="strip_actions">{t('voiceCfg.filterActions')}</option>
                      </select>
                      <OptionHint id="voice-filter-hint">{t('voiceCfg.filterHint')}</OptionHint>
                    </label>
                    {(target?.id ?? activeCharacter?.id) !== STAGE_NARRATOR_VOICE_ID && (
                      <label className="sm:col-span-2 flex items-start gap-2 text-sm text-slate-200">
                        <input
                          type="checkbox"
                          checked={draft.narrator_for_actions}
                          onChange={(event) => update('narrator_for_actions', event.target.checked)}
                          aria-describedby="voice-narrator-hint"
                          className="mt-1"
                          data-narrator-for-actions
                        />
                        <span>
                          {t('voiceCfg.narratorForActions')}
                          <OptionHint id="voice-narrator-hint">{t('voiceCfg.narratorForActionsHint')}</OptionHint>
                          <button
                            type="button"
                            onClick={() => setShowNarrator(true)}
                            className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                            data-narrator-voice-button
                          >
                            <Mic className="h-3.5 w-3.5" />
                            {t('voiceCfg.narratorVoiceButton')}
                          </button>
                        </span>
                      </label>
                    )}
                    {showNarrator && (
                      <CharacterVoiceModal
                        target={{ id: STAGE_NARRATOR_VOICE_ID, name: t('stage.narratorVoice') }}
                        onClose={() => setShowNarrator(false)}
                      />
                    )}
                    {expertMode && (
                      <label>
                        <span className={labelClass}>{t('voiceCfg.customRegex')}</span>
                        <input value={draft.custom_regex} onChange={(event) => update('custom_regex', event.target.value)} className={fieldClass} placeholder="\[System:.*?\]" aria-describedby="voice-regex-hint" />
                        <OptionHint id="voice-regex-hint">{t('voiceCfg.customRegexHint')}</OptionHint>
                      </label>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {tab === 'effects' && (
            <VoiceEffectsPanel value={draft.effects} onChange={(effects) => update('effects', effects ?? undefined)} />
          )}

          {tab === 'stt' && (
            <SttTab
              config={draft}
              stt={draft.stt}
              onStt={updateStt}
              inputDevices={inputDevices}
              onRefreshDevices={() => void refreshDevices()}
              speakerName={target?.name ?? activeCharacter?.card.data.name ?? t('voiceCfg.characterFallback')}
            />
          )}

          {tab === 'rvc' && <RvcTab rvc={draft.rvc} onRvc={updateRvc} />}

          {error && <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200 break-words">{error}</div>}
        </div>

        <div className="p-4 border-t border-slate-800 flex justify-between bg-slate-900">
          <button onClick={() => void handleTest()} disabled={draft.engine === 'disabled' || isTesting} className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg disabled:opacity-50">
            <Play className="w-4 h-4" />{isTesting ? t('voiceCfg.testing') : t('voiceCfg.test')}
          </button>
          <div className="flex flex-wrap justify-end gap-3">
            {canBeDefault && (
              <button
                type="button"
                onClick={() => void saveAsDefault()}
                title={t('voiceCfg.saveAsDefaultHint')}
                data-voice-save-default
                className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg"
              >
                <Users className="w-4 h-4" />{t('voiceCfg.saveAsDefault')}
              </button>
            )}
            {!embedded && <button onClick={onClose} className="px-4 py-2 hover:bg-slate-800 text-slate-300 rounded-lg">{t('common.cancel')}</button>}
            {!autoSave && (
              <button onClick={() => void handleSave()} className="flex items-center gap-2 px-4 py-2 bg-accent-600 hover:bg-accent-500 text-white rounded-lg shadow-lg shadow-accent-500/20"><Save className="w-4 h-4" />{t('voiceCfg.save')}</button>
            )}
          </div>
        </div>
      </div>
  );
  if (embedded) return panel;
  return (
    <ModalOverlay onClose={onClose ?? (() => undefined)} aria-labelledby="voice-config-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      {panel}
    </ModalOverlay>
  );
}
