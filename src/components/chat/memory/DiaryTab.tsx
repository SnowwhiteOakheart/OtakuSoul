import { useEffect, useState } from 'react';
import { useAppStore, useStoreFields } from '../../../store/useAppStore';
import { memoryCharacter, memoryId } from '../../../utils/groupChat';
import { api } from '../../../services/api';
import type { DiaryEntry } from '../../../types';
import { translate, useTranslation } from '../../../i18n';
import { toast } from '../../ui/feedback';
import { errorMessage } from '../../../utils/errors';
import { BookHeart, CalendarDays, Moon, Sparkles } from 'lucide-react';
import { writeJournal } from '../../../hooks/useJournal';
import { dayPeriod, monthPeriod } from '../../../utils/journal';
import { Illustration } from '../../ui/Illustration';

/** One diary entry; `found` marks the one a search led to. */
const DiaryCard = ({ entry, found = false }: { entry: DiaryEntry; found?: boolean }) => {
  const { t } = useTranslation();
  return (
    <div
      data-testid={found ? 'diary-found' : undefined}
      // A search hit scrolls into view once it is shown.
      ref={found ? (node) => node?.scrollIntoView({ block: 'nearest' }) : undefined}
      className={`p-3.5 rounded-xl border space-y-1.5 ${
        found ? 'bg-accent-950/30 border-accent-500/60' : 'bg-slate-800/30 border-slate-700/60'
      }`}
    >
      {found && <p className="text-[11px] font-semibold uppercase tracking-wide text-accent-300">{t('palette.foundEntry')}</p>}
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          {entry.kind === 'evening' && <Moon className="w-3.5 h-3.5 text-sky-300" aria-label={t('journal.kindEvening')} />}
          {entry.kind === 'monthly' && <CalendarDays className="w-3.5 h-3.5 text-amber-300" aria-label={t('journal.kindMonthly')} />}
          {entry.title}
        </h4>
        <span className="text-[11px] px-2 py-0.5 rounded-full bg-accent2-900/40 text-accent2-300 border border-accent2-500/30">
          {entry.mood}
        </span>
      </div>
      <p className="text-xs text-slate-300 italic leading-relaxed whitespace-pre-wrap">
        "{entry.entry_text}"
      </p>
    </div>
  );
};

interface DiaryTabProps {
  /** A diary entry a search led to: shown on top, also when it is older than the latest ones. */
  focusId?: number | null;
}

export const DiaryTab = ({ focusId = null }: DiaryTabProps) => {
  const { t } = useTranslation();
  const {
    activeCharacter, cognitiveOverview, memoryOverviewError, isMemoryLoading, addManualDiary, generateManualDiary,
  } = useStoreFields(
    'activeCharacter', 'cognitiveOverview', 'memoryOverviewError', 'isMemoryLoading', 'addManualDiary', 'generateManualDiary',
  );

  const shown = useAppStore(memoryCharacter) ?? activeCharacter;
  const charName = shown?.card.data.name ?? '';
  const [newDiaryTitle, setNewDiaryTitle] = useState('');
  const [newDiaryText, setNewDiaryText] = useState('');
  const [newDiaryMood, setNewDiaryMood] = useState('Reflective');
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [journalBusy, setJournalBusy] = useState<'evening' | 'monthly' | null>(null);
  // Written by hand only for the open chat's character (the journal reads its chats).
  const journalAvailable = !!shown && shown.id === activeCharacter?.id;
  const shownMemoryId = useAppStore(memoryId);
  // The entry a search led to, with the request it answers (an older answer is not shown).
  const [found, setFound] = useState<{ key: string; entry: DiaryEntry | null } | null>(null);
  const foundKey = focusId != null && shownMemoryId ? `${shownMemoryId}:${focusId}` : null;
  useEffect(() => {
    if (focusId == null || !shownMemoryId || !foundKey) return;
    let current = true;
    api.getDiaryEntry(shownMemoryId, focusId)
      .then((entry) => { if (current) setFound({ key: foundKey, entry }); })
      .catch(() => { if (current) setFound({ key: foundKey, entry: null }); });
    return () => { current = false; };
  }, [focusId, shownMemoryId, foundKey]);
  const foundEntry = found && found.key === foundKey ? found.entry : null;

  /** Writes (or rewrites) today's reflection or this month's review so far. */
  const handleJournal = async (kind: 'evening' | 'monthly') => {
    if (journalBusy) return;
    setJournalBusy(kind);
    try {
      const now = new Date();
      const outcome = await writeJournal(kind === 'evening' ? dayPeriod(now) : monthPeriod(now, 0), true);
      if (outcome?.status === 'written') toast.success(translate('memory.diaryGenerated'));
      else if (outcome?.status === 'empty') toast.info(translate(kind === 'evening' ? 'journal.nothingToday' : 'journal.nothingThisMonth'));
    } catch (error) {
      toast.error(translate('memory.saveFailed', { error: errorMessage(error) }));
    } finally {
      setJournalBusy(null);
    }
  };

  const handleAddDiary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDiaryTitle.trim() || !newDiaryText.trim() || isSaving) return;
    setIsSaving(true);
    try {
      await addManualDiary(newDiaryTitle.trim(), newDiaryText.trim(), newDiaryMood);
      setNewDiaryTitle('');
      setNewDiaryText('');
      toast.success(translate('memory.diarySaved'));
    } catch (error) {
      toast.error(translate('memory.saveFailed', { error: errorMessage(error) }));
    } finally {
      setIsSaving(false);
    }
  };

  const handleGenerateDiary = async () => {
    if (isGenerating) return;
    setIsGenerating(true);
    try {
      const entry = await generateManualDiary();
      if (entry) toast.success(translate('memory.diaryGenerated'));
    } catch (error) {
      toast.error(translate('memory.saveFailed', { error: errorMessage(error) }));
    } finally {
      setIsGenerating(false);
    }
  };

  return (
      <div className="space-y-4">
        <div className="flex items-center justify-between p-3 rounded-xl bg-accent2-950/20 border border-accent2-900/40">
          <div className="text-xs text-accent2-300 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-accent2-400" />
            {t('memory.diaryIntro')}
          </div>
          <button
            onClick={handleGenerateDiary}
            disabled={isGenerating}
            className="px-3 py-1 rounded-lg bg-accent2-600 hover:bg-accent2-500 text-white text-xs font-semibold transition"
          >
            {t('memory.generateDiary')}
          </button>
        </div>
        {journalAvailable && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void handleJournal('evening')} disabled={!!journalBusy}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs disabled:opacity-50">
              <Moon className="w-3.5 h-3.5" />
              {journalBusy === 'evening' ? t('memory.loading') : t('journal.writeEvening')}
            </button>
            <button type="button" onClick={() => void handleJournal('monthly')} disabled={!!journalBusy}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs disabled:opacity-50">
              <CalendarDays className="w-3.5 h-3.5" />
              {journalBusy === 'monthly' ? t('memory.loading') : t('journal.writeMonthly')}
            </button>
          </div>
        )}

        <form
          onSubmit={handleAddDiary}
          className="p-3.5 rounded-xl bg-slate-800/50 border border-slate-700/70 space-y-2.5"
        >
          <fieldset disabled={isSaving} className="space-y-2.5">
            <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <BookHeart className="w-3.5 h-3.5 text-accent2-400" />
              {t('memory.writeDiary')}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newDiaryTitle}
                onChange={(e) => setNewDiaryTitle(e.target.value)}
                placeholder={t('memory.diaryTitlePlaceholder')}
                aria-label={t('memory.diaryTitlePlaceholder')}
                className="flex-1 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-200 focus:outline-hidden focus:border-accent-500"
              />
              <select
                aria-label={t('memory.mood')}
                value={newDiaryMood}
                onChange={(e) => setNewDiaryMood(e.target.value)}
                className="bg-slate-900 border border-slate-700 text-xs text-slate-300 rounded px-2 py-1.5 focus:outline-hidden"
              >
                {(['Reflective', 'Happy', 'Melancholy', 'Flustered', 'Excited'] as const).map((mood) => (
                  <option key={mood} value={mood}>
                    {t(`memory.mood.${mood}`)}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={newDiaryText}
              onChange={(e) => setNewDiaryText(e.target.value)}
              placeholder={t('memory.diaryTextPlaceholder', { name: charName })}
              aria-label={t('memory.writeDiary')}
              className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-200 focus:outline-hidden focus:border-accent-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-accent2-600 hover:bg-accent2-500 text-white text-xs font-semibold"
            >
              {isSaving ? t('common.saving') : t('memory.saveDiary')}
            </button>
          </fieldset>
        </form>

        <div className="space-y-3">
          {/* An entry among the latest is marked there; an older one is shown on top. */}
          {foundEntry && !cognitiveOverview?.recent_diary.some((entry) => entry.id === foundEntry.id) && (
            <DiaryCard entry={foundEntry} found />
          )}
          {cognitiveOverview?.recent_diary.map((entry) => (
            <DiaryCard key={entry.id} entry={entry} found={entry.id === foundEntry?.id} />
          ))}

          {!memoryOverviewError && !isMemoryLoading && (!cognitiveOverview?.recent_diary ||
            cognitiveOverview.recent_diary.length === 0) && (
            <div className="flex flex-col items-center gap-2 p-8 text-center text-xs text-slate-400 italic">
              <Illustration name="empty-memory" className="h-24 w-24" />
              {t('memory.diaryEmpty')}
            </div>
          )}
        </div>
      </div>
  );
};
