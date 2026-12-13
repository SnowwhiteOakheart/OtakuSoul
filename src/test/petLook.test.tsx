// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';

const { handlers, sent } = vi.hoisted(() => ({
  handlers: new Map<string, (event: { payload: unknown }) => void>(),
  sent: [] as [string, unknown][],
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, handler: (event: { payload: unknown }) => void) => {
    handlers.set(name, handler);
    return () => handlers.delete(name);
  }),
  emitTo: vi.fn(async (_to: string, name: string, payload: unknown) => {
    sent.push([name, payload]);
  }),
}));
const api = vi.hoisted(() => ({
  getPetLookTargets: vi.fn(),
  openPetPicker: vi.fn(),
  finishPetPicker: vi.fn(async () => {}),
  getCompanionState: vi.fn(),
  showMainForConsent: vi.fn(async () => {}),
  showMainWindow: vi.fn(async () => {}),
  loadSettings: vi.fn(async () => ({ app_language: 'de' })),
  listUiLanguages: vi.fn(async () => []),
}));
vi.mock('../services/api', () => ({ api }));

import { PetAreaPicker } from '../components/companion/PetAreaPicker';
import { areaBetween } from '../components/companion/pet/petArea';
import { usePetLook } from '../components/companion/pet/usePetLook';
import { PET_LOOKED_EVENT, PET_PICKED_EVENT, PET_REMARK_EVENT } from '../services/desktopPet';

const result = (success: boolean, output = '') => ({ tool_history: [{ call_id: 'c1', success, output }], pending_tool_calls: [] });
const setup = (requires_confirmation = true) => {
  const say = vi.fn();
  const requestToolCall = vi.fn(async () => ({ id: 'c1', requires_confirmation }) as never);
  const { result: hook } = renderHook(() => usePetLook({ say, t: (key) => key, requestToolCall, countdownSeconds: 25 }));
  return { say, requestToolCall, hook };
};

beforeEach(() => {
  vi.clearAllMocks();
  handlers.clear();
  sent.length = 0;
});

describe('what the pet is shown', () => {
  it('names the window in the request and says that it sees it until the model has answered', async () => {
    api.getPetLookTargets.mockResolvedValue({ window: { id: 7, title: 'Editor' }, area: true });
    // The approved call is in neither list while the picture is taken.
    api.getCompanionState.mockResolvedValueOnce({ tool_history: [], pending_tool_calls: [] }).mockResolvedValue(result(true));
    const { requestToolCall, hook } = setup();
    await act(() => hook.current.look('window'));
    expect(requestToolCall).toHaveBeenCalledWith('take_screenshot', { window_id: 7, window_title: 'Editor' });
    expect(api.showMainForConsent).toHaveBeenCalled();
    expect(sent).toEqual([[PET_REMARK_EVENT, { event: 'screen', screen: 'c1', detail: 'window' }]]);
    expect(hook.current.looking).toBe('window');
    act(() => handlers.get(PET_LOOKED_EVENT)!({ payload: null }));
    expect(hook.current.looking).toBeNull();
  });

  it('asks for nothing when the window is gone or the marking was cancelled', async () => {
    api.getPetLookTargets.mockResolvedValue({ window: null, area: true });
    const { say, requestToolCall, hook } = setup();
    await act(() => hook.current.look('window'));
    expect(say).toHaveBeenCalledWith('pet.noWindow');
    api.openPetPicker.mockImplementation(async () => {
      handlers.get(PET_PICKED_EVENT)!({ payload: null });
      return [960, 540];
    });
    await act(() => hook.current.look('area'));
    expect(requestToolCall).not.toHaveBeenCalled();
  });

  it('sends the marked part with its monitor', async () => {
    const area = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
    api.openPetPicker.mockImplementation(async () => {
      handlers.get(PET_PICKED_EVENT)!({ payload: area });
      return [-640, 512];
    });
    api.getCompanionState.mockResolvedValue(result(true));
    const { requestToolCall, hook } = setup(false);
    await act(() => hook.current.look('area'));
    expect(requestToolCall).toHaveBeenCalledWith('take_screenshot', { monitor: { x: -640, y: 512 }, region: area });
    expect(api.showMainForConsent).not.toHaveBeenCalled();
    expect(hook.current.looking).toBe('area');
  });

  it('sees nothing after a no, and says why a picture failed', async () => {
    api.getCompanionState.mockResolvedValue(result(false, 'Vom Benutzer abgelehnt'));
    const { say, hook } = setup();
    await act(() => hook.current.look());
    expect(say.mock.calls).toEqual([['pet.confirmInApp']]);
    api.getCompanionState.mockResolvedValue(result(false, '{"code":"backend.companion.windowGone","params":{}}'));
    await act(() => hook.current.look());
    expect(say).toHaveBeenLastCalledWith('pet.screenFailed');
    expect(hook.current.looking).toBeNull();
    expect(sent).toEqual([]);
  });
});

describe('marking an area', () => {
  it('gives the same frame whichever way it is dragged, kept on the monitor', () => {
    const frame = areaBetween({ x: 0.75, y: 0.5 }, { x: 0.25, y: -0.2 });
    expect(frame).toEqual({ x: 0.25, y: 0, width: 0.5, height: 0.5 });
  });

  it('cancels with Escape', () => {
    render(<PetAreaPicker />);
    expect(screen.getByRole('application')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(api.finishPetPicker).toHaveBeenCalledWith(null);
  });
});
