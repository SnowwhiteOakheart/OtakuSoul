import { useEffect, useRef, useState } from 'react';
import { BookOpen, Brain, Camera, Heart, Loader2, Smile, Zap } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { translate, useTranslation, type TranslationKey } from '../../i18n';
import { chatLorebooks } from '../../utils/lorebookUsage';
import { chatGuests, presentedAs } from '../../utils/groupChat';
import { toast } from '../ui/feedback';
import { errorMessage } from '../../utils/errors';
import { ScrollText } from '../ui/ScrollText';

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

const AFFECTION = ['affection', 'zuneigung'];
const MOOD = ['mood', 'stimmung'];

export interface ChatValue {
  name: string;
  label: string;
  /** Progress values (affection, energy …) have a share; text values (mood) only a value. */
  percent?: number;
  value: string;
  affection: boolean;
}

/** The story values of the open chat in the interface language, plus how full the AI's memory is. */
export function useChatValues() {
  const { t, tPlural } = useTranslation();
  const { stateVariables, contextUsage, allLorebooks, globalLorebookIds, activeCharacter, chatSessions, activeChatId, availableCharacters } =
    useStoreFields('stateVariables', 'contextUsage', 'allLorebooks', 'globalLorebookIds', 'activeCharacter', 'chatSessions', 'activeChatId', 'availableCharacters');
  const label = (name: string) => {
    const key = STATE_LABELS[name.toLowerCase()];
    return key ? t(key) : name;
  };
  const values: ChatValue[] = stateVariables.map((v) => {
    const affection = AFFECTION.includes(v.name.toLowerCase());
    if (v.var_type === 'progress') {
      const val = parseInt(v.value) || 0;
      const max = v.max_value || 100;
      return { name: v.name, label: label(v.name), percent: Math.min(100, Math.round((val / max) * 100)), value: `${val}/${max}`, affection };
    }
    // The preset start value is German; shown in the UI language until the AI sets its own.
    return { name: v.name, label: label(v.name), value: v.value === 'Glücklich' ? t('memory.mood.Happy') : v.value, affection };
  });
  const affection = values.find((v) => v.affection && v.percent !== undefined);
  const mood = values.find((v) => MOOD.includes(v.name.toLowerCase()) && v.percent === undefined);
  const room = contextUsage ? Math.max(1, contextUsage.context_tokens - contextUsage.reserve_tokens) : 0;
  const memoryPercent = contextUsage ? Math.min(100, Math.round((contextUsage.prompt_tokens / room) * 100)) : null;
  const guests = chatGuests(chatSessions.find((c) => c.id === activeChatId), availableCharacters);
  const lore = activeCharacter ? chatLorebooks(allLorebooks, globalLorebookIds, [activeCharacter, ...guests]) : [];
  const loreLabel = lore.length > 0 ? tPlural('hud.lorebookCount', lore.length) : allLorebooks.length > 0 ? t('hud.lorebookNone') : null;
  return { values, affection, mood, memoryPercent, lore, loreLabel };
}

/** Values, memory and the lorebook of the chat as one card. */
export const ChatValuesCard = () => {
  const { t } = useTranslation();
  const { values, memoryPercent, lore, loreLabel } = useChatValues();
  const { setMemoryDrawerOpen, setActiveTab, selectLorebook, generateSceneImage, isGeneratingSceneImage } = useStoreFields(
    'setMemoryDrawerOpen', 'setActiveTab', 'selectLorebook', 'generateSceneImage', 'isGeneratingSceneImage',
  );
  const sceneImage = async () => {
    try {
      if (await generateSceneImage('chat')) toast.success(translate('hud.imageDone'));
    } catch (e) {
      toast.error(translate('hud.imageFailed', { error: errorMessage(e) }));
    }
  };
  const bar = (percent: number, affection: boolean) => (
    <div className="h-1.5 overflow-hidden rounded-full bg-slate-800" aria-hidden>
      <div
        className={`h-full rounded-full transition-all duration-500 ${affection ? 'bg-linear-to-r from-accent2-500 to-rose-400' : 'bg-accent-500'} ui-glow`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );

  return (
    <div className="space-y-3 text-sm" data-chat-values-card>
      {values.length === 0 && <p className="text-xs text-slate-400">{t('chat.valuesEmpty')}</p>}
      {values.map((v) => (
        <div key={v.name} title={t('hud.stateHint', { name: v.label })} data-chat-value={v.name}>
          <div className="mb-1 flex items-center justify-between gap-3 text-xs">
            <span className="flex items-center gap-1.5 text-slate-300">
              {v.affection ? <Heart className="h-3.5 w-3.5 text-accent2-400" /> : v.percent !== undefined ? <Zap className="h-3.5 w-3.5 text-cyan-400" /> : <Smile className="h-3.5 w-3.5 text-accent-400" />}
              {v.label}
            </span>
            <span className={v.affection ? 'text-accent2-300 font-semibold' : 'text-accent-200 font-medium'}>
              {v.percent !== undefined ? `${v.percent} %` : v.value}
            </span>
          </div>
          {v.percent !== undefined && bar(v.percent, v.affection)}
        </div>
      ))}
      {memoryPercent !== null && (
        <div title={t('chat.contextSimpleHint')} data-chat-value="memory">
          <div className="mb-1 flex items-center justify-between gap-3 text-xs">
            <span className="flex items-center gap-1.5 text-slate-300">
              <Brain className="h-3.5 w-3.5 text-accent-400" />
              {t('hud.memory')}
            </span>
            <span className="text-accent-200">{t('chat.memoryUsed', { percent: memoryPercent })}</span>
          </div>
          {bar(memoryPercent, false)}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 pt-1">
        <button type="button" onClick={() => setMemoryDrawerOpen(true)} className={CARD_BUTTON} title={t('hud.memoryHint')}>
          <Brain className="h-3.5 w-3.5" />
          {t('hud.memory')}
        </button>
        <button type="button" onClick={() => void sceneImage()} disabled={isGeneratingSceneImage} className={CARD_BUTTON} title={t('hud.photoHint')}>
          {isGeneratingSceneImage ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
          {t('hud.photo')}
        </button>
        {loreLabel && (
          <button
            type="button"
            onClick={() => {
              if (lore[0]) selectLorebook(lore[0]);
              setActiveTab('lorebooks');
            }}
            className={CARD_BUTTON}
            title={lore.length > 0 ? t('hud.lorebookList', { names: lore.map((b) => b.name).join(', ') }) : t('hud.lorebookNoneHint')}
          >
            <BookOpen className="h-3.5 w-3.5" />
            {loreLabel}
          </button>
        )}
      </div>
    </div>
  );
};

const CARD_BUTTON =
  'inline-flex items-center gap-1.5 rounded-control border border-slate-700/60 bg-slate-800/50 px-2.5 py-1 text-xs text-slate-300 hover:border-accent-500/40 hover:text-accent-200 disabled:opacity-50 outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400';

/**
 * The chip in the chat bar: relationship and mood at a glance ("45 % · glücklich"); a click opens
 * the values card. Escape or a click outside closes it.
 */
export const ChatValuesChip = ({ className = '' }: { className?: string }) => {
  const { t } = useTranslation();
  const { affection, mood } = useChatValues();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const summary = [affection && `${affection.percent} %`, mood?.value].filter(Boolean).join(' · ') || t('chat.values');

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`${t('chat.values')}: ${summary}`}
        title={t('chat.valuesHint')}
        data-chat-values
        className={`flex items-center gap-2 whitespace-nowrap ${className}`}
      >
        <Heart className="h-4 w-4 shrink-0 fill-accent2-400/70 text-accent2-400" />
        <span className="max-w-40 truncate">{summary}</span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t('chat.values')}
          className="absolute right-0 top-full z-50 mt-2 w-72 rounded-card border border-slate-700 bg-slate-900 p-4 shadow-2xl"
        >
          <ChatValuesCard />
        </div>
      )}
    </div>
  );
};

/**
 * Name, mood and affection over the lower edge of the avatar panel: Pop's character card, Glow's
 * glass caption. Clicks go through to the avatar.
 */
export const ChatFigureCaption = ({ variant, name, subtitle, traits }: { variant: 'glow' | 'pop'; name: string; subtitle: string; traits?: string }) => {
  const { t } = useTranslation();
  const { affection, mood } = useChatValues();
  return (
    <div
      className={`pointer-events-none absolute inset-x-4 bottom-4 rounded-card px-4 py-3 ${variant === 'pop' ? 'ui-surface-strong ui-press' : 'ui-surface'}`}
      style={{ backdropFilter: variant === 'pop' ? 'none' : undefined }}
      data-figure-caption
    >
      {mood && (
        <span
          className={`absolute -top-4 right-4 rotate-3 rounded-full px-3.5 py-1.5 text-sm font-bold ${
            variant === 'pop' ? 'ui-surface-strong ui-press text-accent-200' : 'ui-surface text-accent-100 ui-glow'
          }`}
          data-figure-mood
        >
          {mood.value}
        </span>
      )}
      <p className="truncate font-display text-xl font-extrabold text-slate-50">{name}</p>
      {subtitle && <p className="truncate text-xs text-slate-300">{subtitle}</p>}
      {traits && (
        // The caption lets clicks through to the figure; the traits scroll, so they take them.
        <div className="pointer-events-auto mt-1.5">
          <ScrollText label={t('avatar.traits', { name })} className="text-xs text-accent-200/80">
            {traits}
          </ScrollText>
        </div>
      )}
      {affection?.percent !== undefined && (
        <div className="mt-2 flex items-center gap-2 text-xs font-bold">
          <Heart className="h-4 w-4 shrink-0 fill-accent2-500 text-accent2-500" />
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-700/50">
            <div className="h-full rounded-full bg-accent2-500" style={{ width: `${affection.percent}%` }} />
          </div>
          <span className="text-accent2-300">{affection.percent} %</span>
        </div>
      )}
    </div>
  );
};

/** Group chat: the invited characters next to the chat's own one. */
export const GuestAvatars = () => {
  const { t } = useTranslation();
  // Read the fields, then derive: a selector returning a new array would re-render forever.
  const { chatSessions, activeChatId, availableCharacters, replyLanguage } = useStoreFields(
    'chatSessions', 'activeChatId', 'availableCharacters', 'replyLanguage',
  );
  const guests = chatGuests(chatSessions.find((c) => c.id === activeChatId), availableCharacters);
  if (guests.length === 0) return null;
  const names = guests.map((g) => presentedAs(g, replyLanguage).name);
  const label = t('group.presentLabel', { names: names.join(', ') });
  return (
    <div className="flex shrink-0 -space-x-2" role="img" aria-label={label} title={label} data-guest-avatars>
      {guests.map((guest, i) =>
        guest.avatar_data_url ? (
          <img key={guest.id} src={guest.avatar_data_url} alt="" className="h-8 w-8 rounded-full border-2 border-slate-900 object-cover" />
        ) : (
          <span key={guest.id} className="grid h-8 w-8 place-items-center rounded-full border-2 border-slate-900 bg-slate-700 text-xs font-bold text-slate-100">
            {names[i]?.charAt(0)}
          </span>
        ),
      )}
    </div>
  );
};
