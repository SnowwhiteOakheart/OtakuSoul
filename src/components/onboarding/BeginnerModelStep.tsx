import type { ReactNode } from 'react';
import { CheckCircle2, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { useStoreFields } from '../../store/useAppStore';
import type { OpenRouterLogin } from '../../types/generated/OpenRouterLogin';
import { OpenRouterLoginButton } from '../settings/OpenRouterLoginButton';
import { LocalModelSetup } from './OnboardingParts';
import { illustration } from '../ui/illustrations';

interface BeginnerModelStepProps {
  heading: ReactNode;
  /** The computer runs a local model well (or its hardware is not known yet). */
  local: boolean;
  connected: boolean;
  onLogin: (login: OpenRouterLogin) => void;
  /** Switches to the normal model step with all choices. */
  onChooseMyself: () => void;
}

/**
 * Model step for beginners: one way only, picked from the hardware – the one-click local model,
 * or the OpenRouter sign-in for computers that are too small. No providers, keys or model ids.
 */
export const BeginnerModelStep = ({ heading, local, connected, onLogin, onChooseMyself }: BeginnerModelStepProps) => {
  const { t } = useTranslation();
  const { uiStyle } = useStoreFields('uiStyle');

  return (
    <div className="space-y-5" data-beginner-model={local ? 'local' : 'cloud'}>
      <div className="flex items-center gap-4">
        <img src={illustration('mascot-explain', uiStyle)} alt="" className="h-24 w-24 shrink-0 object-contain" draggable={false} />
        <div className="space-y-1.5">
          {heading}
          <p className="text-sm text-slate-400">{t(local ? 'onboarding.beginnerModelTextLocal' : 'onboarding.beginnerModelTextCloud')}</p>
        </div>
      </div>

      {local ? (
        <LocalModelSetup simple />
      ) : connected ? (
        <p role="status" className="flex items-center gap-2 rounded-card border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {t('onboarding.beginnerConnected')}
        </p>
      ) : (
        <div className="space-y-1.5 rounded-card border border-accent-500/30 bg-accent-500/5 p-4">
          <OpenRouterLoginButton onDone={onLogin} />
          <p className="text-xs text-slate-400">{t('openrouter.hint')}</p>
        </div>
      )}

      <button
        type="button"
        onClick={onChooseMyself}
        data-beginner-choose-myself
        className="inline-flex items-center gap-1.5 rounded px-1 text-xs text-accent-300 outline-hidden hover:text-accent-200 focus-visible:ring-2 focus-visible:ring-accent-400"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
        {t('onboarding.beginnerChooseMyself')}
      </button>
    </div>
  );
};
