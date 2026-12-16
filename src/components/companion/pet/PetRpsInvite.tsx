import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { TranslationKey } from '../../../i18n';

/** It waits this long for an answer, then gives up quietly (counts less than a "no"). */
export const RPS_INVITE_MS = 20_000;
/** After a "no" its words stay this long before it goes (ms). */
const DECLINED_MS = 2500;

const INVITES: TranslationKey[] = ['pet.rps.invite1', 'pet.rps.invite2'];

interface PetRpsInviteProps {
  /** A plain invitation, or coming back after it sulked. */
  kind: 'invite' | 'comeback';
  /** Says its question out loud (where it has a voice). */
  speak?: (text: string) => void;
  onAnswer: (answer: 'yes' | 'no' | 'none') => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

/**
 * The pet asks by itself for a round of rock-paper-scissors: its question with "Yes" and "Not
 * now". Unanswered it gives up after `RPS_INVITE_MS`; a "no" it takes well and asks less often.
 */
export const PetRpsInvite: React.FC<PetRpsInviteProps> = ({ kind, speak, onAnswer, t }) => {
  const [text] = useState(() => t(kind === 'comeback' ? 'pet.rps.comeback' : INVITES[Math.floor(Math.random() * INVITES.length)]!));
  const [declined, setDeclined] = useState(false);
  const answer = useRef(onAnswer);
  useEffect(() => {
    answer.current = onAnswer;
  });
  useEffect(() => {
    speak?.(text);
    const timer = setTimeout(() => answer.current('none'), RPS_INVITE_MS);
    return () => clearTimeout(timer);
    // Asked once when it shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!declined) return undefined;
    const timer = setTimeout(() => answer.current('no'), DECLINED_MS);
    return () => clearTimeout(timer);
  }, [declined]);

  return (
    <div
      data-pet-solid
      data-pet-rps-invite={kind}
      className="absolute top-2 inset-x-2 space-y-1.5 rounded-2xl bg-app/95 border border-accent-500/40 p-2 shadow-xl"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <p className="text-xs text-slate-100" aria-live="polite">
        {declined ? t('pet.rps.declined') : text}
      </p>
      {!declined && (
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => answer.current('yes')}
            data-pet-rps-invite-yes
            className="flex-1 rounded-xl bg-accent-600/90 border border-accent-500 py-1 text-xs font-semibold text-white hover:bg-accent-500"
          >
            {t('pet.rps.inviteYes')}
          </button>
          <button
            type="button"
            onClick={() => setDeclined(true)}
            data-pet-rps-invite-no
            className="flex-1 rounded-xl bg-slate-900/90 border border-slate-700 py-1 text-xs text-slate-200 hover:border-slate-500"
          >
            {t('pet.rps.inviteNo')}
          </button>
        </div>
      )}
    </div>
  );
};
