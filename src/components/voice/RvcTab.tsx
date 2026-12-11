import { useTranslation } from '../../i18n';
import type { VoiceConfig } from '../../types';
import { fieldClass, labelClass } from './voiceForm';

type Rvc = VoiceConfig['rvc'];

/** The voice dialog's tab "RVC" (expert mode): an external voice conversion after the voice. */
export function RvcTab({ rvc, onRvc }: { rvc: Rvc; onRvc: <K extends keyof Rvc>(key: K, value: Rvc[K]) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-app/50 p-3">
        <span><span className="block text-sm text-slate-200">{t('voiceCfg.rvcTitle')}</span><span className="block text-xs text-slate-400">{t('voiceCfg.rvcText')}</span></span>
        <input type="checkbox" checked={rvc.enabled} onChange={(event) => onRvc('enabled', event.target.checked)} className="w-4 h-4 accent-accent-500" />
      </label>
      {rvc.enabled && (
        <>
          <p className="text-xs text-slate-400">{t('voiceCfg.rvcContract')}</p>
          <label><span className={labelClass}>{t('voiceCfg.rvcEndpoint')}</span><input value={rvc.endpoint} onChange={(event) => onRvc('endpoint', event.target.value)} className={fieldClass} placeholder="http://localhost:7865/v1/voice-conversion" /></label>
          <div className="grid sm:grid-cols-2 gap-4">
            <label><span className={labelClass}>{t('voiceCfg.rvcModel')}</span><input value={rvc.model} onChange={(event) => onRvc('model', event.target.value)} className={fieldClass} /></label>
            <label><span className={labelClass}>{t('voiceCfg.apiKeyOptional')}</span><input type="password" value={rvc.api_key} onChange={(event) => onRvc('api_key', event.target.value)} className={fieldClass} /></label>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <label><span className={`${labelClass} flex justify-between`}><span>{t('voiceCfg.rvcPitch')}</span><span>{rvc.pitch}</span></span><input type="range" min="-24" max="24" value={rvc.pitch} onChange={(event) => onRvc('pitch', Number(event.target.value))} className="w-full accent-accent-500" /></label>
            <label><span className={`${labelClass} flex justify-between`}><span>{t('voiceCfg.rvcIndexRate')}</span><span>{rvc.index_rate.toFixed(2)}</span></span><input type="range" min="0" max="1" step="0.05" value={rvc.index_rate} onChange={(event) => onRvc('index_rate', Number(event.target.value))} className="w-full accent-accent-500" /></label>
            <label><span className={`${labelClass} flex justify-between`}><span>{t('voiceCfg.rvcProtect')}</span><span>{rvc.protect.toFixed(2)}</span></span><input type="range" min="0" max="0.5" step="0.01" value={rvc.protect} onChange={(event) => onRvc('protect', Number(event.target.value))} className="w-full accent-accent-500" /></label>
          </div>
        </>
      )}
    </>
  );
}
