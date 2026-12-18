import { useEffect, useState } from 'react';
import { AppWindow, Eye, Video, X } from 'lucide-react';
import { api } from '../../services/api';
import { useTranslation, type TranslationKey } from '../../i18n';
import type { CallLook, CallLookState, LookWindow } from './useCallLook';

/** Chooses what the character may see in the call: an open window or one webcam photo. */
export function CallLookPanel({ onPick, className }: { onPick: (target: LookWindow | 'webcam') => void; className?: string }) {
  const { t } = useTranslation();
  const [windows, setWindows] = useState<LookWindow[] | null>(null);
  useEffect(() => {
    let live = true;
    void api.listLookWindows().catch(() => []).then((list) => {
      if (live) setWindows(list);
    });
    return () => {
      live = false;
    };
  }, []);
  const entry = 'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-100 hover:bg-slate-700';
  return (
    <div
      role="group"
      aria-label={t('voice.look.title')}
      data-call-look-panel
      className={`rounded-xl border border-slate-600 bg-slate-900 p-2 shadow-2xl ${className ?? ''}`}
    >
      <p className="px-3 py-1 text-xs text-slate-300">{t('voice.look.hint')}</p>
      <button type="button" className={entry} onClick={() => onPick('webcam')} data-call-look-webcam>
        <Video className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden /> {t('voice.look.webcam')}
      </button>
      <div className="max-h-48 overflow-y-auto">
        {windows?.map((w) => (
          <button key={w.id} type="button" className={entry} title={w.title} onClick={() => onPick(w)} data-call-look-window={w.title}>
            <AppWindow className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden /> <span className="truncate">{w.title}</span>
          </button>
        ))}
      </div>
      {windows?.length === 0 && <p className="px-3 py-1 text-xs text-slate-400">{t('voice.look.noWindows')}</p>}
    </div>
  );
}

const PHASES: Record<CallLookState['phase'], TranslationKey> = {
  asking: 'voice.look.asking',
  ready: 'voice.look.ready',
  seeing: 'voice.look.seeing',
};

/** Says plainly what the character sees or will see with the next sentence, and takes it back. */
export function CallLookBadge({ look }: { look: CallLook }) {
  const { t } = useTranslation();
  const { state, trouble } = look;
  if (!state) return trouble ? <p role="alert" className="max-w-sm text-center text-xs text-amber-300" data-call-look-trouble>{trouble}</p> : null;
  const Icon = state.kind === 'webcam' ? Video : Eye;
  const what = state.kind === 'webcam' ? t('voice.look.photo') : state.title ?? '';
  return (
    <div
      role="status"
      data-call-look={state.phase}
      className="flex max-w-sm items-center gap-2 rounded-full bg-black/80 px-3 py-1 text-xs text-white ring-2 ring-rose-400"
    >
      <Icon className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden />
      <span className="truncate">{t(PHASES[state.phase], { what })}</span>
      {state.phase !== 'seeing' && (
        <button type="button" onClick={look.drop} aria-label={t('voice.look.drop')} title={t('voice.look.drop')} data-call-look-drop className="rounded-full p-0.5 hover:bg-slate-700">
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}
