// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);

import { api } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { FirstRunWizard } from '../components/onboarding/FirstRunWizard';
import { resetApiMocks } from './mockApi';
import type { CharacterProfile, ScannedModel } from '../types';

const initialState = useAppStore.getState();

const model: ScannedModel = {
  name: 'Qwen3-8B-Q4_K_M',
  path: '/models/qwen.gguf',
  size_mb: 5000,
  runtime: 'standard',
  recommended_context: 8192,
  compatibility_note: '',
};
const character = { id: 'ayu', card: { data: { name: 'Ayu Ikue' } } } as CharacterProfile;

beforeEach(() => {
  resetApiMocks();
  useAppStore.setState({ ...initialState, settingsLoaded: true }, true);
  useAppStore.setState({
    onboardingCompleted: false,
    appLanguage: 'en',
    scannedModels: [model],
    availableCharacters: [character],
  });
  // The local path shows the runtime card and the starter models.
  vi.mocked(api.getRuntime).mockResolvedValue(null);
  vi.mocked(api.listRuntimeVariants).mockResolvedValue([]);
  vi.mocked(api.onRuntimeProgress).mockResolvedValue(() => {});
  vi.mocked(api.listStarterModels).mockResolvedValue([]);
});

const next = () => screen.getByRole('button', { name: /Next/ });
/** Welcome → level (normal stays chosen) → model step. */
const toModelStep = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(next());
  expect(screen.getByRole('heading', { name: 'How much do you want to set up yourself?' })).toBeInTheDocument();
  await user.click(next());
};

describe('FirstRunWizard', () => {
  it('waits for a previous local server to stop before continuing', async () => {
    let finishStop!: () => void;
    vi.mocked(api.stopLlamaServer).mockImplementation(() => new Promise<void>((resolve) => {
      finishStop = resolve;
    }));
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await toModelStep(user);

    await user.click(screen.getByRole('radio', { name: /Qwen3 8B/ }));
    expect(next()).toBeDisabled();
    finishStop();
    await vi.waitFor(() => expect(next()).toBeEnabled());
  });

  it('walks through a local setup and finishes on the chat', async () => {
    const user = userEvent.setup();
    render(<FirstRunWizard />);

    expect(screen.getByRole('heading', { name: 'Welcome to OtakuSoul' })).toBeInTheDocument();
    await toModelStep(user);

    await user.click(screen.getByRole('radio', { name: /Qwen3 8B/ }));
    await vi.waitFor(() => expect(useAppStore.getState().serverConfig.model_path).toBe(model.path));
    await user.click(next());

    await user.click(screen.getByRole('button', { name: /Ayu Ikue/ }));
    await vi.waitFor(() => expect(useAppStore.getState().activeCharacter?.id).toBe('ayu'));
    await user.click(next());

    // Voice & images are optional: the step names the chosen character and can be passed.
    expect(screen.getByRole('heading', { name: 'Voice and images (optional)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Voice/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Voice for Ayu Ikue/)).toBeInTheDocument();
    await user.click(next());

    expect(screen.getByText('Qwen3 8B')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /local server/ }));
    await user.click(screen.getByRole('button', { name: /Let's go/ }));

    const state = useAppStore.getState();
    expect(state.onboardingCompleted).toBe(true);
    expect(state.activeTab).toBe('chat');
    expect(api.startLlamaServer).not.toHaveBeenCalled();
  });

  it('requires an API key for a cloud provider and stores it on the way', async () => {
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await toModelStep(user);

    await user.click(screen.getByRole('button', { name: /Cloud/ }));
    expect(next()).toBeDisabled();

    await user.type(screen.getByLabelText('API key'), '  sk-test  ');
    expect(next()).toBeEnabled();
    await user.click(next());

    expect(useAppStore.getState().selectedBackend).toBe('cloud');
    expect(useAppStore.getState().cloudApiKey).toBe('sk-test');
  });

  /** Goes from the welcome screen to the last step without choosing a model. */
  const toDoneWithoutModel = async (user: ReturnType<typeof userEvent.setup>) => {
    for (let i = 0; i < 5; i += 1) await user.click(next());
    expect(screen.getByRole('heading', { name: 'All set!' })).toBeInTheDocument();
  };

  it('warns at the end when no local model is chosen and leads back to the model step', async () => {
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await toDoneWithoutModel(user);

    expect(screen.getByText(/No AI model chosen yet/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Set up a model' }));
    expect(screen.getByRole('heading', { name: 'What should power the chat?' })).toBeInTheDocument();
  });

  it('says a chat model is still downloading instead of warning', async () => {
    useAppStore.setState({ activeDownloads: { 'Qwen3-8B-Q4_K_M.gguf': true } });
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await toDoneWithoutModel(user);

    expect(screen.getByText(/The chat model is still downloading/)).toBeInTheDocument();
    expect(screen.queryByText(/No AI model chosen yet/)).not.toBeInTheDocument();
  });

  it('points to the hub and can finish there', async () => {
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await toDoneWithoutModel(user);

    await user.click(screen.getByRole('button', { name: 'Open the hub' }));
    expect(useAppStore.getState().onboardingCompleted).toBe(true);
    expect(useAppStore.getState().activeTab).toBe('hub');
  });

  it('sets the colour mode that goes with the chosen style', async () => {
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await user.click(screen.getByRole('radio', { name: /^Pop/ }));
    expect(useAppStore.getState().uiStyle).toBe('pop');
    expect(useAppStore.getState().colorMode).toBe('light');
    await user.click(screen.getByRole('radio', { name: /^Glass & Glow/ }));
    expect(useAppStore.getState().colorMode).toBe('dark');
  });

  it('gives beginners one way to the model and lets them choose themselves', async () => {
    useAppStore.setState({ hardware: null, selectedBackend: 'cloud' });
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await user.click(next());
    await user.click(screen.getByRole('radio', { name: /^Beginner/ }));
    await user.click(next());

    expect(screen.getByRole('heading', { name: "We'll set up the AI for you" })).toBeInTheDocument();
    // The hardware is not known: the local way, and the backend follows it.
    expect(useAppStore.getState().selectedBackend).toBe('local');
    expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: "I'd rather choose myself" }));
    expect(useAppStore.getState().experienceLevel).toBe('normal');
    expect(screen.getByRole('heading', { name: 'What should power the chat?' })).toBeInTheDocument();
  });

  it('sends beginners with a small graphics card to the online sign-in', async () => {
    useAppStore.setState({ hardware: { gpus: [{ name: 'GPU', total_vram_mb: 2048, free_vram_mb: 1024 }] } as never, selectedBackend: 'local' });
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await user.click(next());
    await user.click(screen.getByRole('radio', { name: /^Beginner/ }));
    await user.click(next());

    expect(useAppStore.getState().selectedBackend).toBe('cloud');
    expect(screen.getByRole('button', { name: /OpenRouter/ })).toBeInTheDocument();
    expect(next()).toBeDisabled();
  });

  it('shows pros the whole connection on one page and turns on expert mode', async () => {
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await user.click(next());
    await user.click(screen.getByRole('radio', { name: /^Pro/ }));
    expect(useAppStore.getState().expertMode).toBe(true);
    await user.click(next());

    await user.click(screen.getByRole('button', { name: /Cloud/ }));
    expect(screen.getByLabelText('Endpoint (URL)')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Context size (tokens)'), '131072');
    expect(useAppStore.getState().cloudContextTokens).toBe(131072);
    await user.type(screen.getByLabelText('API key'), 'sk-pro');
    await user.click(next());
    // No character or media step: straight to the end.
    expect(screen.getByRole('heading', { name: 'All set!' })).toBeInTheDocument();
  });

  it('can open the server settings from the pro page', async () => {
    useAppStore.setState({ experienceLevel: 'pro', expertMode: true });
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await toModelStep(user);
    await user.click(screen.getByRole('button', { name: 'Server settings' }));
    expect(useAppStore.getState().onboardingCompleted).toBe(true);
    expect(useAppStore.getState().activeTab).toBe('settings');
  });

  it('can be skipped at any point', async () => {
    const user = userEvent.setup();
    render(<FirstRunWizard />);
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(useAppStore.getState().onboardingCompleted).toBe(true);
    expect(api.saveSettings).toHaveBeenCalled();
  });
});
