import { useEffect, useRef } from 'react';
import type React from 'react';
import { ArrowLeft, X } from 'lucide-react';
import type { TranslationKey } from '../../../i18n';

interface PetCardProps {
  title: string;
  /** Where the card stands (logical px in the window): centred on the figure, as wide as it may be. */
  left: number;
  width: number;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  /** Back to the ring. */
  onBack: () => void;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/** A card over the figure, opened from the ring: title with back and close, scrolling content. */
export const PetCard: React.FC<PetCardProps> = ({ title, left, width, t, onBack, onClose, children, footer }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  // Focus for the keys; Escape goes back to the ring. Presses stay on the card (the figure
  // below would take them as a pat), its right click opens no other menu.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    // A field of the card may have it already.
    if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onBackRef.current();
    };
    const stop = (e: Event) => e.stopPropagation();
    const noMenu = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    root.addEventListener('keydown', onKey);
    root.addEventListener('pointerdown', stop);
    root.addEventListener('contextmenu', noMenu);
    return () => {
      root.removeEventListener('keydown', onKey);
      root.removeEventListener('pointerdown', stop);
      root.removeEventListener('contextmenu', noMenu);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      data-pet-solid
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      className="pet-radial-in absolute top-2 bottom-2 z-30 flex flex-col rounded-2xl bg-app/95 border border-accent-500/40 text-xs shadow-xl outline-hidden"
      style={{ left, width }}
    >
      <div className="flex items-center gap-1 border-b border-slate-800 px-2 py-1.5">
        <button
          type="button"
          onClick={onBack}
          title={t('pet.backToMenu')}
          aria-label={t('pet.backToMenu')}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
        </button>
        <span className="min-w-0 flex-1 truncate font-semibold text-accent-300">{title}</span>
        <button
          type="button"
          onClick={onClose}
          title={t('pet.closeMenu')}
          aria-label={t('pet.closeMenu')}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1.5 py-2">{children}</div>
      {footer}
    </div>
  );
};
