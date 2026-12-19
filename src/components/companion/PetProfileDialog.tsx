import { createPortal } from 'react-dom';
import { useTranslation } from '../../i18n';
import type { PetProfile } from '../../services/petProfiles';
import { ModalOverlay } from '../ui/ModalOverlay';
import { PetProfilePicker } from './PetProfilePicker';

interface PetProfileDialogProps {
  onPick: (profile: PetProfile) => void;
  /** Opens the pet as it comes; the profiles stay in the tab. */
  onLater: () => void;
  onClose: () => void;
}

/** Asked before the pet is shown for the first time. */
export function PetProfileDialog({ onPick, onLater, onClose }: PetProfileDialogProps) {
  const { t } = useTranslation();
  // Out of the tab's card: its backdrop filter would keep the dimming inside the view.
  return createPortal(
    <ModalOverlay
      onClose={onClose}
      aria-labelledby="pet-profile-dialog-title"
      data-pet-profile-dialog
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div className="max-h-full w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-6 shadow-2xl">
        <div>
          {/* Takes the focus: on the first card it would look like a preselection. */}
          <h2 id="pet-profile-dialog-title" tabIndex={-1} data-autofocus className="outline-hidden text-base font-bold text-slate-100">
            {t('pet.profile.ask')}
          </h2>
          <p className="text-xs text-slate-400">{t('pet.profileHint')}</p>
        </div>
        <PetProfilePicker active={null} onPick={onPick} />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onLater}
            className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            {t('pet.profile.later')}
          </button>
        </div>
      </div>
    </ModalOverlay>,
    document.body,
  );
}
