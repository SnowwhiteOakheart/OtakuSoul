// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PetRpsPanel, RPS_BEAT_MS, RPS_PICK_MS } from '../components/companion/pet/PetRpsPanel';
import { loadHands } from '../games/rps';
import { loadRecord } from '../games/gamePrefs';
import { translate } from '../i18n';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

const phase = () => document.querySelector('[data-pet-rps]')?.getAttribute('data-pet-rps-phase');

function setup() {
  const props = { playGesture: vi.fn(), showFace: vi.fn(), speak: vi.fn() };
  const view = render(
    <PetRpsPanel characterId="ayu" characterName="Ayu" nature="curious" onClose={vi.fn()} t={translate} {...props} />,
  );
  return { ...props, ...view };
}

describe('PetRpsPanel', () => {
  it('counts down, then both hands come out together with face, gesture and voice', () => {
    const { playGesture, showFace, speak } = setup();
    expect(screen.getByText('Auf drei zeigen wir gleichzeitig – bereit?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Los geht's!" }));
    expect(phase()).toBe('count');
    expect(screen.getByText('Schnick …')).toBeInTheDocument();
    // No hand while counting.
    fireEvent.click(screen.getByRole('button', { name: 'Stein' }));
    expect(loadHands('ayu')).toEqual([]);
    for (let i = 0; i < 3; i++) act(() => vi.advanceTimersByTime(RPS_BEAT_MS));
    expect(phase()).toBe('pick');
    expect(screen.getByText('Jetzt! Zeig her!')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Stein' }));
    expect(phase()).toBe('reveal');
    expect(document.querySelector('[data-pet-rps-round]')?.getAttribute('data-pet-rps-round')).toMatch(/^rock:(rock|paper|scissors)$/);
    expect(['happy', 'sad', 'surprised']).toContain(playGesture.mock.calls.at(-1)![0]);
    expect(['happy', 'sad', 'surprised']).toContain(showFace.mock.calls.at(-1)![0]);
    expect(speak).toHaveBeenCalledWith(document.querySelector('[data-pet-rps-line]')?.textContent);
    expect(loadHands('ayu')).toEqual(['rock']);
    const record = loadRecord('rps', 'ayu');
    expect(record.won + record.lost + record.drawn).toBe(1);
    expect(document.querySelector('[data-pet-rps-score]')?.textContent).toMatch(/Ayu/);
    expect(screen.getByRole('button', { name: 'Noch eine Runde' })).toBeInTheDocument();
  });

  it('teases when no hand comes in time and does not count the round', () => {
    const { showFace, speak, unmount } = setup();
    fireEvent.click(screen.getByRole('button', { name: "Los geht's!" }));
    for (let i = 0; i < 3; i++) act(() => vi.advanceTimersByTime(RPS_BEAT_MS));
    act(() => vi.advanceTimersByTime(RPS_PICK_MS));
    expect(phase()).toBe('late');
    expect(speak).toHaveBeenCalledTimes(1);
    expect(showFace).toHaveBeenLastCalledWith('angry', expect.any(Number));
    const record = loadRecord('rps', 'ayu');
    expect(record.won + record.lost + record.drawn).toBe(0);
    unmount();
    expect(showFace).toHaveBeenLastCalledWith(null);
  });
});
