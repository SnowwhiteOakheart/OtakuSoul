// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PetRpsPanel } from '../components/companion/pet/PetRpsPanel';
import { loadHands } from '../games/rps';
import { loadRecord } from '../games/gamePrefs';
import { translate } from '../i18n';

beforeEach(() => localStorage.clear());

describe('PetRpsPanel', () => {
  it('plays a round: the pet shows its hand, gestures and keeps score and your habits', () => {
    const playGesture = vi.fn();
    render(
      <PetRpsPanel characterId="ayu" characterName="Ayu" nature="curious" playGesture={playGesture} onClose={vi.fn()} t={translate} />,
    );
    expect(screen.getByText('Schere, Stein, Papier – was nimmst du?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stein' }));
    expect(document.querySelector('[data-pet-rps-round]')?.getAttribute('data-pet-rps-round')).toMatch(/^rock:(rock|paper|scissors)$/);
    expect(['happy', 'sad', 'surprised']).toContain(playGesture.mock.calls[0]![0]);
    expect(loadHands('ayu')).toEqual(['rock']);
    const record = loadRecord('rps', 'ayu');
    expect(record.won + record.lost + record.drawn).toBe(1);
    expect(document.querySelector('[data-pet-rps-score]')?.textContent).toMatch(/Ayu/);
  });
});
