import { useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import { translate } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import type { ChatLook } from '../../store/slices/chat/types';
import type { ToolCallRequest } from '../../types';
import { errorCode, errorMessage } from '../../utils/errors';
import { takeWebcamPhoto, webcamTrouble } from '../companion/pet/webcamPhoto';
import { toolAnswer } from '../companion/toolAnswer';

/** A window of another program the user can show in the call. */
export interface LookWindow {
  id: number;
  title: string;
}

/** What the call view says about the look: waiting for the yes, going with the next sentence, seen now. */
export interface CallLookState {
  kind: ChatLook['kind'];
  title?: string;
  phase: 'asking' | 'ready' | 'seeing';
}

export interface CallLook {
  state: CallLookState | null;
  /** Why there is no picture, in plain words. */
  trouble: string;
  show: (target: LookWindow | 'webcam') => Promise<void>;
  /** Takes the look back (also an unanswered question or a photo being taken). */
  drop: () => void;
  /** The approved picture for the message going out now. */
  take: () => ChatLook | undefined;
  /** The reply to that message is there (or failed): the picture is forgotten. */
  release: (look: ChatLook) => void;
}

/**
 * A look in a voice call: one window or one webcam photo, on the user's click and after their
 * yes. It goes with the next thing they say, once, and is only ever kept in memory.
 */
export function useCallLook(): CallLook {
  const [state, setState] = useState<CallLookState | null>(null);
  const [trouble, setTrouble] = useState('');
  const ready = useRef<ChatLook | null>(null);
  const waiting = useRef<string | null>(null);
  /** Counts looks: a newer one or taking it back makes the older one stop. */
  const turn = useRef(0);

  const forget = (callId: string) => void api.discardLook(callId).catch(() => {});

  const drop = () => {
    turn.current += 1;
    const asked = waiting.current;
    waiting.current = null;
    if (asked) {
      void api.resolveToolCall(asked, false)
        .catch(() => {}) // Answered meanwhile: the running `show` forgets the picture.
        .then(() => useAppStore.getState().fetchCompanionState());
    }
    if (ready.current) forget(ready.current.callId);
    ready.current = null;
    setState(null);
    setTrouble('');
  };

  const show = async (target: LookWindow | 'webcam') => {
    drop();
    const mine = turn.current;
    const gone = () => turn.current !== mine;
    const { selectedBackend, serverConfig, companionState } = useAppStore.getState();
    if (selectedBackend === 'local' && !serverConfig.mmproj_path) {
      setTrouble(translate('backend.pet.noVision'));
      return;
    }
    const kind = target === 'webcam' ? 'webcam' : 'window';
    const title = target === 'webcam' ? undefined : target.title;
    setState({ kind, title, phase: 'asking' });
    const fail = (text: string) => {
      if (gone()) return;
      setState(null);
      setTrouble(text);
    };
    try {
      let request: ToolCallRequest;
      if (target === 'webcam') {
        let photo: string;
        try {
          photo = await takeWebcamPhoto();
        } catch (e) {
          fail(webcamTrouble(e, translate));
          return;
        }
        if (gone()) return;
        request = await api.requestWebcamLook(photo);
      } else {
        request = await api.requestToolCall('take_screenshot', { window_id: target.id, window_title: target.title });
      }
      if (gone()) {
        if (request.requires_confirmation) await api.resolveToolCall(request.id, false).catch(() => {});
        forget(request.id);
        return;
      }
      waiting.current = request.id;
      const done = await toolAnswer(request.id, companionState?.settings?.countdown_seconds || 25, gone);
      if (gone()) {
        forget(request.id);
        return;
      }
      waiting.current = null;
      if (!done?.success) {
        // Refused or run out is the user's answer; only a picture that failed says why.
        fail(done && errorCode(done.output) ? errorMessage(done.output) : '');
        return;
      }
      ready.current = { callId: request.id, kind };
      setState({ kind, title, phase: 'ready' });
    } catch (e) {
      fail(errorMessage(e));
    }
  };

  const take = () => {
    const look = ready.current ?? undefined;
    ready.current = null;
    setTrouble('');
    if (look) setState((now) => now && { ...now, phase: 'seeing' });
    return look;
  };

  const release = (look: ChatLook) => {
    forget(look.callId);
    setState((now) => (now?.phase === 'seeing' ? null : now));
    // The chat's own error message lies behind the call view.
    const { generationFailure, activeChatId } = useAppStore.getState();
    if (generationFailure && generationFailure.chatId === activeChatId) setTrouble(generationFailure.message);
  };

  // Leaving the chat view ends the call: nothing stays behind.
  const dropRef = useRef(drop);
  useEffect(() => {
    dropRef.current = drop;
  });
  useEffect(() => () => dropRef.current(), []);

  return { state, trouble, show, drop, take, release };
}
