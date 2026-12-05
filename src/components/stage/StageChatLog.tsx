import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStoreFields } from '../../store/useAppStore';
import { api } from '../../services/api';
import { speakStageMessages } from '../../services/stageVoice';
import type { SceneTurnMessage } from '../../types';
import { StageEventCardView } from './StageEventCardView';
import { PacedStageText } from './StageText';
import { findCharacterByName } from '../../utils/characterName';
import {
  Compass,
  MessageSquare,
  Sword,
  Brain,
  Clapperboard,
  Ear,
  Bot,
  Edit3,
  Trash2,
  RotateCcw,
  Volume2,
  Check,
  X,
  Square,
  Languages,
  Loader2,
} from 'lucide-react';
import { translate, useTranslation } from '../../i18n';
import { toast } from '../ui/feedback';
import { errorMessage } from '../../utils/errors';

/** The game master's messages carry the English default name; it is shown in the interface language. */
const gmName = (name: string | undefined) =>
  !name || name === 'Game Master' ? translate('stage.gameMaster') : name;

export const StageChatLog: React.FC<{ visible?: boolean }> = ({ visible = true }) => {
  const { t } = useTranslation();
  const {
    stageState,
    isProcessingStageTurn,
    editStageTurnMessage,
    deleteStageTurnMessage,
    regenerateStageTurn,
    stageLive,
    applyStageStream,
    stopStageTurn,
    availableCharacters,
    translateText,
  } = useStoreFields(
    'stageState', 'isProcessingStageTurn', 'editStageTurnMessage', 'deleteStageTurnMessage',
    'regenerateStageTurn', 'stageLive', 'applyStageStream', 'stopStageTurn', 'availableCharacters', 'translateText',
  );

  const logRef = useRef<HTMLDivElement>(null);
  // Companions' pictures come from the library (the scene stores them only for NPCs).
  const avatarOf = useCallback(
    (url: string | null | undefined, name: string, role?: string) =>
      url || (role === 'companion' ? findCharacterByName(availableCharacters, name)?.avatar_data_url : null) || null,
    [availableCharacters],
  );
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  // Translations of single messages into the app language, kept while the log is open.
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);

  // Live text of the running turn (guarded: StrictMode would otherwise subscribe twice).
  useEffect(() => {
    let subscribed = true;
    let unlisten: (() => void) | undefined;
    api
      .onStageStream((event) => {
        if (subscribed) applyStageStream(event);
      })
      .then((fn) => {
        if (subscribed) unlisten = fn;
        else fn();
      })
      .catch(() => {});
    return () => {
      subscribed = false;
      unlisten?.();
    };
  }, [applyStageStream]);

  const liveLength = stageLive.reduce((sum, m) => sum + m.text.length, 0);
  useEffect(() => {
    const log = logRef.current;
    if (visible && log) log.scrollTop = log.scrollHeight;
  }, [stageState?.chat_log?.length, isProcessingStageTurn, liveLength, visible]);
  // Text revealed at the reading pace grows without new messages: stay at the bottom while
  // the player is there (a few lines of leeway), but leave them alone when they scrolled up.
  useEffect(() => {
    const log = logRef.current;
    if (!visible || !log) return;
    let atBottom = true;
    const onScroll = () => {
      atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    };
    const observer = new MutationObserver(() => {
      if (atBottom) log.scrollTop = log.scrollHeight;
    });
    observer.observe(log, { childList: true, subtree: true, characterData: true });
    log.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      log.removeEventListener('scroll', onScroll);
    };
  }, [visible]);
  // While text streams, the "GM is thinking" note only shows between speakers.
  const waiting = isProcessingStageTurn && stageLive.every((m) => m.done);
  const messages = stageState?.chat_log || [];

  const handleStartEdit = (id: string, content: string) => {
    setEditingMessageId(id);
    setEditDraft(content);
  };

  const handleSaveEdit = async (id: string) => {
    if (!editDraft.trim()) return;
    try {
      await editStageTurnMessage(id, editDraft.trim());
      setEditingMessageId(null);
    } catch (err) {
      toast.error(translate('toast.editFailed', { error: errorMessage(err) }));
    }
  };

  // No confirmation: the toast offers "Undo".
  const handleDeleteMessage = async (id: string) => {
    try {
      await deleteStageTurnMessage(id);
    } catch (err) {
      toast.error(translate('toast.deleteFailed', { error: errorMessage(err) }));
    }
  };

  const handleRegenerate = async () => {
    try {
      await regenerateStageTurn();
    } catch (err) {
      toast.error(translate('toast.regenerateFailed', { error: errorMessage(err) }));
    }
  };

  const toggleTranslation = async (msg: SceneTurnMessage) => {
    if (translations[msg.id] !== undefined) {
      setTranslations(({ [msg.id]: _removed, ...rest }) => rest);
      return;
    }
    setTranslatingId(msg.id);
    try {
      const text = await translateText(msg.content);
      setTranslations((current) => ({ ...current, [msg.id]: text }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setTranslatingId(null);
    }
  };
  const translateButton = (msg: SceneTurnMessage, size: string) => (
    <button
      onClick={() => void toggleTranslation(msg)}
      disabled={translatingId === msg.id}
      title={t(translations[msg.id] !== undefined ? 'chat.hideTranslation' : 'chat.translateHint')}
      aria-label={t(translations[msg.id] !== undefined ? 'chat.hideTranslation' : 'chat.translate')}
      aria-pressed={translations[msg.id] !== undefined}
      className="p-1 rounded-lg text-slate-400 hover:text-accent-300 hover:bg-slate-800 transition"
    >
      {translatingId === msg.id ? <Loader2 className={`${size} animate-spin`} /> : <Languages className={size} />}
    </button>
  );
  const translationBlock = (msg: SceneTurnMessage) =>
    translations[msg.id] !== undefined && (
      <div className="mt-2 pt-2 border-t border-slate-700/70 text-slate-300">
        <div className="mb-1 flex items-center gap-1 text-[11px] text-slate-400">
          <Languages className="w-3 h-3" /> {t('chat.translation')}
        </div>
        <div className="whitespace-pre-wrap">{translations[msg.id]}</div>
      </div>
    );

  // The app's voices: the companion's own, the narrator's for game master and NPCs.
  const handleSpeak = (msg: SceneTurnMessage) => {
    void speakStageMessages([msg], availableCharacters, true);
  };

  const getModeBadge = (mode: string, whisperTarget?: string | null) => {
    switch (mode) {
      case 'say':
        return (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-blue-400 bg-blue-950/60 px-2 py-0.5 rounded-full border border-blue-500/30">
            <MessageSquare className="w-2.5 h-2.5" /> {t('stage.badgeSay')}
          </span>
        );
      case 'do':
        return (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-400 bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-500/30">
            <Sword className="w-2.5 h-2.5" /> {t('stage.badgeDo')}
          </span>
        );
      case 'think':
        return (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-accent-400 bg-accent-950/60 px-2 py-0.5 rounded-full border border-accent-500/30">
            <Brain className="w-2.5 h-2.5" /> {t('stage.badgeThink')}
          </span>
        );
      case 'direct':
        return (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-rose-400 bg-rose-950/60 px-2 py-0.5 rounded-full border border-rose-500/30">
            <Clapperboard className="w-2.5 h-2.5" /> {t('stage.badgeDirect')}
          </span>
        );
      case 'whisper':
        return (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-500/30">
            <Ear className="w-2.5 h-2.5" />{' '}
            {whisperTarget ? t('stage.badgeWhisperTo', { name: whisperTarget }) : t('stage.badgeWhisper')}
          </span>
        );
      default:
        return null;
    }
  };

  /* oxlint-disable react/memo-dependencies -- The history follows its data; the render helpers are new each render and would void the memo. */
  const renderedHistory = useMemo(() => (
    <>
      {messages.map((msg, index) => {
        const isGm = msg.sender_role === 'gm';
        const isPlayer = msg.sender_role === 'player';
        const isCompanion = msg.sender_role === 'companion';
        const isLastMessage = index === messages.length - 1;
        const isEditing = editingMessageId === msg.id;

        if (isGm) {
          return (
            <div
              key={msg.id}
              className="group relative p-4 sm:p-5 rounded-2xl bg-linear-to-br from-slate-900/90 via-accent-950/25 to-slate-900/90 border border-accent-500/30 shadow-xl backdrop-blur space-y-2.5"
            >
              {/* Floating Action Bar on Hover */}
              <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 bg-app/90 border border-slate-700/80 rounded-xl px-1.5 py-1 shadow-lg backdrop-blur">
                <button
                  onClick={() => handleSpeak(msg)}
                  title={t('stage.speak')}
                  aria-label={t('stage.speak')}
                  className="p-1 rounded-lg text-slate-400 hover:text-accent-300 hover:bg-slate-800 transition"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
                {translateButton(msg, 'w-3.5 h-3.5')}
                <button
                  onClick={() => handleStartEdit(msg.id, msg.content)}
                  disabled={isProcessingStageTurn}
                  title={t('stage.editMessage')}
                  aria-label={t('stage.editMessage')}
                  className="p-1 rounded-lg text-slate-400 hover:text-accent-300 hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                {isLastMessage && (
                  <button
                    onClick={handleRegenerate}
                  disabled={isProcessingStageTurn}
                    title={t('stage.regenerateTurn')}
                    aria-label={t('stage.regenerateTurn')}
                    className="p-1 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  onClick={() => handleDeleteMessage(msg.id)}
                  disabled={isProcessingStageTurn}
                  title={t('stage.deleteMessage')}
                  aria-label={t('stage.deleteMessage')}
                  className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between border-b border-accent-500/20 pb-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-accent-500/20 text-accent-300">
                    <Compass className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-accent-200 uppercase tracking-wider">
                    {gmName(msg.sender_name)}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-mono pr-20 group-hover:pr-24 transition-all">
                  {new Date(msg.timestamp * 1000).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              {/* GM Narration Text or Edit Mode */}
              {isEditing ? (
                <div className="space-y-2 pt-1">
                  <textarea
                    autoFocus
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    rows={4}
                    className="w-full p-2.5 rounded-xl bg-app border border-accent-500/50 text-xs text-slate-100 focus:outline-hidden focus:border-accent-400 resize-y"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={() => setEditingMessageId(null)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1 transition"
                    >
                      <X className="w-3 h-3" /> {t('common.cancel')}
                    </button>
                    <button
                      onClick={() => handleSaveEdit(msg.id)}
                  disabled={isProcessingStageTurn}
                      className="px-3 py-1 rounded-lg bg-accent-600 hover:bg-accent-500 text-white text-xs font-semibold flex items-center gap-1 transition disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Check className="w-3 h-3" /> {t('stage.save')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap font-sans">
                  <PacedStageText id={msg.id} text={msg.content} />
                  {translationBlock(msg)}
                </div>
              )}

              {/* Event Card if attached */}
              {msg.event_card && <StageEventCardView card={msg.event_card} />}
            </div>
          );
        }

        return (
          <div
            key={msg.id}
            className={`group relative flex flex-col space-y-1.5 ${
              isPlayer ? 'items-end' : 'items-start'
            }`}
          >
            {/* Sender and mode header */}
            <div className="flex items-center gap-2 px-1">
              {avatarOf(msg.avatar_url, msg.sender_name, msg.sender_role) && (
                <img src={avatarOf(msg.avatar_url, msg.sender_name, msg.sender_role)!} alt="" decoding="async" className="w-8 h-8 rounded-lg object-cover" />
              )}
              {msg.sender_role === 'npc' && <span className="text-[11px] text-emerald-400 font-semibold">NPC</span>}
              <span className="text-xs font-bold text-slate-300">
                {msg.sender_name}
              </span>
              {getModeBadge(msg.turn_mode, msg.whisper_target)}
              <span className="text-[11px] text-slate-400 font-mono">
                {new Date(msg.timestamp * 1000).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>

            {/* Bubble & Hover Actions */}
            <div className="relative group max-w-[85%] sm:max-w-[75%]">
              {/* Floating Action Bar on Hover */}
              <div
                className={`absolute -top-3 ${
                  isPlayer ? 'left-2' : 'right-2'
                } opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 bg-app/95 border border-slate-700/80 rounded-xl px-1.5 py-0.5 shadow-lg backdrop-blur z-20`}
              >
                <button
                  onClick={() => handleSpeak(msg)}
                  title={t('stage.speak')}
                  aria-label={t('stage.speak')}
                  className="p-1 rounded-lg text-slate-400 hover:text-accent-300 hover:bg-slate-800 transition"
                >
                  <Volume2 className="w-3 h-3" />
                </button>
                {!isPlayer && translateButton(msg, 'w-3 h-3')}
                <button
                  onClick={() => handleStartEdit(msg.id, msg.content)}
                  disabled={isProcessingStageTurn}
                  title={t('stage.editMessage')}
                  aria-label={t('stage.editMessage')}
                  className="p-1 rounded-lg text-slate-400 hover:text-accent-300 hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
                {isLastMessage && (
                  <button
                    onClick={handleRegenerate}
                  disabled={isProcessingStageTurn}
                    title={t('stage.regenerateTurn')}
                    aria-label={t('stage.regenerateTurn')}
                    className="p-1 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
                <button
                  onClick={() => handleDeleteMessage(msg.id)}
                  disabled={isProcessingStageTurn}
                  title={t('stage.deleteMessage')}
                  aria-label={t('stage.deleteMessage')}
                  className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>

              {isEditing ? (
                <div className="p-3 rounded-2xl bg-slate-900 border border-accent-500/50 space-y-2">
                  <textarea
                    autoFocus
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    rows={3}
                    className="w-full p-2 rounded-xl bg-app border border-slate-700 text-xs text-slate-100 focus:outline-hidden focus:border-accent-400 resize-y"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={() => setEditingMessageId(null)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1 transition"
                    >
                      <X className="w-3 h-3" /> {t('common.cancel')}
                    </button>
                    <button
                      onClick={() => handleSaveEdit(msg.id)}
                  disabled={isProcessingStageTurn}
                      className="px-3 py-1 rounded-lg bg-accent-600 hover:bg-accent-500 text-white text-xs font-semibold flex items-center gap-1 transition disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Check className="w-3 h-3" /> {t('stage.save')}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={`p-3.5 rounded-2xl text-xs sm:text-sm shadow-md leading-relaxed whitespace-pre-wrap ${
                    isPlayer
                      ? 'bg-blue-600/20 border border-blue-500/40 text-blue-100 rounded-tr-sm'
                      : isCompanion
                      ? 'bg-accent-900/30 border border-accent-500/40 text-accent-100 rounded-tl-sm'
                      : 'bg-slate-800/80 border border-slate-700 text-slate-200 rounded-tl-sm'
                  }`}
                >
                  <PacedStageText id={msg.id} text={msg.content} />
                  {translationBlock(msg)}

                  {/* Event Card if attached */}
                  {msg.event_card && <StageEventCardView card={msg.event_card} />}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </>
    // oxlint-disable-next-line react/exhaustive-deps
  ), [messages, isProcessingStageTurn, editingMessageId, editDraft, translations, translatingId, avatarOf, t]);
  /* oxlint-enable react/memo-dependencies */

  if (!stageState) return null;

  return (
    <div ref={logRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 relative z-10">
      {renderedHistory}

      {/* Live text of the running turn */}
      {stageLive.map((live) =>
        live.sender_role === 'gm' ? (
          <div
            key={live.message_id}
            className="p-4 sm:p-5 rounded-2xl bg-linear-to-br from-slate-900/90 via-accent-950/25 to-slate-900/90 border border-accent-500/30 shadow-xl backdrop-blur space-y-2.5"
          >
            <div className="flex items-center gap-2 border-b border-accent-500/20 pb-2">
              <div className="p-1.5 rounded-lg bg-accent-500/20 text-accent-300">
                <Compass className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-accent-200 uppercase tracking-wider">{gmName(live.sender_name)}</span>
            </div>
            <div className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap font-sans">
              <PacedStageText id={live.message_id} text={live.text} live />
              {!live.done && <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-accent-400 animate-pulse align-middle" />}
            </div>
          </div>
        ) : (
          <div key={live.message_id} className="flex flex-col items-start space-y-1.5">
            <div className="flex items-center gap-2 px-1">
              {avatarOf(live.avatar_url, live.sender_name, live.sender_role) && (
                <img src={avatarOf(live.avatar_url, live.sender_name, live.sender_role)!} alt="" decoding="async" className="w-5 h-5 rounded-full object-cover" />
              )}
              <span className="text-xs font-bold text-slate-300">{live.sender_name}</span>
            </div>
            <div className="max-w-[85%] sm:max-w-[75%] p-3.5 rounded-2xl rounded-tl-sm text-xs sm:text-sm shadow-md leading-relaxed whitespace-pre-wrap bg-accent-900/30 border border-accent-500/40 text-accent-100">
              <PacedStageText id={live.message_id} text={live.text} live />
              {!live.done && <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-accent-400 animate-pulse align-middle" />}
            </div>
          </div>
        ),
      )}

      {/* Processing Turn Indicator */}
      {isProcessingStageTurn && (
        <div className="flex items-center gap-2">
          {waiting && (
            <div className="flex-1 flex items-center gap-2 p-3.5 rounded-xl bg-accent-950/30 border border-accent-500/30 animate-pulse text-xs text-accent-300">
              <Bot className="w-4 h-4 animate-spin" />
              <span>{t('stage.gmThinking')}</span>
            </div>
          )}
          <button
            onClick={() => void stopStageTurn()}
            className="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-semibold"
            title={t('stage.stopTurnHint')}
          >
            <Square className="w-3.5 h-3.5 fill-white" />
            {t('stage.stopTurn')}
          </button>
        </div>
      )}

    </div>
  );
};
