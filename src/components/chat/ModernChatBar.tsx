import {
  BellOff, BellRing, Brain, Camera, ChevronDown, Cloud, Cpu, Eye, FileText, MessageSquare, MoreHorizontal, PanelLeft, PanelRight,
  PlugZap, Rows3, Search, Sparkles, Trash2, Users, Volume2, VolumeX, Wrench,
} from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { translate, useTranslation } from '../../i18n';
import { DropdownMenu, type DropdownMenuItem } from '../ui/DropdownMenu';
import { VolumePopover } from '../ui/VolumePopover';
import { ChatAmbientQuick } from './ChatAmbientQuick';
import { streamingTts } from '../../services/streamingTts';
import { localizeCard } from '../../utils/cardI18n';
import { toast } from '../ui/feedback';
import { errorMessage } from '../../utils/errors';
import { ChatValuesChip, GuestAvatars } from './ChatValues';
import type { UiStyle } from '../../services/theme';

interface Toggle {
  on: boolean;
  set: (on: boolean) => void;
}

export interface ModernChatBarProps {
  variant: UiStyle;
  sessionsOpen: boolean;
  onToggleSessions: () => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  avatar: Toggle;
  avatarRight: Toggle;
  everyone: Toggle | null;
  compact: Toggle;
  onVoice: () => void;
  onPromptLog: () => void;
  onSelfie: (() => void) | null;
  onDelete: (() => void) | null;
}

/** Look of the bar's round buttons per style. */
const CHIP: Record<ModernChatBarProps['variant'], string> = {
  glow: 'rounded-full border border-white/10 bg-white/6 text-slate-200 hover:border-accent-400/40 hover:text-accent-100',
  pop: 'rounded-control ui-surface ui-press text-accent-200 hover:text-accent-100',
};
const FOCUS = 'outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-accent-400';

/**
 * The chat bar of Glow and Pop: character (Glow) or chat title (Pop), the values chip, reading
 * aloud and one "…" menu for everything else – the old toolbar and HUD buttons live there.
 */
export const ModernChatBar = (props: ModernChatBarProps) => {
  const { variant, avatar, avatarRight, everyone, compact } = props;
  const { t, currentLanguage } = useTranslation();
  const {
    activeCharacter, availableCharacters, selectCharacter, setActiveTab, chatSessions, activeChatId, activeVoiceConfig, autoTtsEnabled,
    setAutoTtsEnabled, expertMode, selectedBackend, setSelectedBackend, serverStatus, serverConfig, openSettingsSection, chatTools,
    setChatTools, setServerConfig, setMemoryDrawerOpen, generateSceneImage, isGeneratingSceneImage, proactive, setProactiveMuted,
  } = useStoreFields(
    'activeCharacter', 'availableCharacters', 'selectCharacter', 'setActiveTab', 'chatSessions', 'activeChatId', 'activeVoiceConfig',
    'autoTtsEnabled', 'setAutoTtsEnabled', 'expertMode', 'selectedBackend', 'setSelectedBackend', 'serverStatus', 'serverConfig',
    'openSettingsSection', 'chatTools', 'setChatTools', 'setServerConfig', 'setMemoryDrawerOpen', 'generateSceneImage',
    'isGeneratingSceneImage', 'proactive', 'setProactiveMuted',
  );
  const chip = `${CHIP[variant]} ${FOCUS}`;
  const session = chatSessions.find((s) => s.id === activeChatId);
  const canSpeak = !!activeVoiceConfig && activeVoiceConfig.engine !== 'disabled';
  const card = activeCharacter ? localizeCard(activeCharacter.card.data, currentLanguage) : null;
  const subtitle = card ? (card.extensions?.custom_title as string) || (card.extensions?.sow_title as string) || card.tags?.[0] || '' : '';

  const sceneImage = async () => {
    try {
      if (await generateSceneImage('chat')) toast.success(translate('hud.imageDone'));
    } catch (e) {
      toast.error(translate('hud.imageFailed', { error: errorMessage(e) }));
    }
  };

  const items: DropdownMenuItem[] = [
    ...(canSpeak
      ? [{
          id: 'read-aloud',
          label: t('chat.readAloud'),
          icon: autoTtsEnabled ? Volume2 : VolumeX,
          toggled: autoTtsEnabled,
          onSelect: () => {
            setAutoTtsEnabled(!autoTtsEnabled);
            if (autoTtsEnabled) streamingTts.cancel();
          },
        }]
      : []),
    { id: 'voice', label: t('chat.voiceTooltip'), icon: Volume2, onSelect: props.onVoice },
    { id: 'search', label: t('chat.search'), icon: Search, toggled: props.searchOpen, onSelect: props.onToggleSearch },
    ...(activeCharacter
      ? [
          { id: 'avatar', label: t('chat.avatar'), icon: Eye, toggled: avatar.on, separatorBefore: true, onSelect: () => avatar.set(!avatar.on) },
          ...(avatar.on
            ? [avatarRight.on
                ? { id: 'avatar-side', label: t('chat.avatarLeft'), icon: PanelLeft, onSelect: () => avatarRight.set(false) }
                : { id: 'avatar-side', label: t('chat.avatarRight'), icon: PanelRight, onSelect: () => avatarRight.set(true) }]
            : []),
          ...(everyone ? [{ id: 'everyone', label: t('group.showEveryone'), icon: Users, toggled: everyone.on, onSelect: () => everyone.set(!everyone.on) }] : []),
        ]
      : []),
    { id: 'compact', label: t('chat.compact'), icon: Rows3, toggled: compact.on, onSelect: () => compact.set(!compact.on) },
    {
      id: 'reasoning',
      label: t('chat.reasoningMenu'),
      icon: Sparkles,
      toggled: serverConfig.reasoning_mode,
      hint: serverConfig.reasoning_mode ? t('hud.reasoningOnHint') : t('hud.reasoningOffHint'),
      separatorBefore: true,
      onSelect: () => setServerConfig({ reasoning_mode: !serverConfig.reasoning_mode }),
    },
    { id: 'scene-image', label: t('hud.photo'), icon: Camera, hint: t('hud.photoHint'), disabled: isGeneratingSceneImage, onSelect: () => void sceneImage() },
    ...(props.onSelfie ? [{ id: 'selfie', label: t('selfie.request'), icon: Camera, onSelect: props.onSelfie }] : []),
    ...(proactive.enabled && activeCharacter
      ? [proactive.muted_character_ids.includes(activeCharacter.id)
          ? { id: 'proactive', label: t('proactive.allowCharacter'), icon: BellRing, onSelect: () => setProactiveMuted(activeCharacter.id, false) }
          : { id: 'proactive', label: t('proactive.muteCharacter'), icon: BellOff, onSelect: () => setProactiveMuted(activeCharacter.id, true) }]
      : []),
    ...(expertMode
      ? [
          { id: 'backend-local', label: t('chat.localLlm'), icon: Cpu, toggled: selectedBackend === 'local', separatorBefore: true, onSelect: () => setSelectedBackend('local') },
          { id: 'backend-cloud', label: t('chat.cloudApi'), icon: Cloud, toggled: selectedBackend === 'cloud', onSelect: () => setSelectedBackend('cloud') },
          { id: 'tools', label: t('chat.tools'), icon: Wrench, toggled: chatTools, hint: t('chat.toolsHint'), onSelect: () => setChatTools(!chatTools) },
          { id: 'prompt-log', label: t('promptLog.open'), icon: FileText, onSelect: props.onPromptLog },
        ]
      : []),
    ...(props.onDelete ? [{ id: 'delete', label: t('chat.deleteSession'), icon: Trash2, separatorBefore: true, onSelect: props.onDelete }] : []),
  ];

  const sessionsButton = (
    <button
      type="button"
      onClick={props.onToggleSessions}
      aria-expanded={props.sessionsOpen}
      title={t('chat.sessionsTooltip')}
      data-chat-sessions-button
      className={`flex min-w-0 items-center gap-2 px-3 py-1.5 text-xs font-semibold ${chip}`}
    >
      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-accent-300" />
      <span className="max-w-48 truncate">{session?.title || t('chat.sessions')}</span>
    </button>
  );

  const characterSwitch = (nameClass: string) => activeCharacter && card && (
    <DropdownMenu
      align="left"
      triggerLabel={t('hud.switchCharacter')}
      triggerClassName={`flex items-center gap-1.5 rounded text-left ${FOCUS}`}
      trigger={
        <>
          <span className={`truncate font-display ${nameClass}`}>{card.name}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
        </>
      }
      heading={t('hud.availableCharacters')}
      menuClassName="w-72 max-h-80 overflow-y-auto"
      items={[
        ...availableCharacters.map((char) => ({
          label: char.card.data.name,
          description: localizeCard(char.card.data, currentLanguage).personality || t('hud.noDescription'),
          checked: activeCharacter.id === char.id,
          leading: char.avatar_data_url ? (
            <img src={char.avatar_data_url} alt="" decoding="async" className="h-8 w-8 shrink-0 rounded-full object-cover" />
          ) : (
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-700 text-xs font-bold">{char.card.data.name.charAt(0)}</span>
          ),
          onSelect: () => selectCharacter(char),
        })),
        { label: t('hud.openLibrary'), icon: Users, onSelect: () => setActiveTab('characters') },
      ]}
    />
  );

  // Local model without a running server: the first message starts it; without a model nothing answers.
  const serverBadge =
    selectedBackend === 'local' && serverStatus.state !== 'running' ? (
      <button
        type="button"
        onClick={() => openSettingsSection(serverConfig.model_path ? 'server' : 'hub')}
        title={t('chat.openSettings')}
        data-chat-ai-badge={serverConfig.model_path ? 'on-demand' : 'missing'}
        className={`hidden lg:flex items-center gap-1.5 px-3 py-1.5 text-xs ${serverConfig.model_path ? chip : `rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-200 ${FOCUS}`}`}
      >
        <PlugZap className="h-3.5 w-3.5" />
        {serverConfig.model_path ? t('chat.serverOnDemand') : t('chat.noModelBadge')}
      </button>
    ) : null;

  const actions = (
    <div className="flex shrink-0 items-center gap-2">
      {serverBadge}
      {variant === 'pop' && canSpeak && (
        <button
          type="button"
          onClick={() => {
            setAutoTtsEnabled(!autoTtsEnabled);
            if (autoTtsEnabled) streamingTts.cancel();
          }}
          aria-pressed={autoTtsEnabled}
          className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold ${chip}`}
        >
          {autoTtsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          {t('chat.readAloud')}
        </button>
      )}
      <ChatValuesChip className={`px-3 py-1.5 text-xs font-medium ${chip}`} />
      {/* The memory is used often enough for its own button (it is also in the values card). */}
      <button
        type="button"
        onClick={() => setMemoryDrawerOpen(true)}
        title={t('hud.memoryHint')}
        aria-label={t('hud.memoryHint')}
        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ${chip}`}
      >
        <Brain className="h-3.5 w-3.5 text-accent-300" />
        <span className="hidden xl:inline">{t('hud.memory')}</span>
      </button>
      {/* Volume plus this chat's ambient sound, without opening the chat style. */}
      <VolumePopover triggerClassName={`flex items-center gap-1.5 p-2 text-xs ${chip}`} labelClassName="hidden">
        <ChatAmbientQuick />
      </VolumePopover>
      <DropdownMenu
        triggerLabel={t('chat.moreActions')}
        triggerClassName={`grid h-9 w-9 place-items-center ${chip}`}
        trigger={<MoreHorizontal className="h-4 w-4" />}
        menuClassName="max-h-[70vh] overflow-y-auto"
        items={items}
      />
    </div>
  );

  if (variant === 'pop') {
    return (
      <div className="relative z-30 flex flex-wrap items-center gap-3 border-b-2 border-dashed border-accent-500/20 px-5 py-3" data-chat-bar="pop">
        {activeCharacter && (
          <div className="flex min-w-0 items-center gap-2">
            {characterSwitch('text-base font-extrabold text-slate-50')}
            <GuestAvatars />
          </div>
        )}
        {sessionsButton}
        <div className="flex-1" />
        {actions}
      </div>
    );
  }

  return (
    <div className="relative z-30 flex flex-wrap items-center gap-4 px-6 pb-3 pt-5" data-chat-bar="glow">
      {activeCharacter && card && (
        <div className="flex min-w-0 items-center gap-3.5">
          {activeCharacter.avatar_data_url ? (
            <img
              src={activeCharacter.avatar_data_url}
              alt=""
              className="h-12 w-12 shrink-0 rounded-full object-cover object-top ring-2 ring-accent-500 ring-offset-2 ring-offset-transparent ui-glow"
            />
          ) : (
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent-700 font-display text-lg font-bold text-white ui-glow">{card.name.charAt(0)}</span>
          )}
          <GuestAvatars />
          <div className="min-w-0">
            {characterSwitch('text-xl font-semibold text-slate-50')}
            {subtitle && <p className="truncate text-xs text-slate-400">{subtitle}</p>}
          </div>
        </div>
      )}
      <div className="flex-1" />
      {sessionsButton}
      {actions}
    </div>
  );
};
