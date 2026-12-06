import { useAppStore, useStoreFields } from '../../store/useAppStore';
import { Heart, Zap, Smile, Users, ChevronDown, ChevronLeft, ChevronRight, BookOpen, Brain, Sparkles, Camera, Loader2 } from 'lucide-react';
import { usePersistentFlag } from '../../hooks/usePersistentFlag';
import { CognitiveMemoryDrawer } from './CognitiveMemoryDrawer';
import { translate, useTranslation, type TranslationKey } from '../../i18n';
import { toast } from '../ui/feedback';
import { DropdownMenu } from '../ui/DropdownMenu';
import { errorMessage } from '../../utils/errors';
import { chatLorebooks } from '../../utils/lorebookUsage';
import { localizeCard } from '../../utils/cardI18n';
import { chatGuests, presentedAs } from '../../utils/groupChat';

/**
 * Character, story state and quick actions above the chat. The state values (and the lorebook
 * badge) fold away; `compact` makes the bar denser.
 */
/** State values the app ships (names stay as the AI writes them); shown in the interface language. */
export const STATE_LABELS: Record<string, TranslationKey> = {
  affection: 'hud.var.affection',
  zuneigung: 'hud.var.affection',
  energy: 'hud.var.energy',
  mood: 'hud.var.mood',
  trust: 'hud.var.trust',
  intimacy: 'hud.var.intimacy',
  sanity: 'hud.var.sanity',
};

export const AdaptiveHud = ({ compact = false }: { compact?: boolean }) => {
  const {
    activeCharacter,
    availableCharacters,
    selectCharacter,
    stateVariables,
    allLorebooks,
    globalLorebookIds,
    selectLorebook,
    chatSessions,
    activeChatId,
    serverConfig,
    setServerConfig,
    setActiveTab,
    generateSceneImage,
    isGeneratingSceneImage: isGeneratingImage,
  } = useStoreFields(
    'activeCharacter', 'availableCharacters', 'selectCharacter', 'stateVariables',
    'allLorebooks', 'globalLorebookIds', 'selectLorebook', 'chatSessions', 'activeChatId', 'serverConfig', 'setServerConfig', 'setActiveTab',
    'generateSceneImage', 'isGeneratingSceneImage',
  );

  const { t, tPlural, currentLanguage } = useTranslation();
  const label = (name: string) => {
    const key = STATE_LABELS[name.toLowerCase()];
    return key ? t(key) : name;
  };
  // The preset start value is German; shown in the UI language until the AI sets its own.
  const shownValue = (value: string) => (value === 'Glücklich' ? t('memory.mood.Happy') : value);
  const showMemoryDrawer = useAppStore((s) => s.isMemoryDrawerOpen);
  const setShowMemoryDrawer = useAppStore((s) => s.setMemoryDrawerOpen);
  const [showDetails, setShowDetails] = usePersistentFlag('otakusoul.hud.details', true);
  // The lorebooks this chat reads (global or bound to the character), as the prompt does.
  // In a group chat the guests read their own lorebooks too.
  const chatGuestCards = chatGuests(chatSessions.find((c) => c.id === activeChatId), availableCharacters);
  const chatLore = activeCharacter ? chatLorebooks(allLorebooks, globalLorebookIds, [activeCharacter, ...chatGuestCards]) : [];
  // With lorebooks installed but none assigned, the badge says so: the chat reads none of them.
  const loreUnassigned = chatLore.length === 0 && allLorebooks.length > 0;
  const loreLabel = loreUnassigned
    ? t('hud.lorebookNoneHint')
    : t('hud.lorebookList', { names: chatLore.map((b) => b.name).join(', ') });
  const openLore = () => {
    if (chatLore[0]) selectLorebook(chatLore[0]);
    setActiveTab('lorebooks');
  };
  const hasDetails = stateVariables.length > 0 || chatLore.length > 0 || loreUnassigned;

  const handleGenerateSituationalImage = async () => {
    try {
      const res = await generateSceneImage('chat');
      if (res) toast.success(translate('hud.imageDone'));
    } catch (e) {
      console.error('Failed to generate situational image:', e);
      toast.error(translate('hud.imageFailed', { error: errorMessage(e) }));
    }
  };

  if (!activeCharacter) {
    return null;
  }

  const data = localizeCard(activeCharacter.card.data, currentLanguage);
  const title = (data.extensions?.custom_title as string) || (data.extensions?.sow_title as string) || data.tags?.[0] || t('library.defaultTitle');

  return (
    <div
      className={`border-b border-slate-800/80 bg-slate-900/60 backdrop-blur px-4 flex items-center justify-between gap-4 z-20 ${compact ? 'py-1.5' : 'py-2.5'}`}
    >
      {/* Left: Character Info & Quick Switcher */}
      <div className="flex shrink-0 items-center gap-3 relative">
        <div className="relative shrink-0" aria-hidden>
          {activeCharacter.avatar_data_url ? (
            <img
              src={activeCharacter.avatar_data_url}
              alt={data.name}
              decoding="async"
              className={`${compact ? 'w-7 h-7' : 'w-10 h-10'} rounded-full object-cover border-2 border-accent-500/60 shadow-md`}
            />
          ) : (
            <div className={`${compact ? 'w-7 h-7' : 'w-10 h-10'} rounded-full bg-linear-to-tr from-accent-600 to-accent2-600 flex items-center justify-center text-white font-bold border-2 border-accent-500/60 shadow-md`}>
              {data.name.charAt(0)}
            </div>
          )}
          <div className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 rounded-full border-2 border-slate-900" />
        </div>
        <GuestAvatars compact={compact} />

        <div className="min-w-0">
          <DropdownMenu
            align="left"
            triggerLabel={t('hud.switchCharacter')}
            triggerClassName="flex items-center gap-1.5 font-bold text-sm text-slate-100 hover:text-accent-300 transition-colors rounded outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400"
            trigger={
              <>
                <span className="truncate max-w-48">{data.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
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
                  <img src={char.avatar_data_url} alt="" decoding="async" className="w-8 h-8 rounded-full object-cover shrink-0" />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-accent-700 grid place-items-center text-xs font-bold shrink-0">
                    {char.card.data.name.charAt(0)}
                  </span>
                ),
                onSelect: () => selectCharacter(char),
              })),
              { label: t('hud.openLibrary'), icon: Users, onSelect: () => setActiveTab('characters') },
            ]}
          />
          {!compact && <div className="text-xs text-slate-400 line-clamp-1">{title}</div>}
        </div>
      </div>

      {/* Middle/Right: Adaptive State Variables HUD */}
      {/* Wraps in small windows instead of cutting off the last values. */}
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1.5 text-xs font-mono">
        {/* Story state: folds away when the player wants only the chat. */}
        {hasDetails && (
          <button
            type="button"
            onClick={() => setShowDetails(!showDetails)}
            aria-expanded={showDetails}
            aria-label={showDetails ? t('hud.hideDetails') : t('hud.showDetails')}
            title={showDetails ? t('hud.hideDetails') : t('hud.showDetails')}
            className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400"
          >
            {showDetails ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
          </button>
        )}

        {/* Lorebook Badge */}
        {showDetails && (chatLore.length > 0 || loreUnassigned) && (
          <button
            type="button"
            onClick={openLore}
            title={loreLabel}
            aria-label={loreLabel}
            data-hud-lore={chatLore.length}
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/70 border border-slate-700/60 text-slate-300 text-xs hover:border-slate-600 hover:text-slate-100 transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400"
          >
            <BookOpen className={`w-3 h-3 ${loreUnassigned ? 'text-slate-500' : 'text-amber-400'}`} aria-hidden="true" />
            <span className="whitespace-nowrap">
              {loreUnassigned ? t('hud.lorebookNone') : tPlural('hud.lorebookCount', chatLore.length)}
            </span>
          </button>
        )}

        {/* State Variables */}
        {showDetails && stateVariables.map((v, i) => {
          if (v.var_type === 'progress') {
            const val = parseInt(v.value) || 0;
            const max = v.max_value || 100;
            const percent = Math.min(100, Math.round((val / max) * 100));

            return (
              <div
                key={i}
                title={t('hud.stateHint', { name: label(v.name) })}
                className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-800/60 border border-slate-700/60"
              >
                {['affection', 'zuneigung'].includes(v.name.toLowerCase()) ? (
                  <Heart className="w-3.5 h-3.5 text-accent2-400 fill-accent2-400/40" />
                ) : (
                  <Zap className="w-3.5 h-3.5 text-cyan-400" />
                )}
                <span className="text-slate-300 text-xs font-sans">{label(v.name)}:</span>
                <div className="w-16 bg-app rounded-full h-1.5 overflow-hidden">
                  <div
                    className={`h-1.5 rounded-full transition-all duration-500 ${
                      ['affection', 'zuneigung'].includes(v.name.toLowerCase())
                        ? 'bg-linear-to-r from-accent2-500 to-rose-400'
                        : 'bg-linear-to-r from-cyan-500 to-indigo-400'
                    }`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <span className="text-xs font-semibold text-slate-200">
                  {val}/{max}
                </span>
              </div>
            );
          }

          return (
            <div
              key={i}
              title={t('hud.stateHint', { name: label(v.name) })}
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/60 border border-slate-700/60 text-xs"
            >
              <Smile className="w-3.5 h-3.5 text-accent-400" />
              <span className="text-slate-400 font-sans">{label(v.name)}:</span>
              <span className="text-accent-200 font-medium">{shownValue(v.value)}</span>
            </div>
          );
        })}

        {/* Quick Reasoning Mode Toggle */}
        <button
          onClick={() => setServerConfig({ reasoning_mode: !serverConfig.reasoning_mode })}
          aria-pressed={serverConfig.reasoning_mode}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition cursor-pointer whitespace-nowrap outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400 ${
            serverConfig.reasoning_mode
              ? 'bg-amber-950/50 border-amber-500/50 text-amber-300 hover:bg-amber-900/60'
              : 'bg-slate-800/60 border-slate-700/60 text-slate-400 hover:text-slate-200'
          }`}
          title={serverConfig.reasoning_mode ? t('hud.reasoningOnHint') : t('hud.reasoningOffHint')}
        >
          <Sparkles className={`w-3.5 h-3.5 ${serverConfig.reasoning_mode ? 'text-amber-400' : 'text-slate-400'}`} />
          <span className="hidden sm:inline">{t('hud.reasoning')}</span>
          <span className={serverConfig.reasoning_mode ? 'text-amber-300 font-bold' : 'text-slate-400'}>
            {serverConfig.reasoning_mode ? t('hud.on') : t('hud.off')}
          </span>
        </button>

        {/* Cognitive Soul Memory Drawer Trigger */}
        <button
          onClick={() => setShowMemoryDrawer(true)}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-accent-950/50 border border-accent-500/40 text-accent-300 hover:bg-accent-900/60 hover:text-accent-200 transition text-xs font-medium shadow-sm cursor-pointer whitespace-nowrap outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400"
          title={t('hud.memoryHint')}
          aria-label={t('hud.memoryHint')}
        >
          <Brain className="w-3.5 h-3.5 text-accent-400" />
          <span className="hidden md:inline">{t('hud.memory')}</span>
        </button>

        {/* Quick Situational Image Generator */}
        <button
          onClick={handleGenerateSituationalImage}
          disabled={isGeneratingImage}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-950/50 border border-indigo-500/40 text-indigo-300 hover:bg-indigo-900/60 hover:text-indigo-200 transition text-xs font-medium shadow-sm cursor-pointer disabled:opacity-50 whitespace-nowrap outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400"
          title={isGeneratingImage ? t('hud.generatingImage') : t('hud.photoHint')}
          aria-label={t('hud.photoHint')}
        >
          {isGeneratingImage ? (
            <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
          ) : (
            <Camera className="w-3.5 h-3.5 text-indigo-400" />
          )}
          <span className="hidden lg:inline">{t('hud.photo')}</span>
        </button>
      </div>

      <CognitiveMemoryDrawer
        isOpen={showMemoryDrawer}
        onClose={() => setShowMemoryDrawer(false)}
      />
    </div>
  );
};

/** Group chat: the invited characters next to the chat's own one. */
const GuestAvatars = ({ compact }: { compact: boolean }) => {
  const { t } = useTranslation();
  // Read the fields, then derive: a selector returning a new array would re-render forever.
  const { chatSessions, activeChatId, availableCharacters, replyLanguage } = useStoreFields(
    'chatSessions', 'activeChatId', 'availableCharacters', 'replyLanguage',
  );
  const guests = chatGuests(chatSessions.find((c) => c.id === activeChatId), availableCharacters);
  if (guests.length === 0) return null;
  const names = guests.map((g) => presentedAs(g, replyLanguage).name);
  const size = compact ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs';
  return (
    <div className="flex -space-x-2" role="img" aria-label={t('group.presentLabel', { names: names.join(', ') })}
      title={t('group.presentLabel', { names: names.join(', ') })} data-guest-avatars>
      {guests.map((guest, i) =>
        guest.avatar_data_url ? (
          <img key={guest.id} src={guest.avatar_data_url} alt="" className={`${size} rounded-full object-cover border-2 border-slate-900`} />
        ) : (
          <span key={guest.id} className={`${size} rounded-full bg-slate-700 border-2 border-slate-900 flex items-center justify-center font-bold text-slate-100`}>
            {names[i]?.charAt(0)}
          </span>
        ),
      )}
    </div>
  );
};
