import { FileUp, Server, ScrollText } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { useStoreFields } from '../../store/useAppStore';

const INPUT =
  'w-full bg-app border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 font-mono focus:outline-hidden focus:border-accent-500';
const TOOL_BUTTON =
  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800/60 hover:bg-slate-800 text-slate-200 text-sm transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400';

/** Context sizes offered for a cloud model; the provider's limit is the user's to know. */
const CONTEXT_SIZES = [8192, 16384, 32768, 65536, 131072, 200000];

/** Endpoint and context of the cloud connection, shown to pros on the model page. */
export const ProCloudFields = () => {
  const { t } = useTranslation();
  const { cloudEndpoint, setCloudEndpoint, cloudContextTokens, setCloudContextTokens } = useStoreFields(
    'cloudEndpoint',
    'setCloudEndpoint',
    'cloudContextTokens',
    'setCloudContextTokens',
  );
  const sizes = CONTEXT_SIZES.includes(cloudContextTokens) ? CONTEXT_SIZES : [...CONTEXT_SIZES, cloudContextTokens].sort((a, b) => a - b);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]" data-pro-cloud>
      <div className="space-y-1.5">
        <label htmlFor="onboarding-endpoint" className="text-xs font-medium text-slate-300">
          {t('onboarding.proEndpointLabel')}
        </label>
        <input
          id="onboarding-endpoint"
          type="url"
          value={cloudEndpoint}
          onChange={(e) => setCloudEndpoint(e.target.value.trim())}
          className={INPUT}
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="onboarding-context" className="text-xs font-medium text-slate-300">
          {t('onboarding.proContextLabel')}
        </label>
        <select
          id="onboarding-context"
          value={cloudContextTokens}
          onChange={(e) => setCloudContextTokens(Number(e.target.value))}
          className={INPUT}
        >
          {sizes.map((size) => (
            <option key={size} value={size}>
              {size.toLocaleString()}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

/** Shortcuts for pros: each closes the wizard and opens the place. */
export const ProTools = ({ onImportCards, onServer, onPresets }: { onImportCards: () => void; onServer: () => void; onPresets: () => void }) => {
  const { t } = useTranslation();
  return (
    <fieldset className="space-y-2" data-pro-tools>
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{t('onboarding.proTools')}</legend>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onImportCards} className={TOOL_BUTTON}>
          <FileUp className="h-4 w-4" />
          {t('onboarding.proImportCards')}
        </button>
        <button type="button" onClick={onServer} className={TOOL_BUTTON}>
          <Server className="h-4 w-4" />
          {t('onboarding.proServerSettings')}
        </button>
        <button type="button" onClick={onPresets} className={TOOL_BUTTON}>
          <ScrollText className="h-4 w-4" />
          {t('onboarding.proPresets')}
        </button>
      </div>
    </fieldset>
  );
};
