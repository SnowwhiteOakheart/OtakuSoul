import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { audioPlayer } from '../../services/audioPlayer';
import { DEFAULT_PET_FRAMING, PET_FEET_SHARE, type PetFraming } from '../../services/avatarViewState';
import { breathSeconds, PORTRAIT_FPS, portraitPose } from '../../utils/portraitMotion';
import { NO_LOOPS, noDances, type LoopReport } from './flatFigure';
import { FlatSway } from './flatSway';
import { coversPoint, loadPicture, type PictureShape } from './pictureShape';
import type { PetFigure } from './avatarStage';

/** Share of the window the picture fills at most (the top fifth stays free for speech bubbles). */
const HEIGHT_SHARE = 0.78;
const WIDTH_SHARE = 0.92;
/** A framed picture is no narrower or wider than this (width / height); the rest is cut off. */
const FRAME_ASPECT = [0.7, 1] as const;
/** Moving, speaking or followed by the eyes it is drawn this often per second. */
const LIVELY_FPS = 30;
const SAVER_FPS = 6;
/** Where the head ends (share of the figure from the top): a portrait, a whole body. */
const HEAD_OF_PORTRAIT = 0.55;
const HEAD_OF_BODY = 0.22;
/** From this height per width on a cut-out shows the whole body. */
const BODY_ASPECT = 1.9;

interface Picture {
  source: string;
  url: string;
  shape: PictureShape;
}

/** Where the picture lies in a window of this size (px): the visible part, standing on the feet line. */
export function pictureBox(shape: PictureShape, width: number, height: number, framing: PetFraming) {
  const part = shape.cutout ?? { left: 0, top: 0, right: 1, bottom: 1 };
  const own = ((part.right - part.left) * shape.width) / ((part.bottom - part.top) * shape.height);
  const aspect = shape.cutout ? own : Math.min(FRAME_ASPECT[1], Math.max(FRAME_ASPECT[0], own));
  const boxHeight = Math.min(height * HEIGHT_SHARE, (width * WIDTH_SHARE) / aspect) * framing.zoom;
  const boxWidth = boxHeight * aspect;
  const top = height * (1 - PET_FEET_SHARE - framing.lift) - boxHeight;
  return { left: (width - boxWidth) / 2, top, width: boxWidth, height: boxHeight };
}

interface PictureViewerProps {
  /** The picture to show (URL); another one fades in. */
  src: string;
  emotion?: string;
  pet: { onStage: (figure: PetFigure | null) => void; onLoops?: LoopReport };
}

/**
 * The desktop pet of a character without a model: its picture, changing with the mood. It breathes,
 * turns a little after the pointer, bobs with the voice and rocks when it walks.
 */
export const PictureViewer: React.FC<PictureViewerProps> = ({ src, emotion = 'neutral', pet }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Picture | null>(null);
  const [before, setBefore] = useState<Picture | null>(null);
  const shownRef = useRef<Picture | null>(null);
  const breathRef = useRef(4.2);
  const placeRef = useRef<() => void>(() => {});
  const petRef = useRef(pet);
  useLayoutEffect(() => {
    petRef.current = pet;
    breathRef.current = breathSeconds({ emotion, vrm_expression: 'neutral' });
  }, [pet, emotion]);

  useEffect(() => {
    let stale = false;
    let fade: number | undefined;
    loadPicture(src)
      .then(({ url, shape }) => {
        if (stale) return;
        // Pictures of one set stand on the same spot: the first one's outline counts for all.
        const last = shownRef.current;
        const same = last && last.shape.width === shape.width && last.shape.height === shape.height && last.shape.cutout && shape.cutout;
        const next: Picture = {
          source: src,
          url,
          shape: same ? { ...shape, cutout: { ...last.shape.cutout!, mask: shape.cutout!.mask } } : shape,
        };
        shownRef.current = next;
        setBefore(last);
        setShown(next);
        placeRef.current();
        fade = window.setTimeout(() => setBefore(null), 400);
      })
      .catch((error: unknown) => console.warn('Bild fürs Pet lädt nicht:', error));
    return () => {
      stale = true;
      window.clearTimeout(fade);
      setBefore(null);
    };
  }, [src]);

  const ready = shown !== null;
  useEffect(() => {
    const container = containerRef.current;
    const box = boxRef.current;
    if (!ready || !container || !box) return undefined;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let framing: PetFraming = DEFAULT_PET_FRAMING;
    let paused = false;
    let saver = false;
    let active = false;
    let level = 0;
    let turn = 0;
    const sway = new FlatSway();
    const eased = { x: 0, y: 0 };
    const geometry = () => pictureBox(shownRef.current!.shape, container.clientWidth, container.clientHeight, framing);
    const place = () => {
      const { left, top, width, height } = geometry();
      Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    };
    placeRef.current = place;
    place();
    const resize = new ResizeObserver(place);
    resize.observe(container);

    const figure: PetFigure = {
      mouse: { x: 0, y: 0 },
      lids: { closed: 0 },
      probe: (x, y, onResult) => {
        const { left, top, width, height } = geometry();
        const [across, down] = [(x - left) / width, (y - top) / height];
        const { shape } = shownRef.current!;
        const part = shape.cutout;
        const inside = across >= 0 && across < 1 && down >= 0 && down < 1;
        onResult(
          !paused &&
            inside &&
            (!part || coversPoint(shape, part.left + across * (part.right - part.left), part.top + down * (part.bottom - part.top))),
        );
      },
      setPaused: (next) => {
        paused = next;
        schedule();
      },
      setSaver: (next) => {
        saver = next;
      },
      // It changes too little per frame to need the user's rate.
      setFrameRate: () => {},
      setActivity: (next) => {
        active = next;
      },
      addWindowMove: (dx, dy) => {
        const height = Math.max(1, container.clientHeight * (window.devicePixelRatio || 1));
        sway.move(dx / height, dy / height);
      },
      setTurn: (yaw) => {
        turn = yaw;
      },
      setFraming: (next) => {
        framing = next;
        place();
      },
      headLine: () => {
        const { top, width, height } = geometry();
        const body = shownRef.current!.shape.cutout && height / width >= BODY_ASPECT;
        return container.clientHeight > 0 ? (top + height * (body ? HEAD_OF_BODY : HEAD_OF_PORTRAIT)) / container.clientHeight : null;
      },
      handAt: () => false,
    };

    const stopVoice = audioPlayer.onAudioFrame((amplitude) => {
      level = level * 0.5 + amplitude * 0.5;
    });
    let timer: number | undefined;
    let last = performance.now();
    const draw = () => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      const { tilt, lift } = sway.step(dt);
      const [breath, talk] = still
        ? ['', '']
        : [portraitPose(now / 1000, breathRef.current, 0, 0).breath, portraitPose(0, 4, 0, level * 1.6).speech];
      const ease = Math.min(1, dt * 7);
      eased.x += (Math.max(-1, Math.min(1, figure.mouse.x * 0.6 + turn * 0.7)) - eased.x) * ease;
      eased.y += (figure.mouse.y * 0.6 - eased.y) * ease;
      const look = still ? '' : `perspective(900px) rotateY(${(eased.x * 12).toFixed(2)}deg) rotateX(${(eased.y * 6).toFixed(2)}deg)`;
      box.style.transform = `translateY(${(-lift * container.clientHeight).toFixed(2)}px) rotate(${tilt.toFixed(4)}rad) ${look} ${breath} ${talk}`;
      schedule();
    };
    /** A timer of its own, no endless CSS animation: WebKitGTK would redraw the window 60 times a second for one. */
    const schedule = () => {
      window.clearTimeout(timer);
      if (paused) return;
      timer = window.setTimeout(draw, 1000 / (saver ? SAVER_FPS : active || level > 0.02 || Math.abs(eased.x - figure.mouse.x * 0.6) > 0.03 ? LIVELY_FPS : PORTRAIT_FPS));
    };
    schedule();
    petRef.current.onStage(figure);
    petRef.current.onLoops?.(NO_LOOPS, noDances);
    return () => {
      window.clearTimeout(timer);
      stopVoice();
      resize.disconnect();
      placeRef.current = () => {};
      petRef.current.onStage(null);
    };
  }, [ready]);

  const framed = shown && !shown.shape.cutout;
  return (
    <div ref={containerRef} className="absolute inset-0" data-avatar-format="picture">
      <div
        ref={boxRef}
        className={`absolute origin-bottom ${framed ? 'overflow-hidden rounded-3xl border-2 border-white/70 shadow-xl' : ''}`}
      >
        {[before, shown].map(
          (picture, i) =>
            picture && (
              <PictureLayer key={picture.source} picture={picture} leaving={i === 0} />
            ),
        )}
      </div>
    </div>
  );
};

/** One picture in the box: cut to it (framed), or laid so that its drawn part fills it. */
const PictureLayer: React.FC<{ picture: Picture; leaving: boolean }> = ({ picture: { url, source, shape }, leaving }) => {
  const part = shape.cutout;
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      data-portrait={source.startsWith('data:') ? 'data' : source}
      className={`absolute max-w-none ${part ? '' : 'inset-0 h-full w-full object-cover object-top'} ${leaving ? 'pet-picture-out' : 'pet-picture-in'}`}
      style={
        part
          ? {
              width: `${100 / (part.right - part.left)}%`,
              height: `${100 / (part.bottom - part.top)}%`,
              left: `${(-100 * part.left) / (part.right - part.left)}%`,
              top: `${(-100 * part.top) / (part.bottom - part.top)}%`,
            }
          : undefined
      }
    />
  );
};

export default PictureViewer;
