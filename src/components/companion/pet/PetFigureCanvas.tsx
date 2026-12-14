import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { VrmViewer } from '../../avatar/VrmViewer';
import { api } from '../../../services/api';
import { GodotFigure } from '../../../services/godotFigure';
import type { PetFigure } from '../../avatar/avatarStage';
import { PET_FEET_SHARE } from '../../../services/avatarViewState';
import { type PetState } from '../../../services/desktopPet';
import type { GestureRequest, LoopRole } from '../../../utils/avatarGestures';
import type { PetHang, PetMode, PetRecover, PetSeat, SeatPose } from '../petBehavior';
import type { PetEat } from '../../avatar/eatTimeline';
import type { PetHands } from '../../avatar/handTimeline';
import { SIT_DOWN_S } from '../../avatar/sitTimeline';
import {
  GltfViewer,
  MmdViewer,
  SIT_DROP,
  isGltfModel,
  isMmdModel,
} from './petConstants';

interface PetLink {
  onStage: (stage: PetFigure | null) => void;
  onLoops: (available: Record<LoopRole, boolean>) => void;
  onFloorSit: (available: boolean) => void;
}

interface PetFigureCanvasProps {
  pet: PetState | null;
  modelPath: string;
  mode: PetMode;
  loop: LoopRole | null;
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
  /** Let Godot draw the figure where it can (`PetPrefs.godotFigure`). */
  godot?: boolean;
}

/** Protected VRoid Hub models exist decrypted only in memory, MMD only in the viewer here. */
const godotCanShow = (path: string) => !path.startsWith('vroid:') && !isMmdModel(path);

export const PetFigureCanvas: React.FC<PetFigureCanvasProps> = ({
  pet,
  modelPath,
  mode,
  loop,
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
  godot = false,
}) => {
  // Null: not known yet (the model is not loaded twice for it).
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [failed, setFailed] = useState<{ path: string; reason: string } | null>(null);
  useEffect(() => {
    if (!godot) return;
    let current = true;
    api.petFigureAvailable().then(
      (there) => current && setInstalled(there),
      () => current && setInstalled(false),
    );
    return () => {
      current = false;
    };
  }, [godot]);
  const wanted = godot && !!modelPath && godotCanShow(modelPath) && failed?.path !== modelPath;
  const deciding = wanted && installed === null;
  const remote = wanted && installed === true;
  const drawnRef = useRef<GodotFigure | null>(null);
  const makeFigure = useCallback((path: string) => {
    const figure = new GodotFigure(path, (reason) => setFailed({ path, reason }));
    drawnRef.current = figure;
    return figure;
  }, []);
  const link = useMemo(() => (remote ? { ...petLink, godot: makeFigure } : petLink), [remote, petLink, makeFigure]);
  const viewerKey = remote ? `godot:${modelPath}` : modelPath;
  // On a window's edge and hanging, the figure is placed at that edge instead.
  const grounded = seat !== 'edge' && loop !== 'sit' && !hang;
  useEffect(() => {
    if (drawnRef.current) drawnRef.current.grounded = grounded;
  }, [grounded, viewerKey]);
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
    pet: link,
    loop,
    seat,
    seatPose,
    hang,
    recover,
  };

  return (
    <>
      {/* Godot draws the shadow itself, behind the figure. */}
      {pet && modelPath && !remote && (
        <div
          aria-hidden
          data-pet-shadow
          // A lifted model stands higher; sitting rests on the window's edge regardless.
          style={lift && loop !== 'sit' ? { bottom: `${(PET_FEET_SHARE + lift) * 100}%` } : undefined}
          className={`pet-shadow ${loop === 'sit' ? 'pet-shadow-sit' : ''} ${
            mode === 'dragged' || mode === 'falling'
              ? 'pet-shadow-off'
              : `${hop ? 'pet-shadow-hop' : ''} opacity-35`
          }`}
        />
      )}
      <div
        ref={figureRef}
        data-pet-renderer={remote ? 'godot' : 'webview'}
        data-pet-renderer-lost={godot && failed?.path === modelPath ? failed.reason : undefined}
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
        {deciding ? null : pet && modelPath ? (
          <Suspense fallback={null}>
            {isMmdModel(modelPath) ? (
              <MmdViewer key={modelPath} {...viewerProps} />
            ) : isGltfModel(modelPath) ? (
              <GltfViewer key={viewerKey} {...viewerProps} />
            ) : (
              <VrmViewer key={viewerKey} {...viewerProps} eat={eat} hands={hands} />
            )}
          </Suspense>
        ) : pet ? (
          <div
            data-pet-solid
            className="absolute inset-x-3 bottom-3 rounded-2xl bg-app/85 border border-slate-700 p-3 text-center text-xs text-slate-300"
          >
            <p className="font-semibold text-slate-100">{pet.characterName}</p>
            <p className="mt-1">{noModelLabel}</p>
          </div>
        ) : null}
        {overlay}
      </div>
    </>
  );
};
