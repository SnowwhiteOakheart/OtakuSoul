import { listen } from '@tauri-apps/api/event';
import { api } from './api';
import { translate } from '../i18n';

/**
 * The proprietary Live2D Cubism Core is not shipped: the user agrees to Live2D's license and the
 * backend loads the file from Live2D (pinned by SHA-256). It runs as an inline script that the
 * release CSP allows by exactly that hash.
 */

export type Live2dCoreState = 'checking' | 'missing' | 'ready';

/** Event the backend sends to every window once the core is installed. */
export const LIVE2D_CORE_INSTALLED = 'live2d-core-installed';
export const LIVE2D_LICENSE_URL =
  'https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html';

let coreState: Live2dCoreState = 'checking';
let checked = false;
const listeners = new Set<() => void>();

const setCoreState = (next: Live2dCoreState) => {
  if (coreState === next) return;
  coreState = next;
  listeners.forEach((notify) => notify());
};

const hasCore = () => !!(window as unknown as { Live2DCubismCore?: unknown }).Live2DCubismCore;

/** Asks the backend once per window; an install in any window marks the core ready everywhere. */
const ensureChecked = () => {
  if (checked) return;
  checked = true;
  if (hasCore()) {
    setCoreState('ready');
    return;
  }
  void listen(LIVE2D_CORE_INSTALLED, () => setCoreState('ready')).catch(() => {});
  api
    .live2dCoreStatus()
    .then((installed) => setCoreState(installed ? 'ready' : 'missing'))
    .catch(() => setCoreState('missing'));
};

export const subscribeLive2dCore = (notify: () => void) => {
  ensureChecked();
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

export const getLive2dCoreState = () => coreState;

/** Loads the core from Live2D (the user has agreed to the license). */
export const installLive2dCore = async () => {
  await api.installLive2dCore();
  setCoreState('ready');
};

let cubismCorePromise: Promise<void> | null = null;

/**
 * Runs the installed Cubism 4 core. `pixi-live2d-display/cubism4` checks for
 * `window.Live2DCubismCore` at import time, so this must resolve before the Live2D viewer module
 * is imported.
 */
export const loadCubismCore = (): Promise<void> => {
  if (hasCore()) return Promise.resolve();
  cubismCorePromise ??= api
    .readLive2dCore()
    .then((source) => {
      const script = document.createElement('script');
      script.textContent = source;
      document.head.appendChild(script);
      // Inline scripts fire no load event, and a blocked one fails silently.
      if (!hasCore()) {
        script.remove();
        throw new Error(translate('errors.live2dCoreMissing'));
      }
    })
    .catch((err: unknown) => {
      cubismCorePromise = null;
      throw err;
    });
  return cubismCorePromise;
};
