import { Check, Coffee, MessageCircle, Sparkles } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { PET_PROFILES, type PetProfile } from '../../services/petProfiles';
import { useStoreFields } from '../../store/useAppStore';
import { CLOUD_PROVIDERS } from '../onboarding/cloudProviders';
import { PROGRAM_GAP_MS, REMARK_GAP_MS } from './pet/petConstants';

const ICONS = { quiet: Coffee, lively: Sparkles, chatty: MessageCircle } as const;
const minutes = (ms: number) => Math.round(ms / 60_000);

interface PetProfilePickerProps {
  /** `null`: a mix of one's own (or nothing chosen yet). */
  active: PetProfile | null;
  onPick: (profile: PetProfile) => void;
}

/** The pet's ready-made profiles, with what they cost and what they send. */
export function PetProfilePicker({ active, onPick }: PetProfilePickerProps) {
  const { t } = useTranslation();
  const { selectedBackend, cloudProvider } = useStoreFields('selectedBackend', 'cloudProvider');
  const provider = t(CLOUD_PROVIDERS.find((p) => p.id === cloudProvider)?.labelKey ?? 'settings.providerCustom');

  return (
    <div className="space-y-2">
      <div role="group" aria-label={t('pet.profile')} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {PET_PROFILES.map((profile) => {
          const Icon = ICONS[profile];
          const on = active === profile;
          return (
            <button
              key={profile}
              type="button"
              data-pet-profile={profile}
              aria-pressed={on}
              onClick={() => onPick(profile)}
              className={`flex flex-col gap-1.5 rounded-xl border p-3 text-left transition ${
                on ? 'border-accent-400 bg-accent-600/15' : 'border-slate-700 bg-app hover:border-slate-500'
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
                <Icon className="h-4 w-4 shrink-0 text-accent-400" aria-hidden />
                {t(`pet.profile.${profile}`)}
                {on && <Check className="ml-auto h-4 w-4 text-accent-400" aria-hidden />}
              </span>
              <span className="text-xs leading-relaxed text-slate-300">{t(`pet.profile.${profile}Hint`)}</span>
              <span className={`mt-auto pt-1 text-xs ${profile === 'chatty' ? 'text-amber-400' : 'text-slate-400'}`}>
                {profile === 'chatty'
                  ? t('pet.profile.costs', { remark: minutes(REMARK_GAP_MS), program: minutes(PROGRAM_GAP_MS) })
                  : t('pet.profile.free')}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-slate-400" data-pet-profile-privacy>
        {selectedBackend === 'cloud' ? t('pet.profile.cloud', { provider }) : t('pet.profile.local')}
      </p>
    </div>
  );
}
