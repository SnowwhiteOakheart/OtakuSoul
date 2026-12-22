import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';

interface CharacterLorebooksTabProps {
  bound: string[];
  setBound: (ids: string[]) => void;
}

/** Editor tab: the lorebooks that come along with the character. */
export const CharacterLorebooksTab = ({ bound, setBound }: CharacterLorebooksTabProps) => {
  const { t, tPlural } = useTranslation();
  const { allLorebooks } = useStoreFields('allLorebooks');
  return (
    <div className="space-y-4">
      <div className="p-3 bg-accent-500/10 border border-accent-500/30 rounded-xl text-xs text-accent-200 flex items-center justify-between">
        <div>
          <span className="font-bold">{t('editor.lorebookBinding')}</span> {t('editor.lorebookBindingText')}
        </div>
        <span className="font-mono text-accent-300 font-bold">{tPlural('editor.lorebooksBound', bound.length)}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {allLorebooks.map((lb) => {
          const idOrPath = lb.id || lb.file_path || lb.name;
          const isBound =
            bound.includes(idOrPath) ||
            (lb.file_path ? bound.includes(lb.file_path) : false) ||
            (lb.id ? bound.includes(lb.id) : false);

          return (
            <label
              key={idOrPath}
              className={`block p-3.5 rounded-xl border cursor-pointer transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-500/60 ${
                isBound
                  ? 'bg-accent-600/15 border-accent-500/60 shadow-sm'
                  : 'bg-app/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isBound}
                    onChange={() => {
                      if (isBound) {
                        setBound(
                          bound.filter(
                            (x) => x !== lb.id && x !== lb.file_path && x !== idOrPath
                          )
                        );
                      } else {
                        setBound([...bound, lb.id || idOrPath]);
                      }
                    }}
                    className="rounded bg-slate-900 border-slate-700 text-accent-600 focus:ring-0"
                  />
                  <span className="text-xs font-bold text-slate-100">{lb.name}</span>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[11px] bg-slate-800 text-slate-400 font-mono border border-slate-700">
                  {tPlural('lore.entryCount', lb.entries.length)}
                </span>
              </div>
              <p className="text-xs text-slate-400 line-clamp-2">
                {lb.description || t('editor.noDescription')}
              </p>
            </label>
          );
        })}

        {allLorebooks.length === 0 && (
          <div className="col-span-2 p-8 text-center text-xs text-slate-400">
            {t('editor.noLorebooks')}
          </div>
        )}
      </div>
    </div>
  );
};
