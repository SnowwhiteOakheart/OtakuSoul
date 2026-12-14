/**
 * Whether the main window is on the screen. In the tray `document.hidden` stays false (the webview
 * is not told that its window is hidden), so the backend reports it (`main-window:shown`,
 * `useWindowShown`). The pet and other windows never get the report and always count as shown.
 */
let shown = true;
const listeners = new Set<(shown: boolean) => void>();

export const isWindowShown = () => shown;

export function setWindowShown(next: boolean) {
  if (next === shown) return;
  shown = next;
  for (const listener of [...listeners]) listener(next);
}

/** Calls back on every change; returns the unsubscribe function. */
export function onWindowShownChange(listener: (shown: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * `requestAnimationFrame` for drawing loops: in the tray the next frame waits until the window is
 * back, so nothing is drawn (and no display frame requested) meanwhile. Returns the cancel function.
 */
export function requestShownFrame(callback: (now: number) => void): () => void {
  let id = 0;
  let stopWaiting: (() => void) | null = null;
  if (shown) {
    id = requestAnimationFrame(callback);
  } else {
    stopWaiting = onWindowShownChange((next) => {
      if (!next) return;
      stopWaiting?.();
      stopWaiting = null;
      id = requestAnimationFrame(callback);
    });
  }
  return () => {
    stopWaiting?.();
    cancelAnimationFrame(id);
  };
}
