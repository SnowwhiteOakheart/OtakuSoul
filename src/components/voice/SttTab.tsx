import { open } from '@tauri-apps/plugin-dialog';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from '../../i18n';
import type { SttEngine, VoiceConfig } from '../../types';
import { MicCheck } from './MicCheck';
import { WhisperModelDownload } from './WhisperModelDownload';
import { fieldClass, labelClass } from './voiceForm';

type Stt = VoiceConfig['stt'];

interface SttTabProps {
  /** The whole voice (the microphone check plays it back). */
  config: VoiceConfig;
  stt: Stt;
  onStt: <K extends keyof Stt>(key: K, value: Stt[K]) => void;
  inputDevices: MediaDeviceInfo[];
  onRefreshDevices: () => void;
  /** Who answers in the microphone check. */
  speakerName: string;
}

/** The voice dialog's tab "Spracherkennung": engine, microphone, whisper model, listening. */
export function SttTab({ config, stt, onStt, inputDevices, onRefreshDevices, speakerName }: SttTabProps) {
  const { t } = useTranslation();
  const selectWhisperModel = async () => {
    const selected = await open({
      multiple: false,
      directory: false,
      filters: [{ name: 'whisper.cpp Modell', extensions: ['bin', 'ggml', 'gguf'] }],
    });
    if (typeof selected === 'string') onStt('whisper_model_path', selected);
  };

  return (
    <>
      <div className="grid sm:grid-cols-2 gap-4">
        <label>
          <span className={labelClass}>{t('voiceCfg.sttEngine')}</span>
          <select value={stt.engine} onChange={(event) => onStt('engine', event.target.value as SttEngine)} className={fieldClass}>
            <option value="disabled">{t('voiceCfg.disabled')}</option>
            <option value="native_whisper">{t('voiceCfg.nativeWhisper')}</option>
            <option value="openai">{t('voiceCfg.openaiStt')}</option>
          </select>
        </label>
        <label>
          <span className={labelClass}>{t('voiceCfg.microphone')}</span>
          <div className="flex gap-2">
            <select value={stt.input_device_id} onChange={(event) => onStt('input_device_id', event.target.value)} className={fieldClass}>
              <option value="">{t('voiceCfg.systemDefault')}</option>
              {inputDevices.map((device, index) => (
                <option key={device.deviceId} value={device.deviceId}>{device.label || t('voiceCfg.micN', { n: index + 1 })}</option>
              ))}
            </select>
            <button onClick={onRefreshDevices} className="px-3 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800" title={t('voiceCfg.refreshDevices')}><RefreshCw className="w-4 h-4" /></button>
          </div>
        </label>
      </div>

      {stt.engine === 'native_whisper' && (
        <label>
          <span className={labelClass}>{t('voiceCfg.whisperModel')}</span>
          <div className="flex gap-2">
            <input value={stt.whisper_model_path} onChange={(event) => onStt('whisper_model_path', event.target.value)} className={fieldClass} placeholder="ggml-small.bin" />
            <button onClick={() => void selectWhisperModel()} className="px-3 rounded-lg border border-accent-500/40 text-accent-200 hover:bg-accent-950/40">{t('voiceCfg.choose')}</button>
          </div>
          <WhisperModelDownload current={stt.whisper_model_path} onPick={(path) => onStt('whisper_model_path', path)} />
        </label>
      )}

      {stt.engine === 'openai' && (
        <div className="space-y-4 rounded-lg border border-slate-800 bg-app/40 p-4">
          <p className="text-xs text-slate-400">{t('voiceCfg.sttText')}</p>
          <label><span className={labelClass}>{t('voiceCfg.sttEndpoint')}</span><input value={stt.endpoint} onChange={(event) => onStt('endpoint', event.target.value)} className={fieldClass} /></label>
          <div className="grid sm:grid-cols-2 gap-4">
            <label><span className={labelClass}>{t('voiceCfg.model')}</span><input value={stt.model} onChange={(event) => onStt('model', event.target.value)} className={fieldClass} /></label>
            <label><span className={labelClass}>{t('voiceCfg.apiKeyOptional')}</span><input type="password" value={stt.api_key} onChange={(event) => onStt('api_key', event.target.value)} className={fieldClass} /></label>
          </div>
        </div>
      )}

      {stt.engine !== 'disabled' && (
        <>
          <div className="grid sm:grid-cols-2 gap-4">
            <label><span className={labelClass}>{t('voiceCfg.sttLanguage')}</span><input value={stt.language} onChange={(event) => onStt('language', event.target.value)} className={fieldClass} placeholder="de" /></label>
            <label><span className={labelClass}>{t('voiceCfg.sttPrompt')}</span><input value={stt.prompt} onChange={(event) => onStt('prompt', event.target.value)} className={fieldClass} placeholder={t('voiceCfg.sttPromptPlaceholder')} /></label>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <label><span className={`${labelClass} flex justify-between`}><span>{t('voiceCfg.vad')}</span><span>{stt.vad_threshold.toFixed(3)}</span></span><input type="range" min="0.005" max="0.12" step="0.005" value={stt.vad_threshold} onChange={(event) => onStt('vad_threshold', Number(event.target.value))} className="w-full accent-cyan-500" /></label>
            <label><span className={`${labelClass} flex justify-between`}><span>{t('voiceCfg.vadSilence')}</span><span>{stt.vad_silence_ms} ms</span></span><input type="range" min="300" max="2500" step="100" value={stt.vad_silence_ms} onChange={(event) => onStt('vad_silence_ms', Number(event.target.value))} className="w-full accent-cyan-500" /></label>
          </div>
          <p className="text-xs text-slate-400">{t('voiceCfg.vadText')}</p>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-app/50 p-3">
            <span>
              <span className="block text-sm text-slate-200">{t('voiceCfg.bargeIn')}</span>
              <span className="block text-xs text-slate-400">{t('voiceCfg.bargeInText')}</span>
            </span>
            <input
              id="setting-barge-in"
              type="checkbox"
              checked={stt.barge_in !== false}
              onChange={(event) => onStt('barge_in', event.target.checked)}
              className="w-4 h-4 accent-cyan-500"
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-app/50 p-3">
            <span>
              <span className="block text-sm text-slate-200">{t('voiceCfg.speechModel')}</span>
              <span className="block text-xs text-slate-400">{t('voiceCfg.speechModelText')}</span>
            </span>
            <input
              id="setting-speech-model"
              type="checkbox"
              checked={stt.speech_model !== false}
              onChange={(event) => onStt('speech_model', event.target.checked)}
              className="w-4 h-4 accent-cyan-500"
            />
          </label>
        </>
      )}

      <MicCheck
        config={config}
        speakerName={speakerName}
        onThreshold={(value) => onStt('vad_threshold', value)}
      />
    </>
  );
}
