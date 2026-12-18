// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
vi.mock('../services/api', () => ({
  api: {
    requestToolCall: vi.fn(), resolveToolCall: vi.fn(async () => ({})), discardLook: vi.fn(async () => {}), getCompanionState: vi.fn(),
  },
}));
import { api } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { useCallLook } from '../components/voice/useCallLook';
import type { CompanionState, ToolCallRequest } from '../types';

const initial = useAppStore.getState();
const answer = (history: { call_id: string; success: boolean; output: string }[]) =>
  vi.mocked(api.getCompanionState).mockResolvedValue({ tool_history: history, pending_tool_calls: [] } as unknown as CompanionState);

beforeEach(() => {
  vi.clearAllMocks();
  useAppStore.setState({ ...initial, selectedBackend: 'cloud' }, true);
  vi.mocked(api.requestToolCall).mockResolvedValue({ id: 'call_1', requires_confirmation: true } as ToolCallRequest);
});

describe('look in a voice call', () => {
  it('hands the approved picture out once', async () => {
    answer([{ call_id: 'call_1', success: true, output: '' }]);
    const { result } = renderHook(() => useCallLook());
    await act(() => result.current.show({ id: 7, title: 'Editor' }));
    expect(api.requestToolCall).toHaveBeenCalledWith('take_screenshot', { window_id: 7, window_title: 'Editor' });
    expect(result.current.state).toEqual({ kind: 'window', title: 'Editor', phase: 'ready' });
    let look = result.current.take();
    expect(look).toEqual({ callId: 'call_1', kind: 'window' });
    act(() => result.current.release(look!));
    expect(api.discardLook).toHaveBeenCalledWith('call_1');
    look = result.current.take();
    expect(look).toBeUndefined();
    await waitFor(() => expect(result.current.state).toBeNull());
  });

  it('says why when the reply to the picture failed', async () => {
    answer([{ call_id: 'call_1', success: true, output: '' }]);
    const { result } = renderHook(() => useCallLook());
    await act(() => result.current.show({ id: 7, title: 'Editor' }));
    let look: ReturnType<typeof result.current.take>;
    act(() => { look = result.current.take(); });
    useAppStore.setState({ activeChatId: 'c', generationFailure: { chatId: 'c', message: 'Kein Bild', kind: 'send', messageId: 'm' } });
    act(() => result.current.release(look!));
    expect(result.current.state).toBeNull();
    expect(result.current.trouble).toBe('Kein Bild');
  });

  it('gives nothing after a refusal', async () => {
    answer([{ call_id: 'call_1', success: false, output: 'abgelehnt' }]);
    const { result } = renderHook(() => useCallLook());
    await act(() => result.current.show({ id: 7, title: 'Editor' }));
    expect(result.current.state).toBeNull();
    expect(result.current.take()).toBeUndefined();
  });

  it('withdraws an open question when the call ends', async () => {
    answer([]);
    const { result } = renderHook(() => useCallLook());
    let showing: Promise<void>;
    act(() => { showing = result.current.show({ id: 7, title: 'Editor' }); });
    await waitFor(() => expect(api.getCompanionState).toHaveBeenCalled());
    act(() => result.current.drop());
    expect(api.resolveToolCall).toHaveBeenCalledWith('call_1', false);
    await act(() => showing);
    expect(result.current.state).toBeNull();
  });

  it('does not ask for a picture a local model cannot see', async () => {
    useAppStore.setState({ selectedBackend: 'local', serverConfig: { ...initial.serverConfig, mmproj_path: undefined } });
    const { result } = renderHook(() => useCallLook());
    await act(() => result.current.show({ id: 7, title: 'Editor' }));
    expect(api.requestToolCall).not.toHaveBeenCalled();
    expect(result.current.trouble).not.toBe('');
  });
});
