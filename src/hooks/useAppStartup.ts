import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';
import { isWindowShown, onWindowShownChange } from '../services/windowShown';

/** Server state changes quickly while starting; VRAM only matters as a rough gauge. */
const SERVER_POLL_MS = 3000;
const HARDWARE_POLL_MS = 10000;

/**
 * Loads the settings once and keeps server state and graphics memory fresh. Lives in `App`, not in
 * the header: the header remounts when the interface style changes, and a second `initApp` would
 * read the settings file again over changes made meanwhile.
 */
export function useAppStartup(enabled: boolean) {
  const initApp = useAppStore((s) => s.initApp);
  const fetchHardware = useAppStore((s) => s.fetchHardware);
  const fetchServerStatus = useAppStore((s) => s.fetchServerStatus);

  useEffect(() => {
    if (!enabled) return;
    initApp();
    fetchHardware();
    fetchServerStatus();

    // nvidia-smi is spawned per hardware probe, so poll sparingly and never while hidden.
    let isFetchingHw = false;
    const pollHardware = () => {
      if (document.hidden || !isWindowShown() || isFetchingHw) return;
      isFetchingHw = true;
      fetchHardware().finally(() => {
        isFetchingHw = false;
      });
    };
    const pollServer = () => {
      if (!document.hidden) fetchServerStatus();
    };
    const hardwareInterval = setInterval(pollHardware, HARDWARE_POLL_MS);
    const serverInterval = setInterval(pollServer, SERVER_POLL_MS);
    const handleVisibility = () => {
      if (!document.hidden) {
        pollServer();
        pollHardware();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    const stopFollowingWindow = onWindowShownChange((shown) => {
      if (shown) handleVisibility();
    });
    return () => {
      clearInterval(hardwareInterval);
      clearInterval(serverInterval);
      document.removeEventListener('visibilitychange', handleVisibility);
      stopFollowingWindow();
    };
  }, [enabled, fetchHardware, fetchServerStatus, initApp]);
}
