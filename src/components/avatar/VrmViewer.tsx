import { avatarKey, leaseAvatar, releaseAvatar, takeAvatar } from './avatarCache';
import { avatarTimer } from './avatarTiming';
import { limitTextures, PET_TEXTURE_EDGE } from './textureLimit';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { api } from '../../services/api';
import { audioPlayer } from '../../services/audioPlayer';
import { translate, useTranslation } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import { mouthTarget, SILENT_VISEMES, type Visemes } from '../../services/lipSync';
import type { Dancer, DanceRequest } from '../../utils/dances';
import type { AvatarMotion } from '../../types';
import type { GestureRequest, LoopRole } from '../../utils/avatarGestures';
import { loadMotionClip, AvatarMotionPlayer } from './vrmMotions';
import type { FigureTouch } from './avatarTouch';
import { createAvatarStage, createBlinker, neverCull, type AvatarStage } from './avatarStage';
import { AvatarViewerChrome } from './AvatarViewerChrome';
import { bodyPose, Breathing, BodySway, computeSitPose, squatLegs, walkBob, WALK_CYCLE_HZ, type BodyBone, type LegLengths, type SeatPose } from './proceduralBody';
import { PET_EDGE_SEAT, petLedgeHeight } from '../../services/avatarViewState';
import {
  SeatEase,
  SIT_LEAN_EDGE,
  SIT_LEAN_FLOOR,
  sitCurve,
  sitLean,
  SQUAT_HIPS_END,
  SQUAT_LEGS_START,
  SQUAT_REACH,
} from './sitTimeline';
import { reachWithArm } from './armReach';
import { eatReach, type PetEat } from './eatTimeline';
import {
  climbLift,
  drawn,
  fivePress,
  handWeight,
  heartAt,
  bowBend,
  jumpCrouch,
  kickLift,
  kneeDip,
  knockPress,
  NO_HANDS,
  ONE_HANDED,
  rpsCurled,
  rpsPump,
  shuffleSway,
  sighLift,
  sipLift,
  waltzSway,
  stretchArch,
  tuckAt,
  waveSwing,
  type PetHands,
} from './handTimeline';
import { FLOOR_CUPS, PLACE_MS, handHeight, placeMotion, swapMotion } from '../../games/shells';
import { HangRig, isSkirtJoint } from './petHang';
import { GaitMeter } from './gait';
import type { Hang, Recover } from './hangTimeline';
import { useAvatarMotions } from './useAvatarMotions';
import { createWingClips, wingReach, type WingWish } from './wingClips';
import { createWingIdle } from './wingIdle';

export interface AvatarViewerProps {
  modelPath: string;
  /** VRM expression of the current emotion (neutral, happy, angry, sad, surprised, relaxed). */
  emotion?: string;
  isSpeaking?: boolean;
  /** Imported motions with their use; each viewer takes the formats it can play. */
  motions?: AvatarMotion[];
  /** Gesture to play; a new `id` starts it again. */
  gesture?: GestureRequest | null;
  /** A quick emotion button was pressed (GoEmotions name). */
  onPickEmotion?: (emotion: string) => void;
  /** The figure was tapped (not dragged): a pat on the head or a poke, with its place in the viewer. */
  onTouch?: (touch: FigureTouch) => void;
  /**
   * Desktop pet: transparent, whole figure, no camera controls or buttons. Receives the stage
   * (pointer for looking, hit test for click-through) and `null` when it goes.
   */
  pet?: {
    onStage: (stage: AvatarStage | null) => void;
    /** Which state loops (walk, sit) this avatar has motions for. */
    onLoops?: (available: Record<LoopRole, boolean>, dancer: Dancer) => void;
    /** Whether this viewer can sit the figure on the ground (VRM: yes, once loaded). */
    onFloorSit?: (available: boolean) => void;
  };
  /** State loop instead of the idle loop (desktop pet walking or sitting). */
  loop?: LoopRole | null;
  /** The dance the user chose for the `dance` loop. */
  dance?: DanceRequest | null;
  /**
   * Desktop pet: sitting with a pose of its own over any motion – on the ground (knees drawn up)
   * or on a window's edge (legs hanging; the pet window sinks `PET_EDGE_SINK` for them).
   */
  seat?: 'floor' | 'edge' | null;
  /** Konkrete zufällig gewählte Sitzvariante (Boden oder Kante). */
  seatPose?: SeatPose | null;
  /** Desktop pet held up: hangs from where it was grabbed (VRM only; see `petHang.ts`). */
  hang?: Hang | null;
  /** Desktop pet getting up after a hard landing (VRM only). */
  recover?: Recover | null;
  /** Desktop pet eating what it was fed: the right hand brings it to the mouth (VRM only). */
  eat?: PetEat | null;
  /** Desktop pet's hands: stretching, rubbing the belly, holding a letter or book, on a ledge (VRM only). */
  hands?: PetHands | null;
}

/**
 * Bones that stand calmly while an idle or talking motion plays: the pack's stand is a wide-legged
 * game stance (knees bent, hips tilted and lowered); the legs and the pelvis follow the procedural
 * standing pose, the rest of the body the motion.
 */
const CALM_BONES = new Set<string>([
  'hips', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot', 'leftToes', 'rightToes',
]);

/** On the ground the hip joint sits this far (share of the model height) below the ankles. */
const SEAT_BELOW_ANKLES = 0.02;
/**
 * The ankles aim this far (share of the model height) below their standing height: low enough
 * to keep the heels/soles grounded without cutting shoes below the window edge.
 */
const FEET_BELOW_ANKLES = 0.015;
/** The air pose comes and goes at these rates (1/s). */
const AIR_IN = 10;
const AIR_OUT = 14;
/** In the air: the wings beat this long (a jump, the start of a fall), then the figure glides (s). */
const WINGS_BEAT_S = 0.9;
/** Hanging from a window's edge, the legs swing this often (1/s). */
const LEDGE_SWING_HZ = 0.4;
/** Crouching (to jump, landing) lowers the hips by up to this share of the model height. */
const CROUCH_DROP = 0.07;
/** Landing: down into the knees within 0.06 s, up again by 0.45 s (0 … 1). */
const landGive = (t: number) => {
  if (t <= 0 || t >= 0.45) return 0;
  const down = Math.min(1, t / 0.06);
  const up = t <= 0.06 ? 0 : (t - 0.06) / 0.39;
  return down * (1 - up * up * (3 - 2 * up));
};
/** Extra pull down on skirt springs while getting up (fully up: this much). */
const SKIRT_HOLD = 1.5;
/** How far the eyes turn up (degrees); down they turn 10°. */
const EYES_UP_DEG = 16;
/**
 * Head turn per unit of look (radians): up more than down, since the camera looks from about the
 * middle of the body and a small turn up still reads as looking straight ahead.
 */
const lookPitch = (lookY: number) => (lookY > 0 ? 0.28 : 0.12);
const VISEME_KEYS = Object.keys(SILENT_VISEMES) as (keyof Visemes)[];
const EXPRESSION_WEIGHTS: Record<string, number> = { happy: 0.9, angry: 0.8, sad: 0.7, surprised: 0.8, relaxed: 0.6 };

/** Base moods and weights for romance / extra emotions so standard VRM facial morphs react naturally. */
const ROMANCE_VRM_BASE: Record<string, { baseMood: string; weight: number }> = {
  blush: { baseMood: 'relaxed', weight: 0.4 },
  aroused: { baseMood: 'relaxed', weight: 0.5 },
  seductive: { baseMood: 'relaxed', weight: 0.6 },
  ecstasy: { baseMood: 'happy', weight: 0.8 },
  afterglow: { baseMood: 'relaxed', weight: 0.7 },
  teasing: { baseMood: 'happy', weight: 0.6 },
  crying: { baseMood: 'sad', weight: 0.9 },
  fear: { baseMood: 'surprised', weight: 0.7 },
  disgust: { baseMood: 'angry', weight: 0.6 },
};

/** Candidate expression names on the VRM model for specific romance/extra emotions. */
const ROMANCE_EXPRESSIONS: Record<string, string[]> = {
  blush: ['blush', 'Blush', 'cheek', 'Cheek', 'fcl_all_blush', 'Fcl_ALL_Blush'],
  aroused: ['aroused', 'Aroused', 'blush', 'Blush', 'cheek', 'Cheek', 'heartEyes', 'HeartEyes', 'hearteyes', 'heart_eyes'],
  seductive: ['seductive', 'Seductive', 'smug', 'Smug', 'wink', 'Wink'],
  ecstasy: ['ecstasy', 'Ecstasy', 'blush', 'Blush', 'heartEyes', 'HeartEyes'],
  afterglow: ['afterglow', 'Afterglow', 'blush', 'Blush', 'cheek', 'Cheek'],
};
const ALL_ROMANCE_NAMES = Array.from(new Set(Object.values(ROMANCE_EXPRESSIONS).flat()));

interface MorphBind {
  mesh: THREE.Mesh;
  index: number;
  kind: 'blush' | 'heartEyes' | 'smug';
}

function findMorphBinds(scene: THREE.Object3D): MorphBind[] {
  const binds: MorphBind[] = [];
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
        const lower = name.toLowerCase();
        if (lower.includes('blush') || lower.includes('cheek')) {
          binds.push({ mesh, index, kind: 'blush' });
        } else if (lower.includes('heart') && (lower.includes('eye') || lower.includes('form'))) {
          binds.push({ mesh, index, kind: 'heartEyes' });
        } else if (lower.includes('smug')) {
          binds.push({ mesh, index, kind: 'smug' });
        }
      }
    }
  });
  return binds;
}

export const VrmViewer = ({
  modelPath,
  emotion = 'neutral',
  isSpeaking = false,
  motions = [],
  gesture = null,
  onPickEmotion = () => {},
  onTouch,
  pet,
  loop = null,
  dance = null,
  seat: seatMode = null,
  seatPose = null,
  hang = null,
  recover = null,
  eat = null,
  hands = null,
}: AvatarViewerProps) => {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const onTouchRef = useRef(onTouch);
  useEffect(() => {
    onTouchRef.current = onTouch;
  }, [onTouch]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const emotionRef = useRef(emotion);
  const isSpeakingRef = useRef(isSpeaking);
  const resetViewRef = useRef<(() => void) | null>(null);
  const [loadedVrm, setLoadedVrm] = useState<VRM | null>(null);
  const motionPlayerRef = useRef<AvatarMotionPlayer | null>(null);
  const [playingGesture, setPlayingGesture] = useState('');
  const petRef = useRef(pet);
  useEffect(() => {
    petRef.current = pet;
  }, [pet]);
  const loopRef = useRef(loop);
  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);
  const seatRef = useRef(seatMode);
  useEffect(() => {
    seatRef.current = seatMode;
  }, [seatMode]);
  const seatPoseRef = useRef(seatPose);
  useEffect(() => {
    seatPoseRef.current = seatPose;
  }, [seatPose]);
  const hangRef = useRef(hang);
  useEffect(() => {
    hangRef.current = hang;
  }, [hang]);
  const eatRef = useRef(eat);
  useEffect(() => {
    eatRef.current = eat;
  }, [eat]);
  const recoverRef = useRef(recover);
  useEffect(() => {
    recoverRef.current = recover;
  }, [recover]);
  const handsRef = useRef(hands);
  useEffect(() => {
    handsRef.current = hands;
  }, [hands]);

  useEffect(() => {
    emotionRef.current = emotion;
  }, [emotion]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let isDisposed = false;
    setLoading(true);
    setError(null);

    let audioVisemes: Visemes = { ...SILENT_VISEMES };
    const mouth: Visemes = { ...SILENT_VISEMES };
    let leftArmDirection = 1;
    let rightArmDirection = -1;
    let vrm: VRM | null = null;
    /** Hanging and getting up (desktop pet only), made once the model is loaded. */
    let hangRig: HangRig | null = null;
    let morphBinds: MorphBind[] = [];
    const cleanupAudio = audioPlayer.onAudioFrame((_amplitude, visemes) => {
      audioVisemes = visemes;
    });
    const stage = createAvatarStage(container, modelPath, { pet: !!petRef.current, ownColors: true });
    stage.setTapHandler((touch) => onTouchRef.current?.(touch));
    resetViewRef.current = stage.resetView;
    petRef.current?.onStage(stage);

    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    let wingIdle: ReturnType<typeof createWingIdle> = null;
    let wingClips: ReturnType<typeof createWingClips> = null;
    let airTime = 0;
    const loadModel = async () => {
      if (!modelPath.trim()) {
        setLoading(false);
        return;
      }
      try {
        const lap = avatarTimer(modelPath);
        // A model shown a moment ago is still parsed (avatarCache).
        let loaded = takeAvatar<VRM>(avatarKey(modelPath, !!petRef.current));
        if (loaded) {
          lap('cache');
        } else {
          const bytes = await api.readFileBinary(modelPath);
          lap('read');
          if (isDisposed) return;
          const gltf = await loader.parseAsync(bytes.buffer as ArrayBuffer, '');
          lap('parse');
          const parsed = gltf.userData.vrm as VRM | undefined;
          if (!parsed) {
            if (isDisposed) return;
            setError(translate('avatar.vrmInvalid'));
            setLoading(false);
            return;
          }
          // Kept with the model, also in the cache.
          parsed.scene.animations = gltf.animations;
          VRMUtils.removeUnnecessaryVertices(gltf.scene);
          VRMUtils.combineSkeletons(gltf.scene);
          VRMUtils.rotateVRM0(parsed);
          if (petRef.current) await limitTextures(gltf.scene, PET_TEXTURE_EDGE);
          leaseAvatar(avatarKey(modelPath, !!petRef.current), parsed, parsed.scene, () => {
            parsed.humanoid.resetNormalizedPose();
            parsed.expressionManager?.resetValues();
            parsed.springBoneManager?.reset();
          });
          loaded = parsed;
        }
        if (isDisposed) {
          releaseAvatar(loaded);
          return;
        }

        // Normalized VRM 0.x rigs can still point their arm chains along the opposite X axis
        // from VRM 1.0 rigs; take the direction from the skeleton instead of assuming one.
        leftArmDirection = Math.sign(loaded.humanoid.getNormalizedBoneNode('leftLowerArm')?.position.x ?? 1) || 1;
        rightArmDirection = Math.sign(loaded.humanoid.getNormalizedBoneNode('rightLowerArm')?.position.x ?? -1) || -1;

        vrm = loaded;
        morphBinds = findMorphBinds(loaded.scene);
        neverCull(loaded.scene);
        stage.scene.add(loaded.scene);
        motionPlayerRef.current = new AvatarMotionPlayer(loaded.scene, () => setPlayingGesture(''));
        setLoadedVrm(loaded);

        loaded.scene.updateMatrixWorld(true);
        wingIdle = createWingIdle(loaded.scene);
        wingClips = createWingClips(loaded.scene, loaded.scene.animations);
        const head = loaded.humanoid.getRawBoneNode('head');
        modelHeight = new THREE.Box3().setFromObject(loaded.scene).max.y;
        hipsRestY = loaded.humanoid.getNormalizedBoneNode('hips')?.position.y ?? null;
        const hipsAt = loaded.humanoid.getNormalizedBoneNode('hips')?.position;
        hipsRestXZ = hipsAt ? [hipsAt.x, hipsAt.z] : null;
        // The legs as built (rest pose): sitting fits them to the ground instead of guessing.
        const at = (bone: 'leftUpperLeg' | 'leftLowerLeg' | 'leftFoot') =>
          loaded.humanoid.getRawBoneNode(bone)?.getWorldPosition(new THREE.Vector3());
        const [hipJoint, kneeJoint, ankle] = [at('leftUpperLeg'), at('leftLowerLeg'), at('leftFoot')];
        legs =
          hipJoint && kneeJoint && ankle
            ? { thigh: hipJoint.distanceTo(kneeJoint), shin: kneeJoint.distanceTo(ankle), hipY: hipJoint.y, ankleY: ankle.y }
            : null;
        if (head) {
          stage.frameModel(head.getWorldPosition(new THREE.Vector3()).y, modelHeight);
        }
        // Where the head is as posed (sitting hugging the knees puts it far lower than standing).
        stage.setHeadBone?.(head);
        // And the mouth, in front of the face (turned aside it is far off the head's middle).
        stage.setMouthPoint?.((into) => mouthPoint(loaded, into, 0.06));
        if (petRef.current) hangRig = new HangRig(loaded, stage.camera, modelHeight, leftArmDirection);
        // The pet may sit this figure on the ground (the pose needs the humanoid rig).
        petRef.current?.onFloorSit?.(!!loaded.humanoid.getNormalizedBoneNode('hips'));
        stage.setHands(
          [loaded.humanoid.getRawBoneNode('leftHand'), loaded.humanoid.getRawBoneNode('rightHand')].filter(
            (hand): hand is THREE.Object3D => !!hand,
          ),
        );
        lap('setup');
        stage.timeNextFrame(modelPath);
        setLoading(false);
      } catch (err) {
        if (isDisposed) return;
        console.error('VRM konnte nicht geladen werden:', err);
        setError(translate('avatar.vrmLoadFailed', { error: errorMessage(err) }));
        setLoading(false);
      }
    };

    const blink = createBlinker();
    const sway = new BodySway();
    const breathing = new Breathing();
    let walkPhase = 0;
    const gaitMeter = new GaitMeter();
    /** Model height (top of its bounds) and the hips' rest height, for the dip while walking. */
    let modelHeight = 0;
    let hipsRestY: number | null = null;
    /** Where the hips are sideways and in depth at rest: seated, a motion must not slide them over the ground. */
    let hipsRestXZ: [number, number] | null = null;
    /** How far the figure has sat down (0 standing … 1 sitting), eased; and where (kept while it gets up). */
    let seat = 0;
    const seatEase = new SeatEase();
    /** A forward turn about the rig's sideways axis (the lean while sitting down or getting up). */
    const leanQuat = new THREE.Quaternion();
    const crouchQuat = new THREE.Quaternion();
    const leanAxis = new THREE.Vector3(1, 0, 0);
    let seatKind: 'floor' | 'edge' = 'floor';
    /** Leg lengths and the rest heights of hip joint and ankle (world), measured once loaded. */
    let legs: (LegLengths & { hipY: number; ankleY: number }) | null = null;
    // Scratch values for placing the hands while seated.
    const reachKnee = new THREE.Vector3();
    const reachHip = new THREE.Vector3();
    const reachHipOther = new THREE.Vector3();
    const reachAnkle = new THREE.Vector3();
    const reachLeftAxis = new THREE.Vector3();
    const reachBodyFront = new THREE.Vector3();
    const reachTarget = new THREE.Vector3();
    const reachUpper = new THREE.Quaternion();
    const reachLower = new THREE.Quaternion();
    const upAxis = new THREE.Vector3(0, 1, 0);
    // Eating: which meal it is on and since when (the viewer's own clock), and scratch values.
    let eatSeen: number | null = null;
    let eatStart = 0;
    const eatHead = new THREE.Vector3();
    const eatLeft = new THREE.Vector3();
    const eatOther = new THREE.Vector3();
    const eatFront = new THREE.Vector3();
    const mouthLeft = new THREE.Vector3();
    const mouthOther = new THREE.Vector3();
    const mouthFront = new THREE.Vector3();
    /**
     * The mouth as posed now, or `front` (share of the height) in front of the face: a little
     * above the head joint; the body's front from the hips, whatever way the rig's axes point
     * (the pet turns by the camera circling, so turned aside the mouth is off the head's middle).
     */
    const mouthPoint = (vrm: VRM, into: THREE.Vector3, front: number) => {
      const node = (bone: 'head' | 'leftUpperLeg' | 'rightUpperLeg') => vrm.humanoid.getNormalizedBoneNode(bone);
      const [head, leftHip, rightHip] = [node('head'), node('leftUpperLeg'), node('rightUpperLeg')];
      if (!head || !leftHip || !rightHip) return false;
      vrm.scene.updateMatrixWorld(true);
      mouthLeft.subVectors(leftHip.getWorldPosition(mouthLeft), rightHip.getWorldPosition(mouthOther)).setY(0);
      if (mouthLeft.lengthSq() < 1e-8) mouthLeft.set(1, 0, 0);
      mouthFront.crossVectors(mouthLeft.normalize(), upAxis).normalize();
      head
        .getWorldPosition(into)
        .addScaledVector(upAxis, 0.025 * modelHeight)
        .addScaledVector(mouthFront, front * modelHeight);
      return true;
    };
    const eatUpper = new THREE.Quaternion();
    const eatLower = new THREE.Quaternion();
    // Other hand poses (`handTimeline.ts`): which one and since when (own clock).
    let handsSeen: number | null = null;
    let handsStart = 0;
    /** The swap on the ground that runs now (`PetHands.floor.step`) and since when. */
    let floorStep = -1;
    let floorStepStart = 0;
    /** Rock-paper-scissors: how far the shown hand is thrust out (0 counting … 1 shown). */
    let rpsOut = 0;
    /** In the air (0 … 1, eased), whether it was last frame, and when it last landed (own clock). */
    let air = 0;
    let wasInAir = false;
    let landStart = Number.NEGATIVE_INFINITY;
    const handTarget = new THREE.Vector3();
    /** Weiches Überblenden bei Wechseln zwischen verschiedenen Sitzhaltungen. */
    const sitBoneQuats = new Map<string, THREE.Quaternion>();
    const sitHandSmooth = { left: new THREE.Vector3(), right: new THREE.Vector3(), ready: false };
    /** Spring settings of hair and cloth as loaded, to add the window's wind to (and restore). */
    const springRest = new Map<object, { dir: THREE.Vector3; power: number }>();
    const wind = new THREE.Vector3();
    const skirtFall = new THREE.Vector3();
    let neckX = 0;
    let neckY = 0;
    let lookX = 0;
    let lookY = 0;
    /** Glättung des vertikalen Hüft-Offsets (Roadmap 4.2 HipsAnchor). */
    let hipsSmoothY: number | null = null;
    /** Augen-Mikrosakkaden und weiche Blickrichtung. */
    let nextSaccadeAt = 1.4;
    let eyeTargetYaw = 0;
    let lidsClosed = 0;
    let eyeTargetPitch = 0;
    let saccadeX = 0;
    let saccadeY = 0;
    let eyeYaw = 0;
    let eyePitch = 0;
    /** Aktuelle überblendete Gewichte je VRM-Expression. */
    const exprWeights: Record<string, number> = {};
    const poseEuler = new THREE.Euler();
    const poseQuaternion = new THREE.Quaternion();
    const poseVector = new THREE.Vector3();

    // A cached model loads synchronously, so its measured pose state must exist first.
    void loadModel();

    stage.start((delta, elapsed) => {
      if (!vrm) return;
      const model = vrm;
      // A. Imported motions first; the procedural pose (breathing, resting arms) fills in
      // whatever share of the body they do not drive, the head always follows the mouse.
      const motionPlayer = motionPlayerRef.current;
      // The mouse look is added on top every frame, so the head starts from rest (or from
      // the motion, which overwrites it if it animates the head).
      model.humanoid.getNormalizedBoneNode('head')?.quaternion.identity();
      // The upper chest too: no procedural pose sets it, so a bend added on top (pet hanging)
      // would otherwise stay when no motion drives it.
      model.humanoid.getNormalizedBoneNode('upperChest')?.quaternion.identity();
      // The hips start from rest too (a motion moves them itself; sitting and steps add on top).
      const hips = model.humanoid.getNormalizedBoneNode('hips');
      if (hips && hipsRestY !== null) hips.position.y = hipsRestY;
      // A walk motion plays as fast as the window really goes (measured last frame).
      motionPlayer?.setLoopSpeed(gaitMeter.gait);
      motionPlayer?.update(delta);
      const animated = motionPlayer?.bodyWeight ?? 0;
      // Idle and talking motions keep their upper body, but not their legs and hips (see CALM_BONES).
      const calm = motionPlayer?.standingWeight ?? 0;
      const pose = (name: Parameters<typeof model.humanoid.getNormalizedBoneNode>[0], x: number, y: number, z: number) => {
        const bone = model.humanoid.getNormalizedBoneNode(name);
        // The procedural share of this bone: what no motion drives, plus the calm legs of standing loops.
        const share = CALM_BONES.has(name) ? Math.min(1, 1 - animated + calm) : 1 - animated;
        if (!bone || share <= 0.001) return;
        poseQuaternion.setFromEuler(poseEuler.set(x, y, z));
        if (share >= 0.999) bone.quaternion.copy(poseQuaternion);
        else bone.quaternion.slerp(poseQuaternion, share);
      };
      const headLerp = 1 - Math.exp(-delta * 4.5);
      const neckLerp = 1 - Math.exp(-delta * 1.8);
      lookX = THREE.MathUtils.lerp(lookX, stage.mouse.x, headLerp);
      lookY = THREE.MathUtils.lerp(lookY, stage.mouse.y, headLerp);
      // The look moves in a chain: eyes at once, the head soon, neck and chest last.
      neckX = THREE.MathUtils.lerp(neckX, stage.mouse.x, neckLerp);
      neckY = THREE.MathUtils.lerp(neckY, stage.mouse.y, neckLerp);
      // Desktop pet: its window's movement makes arms and hair trail behind.
      const moved = stage.takeWindowMove();
      sway.update(moved.dx, moved.dy, delta);
      // Walking without a walk motion: a stepping cycle (with one, the motion walks).
      const walking = loopRef.current === 'walk';
      // The steps keep time with how fast the window really goes (getting going, stopping, at a
      // wall), so the feet never slide; the window moves in ~33 ms steps, hence the smoothing.
      const gait = gaitMeter.update(moved.dx, delta);
      if (walking) walkPhase += delta * WALK_CYCLE_HZ * Math.PI * 2 * gait;
      const windowSpeed = Math.hypot(sway.windowSpeed.x, sway.windowSpeed.y);
      const breath = breathing.update(delta, { walking, windowSpeed, mood: emotionRef.current, sleep: lidsClosed });
      const body = bodyPose({
        t: elapsed,
        leftArm: leftArmDirection,
        rightArm: rightArmDirection,
        walkPhase: walking ? walkPhase : null,
        sway: sway.offset,
        look: { x: neckX, y: neckY },
        mood: emotionRef.current,
        speaking: isSpeakingRef.current,
        breath,
      });
      for (const [bone, [x, y, z]] of Object.entries(body)) pose(bone as BodyBone, x, y, z);
      // The hips dip between steps (only without a motion, which moves them itself).
      if (hips && hipsRestY !== null && animated <= 0.001) {
        hips.position.y = hipsRestY + walkBob(walking ? walkPhase : null) * modelHeight;
      } else if (hips && hipsRestY !== null && calm > 0.001) {
        // Straight legs again: the hips go back up from the motion's knee-bend crouch.
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, hipsRestY, calm);
      }
      // Desktop pet sitting on the ground: legs and hips go to the sitting pose over whatever
      // moved them (procedural or a motion), eased in and out.
      // Getting up after a hard landing sits down on the ground for a while.
      hangRig?.sync(hangRef.current, recoverRef.current, elapsed);
      // Getting up sets how far it sits itself (drawn in as it pushes itself up, not snapped).
      const rigSeat = seatRef.current ? null : (hangRig?.seatShare(elapsed) ?? null);
      const wanted = seatRef.current ?? (rigSeat !== null ? 'floor' : null);
      if (wanted) seatKind = wanted;
      // Sitting down and getting up follow one S-curve (`sitTimeline.ts`), like the window sinking at an edge.
      if (rigSeat !== null) {
        seat = rigSeat;
        seatEase.set(rigSeat);
      } else {
        seat = seatEase.update(!!wanted, delta);
      }
      const activeSeatPose: SeatPose =
        seatRef.current && seatPoseRef.current ? seatPoseRef.current : seatKind === 'edge' ? 'dangle' : 'hugKnees';
      let sitSpec: ReturnType<typeof computeSitPose> | null = null;
      if (seat <= 0.001) {
        sitBoneQuats.clear();
        sitHandSmooth.ready = false;
      } else if (hips && hipsRestY !== null) {
        const edge = seatKind === 'edge';
        // Die Hüfte bleibt auf Sitzhöhe, sodass angezogene oder baumelnde Beine sicher im Fenster bleiben.
        const hipTarget = edge
          ? (PET_EDGE_SEAT + 0.055) * modelHeight
          : legs
            ? Math.max(0.05 * modelHeight, legs.ankleY - SEAT_BELOW_ANKLES * modelHeight)
            : 0.09 * modelHeight;
        const hipToAnkleDrop = legs ? hipTarget - (legs.ankleY - FEET_BELOW_ANKLES * modelHeight) : 0;
        sitSpec = computeSitPose(leftArmDirection, legs, hipToAnkleDrop, activeSeatPose, elapsed, breath);
        const poseBlend = 1 - Math.exp(-delta * 6.5);
        // Down to the ground (and up from it) through a crouch: the feet stay planted while the
        // hips go down, only then the legs move into the seat (`sitTimeline.ts`).
        const way = !edge && legs && rigSeat === null && seatEase.moving ? seatEase.progress : null;
        const hipsWay = way === null ? seat : sitCurve(way / SQUAT_HIPS_END);
        const legsWay = way === null ? 1 : sitCurve((way - SQUAT_LEGS_START) / (1 - SQUAT_LEGS_START));
        const crouch =
          way !== null && legs
            ? squatLegs(
                leftArmDirection,
                legs,
                SQUAT_REACH * legs.thigh * hipsWay,
                legs.hipY - legs.ankleY + (hipTarget - legs.hipY) * hipsWay,
              )
            : null;
        for (const [bone, [x, y, z]] of Object.entries(sitSpec.pose)) {
          const node = model.humanoid.getNormalizedBoneNode(bone as BodyBone);
          if (!node) continue;
          poseQuaternion.setFromEuler(poseEuler.set(x, y, z));
          let smoothed = sitBoneQuats.get(bone);
          if (!smoothed) {
            smoothed = poseQuaternion.clone();
            sitBoneQuats.set(bone, smoothed);
          } else {
            smoothed.slerp(poseQuaternion, poseBlend);
          }
          const crouched = crouch?.[bone as BodyBone];
          if (crouched && way !== null) {
            crouchQuat.setFromEuler(poseEuler.set(crouched[0], crouched[1], crouched[2])).slerp(smoothed, legsWay);
            node.quaternion.slerp(crouchQuat, Math.min(1, way / 0.08));
          } else {
            node.quaternion.slerp(smoothed, seat);
          }
        }
        const hipsTarget = legs ? hipsRestY + (hipTarget - legs.hipY) : hipTarget;
        hips.position.y = THREE.MathUtils.lerp(hips.position.y, hipsTarget, hipsWay);
        // Seated the hips stay where they sit: the idle motion's sway would slide the whole
        // figure, legs and all, over the ground (it would seem to float).
        if (hipsRestXZ) {
          hips.position.x = THREE.MathUtils.lerp(hips.position.x, hipsRestXZ[0], seat);
          hips.position.z = THREE.MathUtils.lerp(hips.position.z, hipsRestXZ[1], seat);
        }
        // On the way down or up the weight goes over the feet: the upper body leans forward
        // (most when half seated) while the head keeps looking ahead. Not while getting up after a fall.
        if (rigSeat === null && seatEase.moving) {
          const lean = sitLean(seatEase.progress) * (edge ? SIT_LEAN_EDGE : SIT_LEAN_FLOOR) * leftArmDirection;
          for (const [bone, share] of [['spine', 0.6], ['chest', 0.4], ['neck', -0.55]] as const) {
            const node = model.humanoid.getNormalizedBoneNode(bone);
            if (node) node.quaternion.multiply(leanQuat.setFromAxisAngle(leanAxis, lean * share));
          }
        }
      }
      // Roadmap 4.2 (HipsAnchor): vertikale Hüftübergänge bei Sitz-/Clip-Wechseln weich glätten.
      if (hips) {
        const hipLerp = 1 - Math.exp(-delta * 16);
        hipsSmoothY = hipsSmoothY === null ? hips.position.y : THREE.MathUtils.lerp(hipsSmoothY, hips.position.y, hipLerp);
        hips.position.y = hipsSmoothY;
      }
      if (sitSpec && seat > 0.001 && hips && hipsRestY !== null) {
        // Hände per IK an ihre sitzspezifischen Ruhepunkte (Schienbein, Knie, Oberschenkel, Hüfte) führen.
        hips.updateWorldMatrix(true, true);
        const lHip = model.humanoid.getNormalizedBoneNode('leftUpperLeg');
        const rHip = model.humanoid.getNormalizedBoneNode('rightUpperLeg');
        if (lHip && rHip) {
          lHip.getWorldPosition(reachHip);
          rHip.getWorldPosition(reachHipOther);
          reachLeftAxis.subVectors(reachHip, reachHipOther).setY(0);
        } else {
          reachLeftAxis.set(0, 0, 0);
        }
        if (reachLeftAxis.lengthSq() > 1e-6) {
          reachLeftAxis.normalize();
          reachBodyFront.crossVectors(reachLeftAxis, upAxis).normalize();
        } else {
          reachLeftAxis.set(1, 0, 0);
          reachBodyFront.set(0, 0, 1);
        }
        const handBlend = 1 - Math.exp(-delta * 6.5);
        for (const side of ['left', 'right'] as const) {
          const node = (bone: string) => model.humanoid.getNormalizedBoneNode(`${side}${bone}` as BodyBone);
          const [upper, lower, hand, hipJoint, knee, ankle] = [
            node('UpperArm'), node('LowerArm'), node('Hand'), node('UpperLeg'), node('LowerLeg'), node('Foot'),
          ];
          if (!upper || !lower || !hand || !hipJoint || !knee || !ankle) continue;
          const hipAt = hipJoint.getWorldPosition(reachHip);
          const kneeAt = knee.getWorldPosition(reachKnee);
          const ankleAt = ankle.getWorldPosition(reachAnkle);
          const handSpec = side === 'left' ? sitSpec.leftHand : sitSpec.rightHand;
          const outward = side === 'left' ? 1 : -1;
          if (handSpec.alongLeg <= 1) reachTarget.lerpVectors(hipAt, kneeAt, handSpec.alongLeg);
          else reachTarget.lerpVectors(kneeAt, ankleAt, handSpec.alongLeg - 1);
          reachTarget
            .addScaledVector(reachBodyFront, handSpec.forwardOffset * modelHeight)
            .addScaledVector(upAxis, handSpec.upOffset * modelHeight)
            .addScaledVector(reachLeftAxis, outward * handSpec.sideOffset * modelHeight);
          const smoothTarget = sitHandSmooth[side];
          if (!sitHandSmooth.ready) smoothTarget.copy(reachTarget);
          else smoothTarget.lerp(reachTarget, handBlend);
          reachUpper.copy(upper.quaternion);
          reachLower.copy(lower.quaternion);
          reachWithArm(upper, lower, hand, smoothTarget);
          upper.quaternion.copy(reachUpper.slerp(upper.quaternion, seat));
          lower.quaternion.copy(reachLower.slerp(lower.quaternion, seat));
        }
        sitHandSmooth.ready = true;
      }
      // Eating: the right hand brings the food up in front of the mouth and down again
      // (`eatTimeline.ts`); the behaviour chews through the mouth meanwhile.
      const meal = eatRef.current;
      if (meal && meal.id !== eatSeen) {
        eatSeen = meal.id;
        eatStart = elapsed;
      }
      const toMouth = meal && !hangRef.current ? eatReach(elapsed - eatStart) : 0;
      if (toMouth > 0.001) {
        const node = (bone: string) => model.humanoid.getNormalizedBoneNode(bone as BodyBone);
        const [head, upper, lower, hand, leftHip, rightHip] = [
          node('head'), node('rightUpperArm'), node('rightLowerArm'), node('rightHand'), node('leftUpperLeg'), node('rightUpperLeg'),
        ];
        if (head && upper && lower && hand && leftHip && rightHip) {
          model.scene.updateMatrixWorld(true);
          // The body's left and front from the hips (whatever way the rig's own axes point).
          eatLeft.subVectors(leftHip.getWorldPosition(eatLeft), rightHip.getWorldPosition(eatOther)).setY(0);
          if (eatLeft.lengthSq() < 1e-8) eatLeft.set(1, 0, 0);
          eatLeft.normalize();
          eatFront.crossVectors(eatLeft, upAxis).normalize();
          // The hand holds the food just before the mouth, slightly to its own side.
          mouthPoint(model, eatHead, 0.1);
          eatHead.addScaledVector(eatLeft, -0.02 * modelHeight);
          eatUpper.copy(upper.quaternion);
          eatLower.copy(lower.quaternion);
          reachWithArm(upper, lower, hand, eatHead);
          upper.quaternion.copy(eatUpper.slerp(upper.quaternion, toMouth));
          lower.quaternion.copy(eatLower.slerp(lower.quaternion, toMouth));
        }
      }
      // Hand poses: stretching, the belly, a letter or a book held out, hands on a ledge.
      const handPose = handsRef.current;
      if (handPose && handPose.id !== handsSeen) {
        handsSeen = handPose.id;
        handsStart = elapsed;
      }
      const handT = elapsed - handsStart;
      if (handPose?.kind === 'shuffle' && handPose.floor && handPose.floor.step !== floorStep) {
        floorStep = handPose.floor.step;
        floorStepStart = elapsed;
      }
      const handShare = handPose && !hangRef.current && !toMouth ? handWeight(handPose.kind, handT) : 0;
      const rpsShown = handPose?.kind === 'rps' && !!handPose.shape && handPose.shape !== 'fist';
      rpsOut += ((rpsShown ? 1 : 0) - rpsOut) * Math.min(1, delta * 14);
      // The legs (desktop pet): in the air, landing, stamping, crouching to jump. Turns on top of
      // the pose so far, in the bone's frame (legs, spine) or the parent's (arms swing out or back).
      const dir = leftArmDirection;
      const bend = (name: BodyBone, x: number, z = 0, parent = false, y = 0) => {
        const node = model.humanoid.getNormalizedBoneNode(name);
        if (!node) return;
        poseQuaternion.setFromEuler(poseEuler.set(x * dir, y, z));
        if (parent) node.quaternion.premultiply(poseQuaternion);
        else node.quaternion.multiply(poseQuaternion);
      };
      // In the air by a jump or a fall (not held up, not on a ledge): knees drawn up, arms out.
      const inAir = loopRef.current === 'fall' && !hangRef.current && !recoverRef.current && handPose?.kind !== 'ledge' && seat <= 0.001;
      if (wasInAir && !inAir && !hangRef.current && !recoverRef.current) landStart = elapsed;
      wasInAir = inAir;
      air += ((inAir ? 1 : 0) - air) * Math.min(1, delta * (inAir ? AIR_IN : AIR_OUT));
      // A falling motion poses it itself.
      const airShare = air * (1 - animated);
      if (airShare > 0.001) {
        bend('leftUpperLeg', -0.5 * airShare);
        bend('leftLowerLeg', 0.9 * airShare);
        bend('rightUpperLeg', -0.8 * airShare);
        bend('rightLowerLeg', 1.2 * airShare);
        bend('spine', 0.08 * airShare);
        // Arms out and a little forward, elbows bent (not stiff like a T).
        bend('leftUpperArm', -0.25 * airShare, dir * 0.55 * airShare, true);
        bend('rightUpperArm', -0.25 * airShare, -dir * 0.55 * airShare, true);
        bend('leftLowerArm', 0, 0, false, -0.6 * airShare);
        bend('rightLowerArm', 0, 0, false, 0.6 * airShare);
      }
      // Landing: it gives at the knees and comes up again.
      const give = landGive(elapsed - landStart);
      // Crouching before a jump.
      const crouch = handPose?.kind === 'jump' ? jumpCrouch(handT) * handShare : 0;
      // Startled or delighted, it gives at the knees instead of hopping the window.
      const dip = handPose ? kneeDip(handPose.kind, handT) : 0;
      const low = Math.max(give, crouch, dip);
      if (low > 0.001 && seat <= 0.001) {
        for (const side of ['left', 'right'] as const) {
          bend(`${side}UpperLeg`, -0.6 * low);
          bend(`${side}LowerLeg`, 1.2 * low);
          bend(`${side}Foot`, -0.6 * low);
        }
        bend('spine', 0.25 * low);
        if (crouch > 0.001) {
          bend('leftUpperArm', 0.7 * crouch, 0, true);
          bend('rightUpperArm', 0.7 * crouch, 0, true);
        }
        if (hips) hips.position.y -= CROUCH_DROP * modelHeight * low;
      }
      // Stamping on the window it stands on: the right knee comes up, the foot goes down hard.
      const stamp = handPose?.kind === 'kick' ? kickLift(handT) * handShare : 0;
      if (stamp > 0.001) {
        bend('rightUpperLeg', -1.0 * stamp);
        bend('rightLowerLeg', 1.4 * stamp);
        bend('rightFoot', -0.3 * stamp);
        bend('spine', -0.06 * stamp);
        bend('leftUpperArm', 0, dir * 0.3 * stamp, true);
        bend('rightUpperArm', 0, -dir * 0.3 * stamp, true);
      }
      // Hanging from a window's edge: the legs dangle a little; pulling up, it leans over the edge
      // and, once the edge is below the hips, sets the right foot on it.
      const ledge = handPose?.kind === 'ledge' ? handShare : 0;
      if (ledge > 0.001) {
        const lift = climbLift(handT);
        const edge = petLedgeHeight(lift);
        const dangle = (1 - lift) * ledge;
        const swing = Math.sin(elapsed * LEDGE_SWING_HZ * Math.PI * 2) * 0.08;
        bend('leftUpperLeg', -(0.12 + swing) * dangle);
        bend('leftLowerLeg', 0.25 * dangle);
        bend('rightUpperLeg', -(0.2 - swing) * dangle);
        bend('rightLowerLeg', 0.35 * dangle);
        const step = THREE.MathUtils.smoothstep(0.6 - edge, 0, 0.15) * THREE.MathUtils.clamp(edge / 0.25, 0, 1) * ledge;
        bend('rightUpperLeg', -1.3 * step);
        bend('rightLowerLeg', 1.6 * step);
        bend('rightFoot', -0.3 * step);
        bend('spine', 0.25 * Math.sin(Math.PI * lift) * ledge);
      }
      if (handPose && handShare > 0.001 && handPose.kind !== 'kick' && handPose.kind !== 'jump') {
        const node = (bone: string) => model.humanoid.getNormalizedBoneNode(bone as BodyBone);
        const [head, hipsNode, leftHip, rightHip, spine] = [
          node('head'), node('hips'), node('leftUpperLeg'), node('rightUpperLeg'), node('spine'),
        ];
        if (head && hipsNode && leftHip && rightHip) {
          // Stretching, the back arches a little at the top.
          if (handPose.kind === 'stretch' && spine) {
            spine.quaternion.multiply(poseQuaternion.setFromEuler(poseEuler.set(-0.18 * stretchArch(handT) * leftArmDirection, 0, 0)));
          }
          // Knocking, it leans towards the glass and makes a fist.
          if (handPose.kind === 'nose') {
            spine?.quaternion.multiply(poseQuaternion.setFromEuler(poseEuler.set(0.2 * handShare * leftArmDirection, 0, 0)));
          }
          // Rock-paper-scissors: a fist while counting, then the fingers of the hand it shows.
          if (handPose.kind === 'rps') {
            for (const finger of rpsCurled(handPose.shape)) {
              for (const segment of ['Proximal', 'Intermediate', 'Distal']) {
                node(`right${finger}${segment}`)?.quaternion.multiply(
                  poseQuaternion.setFromEuler(poseEuler.set(0, 0, 1.2 * handShare * leftArmDirection)),
                );
              }
            }
            // Scissors: the two fingers out apart.
            if (handPose.shape === 'scissors') {
              node('rightIndexProximal')?.quaternion.multiply(poseQuaternion.setFromEuler(poseEuler.set(0, 0.18 * handShare, 0)));
              node('rightMiddleProximal')?.quaternion.multiply(poseQuaternion.setFromEuler(poseEuler.set(0, -0.12 * handShare, 0)));
            }
          }
          // Shuffling cups on the ground: it leans forward over them.
          if (handPose.kind === 'shuffle' && handPose.floor) {
            spine?.quaternion.multiply(poseQuaternion.setFromEuler(poseEuler.set(0.45 * handShare * leftArmDirection, 0, 0)));
          }
          if (handPose.kind === 'knock' || handPose.kind === 'draw') {
            spine?.quaternion.multiply(poseQuaternion.setFromEuler(poseEuler.set(0.14 * handShare * leftArmDirection, 0, 0)));
            // Drawing, the index finger stays out.
            for (const finger of handPose.kind === 'draw' ? ['Middle', 'Ring', 'Little'] : ['Index', 'Middle', 'Ring', 'Little']) {
              for (const segment of ['Proximal', 'Intermediate', 'Distal']) {
                node(`right${finger}${segment}`)?.quaternion.multiply(
                  poseQuaternion.setFromEuler(poseEuler.set(0, 0, 1.1 * handShare * leftArmDirection)),
                );
              }
            }
          }
          // The everyday poses: the head and the back go with the hands.
          const handSign = (handPose.side ?? 'right') === 'right' ? -1 : 1;
          // Nodding flips with the rig's facing (`forFacing`); the sideways tilt does not (checked
          // on a VRM 0.x and a 1.0 figure).
          const tilt = (x: number, z: number, bone = head) =>
            bone.quaternion.multiply(poseQuaternion.setFromEuler(poseEuler.set(x * handShare * leftArmDirection, 0, z * handShare)));
          if (handPose.kind === 'lean') {
            // Into the stroking hand: the head tilts towards it, a little up, the eyes closing (face).
            tilt(-0.08, 0.26 * (handPose.side === 'left' ? -1 : 1));
            if (spine) tilt(0, 0.05 * (handPose.side === 'left' ? -1 : 1), spine);
          } else if (handPose.kind === 'scratch') {
            tilt(0.06, -0.14 * handSign);
          } else if (handPose.kind === 'chin') {
            tilt(0.1, 0.08 * handSign);
          } else if (handPose.kind === 'rubEyes' || handPose.kind === 'cover') {
            tilt(0.14, 0);
          } else if (handPose.kind === 'sigh' && spine) {
            // In: the chest up, the head a little back; out: both sink, the head drops.
            const lift = sighLift(handT);
            tilt(-0.06 * lift, 0, spine);
            tilt(lift > 0 ? -0.06 * lift : -0.16 * lift, 0);
          } else if (handPose.kind === 'balance' && spine) {
            // Leaning against the pull, wobbling a little.
            tilt(0.04, (handPose.side === 'left' ? -1 : 1) * (0.1 + 0.05 * Math.sin(elapsed * 9)), spine);
          } else if (handPose.kind === 'flinch' && spine) {
            tilt(-0.12, 0, spine);
          } else if (handPose.kind === 'bow' && spine) {
            // From the hips, the head a little further down.
            const bent = bowBend(handT);
            tilt(0.55 * bent, 0, spine);
            tilt(0.3 * bent, 0);
          } else if (handPose.kind === 'heart') {
            tilt(-0.04, 0.12);
          } else if (handPose.kind === 'waltz' && spine) {
            tilt(-0.04, 0.09 * waltzSway(handT), spine);
            tilt(0, 0.08 * waltzSway(handT));
          } else if (handPose.kind === 'cross' && spine) {
            tilt(-0.05, 0, spine);
            tilt(-0.06, 0.06);
          }
          // Fingers: a fist rubbing an eye or cheering, half closed at the chin or startled.
          const curl = { rubEyes: 0.9, cheer: 1.1, chin: 0.6, flinch: 0.45, scratch: 0.5, cross: 0.3, heart: 0.35 }[handPose.kind as string];
          if (curl) {
            for (const side of ONE_HANDED.includes(handPose.kind) ? [handPose.side ?? 'right'] : ['left', 'right']) {
              const sign = side === 'left' ? -1 : 1;
              for (const finger of ['Index', 'Middle', 'Ring', 'Little']) {
                for (const segment of ['Proximal', 'Intermediate', 'Distal']) {
                  node(`${side}${finger}${segment}`)?.quaternion.multiply(
                    poseQuaternion.setFromEuler(poseEuler.set(0, 0, sign * curl * handShare * leftArmDirection)),
                  );
                }
              }
            }
          }
          model.scene.updateMatrixWorld(true);
          eatLeft.subVectors(leftHip.getWorldPosition(eatLeft), rightHip.getWorldPosition(eatOther)).setY(0);
          if (eatLeft.lengthSq() < 1e-8) eatLeft.set(1, 0, 0);
          eatLeft.normalize();
          eatFront.crossVectors(eatLeft, upAxis).normalize();
          const sides: ('left' | 'right')[] = NO_HANDS.includes(handPose.kind) ? [] : ONE_HANDED.includes(handPose.kind) ? [handPose.side ?? 'right'] : ['left', 'right'];
          for (const side of sides) {
            const [upper, lower, hand] = [node(`${side}UpperArm`), node(`${side}LowerArm`), node(`${side}Hand`)];
            if (!upper || !lower || !hand) continue;
            const out = side === 'left' ? 1 : -1;
            if (handPose.kind === 'stretch') {
              head.getWorldPosition(handTarget).addScaledVector(upAxis, 0.24 * modelHeight).addScaledVector(eatLeft, out * 0.06 * modelHeight);
            } else if (handPose.kind === 'ledge') {
              // On the edge: above the head hanging, then following it down as it pulls itself up,
              // pushing on it in front of the hips once it is lower (`petLedgeHeight`).
              const lift = climbLift(handT);
              const feetY = model.scene.getWorldPosition(eatOther).y;
              const hipsY = hipsNode.getWorldPosition(eatOther).y;
              const edgeY = Math.max(feetY + petLedgeHeight(lift) * modelHeight, hipsY + 0.04 * modelHeight);
              head
                .getWorldPosition(handTarget)
                .setY(edgeY)
                .addScaledVector(eatLeft, out * 0.11 * modelHeight)
                .addScaledVector(eatFront, (0.06 + 0.08 * lift) * modelHeight);
            } else if (handPose.kind === 'five') {
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (0.02 + 0.03 * fivePress(handT)) * modelHeight)
                .addScaledVector(eatLeft, out * 0.07 * modelHeight)
                .addScaledVector(eatFront, (0.1 + 0.16 * fivePress(handT)) * modelHeight);
            } else if (handPose.kind === 'shuffle' && handPose.floor) {
              // The cups on the ground in front of it (`swapMotion`, shared with the cups drawn
              // over the figure): the hand on the user's left is the figure's right one.
              const { ball } = handPose.floor;
              const motion = ball
                ? placeMotion(ball.slot, ball.hold ? 0 : (elapsed - floorStepStart) / (PLACE_MS / 1000))
                : swapMotion(handPose.floor.swap, (elapsed - floorStepStart) / Math.max(0.1, handPose.pace ?? 0.4));
              const spot = motion.hands[side === 'right' ? 0 : 1];
              const feetY = model.scene.getWorldPosition(eatOther).y;
              hipsNode
                .getWorldPosition(handTarget)
                .setY(feetY + handHeight(spot.lift) * modelHeight)
                .addScaledVector(eatFront, (FLOOR_CUPS.front + FLOOR_CUPS.depth * spot.depth) * modelHeight)
                .addScaledVector(eatLeft, (spot.x - 1) * FLOOR_CUPS.gap * modelHeight);
            } else if (handPose.kind === 'shuffle') {
              // Sliding cups on a table in front of the belly: the hands pass each other, a little lift between.
              const sway = shuffleSway(handT, handPose.pace);
              hipsNode
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (0.17 + 0.015 * Math.abs(sway)) * modelHeight)
                .addScaledVector(eatFront, (0.17 + 0.03 * sway * out) * modelHeight)
                .addScaledVector(eatLeft, out * (0.08 + 0.05 * sway) * modelHeight);
            } else if (handPose.kind === 'rps') {
              // In front of the chest, pumping with the count; shown, thrust out towards the user.
              const pump = rpsPump(handT, handPose.shape);
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (-0.2 + 0.05 * pump + 0.03 * rpsOut) * modelHeight)
                .addScaledVector(eatLeft, -0.08 * modelHeight)
                .addScaledVector(eatFront, (0.14 + 0.1 * rpsOut) * modelHeight);
            } else if (handPose.kind === 'knock') {
              // Beside the face, so it stays visible; on the glass the arm is nearly straight.
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, -0.03 * modelHeight)
                .addScaledVector(eatLeft, -0.12 * modelHeight)
                .addScaledVector(eatFront, (0.15 + 0.08 * knockPress(handT)) * modelHeight);
            } else if (handPose.kind === 'draw') {
              const tip = heartAt(drawn(handT));
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (-0.09 + 0.045 * tip.y) * modelHeight)
                .addScaledVector(eatLeft, (-0.12 + 0.045 * tip.x) * modelHeight)
                .addScaledVector(eatFront, 0.2 * modelHeight);
            } else if (handPose.kind === 'nose' || handPose.kind === 'palm') {
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, -0.06 * modelHeight)
                .addScaledVector(eatLeft, out * (handPose.kind === 'nose' ? 0.13 : 0.14) * modelHeight)
                .addScaledVector(eatFront, 0.2 * modelHeight);
            } else if (handPose.kind === 'rubEyes') {
              // A fist at the eye on its side, small circles.
              const circle = elapsed * 13;
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (0.022 + 0.006 * Math.sin(circle)) * modelHeight)
                .addScaledVector(eatLeft, (out * 0.035 + 0.007 * Math.cos(circle)) * modelHeight)
                .addScaledVector(eatFront, 0.075 * modelHeight);
            } else if (handPose.kind === 'cover') {
              head.getWorldPosition(handTarget).addScaledVector(upAxis, -0.012 * modelHeight).addScaledVector(eatFront, 0.08 * modelHeight);
            } else if (handPose.kind === 'chin') {
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, -0.065 * modelHeight)
                .addScaledVector(eatLeft, out * 0.01 * modelHeight)
                .addScaledVector(eatFront, 0.07 * modelHeight);
            } else if (handPose.kind === 'wave') {
              // Up beside the head, the hand swinging to and fro (the elbow follows).
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, 0.07 * modelHeight)
                .addScaledVector(eatLeft, out * (0.17 + 0.035 * waveSwing(handT)) * modelHeight)
                .addScaledVector(eatFront, 0.06 * modelHeight);
            } else if (handPose.kind === 'scratch') {
              const scratch = Math.sin(elapsed * 38) * 0.006;
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (0.07 + scratch) * modelHeight)
                .addScaledVector(eatLeft, out * 0.075 * modelHeight)
                .addScaledVector(eatFront, 0.005 * modelHeight);
            } else if (handPose.kind === 'hair') {
              // From the cheek back behind the ear.
              const tuck = tuckAt(handT);
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (0.015 + 0.01 * tuck) * modelHeight)
                .addScaledVector(eatLeft, out * (0.06 + 0.02 * tuck) * modelHeight)
                .addScaledVector(eatFront, (0.06 - 0.075 * tuck) * modelHeight);
            } else if (handPose.kind === 'cross') {
              // Each hand to the other arm, the right one in front.
              hipsNode
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (side === 'right' ? 0.14 : 0.15) * modelHeight)
                .addScaledVector(eatLeft, -out * 0.04 * modelHeight)
                .addScaledVector(eatFront, (side === 'right' ? 0.125 : 0.1) * modelHeight);
            } else if (handPose.kind === 'balance') {
              // Arms out to the sides, a little up, see-sawing.
              const seesaw = Math.sin(elapsed * 9) * 0.03 * out;
              hipsNode
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (0.24 + seesaw) * modelHeight)
                .addScaledVector(eatLeft, out * 0.33 * modelHeight)
                .addScaledVector(eatFront, 0.04 * modelHeight);
            } else if (handPose.kind === 'flinch' || handPose.kind === 'cheer') {
              // Before the chest; cheering the fists come up higher.
              hipsNode
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (handPose.kind === 'cheer' ? 0.27 : 0.19) * modelHeight)
                .addScaledVector(eatLeft, out * (handPose.kind === 'cheer' ? 0.09 : 0.05) * modelHeight)
                .addScaledVector(eatFront, 0.11 * modelHeight);
            } else if (handPose.kind === 'bow') {
              // Flat on the chest, on the heart's side.
              const bent = bowBend(handT);
              hipsNode
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (0.21 - 0.05 * bent) * modelHeight)
                .addScaledVector(eatLeft, 0.02 * modelHeight)
                .addScaledVector(eatFront, (0.09 + 0.08 * bent) * modelHeight);
            } else if (handPose.kind === 'heart') {
              // The hands meet over the head, the elbows out: the arms are the heart's outline.
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, 0.17 * modelHeight)
                .addScaledVector(eatLeft, out * 0.035 * modelHeight)
                .addScaledVector(eatFront, 0.03 * modelHeight);
            } else if (handPose.kind === 'waltz') {
              // Open to a partner: one hand up at the side, the other out before it, by turns.
              const swing = waltzSway(handT) * out;
              head
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (-0.08 + 0.1 * swing) * modelHeight)
                .addScaledVector(eatLeft, out * (0.2 + 0.03 * swing) * modelHeight)
                .addScaledVector(eatFront, (0.1 - 0.04 * swing) * modelHeight);
            } else if (handPose.kind === 'belly') {
              const circle = elapsed * 6;
              hipsNode
                .getWorldPosition(handTarget)
                .addScaledVector(upAxis, (0.11 + 0.012 * Math.sin(circle)) * modelHeight)
                .addScaledVector(eatFront, 0.085 * modelHeight)
                .addScaledVector(eatLeft, (0.012 * Math.cos(circle) - 0.01) * modelHeight);
            } else if (handPose.kind === 'carry') {
              // A letter is held up, the ball lies in the hand, a cup is before the chest.
              const up = handPose.item === 'ball' ? 0.15 : handPose.item === 'cup' ? 0.2 : 0.27;
              hipsNode.getWorldPosition(handTarget).addScaledVector(upAxis, up * modelHeight).addScaledVector(eatFront, 0.16 * modelHeight).addScaledVector(eatLeft, -0.04 * modelHeight);
              // Now and then a sip: up to the mouth.
              if (handPose.item === 'cup') {
                head
                  .getWorldPosition(eatOther)
                  .addScaledVector(upAxis, -0.045 * modelHeight)
                  .addScaledVector(eatFront, 0.1 * modelHeight)
                  .addScaledVector(eatLeft, -0.03 * modelHeight);
                handTarget.lerp(eatOther, sipLift(handT));
              }
            } else {
              hipsNode.getWorldPosition(handTarget).addScaledVector(upAxis, 0.24 * modelHeight).addScaledVector(eatFront, 0.15 * modelHeight).addScaledVector(eatLeft, out * 0.07 * modelHeight);
            }
            eatUpper.copy(upper.quaternion);
            eatLower.copy(lower.quaternion);
            reachWithArm(upper, lower, hand, handTarget);
            upper.quaternion.copy(eatUpper.slerp(upper.quaternion, handShare));
            lower.quaternion.copy(eatLower.slerp(lower.quaternion, handShare));
            upper.updateWorldMatrix(false, true);
          }
        }
      }
      // 3D-Schattenhöhe dynamisch an Hängen, Kante oder Boden anpassen.
      if (hangRef.current) {
        stage.setShadowFloor?.(null);
      } else if (seat > 0.1 && seatKind === 'edge') {
        stage.setShadowFloor?.(PET_EDGE_SEAT * modelHeight * seat);
      } else {
        stage.setShadowFloor?.(0);
      }
      // Held up or getting up: the whole body turns about the grip, limbs hang, a hand rubs.
      hangRig?.setHold(stage.hangHold?.() ?? null);
      hangRig?.apply(delta, elapsed, sway.windowSpeed);
      model.humanoid
        .getNormalizedBoneNode('head')
        // Up and down turn the other way on VRM 0.x rigs (see `forFacing` in proceduralBody).
        ?.quaternion.multiply(
          poseQuaternion.setFromEuler(
            poseEuler.set(-lookY * lookPitch(lookY) * leftArmDirection, lookX * 0.2, -lookX * 0.04 * leftArmDirection),
          ),
        );
      if (model.lookAt) {
        if (elapsed >= nextSaccadeAt) {
          nextSaccadeAt = elapsed + 1.2 + Math.random() * 1.8;
          saccadeX = (Math.random() - 0.5) * 2.4;
          saccadeY = (Math.random() - 0.5) * 1.2;
        }
        const saccadeDecay = Math.exp(-delta * 6);
        saccadeX *= saccadeDecay;
        saccadeY *= saccadeDecay;
        const eyeLerp = 1 - Math.exp(-delta * 16);
        // Eyes ahead of the head (degrees).
        const targetYaw = THREE.MathUtils.clamp(stage.mouse.x * 18 + saccadeX, -18, 18);
        // three-vrm: a positive pitch looks down (eye bones and lookUp/lookDown alike), the pointer above is +y.
        // Up gets more room: the camera looks from about the middle of the body, so a small
        // turn up still reads as looking straight ahead.
        const targetPitch = THREE.MathUtils.clamp(-stage.mouse.y * (stage.mouse.y > 0 ? EYES_UP_DEG : 10) + saccadeY, -EYES_UP_DEG, 10);
        // A large shift of gaze comes with a blink now and then, as with people.
        if (Math.abs(targetYaw - eyeTargetYaw) > 14 || Math.abs(targetPitch - eyeTargetPitch) > 12) {
          if (Math.random() < 0.6) blink.soon(elapsed);
        }
        eyeTargetYaw = targetYaw;
        eyeTargetPitch = targetPitch;
        eyeYaw = THREE.MathUtils.lerp(eyeYaw, targetYaw, eyeLerp);
        eyePitch = THREE.MathUtils.lerp(eyePitch, targetPitch, eyeLerp);
        model.lookAt.yaw = eyeYaw;
        model.lookAt.pitch = eyePitch;
      }
      // Hair and cloth: wind against the window's speed (sideways, and up while it drops).
      const speed = sway.windowSpeed;
      // Getting up: the more the hips have risen, the more a skirt is held down (crouched it drapes the thighs).
      const skirtHold = rigSeat === null && seatEase.moving && seatEase.rising ? SKIRT_HOLD * (1 - seat) : 0;
      wind.set(-speed.x * 0.5, speed.y * 0.5, 0);
      if (wind.lengthSq() > 4) wind.setLength(2);
      for (const joint of model.springBoneManager?.joints ?? []) {
        let rest = springRest.get(joint);
        if (!rest) {
          rest = { dir: joint.settings.gravityDir.clone(), power: joint.settings.gravityPower };
          springRest.set(joint, rest);
        }
        // Skirts fall along the legs however the body hangs (not over the head).
        const fallDir = hangRig && isSkirtJoint(joint.bone.name) ? skirtFall.copy(rest.dir).applyQuaternion(hangRig.turn) : rest.dir;
        const pull = poseVector.copy(fallDir).multiplyScalar(rest.power).add(wind);
        // A skirt stays down instead of flipping up past the thighs.
        if (skirtHold > 0 && isSkirtJoint(joint.bone.name)) pull.y -= skirtHold;
        joint.settings.gravityPower = pull.length();
        if (joint.settings.gravityPower > 1e-4) joint.settings.gravityDir.copy(pull.normalize());
        else joint.settings.gravityDir.copy(rest.dir);
      }

      // B. Face: blinking, emotion and mouth shapes from the voice.
      const em = model.expressionManager;
      const currentMood = emotionRef.current;
      const exprLerp = 1 - Math.exp(-delta * 9);
      if (em) {
        const romanceBase = ROMANCE_VRM_BASE[currentMood];
        const activeBaseMood = romanceBase ? romanceBase.baseMood : currentMood;

        for (const [expression, weight] of Object.entries(EXPRESSION_WEIGHTS)) {
          const isBase = activeBaseMood === expression;
          const targetWeight = isBase ? (romanceBase ? romanceBase.weight : weight) : 0;
          const next = THREE.MathUtils.lerp(exprWeights[expression] ?? 0, targetWeight, exprLerp);
          exprWeights[expression] = next < 0.002 ? 0 : next;
          em.setValue(expression, exprWeights[expression]);
        }

        // Custom romance expressions on VRMExpressionManager (e.g. Blush, Cheek, HeartEyes)
        const activeRomanceNames = new Set(ROMANCE_EXPRESSIONS[currentMood] ?? []);
        for (const name of ALL_ROMANCE_NAMES) {
          if (!em.getExpression(name)) continue;
          const targetRomance = activeRomanceNames.has(name) ? 0.85 : 0;
          const key = `romance:${name}`;
          const next = THREE.MathUtils.lerp(exprWeights[key] ?? 0, targetRomance, exprLerp);
          exprWeights[key] = next < 0.002 ? 0 : next;
          em.setValue(name, exprWeights[key]);
        }

        // Lidschlag dämpfen, wenn fröhliche oder entspannte Mimik die Augen bereits verengt.
        const eyeSquint = Math.max((exprWeights.happy ?? 0) * 0.75, (exprWeights.relaxed ?? 0) * 0.5);
        // Drowsy or asleep (desktop pet) the lids sink slowly; blinking goes on above that.
        lidsClosed += (stage.lids.closed - lidsClosed) * Math.min(1, delta * 2.5);
        em.setValue('blink', Math.max(blink(elapsed) * (1 - eyeSquint), lidsClosed));

        const target = mouthTarget(audioPlayer.isPlaying() ? audioVisemes : null, isSpeakingRef.current, elapsed);
        const mouthLerp = 1 - Math.exp(-delta * 20);
        for (const key of VISEME_KEYS) {
          mouth[key] = THREE.MathUtils.lerp(mouth[key], target[key], mouthLerp);
          em.setValue(key, mouth[key]);
        }
      }

      // Direct mesh morph targets for models without VRMExpression metadata for blush/heartEyes
      const isBlushing = ['blush', 'aroused', 'ecstasy', 'afterglow'].includes(currentMood);
      const isHeartEyes = ['aroused', 'ecstasy'].includes(currentMood);
      const isSmug = currentMood === 'seductive';
      for (const bind of morphBinds) {
        if (!bind.mesh.morphTargetInfluences) continue;
        let targetVal = 0;
        if (bind.kind === 'blush' && isBlushing) targetVal = 0.85;
        else if (bind.kind === 'heartEyes' && isHeartEyes) targetVal = 1.0;
        else if (bind.kind === 'smug' && isSmug) targetVal = 0.7;
        bind.mesh.morphTargetInfluences[bind.index] = THREE.MathUtils.lerp(
          bind.mesh.morphTargetInfluences[bind.index] ?? 0,
          targetVal,
          exprLerp,
        );
      }

      // Drive the wing roots before VRM spring physics so the outer feathers follow.
      if (wingIdle) {
        const idle = !loopRef.current && !seatRef.current && !hangRef.current && !recoverRef.current
          && !eatRef.current && !isSpeakingRef.current && !audioPlayer.isPlaying() && !motionPlayer?.isPlayingGesture;
        let wingsRest = true;
        if (wingClips) {
          const state = loopRef.current;
          const handKind = handsRef.current?.kind;
          airTime = state === 'fall' ? airTime + delta : 0;
          let wish: WingWish = null;
          const reach = wingReach(container.clientWidth / Math.max(1, container.clientHeight));
          if (seatRef.current || recoverRef.current || handKind === 'ledge' || handKind === 'waltz') wish = 'folded';
          else if (hangRef.current) wish = 'flutter';
          else if (state === 'fall') wish = airTime < WINGS_BEAT_S ? 'beat' : 'glide';
          else if (state === 'walk' || state === 'sit' || state === 'sleep') wish = 'folded';
          wingsRest = wingClips.update(delta, wish, idle, reach);
          container.toggleAttribute('data-wings-moved', !wingsRest);
        }
        if (!wingsRest) wingIdle.stop();
        const flapping = wingsRest && wingIdle.update(delta, idle);
        if (container.hasAttribute('data-wing-flap') !== flapping) {
          container.toggleAttribute('data-wing-flap', flapping);
        }
      }
      model.update(delta);
    });

    return () => {
      isDisposed = true;
      resetViewRef.current = null;
      petRef.current?.onStage(null);
      cleanupAudio();
      stage.dispose();
      motionPlayerRef.current?.dispose();
      motionPlayerRef.current = null;
      for (const [joint, rest] of springRest) {
        const settings = (joint as { settings: { gravityDir: THREE.Vector3; gravityPower: number } }).settings;
        settings.gravityDir.copy(rest.dir);
        settings.gravityPower = rest.power;
      }
      // Back to the cache in its loaded pose, for the next viewer of this model.
      hangRig?.reset();
      wingIdle?.reset();
      wingClips?.reset();
      container.removeAttribute('data-wings-moved');
      container.removeAttribute('data-wing-flap');
      if (vrm) releaseAvatar(vrm);
      setLoadedVrm(null);
      setPlayingGesture('');
    };
  }, [modelPath]);

  const motionCount = useAvatarMotions({
    loop,
    dance,
    onLoops: pet?.onLoops,
    model: loadedVrm,
    motions: motions.filter((m) => m.kind === 'vrma' || m.kind === 'fbx' || m.kind === 'vmd'),
    player: motionPlayerRef,
    load: (motion, model) => loadMotionClip(motion, model),
    gesture,
    mood: emotion,
    onGesture: setPlayingGesture,
  });

  return (
    <div className={pet ? 'relative w-full h-full overflow-hidden' : 'relative w-full h-full flex flex-col items-center justify-center overflow-hidden bg-linear-to-b from-slate-900/40 via-accent-950/20 to-app'}>
      <div
        ref={containerRef}
        data-motions={motionCount}
        data-gesture={playingGesture}
        className={pet ? 'w-full h-full' : 'w-full h-full cursor-grab active:cursor-grabbing'}
      />
      {!pet && <AvatarViewerChrome
        loading={loading}
        loadingLabel={t('avatar.vrmLoading')}
        error={error}
        empty={modelPath.trim() ? null : { title: t('avatar.noVrmTitle'), text: t('avatar.noVrmText') }}
        expression={emotion}
        onPickEmotion={onPickEmotion}
        onResetView={() => resetViewRef.current?.()}
      />}
    </div>
  );
};
