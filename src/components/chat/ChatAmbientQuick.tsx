import { useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import { useAppStore } from '../../store/useAppStore';
import { translate, useTranslation } from '../../i18n';
import { DEFAULT_CHAT_STYLE } from '../../utils/settingDefaults';
import { errorMessage } from '../../utils/errors';
import { toast } from '../ui/feedback';
import type { ChatStyle } from '../../types';

const SAVE_DELAY_MS = 300;

/**
 * The ambient sound of this chat right in the volume popover: the same `ChatStyle.ambient` and
 * `ambient_volume` as in the chat style panel, so both always show the same choice.
 */
export function ChatAmbientQuick() {
  const { t } = useTranslation();
  const chatId = useAppStore((s) => s.activeChatId);
  const saved = useAppStore((s) => s.chatSessions.find((session) => session.id === s.activeChatId)?.style);
  const [sounds, setSounds] = useState<string[] | null>(null);
  const [volume, setVolume] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    api.listStageAssets().then((assets) => setSounds(assets.ambient)).catch(() => setSounds([]));
    return () => clearTimeout(timer.current);
  }, []);

  if (!chatId) return null;
  const style: ChatStyle = { ...DEFAULT_CHAT_STYLE, ...saved };
  const save = (patch: Partial<ChatStyle>) => {
    const current = useAppStore.getState().chatSessions.find((session) => session.id === chatId)?.style;
    useAppStore
      .getState()
      .updateChatStyle(chatId, { ...DEFAULT_CHAT_STYLE, ...current, ...patch })
      .catch((e) => toast.error(translate('chatStyle.saveFailed', { error: errorMessage(e) })));
  };
  const shownVolume = volume ?? style.ambient_volume;

  return (
    <div className="space-y-2" data-chat-ambient-quick>
      <label htmlFor="chat-quick-ambient" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {t('chatStyle.ambient')}
      </label>
      <select
        id="chat-quick-ambient"
        aria-describedby="chat-quick-ambient-hint"
        value={style.ambient ?? ''}
        onChange={(e) => save({ ambient: e.target.value || null, ambient_volume: style.ambient_volume || 40 })}
        className="w-full rounded-lg border border-slate-700 bg-app px-2.5 py-1.5 text-xs text-slate-100"
      >
        <option value="">{t('chatStyle.none')}</option>
        {(sounds ?? []).map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
      <p id="chat-quick-ambient-hint" className="text-[11px] text-slate-400">
        {sounds && sounds.length === 0 ? t('chatStyle.quickNoSounds') : t('chatStyle.quickHint')}
      </p>
      {style.ambient && (
        <div>
          <label htmlFor="chat-quick-ambient-volume" className="flex justify-between text-[11px] text-slate-400">
            <span>{t('chatStyle.volume')}</span>
            <span>{shownVolume} %</span>
          </label>
          <input
            id="chat-quick-ambient-volume"
            aria-describedby="chat-quick-ambient-hint"
            type="range"
            min={0}
            max={100}
            step={5}
            value={shownVolume}
            onChange={(e) => {
              const next = Number(e.target.value);
              setVolume(next);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => {
                save({ ambient_volume: next });
                setVolume(null);
              }, SAVE_DELAY_MS);
            }}
            className="w-full accent-accent-500"
          />
        </div>
      )}
    </div>
  );
}
