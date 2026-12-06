import React from 'react';
import { useStoreFields } from '../../store/useAppStore';
import { illustration, type IllustrationName } from './illustrations';

/** A decorative illustration in the active style (Glow or Pop); screen readers skip it. */
export const Illustration: React.FC<{ name: IllustrationName; className?: string }> = ({ name, className = 'h-32 w-32' }) => {
  const { uiStyle } = useStoreFields('uiStyle');
  return (
    <img
      src={illustration(name, uiStyle)}
      alt=""
      aria-hidden
      draggable={false}
      data-illustration={name}
      className={`pointer-events-none select-none object-contain ${className}`}
    />
  );
};
