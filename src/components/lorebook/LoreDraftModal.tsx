import { useState } from 'react';
import { Loader2, Wand2, X } from 'lucide-react';
import { api } from '../../services/api';
import { useAppStore } from '../../store/useAppStore';
import { llmTarget } from '../../store/helpers';
import { useTranslation } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import { ModalOverlay } from '../ui/ModalOverlay';
import { lorebookDraftPrompt, parseLorebookDraft } from '../../services/contentDrafts';
import type { LorebookEntry } from '../../types';

/**
 * Lorebook entries from a short idea: the chat model drafts them, the user picks which to keep;
 * they join the open lorebook unsaved, to edit like any other entry.
 */
export function LoreDraftModal({ existing, onAdd, onClose }: {
  existing: string[];
  onAdd: (entries: LorebookEntry[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<LorebookEntry[]>([]);
  const [chosen, setChosen] = useState<Set<number>>(new Set());

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const state = useAppStore.getState();
      await state.ensureLocalAi();
      const text = await api.quickReply({ ...llmTarget(state), ...lorebookDraftPrompt(idea, state.replyLanguage || 'Deutsch', existing) });
      const entries = parseLorebookDraft(text);
      if (entries.length === 0) setError(t('loreDraft.unusable'));
      setDrafts(entries);
      setChosen(new Set(entries.map((_, i) => i)));
    } catch (e) {
      setError(t('loreDraft.failed', { error: errorMessage(e) }));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (index: number) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  return (
    <ModalOverlay onClose={onClose} aria-labelledby="lore-draft-title" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-panel ui-panel p-5 space-y-4 text-sm text-slate-200 shadow-2xl" data-lore-draft>
        <div className="flex items-center justify-between gap-2">
          <h2 id="lore-draft-title" className="flex items-center gap-2 text-lg font-bold text-slate-100">
            <Wand2 className="w-5 h-5 text-indigo-400" /> {t('loreDraft.title')}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-1 rounded-lg text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <label htmlFor="lore-draft-idea" className="block text-xs text-slate-300">{t('loreDraft.ideaLabel')}</label>
        <textarea
          id="lore-draft-idea"
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          placeholder={t('loreDraft.ideaPlaceholder')}
          aria-describedby="lore-draft-hint"
          className="w-full min-h-24 rounded-lg border border-slate-700 bg-app px-3 py-2 text-sm text-slate-100"
        />
        <p id="lore-draft-hint" className="text-xs text-slate-400">{t('loreDraft.hint')}</p>
        <button
          type="button"
          onClick={() => void generate()}
          disabled={busy || !idea.trim()}
          data-lore-draft-generate
          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
          {busy ? t('loreDraft.generating') : drafts.length > 0 ? t('loreDraft.again') : t('loreDraft.generate')}
        </button>
        {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
        {drafts.length > 0 && (
          <ul className="space-y-2" aria-label={t('loreDraft.results')}>
            {drafts.map((entry, i) => (
              <li key={`${entry.name}-${i}`} className="rounded-xl border border-slate-800 bg-app p-3">
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={chosen.has(i)} onChange={() => toggle(i)} className="mt-1" data-lore-draft-entry={entry.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-100">{entry.name}</span>
                    <span className="block text-[11px] text-indigo-300">{entry.key.join(', ')}</span>
                    <span className="block text-xs text-slate-300">{entry.content}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700">
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={chosen.size === 0}
            onClick={() => onAdd(drafts.filter((_, i) => chosen.has(i)))}
            data-lore-draft-add
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {t('loreDraft.add', { count: chosen.size })}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
