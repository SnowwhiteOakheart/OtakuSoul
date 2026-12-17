import { useCallback, useEffect, useState } from 'react';
import { Download, Loader2, Puzzle, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import { useTranslation } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import { toast } from '../ui/feedback';
import { useScriptGames } from '../../games/script/catalog';
import type { HubGameItem } from '../../types/generated/HubGameItem';

/**
 * Games from the hub (B17 step 2): load one with a click, it then shows among the games of the
 * chat. Every file is checked against its checksum; the game runs in the sandbox like an own one.
 */
export function HubGamesList() {
  const { t, currentLanguage } = useTranslation();
  const reloadGames = useScriptGames((s) => s.load);
  const [items, setItems] = useState<HubGameItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(() => {
    api
      .getHubGames(currentLanguage)
      .then((list) => setItems(list ?? []))
      .catch(() => setItems([]));
  }, [currentLanguage]);
  useEffect(refresh, [refresh]);

  const act = async (item: HubGameItem, remove: boolean) => {
    setBusy(item.id);
    try {
      if (remove) await api.removeHubGame(item.id);
      else await api.installHubGame(item.id, currentLanguage);
      refresh();
      await reloadGames();
      if (!remove) toast.success(t('games.hub.installed', { name: item.name }));
    } catch (e) {
      toast.error(t('games.hub.failed', { error: errorMessage(e) }));
    } finally {
      setBusy(null);
    }
  };

  if (items === null) return <p className="mt-2 text-xs text-slate-500">{t('games.script.loading')}</p>;
  if (items.length === 0) return <p className="mt-2 text-xs text-slate-500">{t('games.hub.empty')}</p>;
  return (
    <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-2" data-hub-games>
      {items.map((item) => (
        <li key={item.id} className="flex items-start gap-3 rounded-xl border border-slate-700/70 bg-slate-800/30 p-2" data-hub-game={item.id}>
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-700/40" aria-hidden>
            <Puzzle className="h-6 w-6 text-accent-300" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-100">{item.name}</p>
            <p className="text-xs text-slate-400">{item.hint}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">{t('games.hub.by', { author: item.author, license: item.license })}</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {(!item.installed || item.update) && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void act(item, false)}
                  data-hub-game-install
                  className="flex items-center gap-1.5 rounded-lg bg-accent-600 px-2.5 py-1 text-xs font-medium text-white enabled:hover:bg-accent-500 disabled:opacity-50"
                >
                  {busy === item.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : item.update ? (
                    <RefreshCw className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  {item.update ? t('games.hub.update') : t('games.hub.install')}
                </button>
              )}
              {item.installed && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void act(item, true)}
                  data-hub-game-remove
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 enabled:hover:bg-slate-800 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('games.hub.remove')}
                </button>
              )}
              {item.installed && !item.update && <span className="self-center text-[11px] text-emerald-300">{t('games.hub.ready')}</span>}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
