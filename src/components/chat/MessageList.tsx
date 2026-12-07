import React, { useEffect, useReducer, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Bookmark,
  Brain,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FastForward,
  FileText,
  GitBranch,
  ImageIcon,
  Languages,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { translate, useTranslation } from '../../i18n';
import { toast, choiceDialog } from '../ui/feedback';
import { errorMessage } from '../../utils/errors';
import { PersonaAvatar } from '../characters/PersonaAvatar';
import { RoleplayMessage } from './RoleplayMessage';
import { PromptHitsButton, PromptHitsList } from './PromptHitsView';
import { RememberMessageDialog } from './RememberMessageDialog';
import { reportFailure } from '../../store/reportFailure';
import { hitKey } from '../../store/helpers';
import { presentedAs } from '../../utils/groupChat';
import { api } from '../../services/api';
import { applyScripts } from '../../utils/replyFilters';
import type { Attachment, StoredChatMessage, UserPersona } from '../../types';

const BUBBLE_ACTION =
  'p-1 hover:text-accent-300 disabled:opacity-40 transition-colors flex items-center gap-1 rounded outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400';

interface MessageListProps {
  messages: StoredChatMessage[];
  /** The element that scrolls the chat; the list renders only what is visible in it. */
  scrollRef: React.RefObject<HTMLDivElement | null>;
  characterName: string;
  persona: UserPersona;
  isGenerating: boolean;
  /** Read a message aloud; undefined when no voice is set up. */
  onSpeak?: (text: string, speakerId?: string) => void;
  /** Scroll to this message and highlight it (search, bookmarks). */
  jumpTo?: { messageId: string; nonce: number } | null;
}

/**
 * The chat history, virtualized: long chats (hundreds of messages) only keep the visible
 * messages in the DOM. Memoized so typing and streaming tokens don't re-render the history.
 */
export const MessageList = React.memo<MessageListProps>(
  ({ messages, scrollRef, characterName, persona, isGenerating, onSpeak, jumpTo }) => {
    // The app doesn't use the React Compiler; useVirtualizer's changing functions are fine here.
    // oxlint-disable-next-line react/incompatible-library
    const virtualizer = useVirtualizer({
      count: messages.length,
      getScrollElement: () => scrollRef.current,
      estimateSize: () => 140,
      overscan: 6,
      getItemKey: (index) => messages[index]?.id ?? index,
    });

    // The scroll container is the parent: React attaches its ref after this component's layout
    // effects, so the virtualizer may first see none. Opening the chat again (messages already
    // loaded, nothing else re-renders the list) then showed no messages; one more render picks it up.
    const [, rerender] = useReducer((n: number) => n + 1, 0);
    const handedOver = useRef<HTMLElement | null>(null);
    // The passive effect runs after the parent attached its ref; again whenever the virtualizer
    // lost or swapped its container.
    const seenElement = virtualizer.scrollElement;
    useEffect(() => {
      const el = scrollRef.current;
      // Once per container, so an engine that never takes it cannot loop.
      if (el && seenElement !== el && handedOver.current !== el) {
        handedOver.current = el;
        rerender();
      }
    }, [scrollRef, seenElement]);

    // Follow the conversation: jump to the newest message when one arrives or a chat opens.
    // Heights are estimates until measured, so the jump is repeated until the bottom holds
    // (timers, not animation frames: those pause while the window is hidden).
    const lastId = messages[messages.length - 1]?.id;
    useEffect(() => {
      if (messages.length === 0) return;
      let attempts = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stick = () => {
        virtualizer.scrollToIndex(messages.length - 1, { align: 'end' });
        const el = scrollRef.current;
        const gap = el ? el.scrollHeight - el.scrollTop - el.clientHeight : 0;
        if (gap > 2 && attempts++ < 20) timer = setTimeout(stick, 30);
      };
      stick();
      return () => clearTimeout(timer);
    }, [lastId, messages.length, virtualizer, scrollRef]);

    // Stay at the bottom while content grows (a translation opens, an image loads), but only
    // when the reader was already there.
    const pinned = useRef(true);
    useEffect(() => {
      const el = scrollRef.current;
      if (!el) return;
      const onScroll = () => {
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      };
      el.addEventListener('scroll', onScroll, { passive: true });
      return () => el.removeEventListener('scroll', onScroll);
    }, [scrollRef]);
    // Jump to a message: it may not be rendered yet (virtualized), so scroll first and
    // highlight it once its element exists.
    useEffect(() => {
      if (!jumpTo) return undefined;
      const index = messages.findIndex((m) => m.id === jumpTo.messageId);
      if (index < 0) return undefined;
      pinned.current = false;
      virtualizer.scrollToIndex(index, { align: 'center' });
      let attempts = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const highlight = () => {
        const el = scrollRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(jumpTo.messageId)}"]`);
        if (!el) {
          if (attempts++ < 30) timer = setTimeout(highlight, 30);
          return;
        }
        virtualizer.scrollToIndex(index, { align: 'center' });
        el.classList.remove('message-flash');
        void el.offsetWidth;
        el.classList.add('message-flash');
        timer = setTimeout(() => el.classList.remove('message-flash'), 1800);
      };
      highlight();
      return () => clearTimeout(timer);
      // Only a new jump request moves the view, not new messages.
      // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [jumpTo]);

    const totalSize = virtualizer.getTotalSize();
    useEffect(() => {
      const el = scrollRef.current;
      if (el && pinned.current) el.scrollTop = el.scrollHeight;
    }, [totalSize, scrollRef]);

    if (messages.length === 0) return null;
    return (
      <div className="relative w-full" style={{ height: totalSize }}>
        {virtualizer.getVirtualItems().map((item) => {
          const msg = messages[item.index];
          if (!msg) return null;
          return (
            <div
              key={item.key}
              data-index={item.index}
              data-message-id={msg.id}
              ref={virtualizer.measureElement}
              // Hover actions hang below the bubble; keep them above the next message.
              className="chat-row absolute left-0 top-0 w-full pb-4 hover:z-10 focus-within:z-10"
              style={{ transform: `translateY(${item.start}px)` }}
            >
              <ChatMessageItem
                msg={msg}
                characterName={characterName}
                persona={persona}
                isGenerating={isGenerating}
                onSpeak={onSpeak}
              />
            </div>
          );
        })}
      </div>
    );
  },
);
MessageList.displayName = 'MessageList';

interface ChatMessageItemProps {
  msg: StoredChatMessage;
  characterName: string;
  persona: UserPersona;
  isGenerating: boolean;
  onSpeak?: (text: string, speakerId?: string) => void;
}

const ChatMessageItem = React.memo<ChatMessageItemProps>(
  ({ msg, characterName, persona, isGenerating, onSpeak }) => {
    const { t } = useTranslation();
    const appLanguage = useAppStore((s) => s.appLanguage);
    const bookmarked = useAppStore((s) => s.bookmarkedMessageIds.includes(msg.id));
    const hits = useAppStore((s) => (msg.role === 'assistant' ? s.promptHits[hitKey(msg.id, msg.swipe_index)] : undefined));
    // A guest's reply in a group chat shows the guest's name.
    const guest = useAppStore((s) => (msg.speaker_id ? s.availableCharacters.find((c) => c.id === msg.speaker_id) : undefined));
    const replyLanguage = useAppStore((s) => s.replyLanguage);
    // A private whisper in a group chat names who it was meant for.
    const whisperTarget = useAppStore((s) => (msg.whisper_to ? s.availableCharacters.find((c) => c.id === msg.whisper_to) : undefined));
    // Regex scripts that only change how messages look (the stored text stays).
    const scripts = useAppStore((s) => s.replyReplacements);
    // A guest who is hidden (adult content off) or gone is not named as somebody else.
    const speakerName = guest ? presentedAs(guest, replyLanguage).name : msg.speaker_id ? t('group.hiddenSpeaker') : characterName;
    // In a group chat every reply shows a small portrait of who wrote it.
    const portrait = useAppStore((s) => {
      if (msg.role !== 'assistant' || !(s.chatSessions.find((c) => c.id === msg.chat_id)?.members?.length)) return undefined;
      return (guest ?? s.activeCharacter)?.avatar_data_url ?? null;
    });
    const [hitsOpen, setHitsOpen] = useState(false);
    const [remembering, setRemembering] = useState(false);
    const isGeneratingSceneImage = useAppStore((s) => s.isGeneratingSceneImage);
    // The story up to this reply as a picture; it shows in the scene image card above the chat.
    const pictureMoment = async () => {
      try {
        if (await useAppStore.getState().generateSceneImage('chat', { kind: 'moment', upToMessageId: msg.id })) toast.success(translate('hud.imageDone'));
      } catch (e) {
        reportFailure('Scene image failed:', e);
      }
    };

    const [thoughtOpen, setThoughtOpen] = useState(false);
    const [editContent, setEditContent] = useState<string | null>(null);
    const [isSavingEdit, setIsSavingEdit] = useState(false);
    const translationKey = `${appLanguage}\u0000${msg.content}`;
    const [translation, setTranslation] = useState<string | null>(() => translations.get(translationKey) ?? null);
    const [translating, setTranslating] = useState(false);
    // A cached translation belongs to this text and language only.
    const shownTranslation = translation !== null && translations.get(translationKey) === translation ? translation : null;

    const toggleTranslation = async () => {
      if (shownTranslation !== null) {
        setTranslation(null);
        return;
      }
      const cached = translations.get(translationKey);
      if (cached) {
        setTranslation(cached);
        return;
      }
      setTranslating(true);
      try {
        const text = await useAppStore.getState().translateText(msg.content);
        translations.set(translationKey, text);
        setTranslation(text);
      } catch (e) {
        toast.error(errorMessage(e));
      } finally {
        setTranslating(false);
      }
    };

    const isUser = msg.role === 'user';
    const isAssistant = msg.role === 'assistant';
    const hasMultipleSwipes = isAssistant && msg.swipes && msg.swipes.length > 1;

    const saveEdit = async () => {
      if (isSavingEdit || !editContent?.trim()) return;
      setIsSavingEdit(true);
      try {
        await useAppStore.getState().editChatMessage(msg.id, editContent.trim());
        setEditContent(null);
      } catch (e) {
        toast.error(translate('chat.editSaveFailed', { error: errorMessage(e) }));
      } finally {
        setIsSavingEdit(false);
      }
    };

    // No confirmation: the message can be restored from the toast for a few seconds.
    const remove = () => void useAppStore.getState().deleteChatMessage(msg.id);

    const branch = async () => {
      const result = await choiceDialog({
        title: translate('confirm.branchTitle'),
        message: translate('confirm.branchText'),
        confirmLabel: translate('chat.branch'),
        checkboxLabel: translate('confirm.branchOwnMemory'),
      });
      if (result.choice === 'confirm') await useAppStore.getState().branchChatFrom(msg.id, result.checked);
    };

    return (
      <div className={`group flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        {/* Sender Header + Swipes Navigation */}
        <div className="chat-sender flex items-center gap-2 mb-1 px-1">
          {isUser && <PersonaAvatar persona={persona} className="w-5 h-5 text-[10px]" />}
          {portrait && <img src={portrait} alt="" decoding="async" className="w-5 h-5 rounded-full object-cover" />}
          <span className="chat-sender-name text-xs font-semibold text-slate-400" data-from={isUser ? 'user' : 'char'}>
            {isUser ? t('chat.you') : speakerName}
          </span>
          {msg.whisper_to && (
            <span className="rounded-full border border-emerald-500/40 bg-emerald-950/40 px-1.5 text-[10px] text-emerald-200" data-whisper={msg.whisper_to}>
              {isUser
                ? t('group.whisperedTo', { name: whisperTarget ? presentedAs(whisperTarget, replyLanguage).name : t('group.hiddenSpeaker') })
                : t('group.whisperedReply')}
            </span>
          )}

          {/* SillyTavern Swipes Pagination for Assistant */}
          {hasMultipleSwipes && (
            <div className="flex items-center bg-slate-900 border border-accent-500/30 rounded-md text-[11px] text-accent-300 px-1 py-0.5 gap-1">
              <button
                onClick={() => void useAppStore.getState().switchMessageSwipe(msg.id, msg.swipe_index - 1)}
                disabled={msg.swipe_index <= 0 || isGenerating || editContent !== null}
                className="hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title={t('chat.prevSwipe')}
                aria-label={t('chat.prevSwipe')}
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <span
                className="font-mono"
                aria-label={t('chat.swipeCounter', { current: msg.swipe_index + 1, total: msg.swipes.length })}
              >
                {msg.swipe_index + 1} / {msg.swipes.length}
              </span>
              <button
                onClick={() => void useAppStore.getState().switchMessageSwipe(msg.id, msg.swipe_index + 1)}
                disabled={msg.swipe_index >= msg.swipes.length - 1 || isGenerating || editContent !== null}
                className="hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title={t('chat.nextSwipe')}
                aria-label={t('chat.nextSwipe')}
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}
          {hits && <PromptHitsButton hits={hits} open={hitsOpen} onToggle={() => setHitsOpen((open) => !open)} />}
        </div>

        {hits && hitsOpen && <PromptHitsList hits={hits} />}

        {/* Past Reasoning block */}
        {msg.thought && (
          <div className="mb-2 max-w-[85%] rounded-lg border border-accent-500/20 bg-accent-950/20 text-xs overflow-hidden">
            <button
              onClick={() => setThoughtOpen((open) => !open)}
              aria-expanded={thoughtOpen}
              className="w-full flex items-center justify-between px-3 py-1.5 text-accent-300 hover:bg-accent-900/30 transition-colors"
            >
              <div className="flex items-center gap-1.5">
                <Brain className="w-3.5 h-3.5 text-accent-400" />
                <span className="font-mono">{t('chat.reasoning')}</span>
              </div>
              {thoughtOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
            {thoughtOpen && (
              <div className="p-3 border-t border-accent-500/20 text-slate-300 font-mono text-xs whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                {msg.thought}
              </div>
            )}
          </div>
        )}

        {msg.attachments.length > 0 && (
          <div className={`mb-1.5 flex flex-wrap gap-2 max-w-[85%] ${isUser ? 'justify-end' : ''}`}>
            {msg.attachments.map((a) => (
              <AttachmentView key={a.id} attachment={a} />
            ))}
          </div>
        )}

        {/* Message Bubble or Inline Edit Textarea */}
        {editContent !== null ? (
          <div className="w-full max-w-[85%] space-y-2">
            <textarea
              disabled={isSavingEdit}
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              aria-label={t('chat.editMessage')}
              autoFocus
              rows={4}
              className="w-full bg-slate-900 border border-accent-500 rounded-2xl p-3 text-sm text-slate-100 focus:outline-hidden resize-none"
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                onClick={saveEdit}
                disabled={isSavingEdit || !editContent.trim()}
                className="flex items-center gap-1 px-3 py-1 bg-accent-600 hover:bg-accent-500 text-white rounded-lg text-xs font-medium transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{t(isSavingEdit ? 'common.saving' : 'chat.save')}</span>
              </button>
              <button
                onClick={() => setEditContent(null)}
                disabled={isSavingEdit}
                className="flex items-center gap-1 px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t('common.cancel')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="chat-bubble-wrap relative group/bubble max-w-[85%]">
            <div
              data-from={isUser ? 'user' : 'char'}
              className={`chat-bubble rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                isUser
                  ? 'bg-linear-to-r from-accent-600 to-indigo-600 text-white shadow-md'
                  : 'bg-slate-900 border border-slate-800 text-slate-100 shadow-sm'
              }`}
            >
              <RoleplayMessage
                content={applyScripts(msg.content, scripts, msg.role, 'display')}
                isUser={isUser}
                onSpeak={!isUser && onSpeak ? () => onSpeak(msg.content, msg.speaker_id ?? '') : undefined}
              />
              {shownTranslation !== null && (
                <div className={`mt-2 pt-2 border-t ${isUser ? 'border-white/30' : 'border-slate-700'}`}>
                  <div className={`mb-1 flex items-center gap-1 text-[11px] ${isUser ? 'text-white/70' : 'text-slate-400'}`}>
                    <Languages className="w-3 h-3" />
                    {t('chat.translation')}
                  </div>
                  <RoleplayMessage content={shownTranslation} isUser={isUser} />
                </div>
              )}
            </div>

            {/* Hover Action Buttons */}
            <div
              className={`absolute -bottom-3 ${
                isUser ? 'right-2' : 'left-2'
              } hidden group-hover/bubble:flex group-focus-within/bubble:flex items-center gap-1 bg-slate-900/95 border border-slate-700/80 rounded-lg px-1.5 py-0.5 shadow-lg z-20 text-[11px] text-slate-400`}
            >
              {isAssistant && (
                <>
                  <button
                    onClick={() => void useAppStore.getState().regenerateMessageSwipe(msg.id)}
                    disabled={isGenerating}
                    className={BUBBLE_ACTION}
                    title={t('chat.regenerateHint')}
                    aria-label={t('chat.regenerate')}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span className="hidden sm:inline">{t('chat.regenerate')}</span>
                  </button>
                  <button
                    onClick={() => void pictureMoment()}
                    disabled={isGeneratingSceneImage || !msg.content.trim()}
                    className={BUBBLE_ACTION}
                    title={t('chat.pictureMomentHint')}
                    aria-label={t('chat.pictureMoment')}
                  >
                    {isGeneratingSceneImage ? <Loader2 className="w-3 h-3 animate-spin" /> : <ImageIcon className="w-3 h-3" />}
                  </button>
                  <button
                    onClick={() => void useAppStore.getState().continueChatMessage(msg.id)}
                    disabled={isGenerating}
                    className={BUBBLE_ACTION}
                    title={t('chat.continueHint')}
                    aria-label={t('chat.continue')}
                  >
                    <FastForward className="w-3 h-3" />
                    <span className="hidden sm:inline">{t('chat.continue')}</span>
                  </button>
                </>
              )}
              <button
                onClick={toggleTranslation}
                disabled={translating || !msg.content.trim()}
                className={BUBBLE_ACTION}
                title={t(shownTranslation !== null ? 'chat.hideTranslation' : 'chat.translateHint')}
                aria-label={t(shownTranslation !== null ? 'chat.hideTranslation' : 'chat.translate')}
                aria-pressed={shownTranslation !== null}
              >
                {translating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3" />}
              </button>
              <button
                onClick={() => setEditContent(msg.content)}
                className={BUBBLE_ACTION}
                title={t('chat.editMessage')}
                aria-label={t('chat.editMessage')}
              >
                <Edit3 className="w-3 h-3" />
              </button>
              <button
                onClick={() => void branch()}
                disabled={isGenerating}
                className={BUBBLE_ACTION}
                title={t('chat.branch')}
                aria-label={t('chat.branch')}
              >
                <GitBranch className="w-3 h-3" />
              </button>
              <button
                onClick={() => setRemembering(true)}
                disabled={!msg.content.trim()}
                className={BUBBLE_ACTION}
                title={t('chat.rememberHint')}
                aria-label={t('chat.remember')}
              >
                <Brain className="w-3 h-3" />
              </button>
              <button
                onClick={() => void useAppStore.getState().toggleBookmark(msg.id)}
                className={`${BUBBLE_ACTION} ${bookmarked ? 'text-amber-300' : ''}`}
                title={t(bookmarked ? 'chat.removeBookmark' : 'chat.addBookmark')}
                aria-label={t(bookmarked ? 'chat.removeBookmark' : 'chat.addBookmark')}
                aria-pressed={bookmarked}
              >
                <Bookmark className={`w-3 h-3 ${bookmarked ? 'fill-current' : ''}`} />
              </button>
              <button
                onClick={remove}
                className={`${BUBBLE_ACTION} hover:text-rose-400`}
                title={t('chat.deleteMessage')}
                aria-label={t('chat.deleteMessage')}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
        {remembering && <RememberMessageDialog message={msg} onClose={() => setRemembering(false)} />}
      </div>
    );
  },
);
ChatMessageItem.displayName = 'ChatMessageItem';

/** Translations by language and text, kept while the app runs. */
const translations = new Map<string, string>();

/** Loaded image attachments, so scrolling a virtualized chat doesn't reload them. */
const imageCache = new Map<string, Promise<string | null>>();
const loadImage = (attachment: Attachment) => {
  let pending = imageCache.get(attachment.file);
  if (!pending) {
    pending = api.getAttachmentDataUrl(attachment).catch(() => null);
    imageCache.set(attachment.file, pending);
  }
  return pending;
};

const AttachmentView: React.FC<{ attachment: Attachment }> = ({ attachment }) => {
  const { t } = useTranslation();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (attachment.kind !== 'image') return;
    let alive = true;
    loadImage(attachment).then((url) => alive && setSrc(url));
    return () => {
      alive = false;
    };
  }, [attachment]);

  if (attachment.kind === 'image') {
    return src ? (
      <img
        src={src}
        alt={attachment.name}
        title={attachment.name}
        decoding="async"
        className="max-h-48 max-w-full rounded-xl border border-slate-800 object-contain"
      />
    ) : (
      <div className="h-24 w-32 rounded-xl border border-slate-800 bg-slate-900 animate-pulse" aria-label={attachment.name} />
    );
  }
  return (
    <div
      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-300"
      title={attachment.truncated ? t('chat.attachmentTruncated') : attachment.name}
    >
      <FileText className="w-3.5 h-3.5 text-accent-400" />
      <span className="max-w-48 truncate">{attachment.name}</span>
    </div>
  );
};
