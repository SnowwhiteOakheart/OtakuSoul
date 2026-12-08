import React, { useState, useEffect } from 'react';
import { readDraft, writeDraft } from '../../utils/drafts';
import { createPortal } from 'react-dom';
import type { PsychologyState, RelationshipState } from '../../types';
import { useAppStore, useStoreFields } from '../../store/useAppStore';
import { BRANCH_MARK, chatSpeakers, memoryCharacter, memoryId, presentedAs } from '../../utils/groupChat';
import { Brain, X, Heart, RefreshCw, BookHeart, Clock, Sparkles, Bookmark, FileCode, RotateCcw, Sliders, CalendarClock, Network } from 'lucide-react';
import { translate, useTranslation } from '../../i18n';
import { toast } from '../ui/feedback';
import { ModalOverlay } from '../ui/ModalOverlay';
import { PsychologyTab } from './memory/PsychologyTab';
import { RelationshipTab } from './memory/RelationshipTab';
import { MarkdownTab } from './memory/MarkdownTab';
import { MemoriesTab } from './memory/MemoriesTab';
import { DiaryTab } from './memory/DiaryTab';
import { HealingTab } from './memory/HealingTab';
import { MemoryBackupsTab } from './memory/MemoryBackupsTab';
import { IntentionsTab } from './memory/IntentionsTab';
import { AtlasTab } from './memory/AtlasTab';

interface MemoryEditorDraft {
  psychology?: PsychologyState;
  relationship?: RelationshipState;
  psychSaving?: boolean;
  relSaving?: boolean;
  markdown?: Partial<Record<'character' | 'user', string>>;
  markdownPending?: 'save' | 'reload' | null;
}

type MemoryDrafts = Record<string, MemoryEditorDraft>;

/** Unsaved edits survive restarts; running saves/reloads (flags) do not. */
const readMemoryDrafts = (): MemoryDrafts => {
  try {
    const parsed: unknown = JSON.parse(readDraft('memory') ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as MemoryDrafts) : {};
  } catch {
    return {};
  }
};

const storableDrafts = (drafts: MemoryDrafts): MemoryDrafts =>
  Object.fromEntries(
    Object.entries(drafts)
      .map(([key, { psychology, relationship, markdown }]) => {
        const text = markdown && Object.values(markdown).some((v) => v !== undefined) ? markdown : undefined;
        return [key, { psychology, relationship, markdown: text }] as const;
      })
      .filter(([, d]) => d.psychology || d.relationship || d.markdown),
  );

interface CognitiveMemoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CognitiveMemoryDrawer: React.FC<CognitiveMemoryDrawerProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    activeCharacter, activePersona, cognitiveOverview, isMemoryLoading, isReflecting, lastReflectionResult,
    memoryBackups, autoReflectionEnabled, autoReflectionThreshold, setAutoReflectionEnabled,
    setAutoReflectionThreshold, fetchCognitiveOverview, triggerMemoryPipeline, fetchMemoryMarkdown,
    fetchMemoryBackups, memoryOverviewError, memoryReflectionError, memoryOperation, memoryMarkdownError, isMemoryMarkdownLoading,
  } = useStoreFields(
    'activeCharacter', 'activePersona', 'cognitiveOverview', 'isMemoryLoading', 'isReflecting',
    'lastReflectionResult', 'memoryBackups', 'autoReflectionEnabled', 'autoReflectionThreshold',
    'setAutoReflectionEnabled', 'setAutoReflectionThreshold', 'fetchCognitiveOverview',
    'triggerMemoryPipeline', 'fetchMemoryMarkdown', 'fetchMemoryBackups', 'memoryOverviewError', 'memoryReflectionError', 'memoryOperation', 'memoryMarkdownError', 'isMemoryMarkdownLoading',
  );
  const { t } = useTranslation();
  // In a group chat the drawer can show a guest's memory; it starts with the chat's own character.
  const shown = useAppStore(memoryCharacter);
  // A chat branched off with its own memory shows that memory.
  const inBranch = useAppStore((state) => memoryId(state)?.includes(BRANCH_MARK) ?? false);
  const setMemoryCharacter = useAppStore((s) => s.setMemoryCharacter);
  const memoryCharacterId = useAppStore((s) => s.memoryCharacterId);
  const { chatSessions, activeChatId, availableCharacters, replyLanguage } = useStoreFields(
    'chatSessions', 'activeChatId', 'availableCharacters', 'replyLanguage',
  );
  const speakers = chatSpeakers(activeCharacter, chatSessions.find((s) => s.id === activeChatId), availableCharacters);
  const memoryFocus = useAppStore((s) => s.memoryFocus);
  const setMemoryFocus = useAppStore((s) => s.setMemoryFocus);
  useEffect(() => {
    if (!isOpen && memoryCharacterId) setMemoryCharacter(null);
    if (!isOpen && memoryFocus) setMemoryFocus(null);
  }, [isOpen, memoryCharacterId, setMemoryCharacter, memoryFocus, setMemoryFocus]);

  const [activeTab, setActiveTab] = useState<
    'psychology' | 'relationship' | 'markdown' | 'memories' | 'diary' | 'healing' | 'backups' | 'intentions' | 'atlas'
  >('psychology');
  // A search hit (command palette) opens the drawer on its tab.
  const [seenFocus, setSeenFocus] = useState<typeof memoryFocus>(null);
  if (memoryFocus !== seenFocus) {
    setSeenFocus(memoryFocus);
    if (memoryFocus) setActiveTab(memoryFocus.tab);
  }

  // Keep edits through tab switches and closing; never reuse another character/persona's draft.
  const [drafts, setDrafts] = useState<MemoryDrafts>(readMemoryDrafts);
  useEffect(() => {
    const stored = storableDrafts(drafts);
    writeDraft('memory', Object.keys(stored).length > 0 ? JSON.stringify(stored) : '');
  }, [drafts]);
  const draftKey = JSON.stringify([shown?.id, activePersona.name]);
  const draft = drafts[draftKey];
  const changeDraft = (changes: MemoryEditorDraft) =>
    setDrafts((previous) => ({ ...previous, [draftKey]: { ...previous[draftKey], ...changes } }));

  useEffect(() => {
    if (isOpen && shown) {
      fetchCognitiveOverview();
      fetchMemoryMarkdown().catch(() => {});
      fetchMemoryBackups();
    }
  }, [isOpen, shown, activePersona.name, fetchCognitiveOverview, fetchMemoryMarkdown, fetchMemoryBackups]);

  if (!isOpen || !activeCharacter || !shown) return null;

  const charName = shown.card.data.name;
  const shownGuest = shown.id !== activeCharacter.id ? shown.id : undefined;

  const handleTriggerReflection = async () => {
    try {
      const res = await triggerMemoryPipeline(undefined, shownGuest);
      if (res) {
        if (res.no_change) {
          toast.success(translate('memory.reflectNoChange'));
        } else {
          toast.success(translate('memory.reflectDone', {
            topics: res.topics_processed.length,
            conflicts: res.healing_entries.length + (res.contradicted_memories ?? 0),
          }));
        }
      }
    } catch {
      // The persistent reflection error is shown below, also for automatic reflection.
    }
  };

  // The HUD uses backdrop-filter, which otherwise confines fixed descendants to its own bounds.
  return createPortal(
    <ModalOverlay onClose={onClose} aria-labelledby="memory-drawer-title" className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm transition-opacity">
      <div className="w-full max-w-3xl bg-slate-900 border-l border-slate-700/70 shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-200">
        {/* Drawer Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-app/80">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-accent-500/10 border border-accent-500/20 text-accent-400">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h2 id="memory-drawer-title" className="text-base font-bold text-slate-100 flex items-center gap-2">
                {t('memory.title')}
                <span className="text-xs px-2 py-0.5 rounded-full bg-accent-900/50 text-accent-300 font-normal border border-accent-500/30">
                  {charName}
                </span>
                {inBranch && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-900/50 text-emerald-200 font-normal border border-emerald-500/30"
                    title={t('memory.branchHint')} data-memory-branch>
                    {t('memory.branchBadge')}
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-400">{t('memory.subtitle')}</p>
              {speakers.length > 1 && (
                <label className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-400">
                  {t('memory.whose')}
                  <select
                    value={shownGuest ?? ''}
                    onChange={(e) => setMemoryCharacter(e.target.value || null)}
                    disabled={isReflecting || !!memoryOperation}
                    className="rounded-md border border-slate-700 bg-app px-1.5 py-0.5 text-xs text-slate-200"
                    data-memory-character
                  >
                    {speakers.map(({ id, character }) => (
                      <option key={id || 'host'} value={id}>{presentedAs(character, replyLanguage).name}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleTriggerReflection}
              disabled={isReflecting || !!memoryOperation}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-linear-to-r from-accent-600 to-indigo-600 hover:from-accent-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg shadow-accent-900/30 transition disabled:opacity-50"
              title={t('memory.reflectHint')}
            >
              <Sparkles className={`w-3.5 h-3.5 ${isReflecting ? 'animate-spin' : ''}`} />
              {isReflecting ? t('memory.reflecting') : t('memory.reflect')}
            </button>
            <button
              onClick={() => fetchCognitiveOverview()}
              disabled={isMemoryLoading}
              title={t('memory.refresh')}
              aria-label={t('memory.refresh')}
              className="p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-700 transition"
            >
              <RefreshCw className={`w-4 h-4 ${isMemoryLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              title={t('common.close')}
              aria-label={t('common.close')}
              className="p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-700 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {memoryReflectionError && (
          <div role="alert" className="mx-4 mt-3 p-3 rounded-lg border border-rose-500/40 bg-rose-950/30 text-xs text-rose-200 shrink-0">
            <p>{t('memory.reflectFailed', { error: memoryReflectionError })}</p>
            <p className="mt-1">{t('memory.reflectionPartial')}</p>
          </div>
        )}
        {memoryMarkdownError && (
          <div role="alert" className="mx-4 mt-3 p-3 rounded-lg border border-rose-500/40 bg-rose-950/30 text-xs text-rose-200 shrink-0">
            <p>{t('memory.markdownLoadFailed', { error: memoryMarkdownError })}</p>
            <button onClick={() => fetchMemoryMarkdown().catch(() => {})} disabled={isMemoryMarkdownLoading}
              className="mt-2 px-3 py-1.5 rounded bg-slate-800 disabled:opacity-40">
              {isMemoryMarkdownLoading ? t('memory.loading') : t('memory.retryMarkdown')}
            </button>
          </div>
        )}
        {memoryOverviewError && (
          <div role="alert" className="mx-4 mt-3 p-3 rounded-lg border border-rose-500/40 bg-rose-950/30 text-xs text-rose-200 shrink-0">
            <p>{t('memory.overviewLoadFailed', { error: memoryOverviewError })}</p>
            <p className="mt-1">{t('memory.previousData')}</p>
            <button onClick={() => fetchCognitiveOverview()} disabled={isMemoryLoading}
              className="mt-2 px-3 py-1.5 rounded bg-slate-800 disabled:opacity-40">
              {isMemoryLoading ? t('memory.loading') : t('memory.retryOverview')}
            </button>
          </div>
        )}

        {/* Automation Settings Bar */}
        <div className="px-4 py-2 bg-app/50 border-b border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Sliders className="w-3.5 h-3.5 text-slate-400" />
            <span>{t('memory.autoReflection')}</span>
            <button
              onClick={() => setAutoReflectionEnabled(!autoReflectionEnabled)}
              aria-pressed={autoReflectionEnabled}
              className={`px-2 py-0.5 rounded text-xs font-medium transition ${
                autoReflectionEnabled
                  ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              {autoReflectionEnabled ? t('memory.enabled') : t('memory.disabled')}
            </button>
            {autoReflectionEnabled && (
              <span className="flex items-center gap-1 text-xs text-slate-400">
                {t('memory.every')}
                <select
                  aria-label={t('memory.thresholdLabel')}
                  value={autoReflectionThreshold}
                  onChange={(e) => setAutoReflectionThreshold(Number(e.target.value))}
                  className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200 text-xs focus:outline-hidden"
                >
                  <option value={3}>3</option>
                  <option value={5}>5</option>
                  <option value={8}>8</option>
                  <option value={10}>10</option>
                </select>
                {t('memory.messages')}
              </span>
            )}
          </div>

          {lastReflectionResult && (
            <div className="text-xs text-slate-400 italic truncate max-w-xs">
              {lastReflectionResult.no_change
                ? t('memory.lastNoChange')
                : t('memory.lastEmotion', { emotion: lastReflectionResult.psychology.primary_emotion })}
            </div>
          )}
        </div>

        {/* Tab Navigation */}
        <div role="tablist" aria-label={t('memory.tabs')} className="flex border-b border-slate-800 px-4 bg-app/30 text-xs font-medium overflow-x-auto scrollbar-none">
          <button
            role="tab"
            aria-selected={activeTab === 'psychology'}
            onClick={() => setActiveTab('psychology')}
            className={`py-3 px-3 border-b-2 transition flex items-center gap-1.5 shrink-0 whitespace-nowrap outline-hidden focus-visible:bg-slate-800/60 ${
              activeTab === 'psychology'
                ? 'border-accent-500 text-accent-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Brain className="w-3.5 h-3.5" />
            {t('memory.tabPsychology')}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'relationship'}
            onClick={() => setActiveTab('relationship')}
            className={`py-3 px-3 border-b-2 transition flex items-center gap-1.5 shrink-0 whitespace-nowrap outline-hidden focus-visible:bg-slate-800/60 ${
              activeTab === 'relationship'
                ? 'border-accent-500 text-accent-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Heart className="w-3.5 h-3.5" />
            {t('memory.tabRelationship')}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'markdown'}
            onClick={() => setActiveTab('markdown')}
            className={`py-3 px-3 border-b-2 transition flex items-center gap-1.5 shrink-0 whitespace-nowrap outline-hidden focus-visible:bg-slate-800/60 ${
              activeTab === 'markdown'
                ? 'border-accent-500 text-accent-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileCode className="w-3.5 h-3.5" />
            {t('memory.tabMarkdown')}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'memories'}
            onClick={() => setActiveTab('memories')}
            className={`py-3 px-3 border-b-2 transition flex items-center gap-1.5 shrink-0 whitespace-nowrap outline-hidden focus-visible:bg-slate-800/60 ${
              activeTab === 'memories'
                ? 'border-accent-500 text-accent-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            {t('memory.tabMemories', { count: cognitiveOverview?.recent_memories.length || 0 })}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'intentions'}
            onClick={() => setActiveTab('intentions')}
            className={`py-3 px-3 border-b-2 transition flex items-center gap-1.5 shrink-0 whitespace-nowrap outline-hidden focus-visible:bg-slate-800/60 ${
              activeTab === 'intentions'
                ? 'border-accent-500 text-accent-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            {t('memory.tabIntentions')}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'diary'}
            onClick={() => setActiveTab('diary')}
            className={`py-3 px-3 border-b-2 transition flex items-center gap-1.5 shrink-0 whitespace-nowrap outline-hidden focus-visible:bg-slate-800/60 ${
              activeTab === 'diary'
                ? 'border-accent-500 text-accent-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookHeart className="w-3.5 h-3.5" />
            {t('memory.tabDiary', { count: cognitiveOverview?.recent_diary.length || 0 })}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'healing'}
            onClick={() => setActiveTab('healing')}
            className={`py-3 px-3 border-b-2 transition flex items-center gap-1.5 shrink-0 whitespace-nowrap outline-hidden focus-visible:bg-slate-800/60 ${
              activeTab === 'healing'
                ? 'border-accent-500 text-accent-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {t('memory.tabHealing', { count: cognitiveOverview?.healing_logs.length || 0 })}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'backups'}
            onClick={() => setActiveTab('backups')}
            className={`py-3 px-3 border-b-2 transition flex items-center gap-1.5 shrink-0 whitespace-nowrap outline-hidden focus-visible:bg-slate-800/60 ${
              activeTab === 'backups'
                ? 'border-accent-500 text-accent-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t('memory.tabBackups', { count: memoryBackups.length })}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'atlas'}
            onClick={() => setActiveTab('atlas')}
            className={`py-3 px-3 border-b-2 transition flex items-center gap-1.5 shrink-0 whitespace-nowrap outline-hidden focus-visible:bg-slate-800/60 ${
              activeTab === 'atlas'
                ? 'border-accent-500 text-accent-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            {t('memory.tabAtlas')}
          </button>
        </div>

        {/* Tab Contents */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div hidden={activeTab !== 'psychology'}>
            <PsychologyTab key={`${draftKey}:psychology`} value={draft?.psychology ?? cognitiveOverview?.psychology}
              isDirty={!!draft?.psychology} isSaving={!!draft?.psychSaving} onSavingChange={(psychSaving) => changeDraft({ psychSaving })} onChange={(psychology) => changeDraft({ psychology })}
              onDiscard={() => changeDraft({ psychology: undefined })} />
          </div>
          <div hidden={activeTab !== 'relationship'}>
            <RelationshipTab key={`${draftKey}:relationship`} value={draft?.relationship ?? cognitiveOverview?.relationship}
              isDirty={!!draft?.relationship} isSaving={!!draft?.relSaving} onSavingChange={(relSaving) => changeDraft({ relSaving })} onChange={(relationship) => changeDraft({ relationship })}
              onDiscard={() => changeDraft({ relationship: undefined })} />
          </div>
          <div hidden={activeTab !== 'markdown'}>
            <MarkdownTab key={draftKey} drafts={draft?.markdown ?? {}}
              pending={draft?.markdownPending ?? null}
              onDraftsChange={(markdown) => changeDraft({ markdown })}
              onPendingChange={(markdownPending) => changeDraft({ markdownPending })} />
          </div>
          {activeTab === 'memories' && (
            <MemoriesTab key={memoryFocus?.nonce ?? 0} initialSearch={memoryFocus?.tab === 'memories' ? memoryFocus.query : ''} />
          )}
          {activeTab === 'diary' && <DiaryTab focusId={memoryFocus?.tab === 'diary' ? Number(memoryFocus.id) : null} />}
          {activeTab === 'healing' && <HealingTab />}
          {activeTab === 'backups' && <MemoryBackupsTab />}
          {activeTab === 'intentions' && <IntentionsTab />}
          {activeTab === 'atlas' && <AtlasTab />}
        </div>
      </div>
    </ModalOverlay>,
    document.body,
  );
};
