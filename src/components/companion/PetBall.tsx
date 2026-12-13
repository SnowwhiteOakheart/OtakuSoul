import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { emitTo } from '@tauri-apps/api/event';
import { availableMonitors, cursorPosition, getCurrentWindow, PhysicalPosition } from '@tauri-apps/api/window';
import { api } from '../../services/api';
import { listenOwn, loadPetPrefs, PET_BALL_EVENT, PET_BALL_ORDER_EVENT, PET_LABEL } from '../../services/desktopPet';
import { useTranslation } from '../../i18n';
import { throwVelocity, walkArea, type Rect } from './petPhysics';
import { BALL_RADIUS, BALL_STEP_S, BALL_WINDOW, restingPlace, stepBall, type Ball, type BallNews, type BallOrder } from './pet/petBall';
import { PetSounds } from './pet/petSounds';

/** The throw is measured over the last this many ms. */
const THROW_MS = 90;
/** A bounce is heard from this speed on, and at full volume from this one (logical px/s). */
const HEARD: [number, number] = [120, 1400];

const tell = (news: BallNews) => void emitTo(PET_LABEL, PET_BALL_EVENT, news).catch(() => {});

/** The toy ball's own little window: grab it, throw it; the pet fetches it (`petBall.ts`). */
export const PetBall: React.FC = () => {
  const { t } = useTranslation();
  const [held, setHeld] = useState(false);
  const [carried, setCarried] = useState(false);
  const spin = useRef<SVGSVGElement | null>(null);
  const grab = useRef<(on: boolean) => void>(() => {});

  useEffect(() => {
    const win = getCurrentWindow();
    const sounds = new PetSounds();
    let ball: Ball | null = null;
    let scale = window.devicePixelRatio || 1;
    let screens: Rect[] = [];
    let holding = false;
    let carriedNow = false;
    let still = true;
    let turned = 0;
    let samples: { t: number; x: number; y: number }[] = [];
    let last = performance.now();
    let rest = 0;
    const area = (x: number) => walkArea(screens, x, screens[0] ?? { x: 0, y: 0, width: 1920, height: 1080 });
    const half = () => (BALL_WINDOW * scale) / 2;
    const show = () => {
      if (!ball) return;
      void win.setPosition(new PhysicalPosition(Math.round(ball.x - half()), Math.round(ball.y - half()))).catch(() => {});
      if (spin.current) spin.current.style.transform = `rotate(${turned}rad)`;
    };
    const look = async () => {
      const monitors = await availableMonitors();
      screens = monitors.map((m) => ({ x: m.workArea.position.x, y: m.workArea.position.y, width: m.workArea.size.width, height: m.workArea.size.height }));
      scale = await win.scaleFactor();
    };
    void (async () => {
      await look();
      const at = await win.outerPosition();
      ball = { x: at.x + half(), y: at.y + half(), vx: 0, vy: 0 };
      still = false;
    })().catch(() => {});

    const timer = window.setInterval(() => {
      const now = performance.now();
      rest += Math.min(0.1, (now - last) / 1000);
      last = now;
      if (holding) {
        rest = 0;
        void cursorPosition()
          .then(({ x, y }) => {
            if (!holding || !ball) return;
            ball = { x, y, vx: 0, vy: 0 };
            const at = performance.now();
            samples = [...samples.filter((s) => at - s.t < THROW_MS), { t: at, x, y }];
            show();
          })
          .catch(() => {});
        return;
      }
      if (!ball || still || carriedNow) {
        rest = 0;
        return;
      }
      for (; rest >= BALL_STEP_S; rest -= BALL_STEP_S) {
        const step = stepBall(ball, area(ball.x), scale);
        turned += (step.ball.x - ball.x) / (BALL_RADIUS * scale);
        ball = step.ball;
        still = step.still;
        if (step.hit > HEARD[0]) sounds.play('bounce', (loadPetPrefs().sounds / 100) * Math.min(1, step.hit / HEARD[1]));
        if (still) break;
      }
      show();
    }, 16);

    grab.current = (on) => {
      if (on === holding || carriedNow) return;
      holding = on;
      setHeld(on);
      if (on) {
        samples = [];
        void look().catch(() => {});
        tell({ do: 'held' });
      } else if (ball) {
        const { vx, vy } = throwVelocity(samples, scale);
        ball = { ...ball, vx, vy };
        still = false;
        tell({ do: 'thrown', from: ball.x, to: restingPlace(ball, area(ball.x), scale) });
      }
    };

    const orders = listenOwn<BallOrder>(PET_BALL_ORDER_EVENT, ({ payload }) => {
      if (payload.do === 'take') {
        if (holding) return;
        carriedNow = true;
        still = true;
      } else {
        carriedNow = false;
        // Put down beside the feet, with a little roll.
        ball = { x: payload.x, y: payload.y - BALL_RADIUS * scale * 2, vx: payload.side * 60 * scale, vy: 0 };
        still = false;
        show();
      }
      setCarried(carriedNow);
      // While the pet has it, the empty window lets clicks through.
      void win.setIgnoreCursorEvents(carriedNow).catch(() => {});
    });
    return () => {
      window.clearInterval(timer);
      sounds.close();
      void orders.then((stop) => stop());
    };
  }, []);

  return (
    <div className="flex h-screen w-screen items-center justify-center overflow-hidden" data-pet-ball={carried ? 'carried' : held ? 'held' : 'free'}>
      <button
        type="button"
        aria-label={t('pet.ball')}
        title={t('pet.ballHint')}
        className={`touch-none rounded-full outline-none ${carried ? 'invisible' : ''} ${held ? 'cursor-grabbing' : 'cursor-grab'}`}
        style={{ width: BALL_RADIUS * 2, height: BALL_RADIUS * 2 }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          grab.current(true);
        }}
        onPointerUp={() => grab.current(false)}
        onPointerCancel={() => grab.current(false)}
        onLostPointerCapture={() => grab.current(false)}
        onContextMenu={(e) => {
          e.preventDefault();
          tell({ do: 'gone' });
          void api.togglePetBall(false).catch(() => {});
        }}
      >
        <BallPicture ref={spin} size={BALL_RADIUS * 2} />
      </button>
    </div>
  );
};

/** The ball itself (also in the pet's hands). */
export const BallPicture = ({ size, ref }: { size: number; ref?: React.Ref<SVGSVGElement> }) => (
  <svg ref={ref} width={size} height={size} viewBox="0 0 40 40" aria-hidden>
    <circle cx="20" cy="20" r="19" fill="#f472b6" />
    <path d="M2 14 Q20 24 38 14 A19 19 0 0 1 38 26 Q20 36 2 26 A19 19 0 0 1 2 14 Z" fill="#fdf2f8" />
    <path d="M20 13.5 l1.9 4 4.4 .5 -3.3 3 .9 4.3 -3.9 -2.2 -3.9 2.2 .9 -4.3 -3.3 -3 4.4 -.5 Z" fill="#fbbf24" />
    <circle cx="20" cy="20" r="18.4" fill="none" stroke="#9d174d" strokeOpacity=".35" strokeWidth="1.2" />
  </svg>
);
