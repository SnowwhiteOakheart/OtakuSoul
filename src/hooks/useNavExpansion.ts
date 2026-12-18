import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';

/** Passing over the bar on the way elsewhere doesn't open it; a short slip outside doesn't close it. */
const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 180;

/**
 * Opens the navigation while the mouse is over it or the keyboard focus is inside. Touch is left
 * out (there is no "leaving"), and so is the focus a mouse click leaves behind, which would keep
 * the bar open. Spread `handlers` on the element that contains bar and overlay.
 */
export function useNavExpansion(enabled: boolean) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const hoverAfter = (value: boolean, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHovered(value), delay);
  };
  const close = () => {
    window.clearTimeout(timer.current);
    setHovered(false);
    setFocused(false);
  };

  return {
    expanded: enabled && (hovered || focused),
    close,
    handlers: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType !== 'touch') hoverAfter(true, OPEN_DELAY_MS);
      },
      onPointerLeave: () => hoverAfter(false, CLOSE_DELAY_MS),
      onFocus: (event: FocusEvent) => setFocused(event.target.matches(':focus-visible')),
      onBlur: (event: FocusEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === 'Escape') close();
      },
    },
  };
}
