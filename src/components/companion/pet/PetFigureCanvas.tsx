import { Suspense, useSyncExternalStore } from 'react';
import type React from 'react';
import { VrmViewer } from '../../avatar/VrmViewer';
import type { PetFigure } from '../../avatar/avatarStage';
import { PET_FEET_SHARE } from '../../../services/avatarViewState';
import { isLive2dPath, isPicturePath, petPicture, type PetState } from '../../../services/desktopPet';
import { getLive2dCoreState, subscribeLive2dCore } from '../../../services/live2dRuntime';
import { EXPRESSION_EMOTIONS } from '../../avatar/flatFigure';
import type { GestureRequest, LoopRole } from '../../../utils/avatarGestures';
import type { Dancer, DanceRequest } from '../../../utils/dances';
import type { PetHang, PetMode, PetRecover, PetSeat, SeatPose } from '../petBehavior';
import type { PetEat } from '../../avatar/eatTimeline';
import type { PetHands } from '../../avatar/handTimeline';
import { SIT_DOWN_S } from '../../avatar/sitTimeline';
import {
  GltfViewer,
  Live2DViewer,
  MmdViewer,
  PictureViewer,
  SIT_DROP,
  isGltfModel,
  isMmdModel,
} from './petConstants';

interface PetLink {
  onStage: (stage: PetFigure | null) => void;
  onLoops: (available: Record<LoopRole, boolean>, dancer: Dancer) => void;
  onFloorSit: (available: boolean) => void;
}

interface PetFigureCanvasProps {
  pet: PetState | null;
  modelPath: string;
  mode: PetMode;
  loop: LoopRole | null;
  /** The dance the user chose. */
  dance?: DanceRequest | null;
  seat: PetSeat | null;
  seatPose?: SeatPose | null;
  hang: PetHang | null;
  recover: PetRecover | null;
  /** Eating (VRM: the hand brings the food to the mouth; the others only chew). */
  eat?: PetEat | null;
  /** What the hands do (VRM; the props layer draws what they hold for every figure). */
  hands?: PetHands | null;
  /** Drawn over the figure in its box (effects and props), moving with hops and the sitting drop. */
  overlay?: React.ReactNode;
  hop: boolean;
  lift: number;
  isSpeaking: boolean;
  faceOverride: string | null;
  sentenceFace: string | null;
  gesture: GestureRequest | null;
  petLink: PetLink;
  figureRef: React.RefObject<HTMLDivElement | null>;
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: (e: React.PointerEvent) => void;
  noModelLabel: string;
  /** Shown instead of a Live2D model until the user has agreed to Live2D's license in the app. */
  noLive2dLabel: string;
}

/** Stands in the window instead of a figure. */
const PetNote = ({ name, text }: { name: string; text: string }) => (
  <div
    data-pet-solid
    className="absolute inset-x-3 bottom-3 rounded-2xl bg-app/85 border border-slate-700 p-3 text-center text-xs text-slate-300"
  >
    <p className="font-semibold text-slate-100">{name}</p>
    <p className="mt-1">{text}</p>
  </div>
);

/** A Live2D model once Live2D's core is there; it is installed in the app, not in the small pet window. */
const Live2dFigure = ({ name, note, children }: { name: string; note: string; children: React.ReactNode }) => {
  const core = useSyncExternalStore(subscribeLive2dCore, getLive2dCoreState, () => 'checking' as const);
  if (core === 'missing') return <PetNote name={name} text={note} />;
  return core === 'ready' ? children : null;
};

export const PetFigureCanvas: React.FC<PetFigureCanvasProps> = ({
  pet,
  modelPath,
  mode,
  loop,
  dance = null,
  seat,
  seatPose = null,
  hang,
  recover,
  eat = null,
  hands = null,
  overlay = null,
  hop,
  lift,
  isSpeaking,
  faceOverride,
  sentenceFace,
  gesture,
  petLink,
  figureRef,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  noModelLabel,
  noLive2dLabel,
}) => {
  const face = faceOverride ?? sentenceFace;
  const flat = isLive2dPath(modelPath) || isPicturePath(modelPath);
  const viewerProps = {
    modelPath,
    // Only VRM models have a blush; glTF and MMD show their relaxed face instead.
    emotion:
      (faceOverride === 'blush' && /\.(pmx|pmd|glb|gltf)$/i.test(modelPath) ? 'relaxed' : faceOverride) ??
      sentenceFace ??
      pet?.expression ??
      'neutral',
    isSpeaking,
    motions: pet?.motions ?? [],
    gesture,
    pet: petLink,
    loop,
    dance,
    seat,
    seatPose,
    hang,
    falling: mode === 'falling',
    recover,
  };

  return (
    <>
      {pet && modelPath && (
        <div
          aria-hidden
          data-pet-shadow
          // A lifted model stands higher; sitting rests on the window's edge regardless.
          style={lift && loop !== 'sit' ? { bottom: `${(PET_FEET_SHARE + lift) * 100}%` } : undefined}
          className={`pet-shadow ${loop === 'sit' ? 'pet-shadow-sit' : ''} ${
            mode === 'dragged' || mode === 'falling'
              ? 'pet-shadow-off'
              : `${hop ? 'pet-shadow-hop' : ''} ${flat ? '' : 'opacity-35'}`
          }`}
        />
      )}
      <div
        ref={figureRef}
        className={`absolute inset-0 ${hop ? 'pet-hop' : ''}`}
        // A sit motion is drawn lower; it sinks and rises over about as long as the pose takes.
        style={{
          transform: loop === 'sit' ? `translateY(${SIT_DROP * 100}%)` : undefined,
          transition: `transform ${SIT_DOWN_S}s ease-in-out`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {pet && modelPath ? (
          <Suspense fallback={null}>
            {isPicturePath(modelPath) ? (
              pet.pictures && (
                <PictureViewer
                  key={modelPath}
                  src={petPicture(pet.pictures, [face, pet.portrait, pet.emotion, pet.expression])}
                  emotion={pet.emotion}
                  pet={petLink}
                />
              )
            ) : isLive2dPath(modelPath) ? (
              <Live2dFigure name={pet.characterName} note={noLive2dLabel}>
                <Live2DViewer
                  key={modelPath}
                  modelPath={modelPath}
                  emotion={(face && EXPRESSION_EMOTIONS[face]) || pet.emotion || 'neutral'}
                  gesture={gesture}
                  pet={petLink}
                />
              </Live2dFigure>
            ) : isMmdModel(modelPath) ? (
              <MmdViewer key={modelPath} {...viewerProps} />
            ) : isGltfModel(modelPath) ? (
              <GltfViewer key={modelPath} {...viewerProps} />
            ) : (
              <VrmViewer key={modelPath} {...viewerProps} eat={eat} hands={hands} />
            )}
          </Suspense>
        ) : pet ? (
          <PetNote name={pet.characterName} text={noModelLabel} />
        ) : null}
        {overlay}
      </div>
    </>
  );
};
