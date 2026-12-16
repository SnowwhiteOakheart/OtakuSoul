// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PetRpsPanel, RPS_BEAT_MS, RPS_DRAW_AGAIN_MS, RPS_PICK_MS, RPS_SWAP_MS } from '../components/companion/pet/PetRpsPanel';
import { PetRpsInvite, RPS_INVITE_MS } from '../components/companion/pet/PetRpsInvite';
import { emptyRivalry, SULK_MS, type RpsRivalry } from '../games/rpsMood';
import type { Nature } from '../components/companion/pet/petTemperament';
import { loadHands } from '../games/rps';
import { loadRecord } from '../games/gamePrefs';
import { translate } from '../i18n';
import { RPS_BEAT_S, rpsCurled, rpsPump } from '../components/avatar/handTimeline';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

const phase = () => document.querySelector('[data-pet-rps]')?.getAttribute('data-pet-rps-phase');

/** With 0.99 it never announces, swaps or lets you win, and plays scissors at random. */
function setup({ nature = 'curious', rivalry = emptyRivalry(), random = () => 0.99 }: { nature?: Nature; rivalry?: RpsRivalry; random?: () => number } = {}) {
  const props = { playGesture: vi.fn(), showFace: vi.fn(), speak: vi.fn(), showHand: vi.fn(), saveRivalry: vi.fn() };
  const view = render(
    <PetRpsPanel characterId="ayu" characterName="Ayu" nature={nature} rivalry={rivalry} random={random} onClose={vi.fn()} t={translate} {...props} />,
  );
  return { ...props, ...view };
}

const line = () => document.querySelector('[data-pet-rps-line]')?.textContent ?? '';
/** Starts a round and shows `hand` once the count is over. */
function round(hand: 'Stein' | 'Papier' | 'Schere') {
  const start = document.querySelector<HTMLButtonElement>('[data-pet-rps-start]');
  if (start) fireEvent.click(start);
  for (let i = 0; i < 3; i++) act(() => vi.advanceTimersByTime(RPS_BEAT_MS));
  fireEvent.click(screen.getByRole('button', { name: hand }));
}

describe('PetRpsPanel', () => {
  it('counts down, then both hands come out together with face, gesture and voice', () => {
    const { playGesture, showFace, speak, showHand } = setup();
    expect(screen.getByText('Auf drei zeigen wir gleichzeitig – bereit?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Los geht's!" }));
    expect(phase()).toBe('count');
    expect(showHand).toHaveBeenLastCalledWith('fist');
    expect(screen.getByText('Schnick …')).toBeInTheDocument();
    // No hand while counting.
    fireEvent.click(screen.getByRole('button', { name: 'Stein' }));
    expect(loadHands('ayu')).toEqual([]);
    for (let i = 0; i < 3; i++) act(() => vi.advanceTimersByTime(RPS_BEAT_MS));
    expect(phase()).toBe('pick');
    expect(screen.getByText('Jetzt! Zeig her!')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Stein' }));
    expect(phase()).toBe('reveal');
    const shownHand = document.querySelector('[data-pet-rps-round]')?.getAttribute('data-pet-rps-round')?.split(':')[1];
    expect(showHand).toHaveBeenLastCalledWith(shownHand);
    expect(document.querySelector('[data-pet-rps-round]')?.getAttribute('data-pet-rps-round')).toMatch(/^rock:(rock|paper|scissors)$/);
    expect(['happy', 'sad', 'surprised']).toContain(playGesture.mock.calls.at(-1)![0]);
    expect(['happy', 'sad', 'surprised']).toContain(showFace.mock.calls.at(-1)![0]);
    expect(speak).toHaveBeenCalledWith(document.querySelector('[data-pet-rps-line]')?.textContent);
    expect(loadHands('ayu')).toEqual(['rock']);
    const record = loadRecord('rps', 'ayu');
    expect(record.won + record.lost + record.drawn).toBe(1);
    expect(document.querySelector('[data-pet-rps-score]')?.textContent).toMatch(/Ayu/);
    expect(screen.getByRole('button', { name: 'Noch eine Runde' })).toBeInTheDocument();
    // The figure puts its hand down after a moment.
    act(() => vi.advanceTimersByTime(3000));
    expect(showHand).toHaveBeenLastCalledWith(null);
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

describe('PetRpsPanel matches and moods', () => {
  it('plays a draw again by itself and comments the hand you hover', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: "Los geht's!" }));
    for (let i = 0; i < 3; i++) act(() => vi.advanceTimersByTime(RPS_BEAT_MS));
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'Papier' }));
    expect(line()).toBe('Hmm … Papier?');
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'Schere' }));
    expect(line()).toBe('Ach, doch nicht?');
    fireEvent.click(screen.getByRole('button', { name: 'Schere' }));
    expect(document.querySelector('[data-pet-rps-round]')?.getAttribute('data-pet-rps-round')).toBe('scissors:scissors');
    expect(screen.getByRole('button', { name: 'Noch eine Runde' })).toBeDisabled();
    act(() => vi.advanceTimersByTime(RPS_DRAW_AGAIN_MS));
    expect(phase()).toBe('count');
  });

  it('a match goes to two rounds; losing it, it pays with a dance', () => {
    const { saveRivalry, playGesture } = setup({ nature: 'playful', random: () => 0.99 });
    round('Stein');
    expect(document.querySelector('[data-pet-rps-match]')?.textContent).toBe('Match 1:0');
    expect(phase()).toBe('reveal');
    round('Stein');
    expect(phase()).toBe('over');
    // The last round's hands stay in view.
    expect(document.querySelector('[data-pet-rps-round]')?.getAttribute('data-pet-rps-round')).toBe('rock:scissors');
    expect(saveRivalry).toHaveBeenCalledWith(expect.objectContaining({ lost: 1, streak: -1, owed: false }), true);
    expect(line()).toContain('ein Tanz für dich');
    act(() => vi.advanceTimersByTime(2500));
    expect(playGesture).toHaveBeenLastCalledWith('dance');
    expect(document.querySelector('[data-pet-rps-matches]')?.textContent).toBe('Matches: du 1 · Ayu 0');
  });

  it('quits after too many lost matches and is still cross when opened again', () => {
    const { saveRivalry, unmount } = setup({ nature: 'shy', rivalry: { ...emptyRivalry(), streak: -1, lastAt: Date.now() } });
    round('Stein');
    round('Stein');
    expect(document.querySelector('[data-pet-rps]')?.getAttribute('data-pet-rps-verdict')).toBe('quit');
    expect(line()).toContain('ich hör lieber auf');
    expect(document.querySelector('[data-pet-rps-start]')).toBeNull();
    const kept = saveRivalry.mock.calls.at(-1)![0] as RpsRivalry;
    expect(kept.sulkUntil).toBeGreaterThan(Date.now() + SULK_MS - 1000);
    unmount();
    setup({ nature: 'shy', rivalry: kept });
    expect(phase()).toBe('sulk');
    expect(line()).toBe('Ich mag gerade nicht. Lass mich kurz schmollen.');
  });

  it('a rascal announces, bluffs, swaps a moment too late and owns up when caught', () => {
    // Announces rock, bluffs with scissors; rock beats it, so it swaps to paper.
    const { showHand } = setup({ nature: 'playful', random: () => 0.05 });
    fireEvent.click(screen.getByRole('button', { name: "Los geht's!" }));
    expect(line()).toBe('Ich nehme Stein!');
    for (let i = 0; i < 3; i++) act(() => vi.advanceTimersByTime(RPS_BEAT_MS));
    fireEvent.click(screen.getByRole('button', { name: 'Stein' }));
    expect(showHand).toHaveBeenLastCalledWith('scissors');
    act(() => vi.advanceTimersByTime(RPS_SWAP_MS));
    expect(showHand).toHaveBeenLastCalledWith('paper');
    expect(loadRecord('rps', 'ayu').won).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Geschummelt!' }));
    expect(line()).toBe('Erwischt … okay, die Runde gehört dir.');
    expect(document.querySelector('[data-pet-rps-match]')?.textContent).toBe('Match 1:0');
    expect(loadRecord('rps', 'ayu')).toMatchObject({ won: 0, lost: 1 });
  });

  it('remembers the last evening', () => {
    setup({ rivalry: { ...emptyRivalry(), last: { pet: 0, you: 3 }, lastAt: 1 } });
    expect(line()).toBe('Letztes Mal hast du mich 3:0 abgezogen – heute nicht!');
  });
});

describe('PetRpsInvite', () => {
  it('asks out loud and takes yes, no or no answer', () => {
    const speak = vi.fn();
    const onAnswer = vi.fn();
    const { unmount } = render(<PetRpsInvite kind="comeback" speak={speak} onAnswer={onAnswer} t={translate} />);
    expect(speak).toHaveBeenCalledWith('Okay … ich bin wieder bereit. Diesmal gewinne ich!');
    fireEvent.click(screen.getByRole('button', { name: 'Klar!' }));
    expect(onAnswer).toHaveBeenLastCalledWith('yes');
    unmount();
    render(<PetRpsInvite kind="invite" onAnswer={onAnswer} t={translate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt nicht' }));
    expect(screen.getByText('Schon gut, vielleicht später.')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(3000));
    expect(onAnswer).toHaveBeenLastCalledWith('no');
    onAnswer.mockClear();
    act(() => vi.advanceTimersByTime(RPS_INVITE_MS));
    expect(onAnswer).toHaveBeenLastCalledWith('none');
  });
});

describe('rock-paper-scissors hand', () => {
  it('pumps the fist once per beat and bends the fingers of the shape', () => {
    expect(rpsPump(0, 'fist')).toBeCloseTo(0);
    expect(rpsPump(RPS_BEAT_S / 2, 'fist')).toBeCloseTo(1);
    expect(rpsPump(RPS_BEAT_S, 'fist')).toBeCloseTo(0);
    expect(rpsPump(RPS_BEAT_S / 2, 'paper')).toBe(0);
    expect(rpsCurled('rock')).toEqual(['Index', 'Middle', 'Ring', 'Little']);
    expect(rpsCurled('paper')).toEqual([]);
    expect(rpsCurled('scissors')).toEqual(['Ring', 'Little']);
  });
});
