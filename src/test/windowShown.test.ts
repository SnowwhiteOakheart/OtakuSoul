// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onWindowShownChange, requestShownFrame, setWindowShown } from '../services/windowShown';

describe('drawing loops while the window is in the tray', () => {
  let frames: Map<number, FrameRequestCallback>;
  const runFrames = () => {
    const due = [...frames.values()];
    frames.clear();
    due.forEach((callback) => callback(0));
  };

  beforeEach(() => {
    frames = new Map();
    let next = 0;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.set(++next, callback);
      return next;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  });
  afterEach(() => {
    setWindowShown(true);
    vi.unstubAllGlobals();
  });

  it('stops asking for frames in the tray and goes on once when the window is back', () => {
    const draw = vi.fn();
    const loop = () => {
      draw();
      requestShownFrame(loop);
    };
    requestShownFrame(loop);
    runFrames();
    expect(draw).toHaveBeenCalledTimes(1);

    setWindowShown(false);
    runFrames(); // The frame already asked for.
    expect(frames.size).toBe(0);

    setWindowShown(true);
    expect(frames.size).toBe(1);
    runFrames();
    expect(draw).toHaveBeenCalledTimes(3);
  });

  it('cancels a waiting and a resumed frame', () => {
    const draw = vi.fn();
    setWindowShown(false);
    const cancelWaiting = requestShownFrame(draw);
    const cancelResumed = requestShownFrame(draw);
    cancelWaiting();
    setWindowShown(true);
    expect(frames.size).toBe(1);
    cancelResumed();
    runFrames();
    expect(draw).not.toHaveBeenCalled();
  });

  it('reports only changes', () => {
    const listener = vi.fn();
    const stop = onWindowShownChange(listener);
    setWindowShown(true);
    setWindowShown(false);
    setWindowShown(false);
    stop();
    setWindowShown(true);
    expect(listener.mock.calls).toEqual([[false]]);
  });
});
