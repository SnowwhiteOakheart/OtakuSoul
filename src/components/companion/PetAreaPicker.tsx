import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import { useTranslation } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { areaBetween, type PetArea } from './pet/petArea';

/**
 * The see-through window over the pet's monitor: the user drags a frame around what the pet shall
 * look at. It only reports the frame (`finish_pet_picker`); the screenshot still needs approval.
 */
export const PetAreaPicker: React.FC = () => {
  const { t } = useTranslation();
  const start = useRef<{ x: number; y: number } | null>(null);
  const [frame, setFrame] = useState<PetArea | null>(null);

  const at = (e: React.PointerEvent) => ({ x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight });

  // A window of its own that gets no state from the pet: it reads the language itself (set directly,
  // since `setAppLanguage` would save the settings).
  useEffect(() => {
    void api
      .loadSettings()
      .then((settings) => {
        useAppStore.setState({ appLanguage: settings.app_language || 'de' });
        return useAppStore.getState().refreshLanguages();
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void api.finishPetPicker(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a drawing surface; Esc is the keyboard's way out
    <div
      role="application"
      aria-label={t('pet.pickArea')}
      data-pet-picker
      className={`fixed inset-0 cursor-crosshair touch-none select-none overflow-hidden ${frame ? '' : 'bg-black/40'}`}
      onContextMenu={(e) => {
        e.preventDefault();
        void api.finishPetPicker(null);
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        start.current = at(e);
      }}
      onPointerMove={(e) => {
        if (start.current) setFrame(areaBetween(start.current, at(e)));
      }}
      onPointerUp={(e) => {
        if (!start.current) return;
        const area = areaBetween(start.current, at(e));
        start.current = null;
        setFrame(null);
        // A mere click marks nothing: the user can try again.
        if (area.width * window.innerWidth >= 12 && area.height * window.innerHeight >= 12) void api.finishPetPicker(area);
      }}
    >
      {frame && (
        <div
          className="absolute border-2 border-accent-400 shadow-[0_0_0_9999px_rgb(0_0_0/0.4)]"
          style={{
            left: `${frame.x * 100}%`,
            top: `${frame.y * 100}%`,
            width: `${frame.width * 100}%`,
            height: `${frame.height * 100}%`,
          }}
        />
      )}
      <p className="pointer-events-none absolute left-1/2 top-8 -translate-x-1/2 rounded-full bg-black/80 px-4 py-2 text-sm text-white">
        {t('pet.pickAreaHint')}
      </p>
    </div>
  );
};
