/** The user's hand as the pointer over the figure (`[data-pet-hand]` in `App.css`). */
export type PetHand = 'open' | 'closed' | 'pat' | 'pat-left' | 'pat-right';

/** Sideways travel (px) after which the stroking hand tilts that way. */
const TILT_PX = 8;

/** Follows the pointer sideways and says how the stroking hand leans. */
export class HandTilt {
  private from: number | null = null;
  private hand: PetHand = 'pat';

  move(x: number): PetHand {
    this.from ??= x;
    const travelled = x - this.from;
    if (Math.abs(travelled) >= TILT_PX) {
      this.hand = travelled < 0 ? 'pat-left' : 'pat-right';
      this.from = x;
    }
    return this.hand;
  }

  /** The pointer rests or left: level again. */
  rest(): PetHand {
    this.from = null;
    this.hand = 'pat';
    return this.hand;
  }
}

export function showHand(figure: HTMLElement, hand: PetHand | null) {
  if (hand) figure.dataset.petHand = hand;
  else delete figure.dataset.petHand;
}
