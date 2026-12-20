import { useEffect, useState } from 'react';
import type React from 'react';
import { useTranslation } from '../../i18n';
import { api } from '../../services/api';
import { errorMessage } from '../../utils/errors';
import { acceleratorFromKey, formatAccelerator, type PetShortcut, type PetShortcutKey } from '../../services/desktopPet';

interface PetShortcutPickerProps {
  shortcutKey: PetShortcutKey;
  label: string;
  hint: string;
  /** Shown until the backend has answered. */
  fallback: string;
  /** Tells the keys in use (readable), also after a change. */
  onKeys?: (keys: string) => void;
}

const chip = (active: boolean) =>
  `rounded-full border px-3 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 ${
    active ? 'border-accent-400 bg-accent-600 text-white' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
  }`;

/** One of the pet's global shortcuts: shown, recorded from the next key press, reset to the default. */
export const PetShortcutPicker: React.FC<PetShortcutPickerProps> = ({ shortcutKey, label, hint, fallback, onKeys }) => {
  const { t } = useTranslation();
  const [shortcut, setShortcut] = useState<PetShortcut | null>(null);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.getPetShortcut(shortcutKey).then(setShortcut).catch(() => {});
  }, [shortcutKey]);

  const keys = formatAccelerator(shortcut?.shortcut ?? fallback);
  useEffect(() => onKeys?.(keys), [keys, onKeys]);

  const choose = (wanted: string) => {
    setRecording(false);
    setError(null);
    api
      .setPetShortcut(shortcutKey, wanted)
      .then(setShortcut)
      .catch((reason: unknown) => setError(errorMessage(reason)));
  };

  useEffect(() => {
    if (!recording) return undefined;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') return setRecording(false);
      const accelerator = acceleratorFromKey(event);
      if (accelerator) choose(accelerator);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `choose` only uses setters and the fixed key
  }, [recording]);

  return (
    <div className="space-y-1.5" data-pet-shortcut={shortcutKey}>
      <p className="text-xs font-semibold text-slate-300">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <kbd className="rounded-md border border-slate-700 bg-app px-2 py-1 text-xs text-slate-200">
          {recording ? t('pet.shortcutPress') : keys || '–'}
        </kbd>
        <button type="button" className={chip(recording)} onClick={() => setRecording((on) => !on)}>
          {t(recording ? 'pet.shortcutCancel' : 'pet.shortcutChange')}
        </button>
        <button
          type="button"
          className={chip(false)}
          disabled={!shortcut || shortcut.shortcut === shortcut.default}
          onClick={() => choose('')}
        >
          {t('pet.shortcutReset')}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {t('pet.shortcutTaken', { error })}
        </p>
      )}
      {shortcut && !shortcut.registered && !error && (
        <p role="status" className="text-xs text-amber-400">{t('pet.shortcutNotRegistered')}</p>
      )}
      <p className="text-xs text-slate-500">{hint}</p>
    </div>
  );
};
