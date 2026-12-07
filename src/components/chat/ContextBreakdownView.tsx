import { useTranslation, type TranslationKey } from '../../i18n';
import { CONTEXT_PARTS, type ContextBreakdown, type ContextPart } from '../../utils/contextParts';

const PART_STYLE: Record<ContextPart, string> = {
  instructions: 'bg-slate-400',
  lore: 'bg-amber-400',
  core: 'bg-fuchsia-400',
  recall: 'bg-violet-400',
  summary: 'bg-cyan-400',
  history: 'bg-accent-500',
};

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/**
 * How the context of the last reply split up: a bar of what was sent, part by part, and a
 * legend with tokens per part, the room kept for the reply and what is still free.
 */
export function ContextBreakdownView({ breakdown }: { breakdown: ContextBreakdown }) {
  const { t } = useTranslation();
  const { tokens, usage } = breakdown;
  const size = Math.max(1, CONTEXT_PARTS.reduce((sum, part) => sum + tokens[part], 0));
  const free = Math.max(0, usage.context_tokens - usage.prompt_tokens - usage.reserve_tokens);
  const share = (n: number) => `${Math.max(0, Math.min(100, (n / size) * 100))}%`;
  const shown = CONTEXT_PARTS.filter((part) => tokens[part] > 0);
  return (
    <div className="space-y-2" data-context-breakdown>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800"
        role="img"
        aria-label={shown.map((part) => `${t(`context.part.${part}` as TranslationKey)} ${k(tokens[part])}`).join(', ')}
      >
        {shown.map((part) => (
          <div key={part} className={PART_STYLE[part]} style={{ width: share(tokens[part]) }} data-context-part={part} />
        ))}
      </div>
      <ul className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-slate-300 sm:grid-cols-2">
        {shown.map((part) => (
          <li key={part} className="flex items-start gap-2" title={t(`context.part.${part}Hint` as TranslationKey)}>
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${PART_STYLE[part]}`} aria-hidden="true" />
            <span className="min-w-0 flex-1">{t(`context.part.${part}` as TranslationKey)}</span>
            <span className="font-mono text-slate-400">{usage.estimated ? '~' : '≈'}{k(tokens[part])}</span>
          </li>
        ))}
        <li className="flex items-start gap-2">
          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-slate-600/60" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('context.part.reserve')}</span>
          <span className="font-mono text-slate-400">{k(usage.reserve_tokens)}</span>
        </li>
        <li className="flex items-start gap-2">
          <span className="mt-1 h-2 w-2 shrink-0 rounded-full border border-slate-600" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('context.part.free')}</span>
          <span className="font-mono text-slate-400">{k(free)}</span>
        </li>
      </ul>
      <p className="text-[11px] text-slate-500">{t('context.approximate')}</p>
    </div>
  );
}
