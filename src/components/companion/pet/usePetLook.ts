import { useEffect, useRef, useState } from 'react';
import { emitTo } from '@tauri-apps/api/event';
import { api } from '../../../services/api';
import { listenOwn, PET_LOOKED_EVENT, PET_PICKED_EVENT, PET_REMARK_EVENT, type PetRemark } from '../../../services/desktopPet';
import type { JsonObject, ToolCallRequest, ToolExecutionResult } from '../../../types';
import type { TranslationKey } from '../../../i18n';
import { errorCode, errorMessage } from '../../../utils/errors';
import type { PetArea } from './petArea';

/** What the pet is shown: the whole screen, the window used last, or a part the user marks. */
export type PetLookTarget = 'screen' | 'window' | 'area';

interface UsePetLookArgs {
  say: (text: string) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  requestToolCall: (tool: string, args: JsonObject) => Promise<ToolCallRequest | null>;
  countdownSeconds: number;
}

/** The picker's dimming must be off the screen before the picture. */
const PICKER_GONE_MS = 250;
/** The sign goes away by itself if the main window never reports back (closed, reloaded). */
const LOOK_LIMIT_MS = 180_000;

const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Opens the picker and waits for the marked part (`null`: cancelled). */
async function pickArea(): Promise<JsonObject | null> {
  let done: (area: PetArea | null) => void = () => {};
  const picked = new Promise<PetArea | null>((resolve) => {
    done = resolve;
  });
  const unlisten = await listenOwn<PetArea | null>(PET_PICKED_EVENT, ({ payload }) => done(payload));
  try {
    const [x, y] = await api.openPetPicker();
    const area = await picked;
    if (!area) return null;
    await pause(PICKER_GONE_MS);
    return { monitor: { x, y }, region: { x: area.x, y: area.y, width: area.width, height: area.height } };
  } finally {
    unlisten();
  }
}

/**
 * Looking at the screen and reading the clipboard. Both need the user's yes in the main window (a
 * look with a local model may be allowed for the session or in the settings: then it goes at
 * once). `looking` is what the pet is seeing now, from the picture until the model has answered.
 */
export function usePetLook({ say, t, requestToolCall, countdownSeconds }: UsePetLookArgs) {
  const [looking, setLooking] = useState<PetLookTarget | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const unlisten = listenOwn(PET_LOOKED_EVENT, () => setLooking(null));
    return () => void unlisten.then((stop) => stop());
  }, []);

  useEffect(() => {
    if (!looking) return;
    const timer = window.setTimeout(() => setLooking(null), LOOK_LIMIT_MS);
    return () => window.clearTimeout(timer);
  }, [looking]);

  /** The call's result once it is there; `null` when nobody answered. */
  const answered = async (id: string): Promise<ToolExecutionResult | null> => {
    const until = performance.now() + (countdownSeconds + 10) * 1000;
    while (performance.now() < until) {
      const state = await api.getCompanionState().catch(() => null);
      // Between the answer and the finished picture the call is in neither list: keep waiting.
      const done = state?.tool_history.find((result) => result.call_id === id);
      if (done) return done;
      await pause(500);
    }
    return null;
  };

  const look = async (target: PetLookTarget = 'screen') => {
    // One look at a time: the newest picture replaces the one still waiting.
    if (busy.current || looking) return;
    busy.current = true;
    let seeing = false;
    try {
      let args: JsonObject = {};
      if (target === 'window') {
        const { window: shown } = await api.getPetLookTargets();
        if (!shown) {
          say(t('pet.noWindow'));
          return;
        }
        args = { window_id: shown.id, window_title: shown.title };
      } else if (target === 'area') {
        const area = await pickArea();
        if (!area) return;
        args = area;
      }
      const request = await requestToolCall('take_screenshot', args);
      if (!request) return;
      if (request.requires_confirmation) {
        say(t('pet.confirmInApp'));
        await api.showMainForConsent();
      }
      const done = await answered(request.id);
      if (!done?.success) {
        // Refused or run out is the user's answer; only a picture that failed says why.
        if (done && errorCode(done.output)) say(t('pet.screenFailed', { error: errorMessage(done.output) }));
        return;
      }
      seeing = true;
      setLooking(target);
      say(t('pet.screenLooking'));
      // The approved screenshot goes to the model with the character; the answer comes as a bubble.
      await emitTo('main', PET_REMARK_EVENT, {
        event: 'screen',
        screen: request.id,
        detail: target === 'screen' ? undefined : target,
      } satisfies PetRemark);
    } catch (e) {
      if (seeing) setLooking(null);
      say(t('pet.screenFailed', { error: errorMessage(e) }));
    } finally {
      busy.current = false;
    }
  };

  const readClipboard = async () => {
    const request = await requestToolCall('read_clipboard', {});
    if (!request) return;
    say(t('pet.confirmInApp'));
    await api.showMainWindow();
  };

  return { looking, look, readClipboard };
}
