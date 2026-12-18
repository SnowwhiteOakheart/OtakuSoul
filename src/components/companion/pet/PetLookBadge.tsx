import type React from 'react';
import { Eye, Video } from 'lucide-react';
import type { TranslationKey } from '../../../i18n';
import type { PetLookTarget } from './usePetLook';

interface PetLookBadgeProps {
  target: PetLookTarget;
  /** The voice chat's sign is shown above it. */
  below: boolean;
  t: (key: TranslationKey) => string;
}

const LABELS: Record<PetLookTarget, TranslationKey> = {
  screen: 'pet.seeing.screen',
  window: 'pet.seeing.window',
  area: 'pet.seeing.area',
  webcam: 'pet.seeing.webcam',
};

/** Says plainly that the pet has a picture of the screen (or of the user) right now, and of what. */
export const PetLookBadge: React.FC<PetLookBadgeProps> = ({ target, below, t }) => (
  <div
    className={`pointer-events-none absolute left-2 ${below ? 'top-10' : 'top-2'} z-30 flex items-center gap-1 rounded-full bg-black/80 px-2 py-1 text-xs text-white ring-2 ring-rose-400`}
    data-pet-looking={target}
    role="status"
  >
    {target === 'webcam' ? <Video className="h-3.5 w-3.5 text-rose-300" aria-hidden /> : <Eye className="h-3.5 w-3.5 text-rose-300" aria-hidden />}
    <span>{t(LABELS[target])}</span>
  </div>
);
