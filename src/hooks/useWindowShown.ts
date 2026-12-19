import { useEffect } from 'react';
import { api } from '../services/api';
import { setWindowShown } from '../services/windowShown';

/** Main window only: takes over the backend's reports that it went to the tray or came back. */
export function useWindowShown(enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    let isSubscribed = true;
    let unlisten: (() => void) | undefined;
    api
      .onMainWindowShown(setWindowShown)
      .then((fn) => {
        if (!isSubscribed) {
          fn();
          return undefined;
        }
        unlisten = fn;
        // Started in the tray: the report went out before this page was listening.
        return api.isMainWindowShown().then((shown) => {
          if (isSubscribed && shown === false) setWindowShown(false);
        });
      })
      .catch(() => {});
    return () => {
      isSubscribed = false;
      unlisten?.();
      setWindowShown(true);
    };
  }, [enabled]);
}
