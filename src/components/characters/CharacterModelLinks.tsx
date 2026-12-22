import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { MODEL_LINK_KINDS, ModelLink, ModelLinkKind, safePageHost } from '../../utils/modelLinks';

interface CharacterModelLinksProps {
  links: ModelLink[];
  setLinks: (links: ModelLink[]) => void;
}

/** Official download pages of the character's 3D and Live2D models. */
export const CharacterModelLinks = ({ links, setLinks }: CharacterModelLinksProps) => {
  const { t } = useTranslation();
  const update = (index: number, patch: Partial<ModelLink>) =>
    setLinks(links.map((link, i) => (i === index ? { ...link, ...patch } : link)));
  return (
    <div className="w-full mt-2 space-y-1.5 px-2" data-model-links>
      <span className="block text-xs font-semibold text-slate-400">{t('editor.modelLinks')}</span>
      <p className="text-[11px] text-slate-500">{t('editor.modelLinksHint')}</p>
      {links.map((link, index) => {
        const invalid = !!link.page_url.trim() && !safePageHost(link.page_url.trim());
        return (
          <div key={index} className="space-y-1 rounded-lg border border-slate-800 p-1.5">
            <div className="flex items-center gap-1">
              <select
                aria-label={t('editor.modelLinkKind')}
                value={link.kind}
                onChange={(e) => update(index, { kind: e.target.value as ModelLinkKind })}
                className="flex-1 bg-app border border-slate-700/80 rounded-lg px-2 py-1 text-xs text-slate-100 focus:outline-hidden focus:border-accent-500"
              >
                {MODEL_LINK_KINDS.map((kind) => (
                  <option key={kind} value={kind}>{t(`editor.modelLinkKind.${kind}`)}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setLinks(links.filter((_, i) => i !== index))}
                aria-label={t('editor.modelLinkRemove')}
                className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <input
              type="url"
              aria-label={t('editor.modelLinkUrl')}
              placeholder="https://"
              value={link.page_url}
              onChange={(e) => update(index, { page_url: e.target.value })}
              className={`w-full bg-app border rounded-lg px-2 py-1 text-xs text-slate-100 focus:outline-hidden focus:border-accent-500 ${invalid ? 'border-rose-500/70' : 'border-slate-700/80'}`}
            />
            {invalid && <p className="text-[11px] text-rose-400">{t('editor.modelLinkInvalid')}</p>}
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => setLinks([...links, { kind: 'live2d', page_url: '' }])}
        className="inline-flex items-center gap-1 text-xs text-accent-300 hover:text-accent-200"
      >
        <Plus className="h-3.5 w-3.5" />
        {t('editor.modelLinkAdd')}
      </button>
    </div>
  );
};
