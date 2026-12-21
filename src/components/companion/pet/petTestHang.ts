import type { PetFigure } from '../../avatar/avatarStage';
import { petFigureTop, type PetFraming } from '../../../services/avatarViewState';
import type { PetTestHang } from '../../../services/desktopPet';
import { hangAnchor, type PetBehavior } from '../petBehavior';

/**
 * Pose checks (`e2e/local-pet-pose.mjs`, `pet:test-hang`): lift by a grip or let go, stand on a
 * window edge, kick, knock, jump or catch a ledge – without a real drag. Only the test window that shows
 * the pet interface listens; the real pet windows never do.
 */
export function applyTestHang(
  payload: PetTestHang,
  behavior: PetBehavior,
  stage: () => PetFigure | null,
  framing: PetFraming,
) {
  const now = performance.now();
  if (payload.onEdge !== undefined) {
    behavior.setOnWindow(payload.onEdge);
  } else if (payload.ledge !== undefined) {
    behavior.setLedge(payload.ledge, now);
  } else if (payload.pane) {
    behavior.setIdleActions(true);
    behavior.pane(now, payload.pane);
    behavior.setIdleActions(false);
  } else if (payload.treat) {
    behavior.treat(now, payload.treat);
  } else if (payload.hands) {
    behavior.showHands(now, payload.hands, payload.side);
  } else if (payload.knock) {
    behavior.setIdleActions(true);
    behavior.knock(now);
    behavior.setIdleActions(false);
  } else if (payload.kick) {
    behavior.kick(now);
  } else if (payload.air !== undefined) {
    // A jump without the physics: up (leaping), then down again with a soft landing.
    behavior.setPhysics(true);
    if (payload.air) {
      behavior.jumped(now);
      behavior.setGrounded(false, now);
    } else {
      behavior.setGrounded(true, now, { down: 500, side: 0 });
    }
  } else if (payload.move) {
    // Fed like the real drag's pointer moves (physical px), so the swing sees a moving hand.
    // By the time passed (timers run late in a headless test), so the speed is what was asked for.
    const perMs = (payload.move * window.innerHeight * (window.devicePixelRatio || 1)) / 1000;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const at = performance.now();
      stage()?.addWindowMove(perMs * (at - last), 0);
      last = at;
    }, 16);
    window.setTimeout(() => window.clearInterval(timer), payload.ms ?? 1000);
  } else if (payload.grip && payload.at) {
    const top = petFigureTop(framing);
    behavior.dragStart(now, { grip: payload.grip, at: payload.at, anchor: hangAnchor(payload.grip, payload.at, top) });
  } else {
    behavior.dragEnd(now);
  }
}
