// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
vi.mock('../services/audioPlayer', () => ({ audioPlayer: { onAudioFrame: () => () => undefined } }));
import { useAppStore } from '../store/useAppStore';
import { VoiceCallOverlay } from '../components/voice/VoiceCallOverlay';
import type { CharacterProfile, StoredChatMessage } from '../types';

const ayu = { id: 'ayu', card: { data: { name: 'Ayu' } }, avatar_data_url: 'data:ayu', bound_lorebooks: [] } as unknown as CharacterProfile;
const line = (id: string, role: StoredChatMessage['role'], content: string): StoredChatMessage =>
  ({ id, chat_id: 'c', role, content, thought: null, order_index: 0, swipe_index: 0, swipes: [], created_at: 0, attachments: [] });
const initial = useAppStore.getState();

beforeEach(() => {
  localStorage.clear();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null);
  useAppStore.setState({
    ...initial, appLanguage: 'en', activeCharacter: ayu, availableCharacters: [ayu], activeChatId: 'c', chatSessions: [],
    storedMessages: [line('1', 'user', 'Hi there'), line('2', 'assistant', 'Hello you')], streamingText: 'Still talk',
  }, true);
});

const overlay = (onEnd = vi.fn(), onMic = vi.fn()) =>
  render(<VoiceCallOverlay state="speaking" stateLabel="voice.state.speaking" level={0} micLabel="voice.interrupt" micDisabled={false} onMic={onMic} onEnd={onEnd} />);

describe('call mode', () => {
  it('shows the character, the state and the conversation as captions', () => {
    overlay();
    expect(screen.getByRole('dialog', { name: 'Call with Ayu' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Ayu' })).toBeTruthy();
    const captions = document.querySelector('[data-call-transcript]')!;
    expect(captions.textContent).toContain('Hello you');
    expect(captions.textContent).toContain('Still talk');
  });

  it('hides the captions, shrinks to a dock and ends the call', async () => {
    const user = userEvent.setup();
    const onEnd = vi.fn();
    const onMic = vi.fn();
    overlay(onEnd, onMic);
    await user.click(screen.getByRole('button', { name: 'Hide captions' }));
    expect(document.querySelector('[data-call-transcript]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Minimize call' }));
    expect(document.querySelector('[data-call-overlay="dock"]')).toBeTruthy();
    expect(localStorage.getItem('otakusoul.call.minimized')).toBe('true');
    await user.click(screen.getByRole('button', { name: /interrupt/i }));
    expect(onMic).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'End voice call' }));
    expect(onEnd).toHaveBeenCalled();
  });

  it('shrinks to the dock with Escape and keeps the call', async () => {
    const user = userEvent.setup();
    const onEnd = vi.fn();
    overlay(onEnd);
    await user.keyboard('{Escape}');
    expect(document.querySelector('[data-call-overlay="dock"]')).toBeTruthy();
    expect(onEnd).not.toHaveBeenCalled();
  });
});

describe('wake word in the call view', () => {
  it('turns the wake word on and shows whom to address while listening', async () => {
    const user = userEvent.setup();
    const setOn = vi.fn();
    const wake = { on: true, phrase: '', word: 'Ayu', armed: false, setOn, setPhrase: vi.fn() };
    render(<VoiceCallOverlay state="listening" stateLabel="voice.state.listening" level={0} micLabel="voice.startRecording" micDisabled={false} onMic={vi.fn()} onEnd={vi.fn()} wake={wake} />);
    expect(document.querySelector('[data-call-wake-hint]')?.textContent).toContain('Ayu');
    await user.click(screen.getByRole('button', { name: 'Only when called' }));
    expect(setOn).toHaveBeenCalledWith(false);
  });
});
