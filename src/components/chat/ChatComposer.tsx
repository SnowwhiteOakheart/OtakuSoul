import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Ear, FileText, Gamepad2, Lightbulb, Loader2, Paperclip, PenLine, Plus, Send, Square, X } from 'lucide-react';
import { DropdownMenu } from '../ui/DropdownMenu';
import { useAppStore, useStoreFields } from '../../store/useAppStore';
import { errorFix } from '../../utils/errorFixes';
import { streamingTts } from '../../services/streamingTts';
import { useTranslation, type TranslationKey } from '../../i18n';
import { VoiceCallControls } from '../voice/VoiceCallControls';
import { ContextBreakdownView } from './ContextBreakdownView';
import { toast } from '../ui/feedback';
import { errorMessage } from '../../utils/errors';
import type { ContextUsage } from '../../types';
import { readDraft, writeDraft } from '../../utils/drafts';
import { reportFailure } from '../../store/reportFailure';
import { REPLY_LENGTHS } from '../../store/helpers';
import { DEFAULT_CHAT_STYLE } from '../../utils/settingDefaults';
import { GROUP_AUTO_MAX_REPLIES, GROUP_AUTO_PAUSE_MS, chatSpeakers, presentedAs, repliesSinceUser } from '../../utils/groupChat';
import { fillQuickReply, usesInput } from '../../utils/quickReplies';
import type { QuickReply } from '../../types/generated/QuickReply';
import { useGameStore } from '../../games/gameStore';

/**
 * Message input with send/abort, voice controls and the context meter. Owns the draft so
 * typing doesn't re-render the chat view.
 */
export const ChatComposer: React.FC = () => {
  const { t } = useTranslation();
  const {
    sendMessage, suggestReplies, draftReply, isGenerating, abortGeneration, activeVoiceConfig, setAutoTtsEnabled, contextUsage,
    selectedBackend, serverConfig, generationFailure, retryGeneration, activeChatId, isChatLoading, chatLoadError, retryChatLoad,
    markReplyInterrupted, openSettingsSection, startServer, reopenOnboarding, uiStyle,
  } = useStoreFields(
    'sendMessage', 'suggestReplies', 'draftReply', 'isGenerating', 'abortGeneration', 'activeVoiceConfig', 'setAutoTtsEnabled', 'contextUsage',
    'selectedBackend', 'serverConfig', 'generationFailure', 'retryGeneration', 'activeChatId', 'isChatLoading', 'chatLoadError', 'retryChatLoad',
    'markReplyInterrupted', 'openSettingsSection', 'startServer', 'reopenOnboarding', 'uiStyle',
  );
  // The text of each chat survives switching chats and restarts (files don't).
  const draftKey = activeChatId ? `composer:${activeChatId}` : null;
  const [input, setInput] = useState(() => (draftKey ? readDraft(draftKey) ?? '' : ''));
  const [shownKey, setShownKey] = useState(draftKey);
  if (shownKey !== draftKey) {
    // Another chat: show its draft; text typed before any chat was open moves along.
    setShownKey(draftKey);
    const stored = draftKey ? readDraft(draftKey) : null;
    if (stored !== null || shownKey !== null) setInput(stored ?? '');
  }
  useEffect(() => {
    if (shownKey) writeDraft(shownKey, input);
  }, [shownKey, input]);
  const [files, setFiles] = useState<File[]>([]);
  // Direction mode: the next message is a note to the AI, sent as ((…)).
  const [directing, setDirecting] = useState(false);
  /** Group chat: speaker ID of a private whisper ('' = the chat's own character), per chat. */
  const [whisper, setWhisper] = useState<{ chatId: string | null; to: string | null }>({ chatId: null, to: null });
  const whisperTo = whisper.chatId === activeChatId ? whisper.to : null;
  const fileInput = useRef<HTMLInputElement>(null);
  const textInput = useRef<HTMLTextAreaElement>(null);
  // Reply ideas and drafts belong to the chat they were asked for; another chat shows none.
  const [ideas, setIdeas] = useState<{ key: string | null; items: string[] }>({ key: null, items: [] });
  const [helping, setHelping] = useState<{ key: string; kind: 'ideas' | 'draft' } | null>(null);
  const shownIdeas = ideas.key === draftKey ? ideas.items : [];
  const helpKind = helping?.key === draftKey ? helping.kind : null;
  const currentKey = useRef(draftKey);
  useEffect(() => {
    currentKey.current = draftKey;
  }, [draftKey]);

  /** Runs one request for help with the next message; the input is read-only meanwhile. */
  const helpWith = async (kind: 'ideas' | 'draft', run: (key: string, notes: string) => Promise<void>) => {
    const key = draftKey;
    if (!key) return;
    setHelping({ key, kind });
    try {
      await run(key, input);
    } catch (e) {
      reportFailure(kind === 'ideas' ? 'Reply ideas failed:' : 'Reply draft failed:', e);
    } finally {
      setHelping((current) => (current?.key === key ? null : current));
    }
  };

  const askForIdeas = () => helpWith('ideas', async (key, notes) => {
    const items = await suggestReplies(notes);
    setIdeas({ key, items });
  });

  const writeForMe = () => helpWith('draft', async (key, notes) => {
    const text = await draftReply(notes);
    if (currentKey.current !== key) {
      // The user moved on to another chat: keep the draft for this one.
      writeDraft(key, text);
      return;
    }
    setInput(text);
    setIdeas({ key: null, items: [] });
    textInput.current?.focus();
    if (notes.trim()) {
      toast.info(t('chat.draftWritten'), {
        label: t('common.undo'),
        onClick: () => {
          if (currentKey.current === key) setInput((current) => (current === text ? notes : current));
        },
      });
    }
  });

  // A quick reply sends its text at once or puts it into the field; `{{input}}` takes what was typed.
  const applyQuickReply = (reply: QuickReply) => {
    const state = useAppStore.getState();
    const filled = fillQuickReply(reply.message, {
      char: state.activeCharacter ? presentedAs(state.activeCharacter, state.replyLanguage).name : '',
      user: state.activePersona.name,
      input,
    });
    if (reply.mode === 'insert') {
      setInput(usesInput(reply.message) || !input.trim() ? filled : `${input} ${filled}`);
      textInput.current?.focus();
    } else {
      handleSend(filled);
    }
  };

  const pickIdea = (idea: string) => {
    setInput(idea);
    setIdeas({ key: null, items: [] });
    textInput.current?.focus();
  };

  const addFiles = (list: Iterable<File>) => {
    const added = [...list];
    if (added.length > 0) setFiles((current) => [...current, ...added].slice(0, MAX_FILES));
  };

  const handleSend = (override?: string) => {
    const typed = override ?? input;
    if ((!typed.trim() && files.length === 0) || isGenerating || !activeChatId || isChatLoading || chatLoadError) return;
    streamingTts.cancel();
    const [text, attached] = [directing ? asDirection(typed) : typed, files];
    setInput('');
    setFiles([]);
    setIdeas({ key: null, items: [] });
    setDirecting(false);
    (whisperTo === null ? sendMessage(text, attached) : sendMessage(text, attached, undefined, undefined, whisperTo)).catch((e) => {
      // Upload/user-write failure: restore the unsaved draft without discarding new typing.
      toast.error(errorMessage(e));
      setInput((current) => current ? `${text}\n${current}` : text);
      setFiles((current) => [...attached, ...current]);
    });
  };

  const imagesWithoutVision =
    selectedBackend === 'local' && !serverConfig.mmproj_path && files.some((f) => f.type.startsWith('image/'));

  const handleAbort = async () => {
    streamingTts.cancel();
    try { await abortGeneration(); } catch (e) { toast.error(errorMessage(e)); }
  };

  const failureFix = generationFailure ? errorFix(generationFailure.cause ?? generationFailure.message,
    { selectedBackend, serverConfig, openSettingsSection, startServer, reopenOnboarding }) : null;
  return (
    <div className="px-4 pb-4 pt-2" data-composer={uiStyle}>
      {isChatLoading && <p role="status" className="max-w-4xl mx-auto mb-2 text-sm text-slate-300">{t('chat.historyLoading')}</p>}
      {chatLoadError && (
        <div role="alert" className="max-w-4xl mx-auto mb-3 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-sm text-rose-200">
          <p>{t('chat.historyLoadError', { error: chatLoadError })}</p>
          <button type="button" disabled={isChatLoading} onClick={() => void retryChatLoad()}
            className="mt-2 underline disabled:opacity-40">{t('common.retry')}</button>
        </div>
      )}
      {generationFailure?.chatId === activeChatId && (
        <div role="alert" className="max-w-4xl mx-auto mb-3 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-sm text-rose-200">
          <p>{t('chat.inferenceError', { error: generationFailure.message })}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {failureFix && (
              <button type="button" onClick={failureFix.run} data-error-fix
                className="rounded-lg bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-100 hover:bg-rose-500/30">{t(failureFix.label)}</button>
            )}
            <button type="button" disabled={isGenerating} onClick={() => void retryGeneration()}
              className="underline disabled:opacity-40">{t('common.retry')}</button>
          </div>
        </div>
      )}
      {files.length > 0 && (
        <div className="max-w-4xl mx-auto mb-2 flex flex-wrap gap-2" aria-label={t('chat.attachments')}>
          {files.map((file, i) => (
            <PendingFile key={`${file.name}-${i}`} file={file} onRemove={() => setFiles(files.filter((_, j) => j !== i))} />
          ))}
        </div>
      )}
      {helpKind === 'draft' && (
        <p role="status" className="max-w-4xl mx-auto mb-2 flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          {t('chat.draftLoading')}
        </p>
      )}
      {(helpKind === 'ideas' || shownIdeas.length > 0) && (
        <div className="max-w-4xl mx-auto mb-2 flex flex-wrap items-center gap-2" role="group" aria-label={t('chat.replyIdeasTitle')} data-reply-ideas>
          {helpKind === 'ideas' ? (
            <span role="status" className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              {t('chat.replyIdeasLoading')}
            </span>
          ) : (
            <>
              {shownIdeas.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => pickIdea(idea)}
                  title={t('chat.replyIdeasUse')}
                  className="chat-idea max-w-full rounded-xl border border-accent-500/40 bg-accent-500/10 px-3 py-1.5 text-left text-sm text-slate-100 hover:bg-accent-500/20 transition-colors"
                >
                  {idea}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIdeas({ key: null, items: [] })}
                className="p-1 text-slate-400 hover:text-slate-200"
                aria-label={t('chat.replyIdeasClose')}
                title={t('chat.replyIdeasClose')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      )}
      <SpeakerChips
        typing={input.trim() !== ''}
        whisperTo={whisperTo}
        onWhisperChange={(to) => setWhisper({ chatId: activeChatId, to })}
      />
      <QuickReplyBar onUse={applyQuickReply} disabled={isGenerating || !activeChatId || isChatLoading || !!chatLoadError} />
      {imagesWithoutVision && (
        <p className="max-w-4xl mx-auto mb-2 text-xs text-amber-300">{t('chat.noVisionHint')}</p>
      )}
      <div
        className="flex items-end gap-2 max-w-4xl mx-auto rounded-panel ui-surface-strong p-2 ui-glow"
        style={{ backdropFilter: 'none' }}
        data-composer-field
      >
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files ?? []);
            e.target.value = '';
          }}
        />
        <DropdownMenu
            align="left"
            placement="top"
            triggerLabel={t('chat.composerMore')}
            triggerClassName={`grid h-11 w-11 shrink-0 place-items-center rounded-control ${directing ? 'bg-amber-500/20 text-amber-200' : 'bg-accent-500/10 text-accent-200 hover:bg-accent-500/20'} outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400`}
            trigger={<Plus className="h-5 w-5" />}
            items={[
              { id: 'attach', label: t('chat.attach'), icon: Paperclip, hint: t('chat.attachHint'), disabled: files.length >= MAX_FILES, onSelect: () => fileInput.current?.click() },
              { id: 'reply-ideas', label: t('chat.replyIdeas'), icon: Lightbulb, hint: t('chat.replyIdeasHint'), disabled: !activeChatId || isChatLoading || !!chatLoadError || isGenerating || helpKind !== null, onSelect: () => void askForIdeas() },
              { id: 'write-for-me', label: t('chat.writeForMe'), icon: PenLine, hint: t('chat.writeForMeHint'), disabled: !activeChatId || isChatLoading || !!chatLoadError || isGenerating || helpKind !== null, onSelect: () => void writeForMe() },
              {
                id: 'game',
                label: t('games.play'),
                icon: Gamepad2,
                hint: t('games.playHint'),
                disabled: !activeChatId || isChatLoading || !!chatLoadError,
                onSelect: () => activeChatId && useGameStore.getState().openGame(activeChatId),
              },
              {
                id: 'direction',
                label: t('chat.directionLabel'),
                icon: Clapperboard,
                hint: t('chat.directionHint'),
                toggled: directing,
                onSelect: () => {
                  setDirecting((on) => !on);
                  textInput.current?.focus();
                },
              },
            ]}
          />
        <textarea
          ref={textInput}
          value={input}
          readOnly={helpKind !== null}
          aria-busy={helpKind !== null}
          onChange={(e) => setInput(e.target.value)}
          onPaste={(e) => {
            // Screenshots and copied images from the clipboard become attachments.
            const pasted = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
            if (pasted.length > 0) {
              e.preventDefault();
              addFiles(pasted);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder={t(directing ? 'chat.directionPlaceholder' : 'chat.inputPlaceholder')}
          title={t('chat.inputHint')}
          aria-label={t('chat.inputLabel')}
          className={`flex-1 self-center bg-transparent border-0 ${directing ? 'rounded-lg outline-dashed outline-1 outline-amber-500/70' : ''} px-2 py-2.5 text-[15px] text-slate-100 placeholder-slate-400 focus:outline-hidden resize-none max-h-32`}
          rows={1}
        />

        {isGenerating ? (
          <button
            onClick={() => void handleAbort()}
            className="p-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition-all shadow-md flex items-center justify-center"
            title={t('chat.abort')}
            aria-label={t('chat.abort')}
          >
            <Square className="w-4 h-4 fill-white" />
          </button>
        ) : (
          <button
            onClick={() => handleSend()}
            disabled={!activeChatId || isChatLoading || !!chatLoadError || (!input.trim() && files.length === 0)}
            className="h-11 shrink-0 rounded-control bg-accent-solid px-4 text-white font-display font-bold ui-glow ui-press disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all"
            title={t('chat.send')}
            aria-label={t('chat.send')}
          >
            <Send className="w-5 h-5" />
            {uiStyle === 'pop' && <span className="hidden sm:inline">{t('chat.sendButton')}</span>}
          </button>
        )}
        <VoiceCallControls
          config={activeVoiceConfig}
          isGenerating={isGenerating}
          onDraft={setInput}
          onSend={(text, look) => (look ? sendMessage(text, [], undefined, undefined, undefined, { look }) : sendMessage(text))}
          onAbort={abortGeneration}
          onEnsureAutoTts={() => setAutoTtsEnabled(true)}
          onInterrupted={async (heard) => {
            if (activeChatId) await markReplyInterrupted(activeChatId, heard);
          }}
        />
      </div>
      <div className="max-w-4xl mx-auto mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {contextUsage ? <ContextMeter usage={contextUsage} /> : <span />}
        {activeChatId && <ReplyLengthPicker chatId={activeChatId} />}
      </div>
    </div>
  );
};

/** A direction to the AI as it is stored and sent: wrapped in ((…)) unless the user already did. */
export const asDirection = (text: string): string => {
  const trimmed = text.trim();
  return !trimmed || (trimmed.startsWith('((') && trimmed.endsWith('))')) ? trimmed : `((${trimmed}))`;
};

const MAX_FILES = 6;
const ACCEPT = 'image/png,image/jpeg,image/webp,.pdf,.txt,.md,.json,.csv,.log,.xml,.html,.yaml,.yml';

/** A file waiting to be sent: thumbnail for images, name for documents. */
const PendingFile: React.FC<{ file: File; onRemove: () => void }> = ({ file, onRemove }) => {
  const { t } = useTranslation();
  const preview = useMemo(() => (file.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 pl-1 pr-2 py-1 text-xs text-slate-300 max-w-56">
      {preview ? (
        <img src={preview} alt="" className="w-8 h-8 rounded object-cover" />
      ) : (
        <FileText className="w-4 h-4 ml-1 text-accent-400 shrink-0" />
      )}
      <span className="truncate">{file.name}</span>
      <button
        type="button"
        onClick={onRemove}
        className="text-slate-400 hover:text-rose-400"
        aria-label={t('chat.removeAttachment', { name: file.name })}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

/** Group chat: let one of the characters answer now, without a new message of the user. */
/** The user's quick replies as buttons above the input (hidden when there are none). */
const QuickReplyBar: React.FC<{ onUse: (reply: QuickReply) => void; disabled: boolean }> = ({ onUse, disabled }) => {
  const { t } = useTranslation();
  const replies = useAppStore((s) => s.quickReplies);
  const shown = replies.filter((r) => r.label.trim() && r.message.trim());
  if (shown.length === 0) return null;
  return (
    <div className="max-w-4xl mx-auto mb-2 flex flex-wrap items-center gap-1.5" role="group" aria-label={t('quickReplies.bar')} data-quick-replies>
      {shown.map((reply, index) => (
        <button
          key={`${index}-${reply.label}`}
          type="button"
          disabled={disabled && reply.mode !== 'insert'}
          onClick={() => onUse(reply)}
          title={reply.message}
          className="rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs text-slate-200 hover:border-accent-500/60 hover:bg-slate-800 disabled:opacity-40"
        >
          {reply.label}
        </button>
      ))}
    </div>
  );
};

/**
 * Group chat: who answers now, and "Auto" – the characters carry on among themselves after a
 * pause (and once their voices are done) while the user is not typing.
 */
const SpeakerChips: React.FC<{
  typing: boolean;
  whisperTo: string | null;
  onWhisperChange: (to: string | null) => void;
}> = ({ typing, whisperTo, onWhisperChange }) => {
  const { t } = useTranslation();
  const {
    activeChatId, chatSessions, activeCharacter, availableCharacters, replyLanguage, replyAs, isGenerating, isChatLoading, chatLoadError,
    groupAutoTalk, setGroupAutoTalk, storedMessages,
  } = useStoreFields(
    'activeChatId', 'chatSessions', 'activeCharacter', 'availableCharacters', 'replyLanguage', 'replyAs', 'isGenerating', 'isChatLoading', 'chatLoadError',
    'groupAutoTalk', 'setGroupAutoTalk', 'storedMessages',
  );
  const speakers = chatSpeakers(activeCharacter, chatSessions.find((s) => s.id === activeChatId), availableCharacters);
  const group = speakers.length > 1;
  const last = storedMessages[storedMessages.length - 1];
  const lastKey = last ? `${last.id}\n${last.swipe_index}\n${last.content.length}` : '';
  const busy = isGenerating || isChatLoading || !!chatLoadError;
  useEffect(() => {
    if (!group || !groupAutoTalk || busy || typing || last?.role !== 'assistant') return undefined;
    let stopped = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        await streamingTts.waitForIdle();
        const state = useAppStore.getState();
        if (stopped || !state.groupAutoTalk || state.isGenerating) return;
        if (repliesSinceUser(state.storedMessages) >= GROUP_AUTO_MAX_REPLIES) return;
        await state.continueGroupOnOwn();
      })();
    }, GROUP_AUTO_PAUSE_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the last message
  }, [group, groupAutoTalk, busy, typing, lastKey]);
  if (!group) return null;
  return (
    <div role="group" aria-label={t('chat.replyAsLabel')} className="max-w-4xl mx-auto mb-2 flex flex-wrap items-center gap-1.5 text-xs" data-speaker-chips>
      <span className="text-slate-400">{t('chat.replyAsLabel')}</span>
      <button
        type="button"
        onClick={() => setGroupAutoTalk(!groupAutoTalk)}
        disabled={isChatLoading || !!chatLoadError}
        aria-pressed={groupAutoTalk}
        title={t('chat.autoTalkHint')}
        data-group-auto
        className={`rounded-full border px-2.5 py-0.5 disabled:opacity-40 ${groupAutoTalk
          ? 'border-accent-500 bg-accent-500/20 text-accent-200'
          : 'border-slate-700 text-slate-200 hover:bg-slate-800'}`}
      >
        {t('chat.autoTalk')}
      </button>
      {speakers.map(({ id, character }) => {
        const name = presentedAs(character, replyLanguage).name;
        return (
          <button
            key={id || 'host'}
            type="button"
            onClick={() => void replyAs(id)}
            disabled={isGenerating || isChatLoading || !!chatLoadError}
            aria-label={t('chat.replyAs', { name })}
            title={t('chat.replyAs', { name })}
            className="rounded-full border border-slate-700 px-2.5 py-0.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
          >
            {name}
          </button>
        );
      })}
      <label className="ml-auto flex items-center gap-1.5 text-slate-400" title={t('group.whisperHint')}>
        <Ear className="w-3.5 h-3.5" aria-hidden="true" />
        {t('group.whisperLabel')}
        <select
          value={whisperTo ?? '-'}
          onChange={(e) => onWhisperChange(e.target.value === '-' ? null : e.target.value)}
          aria-describedby="chat-whisper-hint"
          data-chat-whisper
          className={`rounded-md border px-1.5 py-0.5 text-xs ${whisperTo !== null
            ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-200'
            : 'border-slate-700 bg-app text-slate-200'}`}
        >
          <option value="-">{t('group.whisperNobody')}</option>
          {speakers.map(({ id, character }) => (
            <option key={id || 'host'} value={id}>{t('group.whisperTo', { name: presentedAs(character, replyLanguage).name })}</option>
          ))}
        </select>
      </label>
      <span id="chat-whisper-hint" className="sr-only">{t('group.whisperHint')}</span>
    </div>
  );
};

/** How long the replies of this chat should be; saved with the chat (empty = as the template says). */
const ReplyLengthPicker: React.FC<{ chatId: string }> = ({ chatId }) => {
  const { t } = useTranslation();
  const style = useAppStore((s) => s.chatSessions.find((session) => session.id === chatId)?.style);
  const updateChatStyle = useAppStore((s) => s.updateChatStyle);
  const value = style?.reply_length ?? '';
  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-400" title={t('chat.replyLengthHint')}>
      {t('chat.replyLength')}
      <select
        value={value}
        onChange={(e) => {
          updateChatStyle(chatId, { ...DEFAULT_CHAT_STYLE, ...style, reply_length: e.target.value })
            .catch((err) => reportFailure('Saving the reply length failed:', err));
        }}
        className="rounded-md border border-slate-700 bg-app px-1.5 py-0.5 text-xs text-slate-200"
        data-reply-length
      >
        {REPLY_LENGTHS.map((length) => (
          <option key={length} value={length}>{t(`chat.replyLength.${length || 'default'}` as TranslationKey)}</option>
        ))}
      </select>
    </label>
  );
};

/**
 * How full the context window was for the last reply and how many old messages were left out; a
 * click shows how it split up and, in the simple view, what "context" means.
 */
const ContextMeter: React.FC<{ usage: ContextUsage }> = ({ usage }) => {
  const { t, tPlural } = useTranslation();
  const expertMode = useAppStore((s) => s.expertMode);
  const breakdown = useAppStore((s) => s.contextBreakdown);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const room = Math.max(1, usage.context_tokens - usage.reserve_tokens);
  const percent = Math.min(100, Math.round((usage.prompt_tokens / room) * 100));
  const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
  const label = expertMode
    ? t(usage.estimated ? 'chat.contextEstimated' : 'chat.context', { used: k(usage.prompt_tokens), total: k(usage.context_tokens) })
    : t('chat.contextSimple', { percent });
  return (
    <div ref={boxRef} className="relative flex items-center gap-2 text-xs text-slate-400">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="context-breakdown-panel"
        data-context-meter
        className="flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-slate-800/60 hover:text-slate-200"
        title={`${t(usage.estimated ? 'chat.contextEstimated' : 'chat.context', {
          used: k(usage.prompt_tokens),
          total: k(usage.context_tokens),
        })}. ${t('chat.contextTitle', { reserve: k(usage.reserve_tokens) })}`}
      >
        <div className="h-1 w-16 rounded-full bg-slate-800 overflow-hidden" aria-hidden="true">
          <div
            className={`h-full ${percent >= 90 ? 'bg-amber-500' : 'bg-accent-500'}`}
            style={{ width: `${percent}%` }}
          />
        </div>
        <span data-context-percent={percent}>{label}</span>
      </button>
      {usage.dropped_messages > 0 && (
        <span className="text-amber-400">
          {tPlural('chat.contextDropped', usage.dropped_messages)}
        </span>
      )}
      {open && (
        <div
          id="context-breakdown-panel"
          role="dialog"
          aria-label={t('context.title')}
          className="absolute bottom-full left-0 z-30 mb-2 w-[min(26rem,calc(100vw-2rem))] space-y-3 rounded-xl border border-slate-700 bg-slate-900/95 p-4 text-slate-300 shadow-2xl backdrop-blur"
        >
          <p className="text-sm font-semibold text-slate-100">{t('context.title')}</p>
          {!expertMode && <p className="text-xs text-slate-400">{t('chat.contextSimpleHint')}</p>}
          {breakdown ? <ContextBreakdownView breakdown={breakdown} /> : <p className="text-xs text-slate-400">{t('context.noBreakdown')}</p>}
          {usage.dropped_messages > 0 && <p className="text-xs text-amber-300/90">{t('context.droppedHint')}</p>}
        </div>
      )}
    </div>
  );
};
