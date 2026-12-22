import { useEffect, useState } from 'react';
import { isWindowShown, onWindowShownChange } from '../services/windowShown';

/** This long in the tray the chat's figure gives its memory back; a short trip there keeps it. */
export const TRAY_RELEASE_MS = 30_000;

/** True once the main window has been in the tray for a while, false as soon as it is back. */
export function useAwayInTray(): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    let timer = 0;
    const follow = (shown: boolean) => {
      window.clearTimeout(timer);
      if (shown) setAway(false);
      else timer = window.setTimeout(() => setAway(true), TRAY_RELEASE_MS);
    };
    follow(isWindowShown());
    const stop = onWindowShownChange(follow);
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, []);
  return away;
}
