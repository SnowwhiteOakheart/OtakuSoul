// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';

vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ startDragging: vi.fn(async () => {}) }) }));

import type { PetBehavior } from '../components/companion/petBehavior';
import { HandTilt } from '../components/companion/pet/petCursor';
import { usePetPointer } from '../components/companion/pet/usePetPointer';

const now = { onFigure: true, hidden: false, menu: false, food: false };
function Figure() {
  const { onPointerDown, onPointerMove, onPointerUp } = usePetPointer({
    behavior: { canHang: false, dragStart: vi.fn() } as unknown as PetBehavior,
    t: (key) => key,
    say: vi.fn(),
    care: vi.fn(),
    applyHormoneInteraction: async () => {},
    pat: async () => {},
    headEnd: () => 0.3,
    stageRef: { current: null },
    framingRef: { current: {} as never },
    sittingRef: { current: false },
    seatRef: { current: null },
    menuOpen: () => now.menu,
    closeMenu: async () => {},
    onFigure: () => now.onFigure,
    noHand: () => now.hidden,
    peeking: () => false,
    endPeek: vi.fn(),
    beginDrag: vi.fn(),
    hasFood: () => now.food,
    eatFood: vi.fn(),
    setHeld: vi.fn(),
    onWidened: vi.fn(),
    startFootDrag: vi.fn(),
  });
  return <div data-testid="figure" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} />;
}

describe('the user’s hand over the pet', () => {
  const head = window.innerHeight * 0.1;
  const body = window.innerHeight * 0.6;
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(now, { onFigure: true, hidden: false, menu: false, food: false });
  });
  afterEach(() => vi.useRealTimers());

  it('strokes the head, opens at the body, grabs when pressed', () => {
    const figure = render(<Figure />).getByTestId('figure');
    const hand = () => figure.dataset.petHand;
    fireEvent.pointerMove(figure, { clientX: 100, clientY: head });
    expect(hand()).toBe('pat');
    fireEvent.pointerMove(figure, { clientX: 120, clientY: head });
    expect(hand()).toBe('pat-right');
    fireEvent.pointerMove(figure, { clientX: 100, clientY: head });
    expect(hand()).toBe('pat-left');
    // Resting it is level again.
    vi.advanceTimersByTime(300);
    expect(hand()).toBe('pat');
    fireEvent.pointerMove(figure, { clientX: 100, clientY: body });
    expect(hand()).toBe('open');
    fireEvent.pointerDown(figure, { button: 0, clientX: 100, clientY: body });
    expect(hand()).toBe('closed');
    fireEvent.pointerUp(figure, { clientX: 100, clientY: body });
    expect(hand()).toBe('open');
  });

  it('strokes the body too while wiggling over it', () => {
    const figure = render(<Figure />).getByTestId('figure');
    for (const x of [100, 160, 100, 160, 100]) {
      vi.advanceTimersByTime(100);
      fireEvent.pointerMove(figure, { clientX: x, clientY: body });
    }
    expect(figure.dataset.petHand).toMatch(/^pat/);
  });

  it('shows no hand beside the figure, while it hides, with the menu open or food in hand', () => {
    const figure = render(<Figure />).getByTestId('figure');
    for (const state of [{ onFigure: false }, { hidden: true }, { menu: true }, { food: true }]) {
      Object.assign(now, { onFigure: true, hidden: false, menu: false, food: false });
      fireEvent.pointerMove(figure, { clientX: 100, clientY: body });
      expect(figure.dataset.petHand).toBe('open');
      Object.assign(now, state);
      fireEvent.pointerMove(figure, { clientX: 101, clientY: body });
      expect(figure.dataset.petHand).toBeUndefined();
    }
  });

  it('does not tremble with small moves', () => {
    const tilt = new HandTilt();
    expect([100, 103, 99, 104].map((x) => tilt.move(x))).toEqual(['pat', 'pat', 'pat', 'pat']);
  });
});
