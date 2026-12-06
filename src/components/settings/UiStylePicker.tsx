import { Check } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useTranslation, type TranslationKey } from '../../i18n';
import { useStoreFields } from '../../store/useAppStore';
import { UI_STYLES, type UiStyle } from '../../services/theme';

/** Small fixed preview of each style, independent of the style that is active right now. */
const PREVIEWS: Record<UiStyle, { tile: CSSProperties; panel: CSSProperties; bubble: CSSProperties; font: string }> = {
  glow: {
    tile: {
      background:
        'radial-gradient(120px 80px at 85% 0%, rgba(168,85,247,0.55), transparent 70%), radial-gradient(100px 70px at 0% 100%, rgba(236,72,153,0.35), transparent 70%), #0a0612',
    },
    panel: { background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10 },
    bubble: { background: 'linear-gradient(135deg,#9333ea,#db2777)', borderRadius: 8, boxShadow: '0 0 12px rgba(168,85,247,0.7)' },
    font: "'Sora Variable', sans-serif",
  },
  pop: {
    tile: {
      background:
        'radial-gradient(circle at 1px 1px, rgba(236,72,153,0.25) 1.2px, transparent 0) 0 0 / 10px 10px, linear-gradient(160deg,#fff1f7,#f5f0ff 55%,#eefcf6)',
    },
    panel: { background: '#fff', border: '2px solid #fbcfe8', borderRadius: 14, boxShadow: '0 3px 0 #fbcfe8' },
    bubble: { background: '#8b5cf6', borderRadius: 10, boxShadow: '0 3px 0 #6d28d9' },
    font: "'M PLUS Rounded 1c', sans-serif",
  },
  classic: {
    tile: { background: '#020617' },
    panel: { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 6 },
    bubble: { background: '#7e22ce', borderRadius: 6 },
    font: 'system-ui, sans-serif',
  },
};

const LABELS: Record<UiStyle, { name: TranslationKey; hint: TranslationKey }> = {
  glow: { name: 'settings.uiStyle.glow', hint: 'settings.uiStyle.glowHint' },
  pop: { name: 'settings.uiStyle.pop', hint: 'settings.uiStyle.popHint' },
  classic: { name: 'settings.uiStyle.classic', hint: 'settings.uiStyle.classicHint' },
};

interface UiStylePickerProps {
  /** Styles offered; the first-run wizard leaves Classic out. */
  options?: readonly UiStyle[];
  /** Called after a click on a style (the wizard sets the style's colour mode with it). */
  onPick?: (style: UiStyle) => void;
}

/** Choice of the interface style (Glow, Pop, Classic) with a small preview of each. */
export const UiStylePicker = ({ options = UI_STYLES, onPick }: UiStylePickerProps = {}) => {
  const { t } = useTranslation();
  const { uiStyle, setUiStyle } = useStoreFields('uiStyle', 'setUiStyle');

  return (
    <div role="radiogroup" aria-label={t('settings.uiStyle')} className={`grid grid-cols-1 gap-3 ${options.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
      {options.map((id) => {
        const selected = uiStyle === id;
        const preview = PREVIEWS[id];
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${t(LABELS[id].name)} – ${t(LABELS[id].hint)}`}
            data-ui-style-option={id}
            onClick={() => {
              setUiStyle(id);
              onPick?.(id);
            }}
            className={`flex flex-col overflow-hidden rounded-card border text-left transition-all ${
              selected
                ? 'border-accent-500/80 shadow-lg shadow-accent-950/30 ring-1 ring-accent-500/40'
                : 'border-slate-800 hover:border-slate-700'
            }`}
          >
            <div aria-hidden className="relative h-20 p-2.5 flex flex-col gap-1.5" style={preview.tile}>
              <div className="h-4 w-3/5" style={preview.panel} />
              <div className="ml-auto h-4 w-2/5" style={preview.bubble} />
              <div className="h-4 w-1/2" style={preview.panel} />
            </div>
            <div className="flex items-start justify-between gap-2 bg-app/60 px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-200" style={{ fontFamily: preview.font }}>
                  {t(LABELS[id].name)}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">{t(LABELS[id].hint)}</div>
              </div>
              {selected && (
                <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-accent-500/20 text-accent-400">
                  <Check className="h-3 w-3" />
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
};
