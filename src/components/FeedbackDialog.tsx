import { useEffect, useMemo, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Bug, Check, Copy, ExternalLink, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { api } from '../services/api';
import { useStoreFields } from '../store/useAppStore';
import type { LogEntry } from '../types';
import { feedbackBody, feedbackIssueUrl } from '../utils/feedbackReport';
import { ModalOverlay } from './ui/ModalOverlay';

/**
 * "Report a problem": a GitHub issue prefilled with version, system, GPU and AI in use, and on
 * request the last warnings from the log. Everything that is sent is shown first; user folders
 * and keys are blacked out.
 */
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { hardware, fetchHardware, selectedBackend, serverConfig, cloudProvider, cloudModel } = useStoreFields(
    'hardware', 'fetchHardware', 'selectedBackend', 'serverConfig', 'cloudProvider', 'cloudModel'
  );
  const [version, setVersion] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [includeLogs, setIncludeLogs] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getVersion().then(setVersion).catch(() => setVersion('?'));
    api.getAppLogs(300).then((list) => setLogs(list ?? [])).catch(() => setLogs([]));
    if (!hardware) void fetchHardware();
    // Once on opening.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const backend = selectedBackend === 'cloud'
    ? `cloud · ${cloudProvider}${cloudModel ? ` · ${cloudModel}` : ''}`
    : `local · ${serverConfig.model_path.split(/[\\/]/).pop() || '–'}`;
  const body = useMemo(
    () => feedbackBody({ version, hardware, backend, logs }, includeLogs),
    [version, hardware, backend, logs, includeLogs]
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the text stays visible to copy by hand */
    }
  };

  return (
    <ModalOverlay
      onClose={onClose}
      closeOnBackdrop
      aria-labelledby="feedback-title"
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-panel ui-panel shadow-2xl" data-feedback-dialog>
        <header className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <h2 id="feedback-title" className="flex items-center gap-2 text-lg font-bold text-slate-100">
            <Bug className="h-5 w-5 text-accent-400" />
            {t('feedback.title')}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto space-y-4 px-5 py-4 text-sm">
          <p className="text-slate-300">{t('feedback.intro')}</p>
          <label className="flex items-start gap-2 text-slate-300">
            <input
              type="checkbox"
              id="feedback-include-logs"
              aria-describedby="feedback-logs-hint"
              checked={includeLogs}
              onChange={(e) => setIncludeLogs(e.target.checked)}
              className="mt-0.5 accent-accent-500"
            />
            <span>
              {t('feedback.includeLogs')}
              <span id="feedback-logs-hint" className="block text-xs text-slate-400">{t('feedback.includeLogsHint')}</span>
            </span>
          </label>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-300">{t('feedback.preview')}</p>
            <pre
              className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-800 bg-app p-3 font-mono text-[11px] text-slate-300"
              data-feedback-body
            >
              {body}
            </pre>
          </div>
          <p className="text-xs text-slate-400">{t('feedback.accountHint')}</p>
        </div>
        <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-800 px-5 py-3">
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? t('common.copied') : t('common.copy')}
          </button>
          <button
            type="button"
            data-feedback-open
            onClick={() => void openUrl(feedbackIssueUrl(t('feedback.issueTitle'), body))}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent-600 px-3 py-2 text-xs font-medium text-white hover:bg-accent-500"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {t('feedback.openIssue')}
          </button>
        </footer>
      </div>
    </ModalOverlay>
  );
}
