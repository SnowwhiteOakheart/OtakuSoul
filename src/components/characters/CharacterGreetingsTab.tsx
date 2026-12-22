import { useId } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from '../../i18n';

interface CharacterGreetingsTabProps {
  firstMes: string;
  setFirstMes: (text: string) => void;
  greetings: string[];
  setGreetings: (greetings: string[]) => void;
  draft: string;
  setDraft: (text: string) => void;
}

/** Editor tab: the first message and the other greetings. The unsent draft lives in the editor, so a look at another tab keeps it. */
export const CharacterGreetingsTab = ({ firstMes, setFirstMes, greetings, setGreetings, draft, setDraft }: CharacterGreetingsTabProps) => {
  const { t } = useTranslation();
  const fieldId = useId();
  const handleAddGreeting = () => {
    if (!draft.trim()) return;
    setGreetings([...greetings, draft.trim()]);
    setDraft('');
  };

  const handleRemoveGreeting = (index: number) => {
    setGreetings(greetings.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-semibold text-slate-300 mb-1" htmlFor={`${fieldId}-firstMessage`}>
          {t('editor.firstMessage')}
        </label>
        <textarea
          id={`${fieldId}-firstMessage`}
          rows={4}
          value={firstMes}
          onChange={(e) => setFirstMes(e.target.value)}
          placeholder={t('editor.firstMessagePlaceholder')}
          aria-describedby={`${fieldId}-macrosHint`}
          className="w-full px-3 py-2 bg-app border border-slate-800 rounded-xl text-slate-200 placeholder-slate-500 focus:outline-hidden focus:border-accent-500 resize-y"
        />
        <p id={`${fieldId}-macrosHint`} className="mt-1 text-xs text-slate-500">{t('editor.macrosHint')}</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-300 mb-2">
          {t('editor.altGreetings', { count: greetings.length })}
        </label>
        <div className="space-y-2 mb-3">
          {greetings.map((greeting, idx) => (
            <div
              key={idx}
              className="p-3 bg-app border border-slate-800 rounded-xl flex items-start justify-between gap-3 text-xs"
            >
              <span className="text-slate-300 flex-1 whitespace-pre-wrap">{greeting}</span>
              <button
                type="button"
                onClick={() => handleRemoveGreeting(idx)}
                title={t('editor.removeGreeting')}
                aria-label={t('editor.removeGreeting')}
                className="text-slate-400 hover:text-rose-400 p-1 rounded"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <textarea
            rows={2}
            aria-label={t('editor.altGreetingPlaceholder')}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('editor.altGreetingPlaceholder')}
            className="flex-1 px-3 py-2 bg-app border border-slate-800 rounded-xl text-slate-200 text-xs placeholder-slate-500 focus:outline-hidden focus:border-accent-500 resize-y"
          />
          <button
            type="button"
            onClick={handleAddGreeting}
            className="px-4 bg-accent-600/30 hover:bg-accent-600/50 text-accent-300 border border-accent-500/40 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t('editor.add')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
