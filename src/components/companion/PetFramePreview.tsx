import { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { VrmViewer } from '../avatar/VrmViewer';
import type { PetFigure } from '../avatar/avatarStage';
import { PET_FEET_SHARE, type PetFraming } from '../../services/avatarViewState';
import { isLive2dPath, isPicturePath, PET_PRESETS, petPicture, petWindowSize, type PetPictures } from '../../services/desktopPet';
import { Live2dCoreGate } from '../avatar/Live2dCoreGate';
import { Live2DViewer, PictureViewer } from './pet/petConstants';

const MmdViewer = lazy(() => import('../avatar/MmdViewer'));
const GltfViewer = lazy(() => import('../avatar/GltfViewer'));

/**
 * A figure as the desktop pet shows it (whole figure, its framing, the shadow at its feet), in
 * the pet window's proportions at the small size. Changes of `framing` apply without reloading.
 */
export function PetFramePreview({ modelPath, framing, pictures = null }: { modelPath: string; framing: PetFraming; pictures?: PetPictures | null }) {
  const stageRef = useRef<PetFigure | null>(null);
  const framingRef = useRef(framing);
  useEffect(() => {
    framingRef.current = framing;
    stageRef.current?.setFraming(framing);
  }, [framing]);
  const pet = useMemo(
    () => ({
      onStage: (stage: PetFigure | null) => {
        stageRef.current = stage;
        stage?.setFraming(framingRef.current);
      },
    }),
    [],
  );

  const viewer = isPicturePath(modelPath) ? (
    pictures && <PictureViewer key={modelPath} src={petPicture(pictures, [])} pet={pet} />
  ) : isLive2dPath(modelPath) ? (
    <Live2dCoreGate>
      <Live2DViewer key={modelPath} modelPath={modelPath} pet={pet} />
    </Live2dCoreGate>
  ) : /\.(pmx|pmd)$/i.test(modelPath) ? (
    <MmdViewer key={modelPath} modelPath={modelPath} pet={pet} />
  ) : /\.(glb|gltf)$/i.test(modelPath) ? (
    <GltfViewer key={modelPath} modelPath={modelPath} pet={pet} />
  ) : (
    <VrmViewer key={modelPath} modelPath={modelPath} pet={pet} />
  );

  return (
    <div
      className="relative overflow-hidden rounded-xl border border-slate-800 bg-app"
      style={petWindowSize(PET_PRESETS.small)}
      data-pet-preview
    >
      <div aria-hidden className="pet-shadow" style={{ bottom: `${(PET_FEET_SHARE + framing.lift) * 100}%` }} />
      <div className="absolute inset-0">
        <Suspense fallback={null}>{viewer}</Suspense>
      </div>
    </div>
  );
}
