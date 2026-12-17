import { useCallback, useRef, useState } from 'react';
import type { PetEat } from '../../avatar/eatTimeline';
import type { PetHands } from '../../avatar/handTimeline';
import type { LoopRole } from '../../../utils/avatarGestures';
import type { PetBuild, PetFrame, PetFx, PetHang, PetMode, PetRecover, PetSeat, SeatPose } from '../petBehavior';

/**
 * The behaviour's latest frame as React state for the pet window: mode, face, hop, motion loop,
 * seat, the VRM poses (hang, getting up, eating, hands) and the props around the figure. Values
 * with an `id` keep their object while the id stays, so a running pose is not restarted.
 * `seatRef`/`sittingRef` mirror the seat for event handlers; only `applyFrame` writes them.
 */
export function usePetFrame() {
  const [mode, setMode] = useState<PetMode>('idle');
  const [faceOverride, setFaceOverride] = useState<string | null>(null);
  const [hop, setHop] = useState(false);
  const [loop, setLoop] = useState<LoopRole | null>(null);
  /** Which way it is turned (rad, + right): what it holds is there. */
  const [turn, setTurn] = useState(0);
  /** Sitting on the ground or a window's edge (VRM pose of its own). */
  const [seat, setSeat] = useState<PetSeat | null>(null);
  const [seatPose, setSeatPose] = useState<SeatPose | null>(null);
  const seatRef = useRef<PetSeat | null>(null);
  const sittingRef = useRef(false);
  /** Held up from where it was grabbed, and getting up after a hard landing (VRM poses). */
  const [hang, setHang] = useState<PetHang | null>(null);
  const [recover, setRecover] = useState<PetRecover | null>(null);
  /** Eating what it was fed (VRM: the hand brings it to the mouth). */
  const [eat, setEat] = useState<PetEat | null>(null);
  /** The hands' pose, the effect around the figure and a sandcastle beside it (see `PetProps`). */
  const [hands, setHands] = useState<PetHands | null>(null);
  const [fx, setFx] = useState<PetFx | null>(null);
  const [build, setBuild] = useState<PetBuild | null>(null);

  const applyFrame = useCallback((frame: PetFrame) => {
    setMode(frame.mode);
    setFaceOverride(frame.expression);
    setHop(frame.hop);
    setLoop(frame.loop);
    setTurn(frame.turn);
    setSeat(frame.seat);
    setSeatPose(frame.seatPose);
    setHang(frame.hang);
    setRecover((was) => (was?.id === frame.recover?.id ? was : frame.recover));
    setEat((was) => (was?.id === frame.eat?.id ? was : frame.eat));
    setHands((was) =>
      was?.id === frame.hands?.id &&
      was?.kind === frame.hands?.kind &&
      was?.shape === frame.hands?.shape &&
      was?.pace === frame.hands?.pace &&
      was?.floor?.step === frame.hands?.floor?.step &&
      was?.floor?.ball?.hold === frame.hands?.floor?.ball?.hold &&
      !!was?.floor?.ball === !!frame.hands?.floor?.ball &&
      !!was?.floor === !!frame.hands?.floor
        ? was
        : frame.hands,
    );
    setFx((was) => (was?.id === frame.fx?.id ? was : frame.fx));
    setBuild((was) => (was?.id === frame.build?.id ? was : frame.build));
    seatRef.current = frame.seat;
    sittingRef.current = frame.loop === 'sit';
  }, []);

  return { mode, faceOverride, hop, loop, turn, seat, seatPose, hang, recover, eat, hands, fx, build, seatRef, sittingRef, applyFrame };
}
