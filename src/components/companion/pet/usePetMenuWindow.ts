import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { PetBehavior } from '../petBehavior';
import { SETTINGS_WIDTH, spreadWindow, type MenuSpread } from './PetMenuLayer';
import { MIN_OPEN_SPAN, openArc, radialRings, radialWidth } from './radialLayout';

interface UsePetMenuWindowArgs {
  behavior: PetBehavior;
  holdWindow: (on: boolean) => void;
  resizeTo: (height: number) => Promise<void>;
  syncWindow: () => Promise<void>;
  awayRef: React.RefObject<boolean>;
  /** Stepped back or dragged away: the menu closes. */
  away: boolean;
}

export type PetOverlay = 'radial' | 'settings' | 'alarms';

export interface PetMenuWindow {
  overlay: PetOverlay | null;
  spread: MenuSpread | null;
  /** The menu that is open now (for callbacks that must not wait for a render). */
  overlayRef: React.RefObject<PetOverlay | null>;
  /** Set from the moment the menu starts opening until the window has its own width again. */
  spreadRef: React.RefObject<MenuSpread | null>;
  /** The menu is closing (a new one waits for it). */
  isClosing: () => boolean;
  closeMenu: () => Promise<void>;
  /** Resizes now, or after the menu let go of the window. */
  resizePet: (height: number) => Promise<void>;
  /** Opens the ring; `prepare` runs before the window widens, `fallback` (the native menu) where it has no room. */
  openRadial: (prepare: () => Promise<unknown>, fallback: () => void) => Promise<void>;
  /** A card from the ring ("More", the alarms) or from the native menu, with the window wide enough for it. */
  openCard: (card: 'settings' | 'alarms') => Promise<void>;
  /** From a card back to the ring (opened from the native menu: closes it). */
  backToRing: () => void;
}

/**
 * The menu around the figure (ring, then the settings card behind "More"). For it the window
 * widens around the figure and holds still; closing restores its width and lets the physics on.
 */
export function usePetMenuWindow({ behavior, holdWindow, resizeTo, syncWindow, awayRef, away }: UsePetMenuWindowArgs): PetMenuWindow {
  const [overlay, setOverlay] = useState<PetOverlay | null>(null);
  const overlayRef = useRef<PetOverlay | null>(null);
  const [spread, setSpread] = useState<MenuSpread | null>(null);
  const spreadRef = useRef<MenuSpread | null>(null);
  /** Opening and closing run one after the other (each moves the window). */
  const menuQueue = useRef<Promise<unknown>>(Promise.resolve());
  const menuClosing = useRef(false);
  /** The open card came from the native menu: there may be no room for the ring. */
  const withoutRing = useRef(false);
  /** A resize asked for while the menu holds the window; done after it closes. */
  const pendingHeight = useRef<number | null>(null);
  const queueMenu = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const next = menuQueue.current.then(job, job);
    menuQueue.current = next.catch(() => {});
    return next;
  }, []);

  const closeMenu = useCallback(
    (): Promise<void> => {
      if (!spreadRef.current || menuClosing.current) return menuQueue.current.then(() => {});
      menuClosing.current = true;
      overlayRef.current = null;
      setOverlay(null);
      return queueMenu(async () => {
        const held = spreadRef.current;
        if (held) await spreadWindow(held.baseWidth).catch(() => {});
        spreadRef.current = null;
        setSpread(null);
        holdWindow(false);
        behavior.endAttend(performance.now());
        menuClosing.current = false;
        await syncWindow().catch(() => {});
        const height = pendingHeight.current;
        pendingHeight.current = null;
        if (height !== null) await resizeTo(height);
      });
    },
    [behavior, holdWindow, queueMenu, resizeTo, syncWindow],
  );

  const resizePet = useCallback(
    async (height: number) => {
      if (spreadRef.current) {
        pendingHeight.current = height;
        return;
      }
      await resizeTo(height);
    },
    [resizeTo],
  );

  /**
   * Opens the ring around the figure: the window widens around it (its height and the figure
   * stay), holds still, and the figure stops what it was doing. Too small a pet, or no room on
   * the screen, gets the native menu instead.
   */
  const openRadial = useCallback(
    (prepare: () => Promise<unknown>, fallback: () => void) =>
      queueMenu(async () => {
        if (spreadRef.current || awayRef.current) return;
        const { innerWidth: baseWidth, innerHeight: height } = window;
        const sized = radialRings(height, 0);
        if (!sized) {
          fallback();
          return;
        }
        await prepare();
        const opening: MenuSpread = {
          baseWidth,
          width: baseWidth,
          height,
          visible: { left: 0, top: 0, right: baseWidth, bottom: height },
        };
        spreadRef.current = opening;
        setSpread(opening);
        holdWindow(true);
        behavior.attend(performance.now());
        let placed: MenuSpread | null = null;
        try {
          placed = { baseWidth, ...(await spreadWindow(Math.max(baseWidth, radialWidth(sized)))) };
        } catch {
          placed = null;
        }
        const rings = placed ? radialRings(placed.height, placed.width / 2) : null;
        const arc = placed && rings ? openArc(rings, placed.visible) : null;
        if (!placed || !arc || arc.span < MIN_OPEN_SPAN) {
          // Restored by the close below; the native menu follows it.
          overlayRef.current = 'radial';
          void closeMenu().then(fallback);
          return;
        }
        spreadRef.current = placed;
        setSpread(placed);
        overlayRef.current = 'radial';
        setOverlay('radial');
        // Arrow keys and Escape need the focus (the pet window opens without it).
        void getCurrentWindow().setFocus().catch(() => {});
      }),
    [awayRef, behavior, closeMenu, holdWindow, queueMenu],
  );

  const openCard = useCallback(
    (card: 'settings' | 'alarms') =>
      queueMenu(async () => {
        if (menuClosing.current || awayRef.current) return;
        let held = spreadRef.current;
        withoutRing.current = !held;
        if (!held) {
          // From the native menu: the window is still the pet's own.
          const { innerWidth: width, innerHeight: height } = window;
          held = { baseWidth: width, width, height, visible: { left: 0, top: 0, right: width, bottom: height } };
          spreadRef.current = held;
          setSpread(held);
          holdWindow(true);
          behavior.attend(performance.now());
          void getCurrentWindow().setFocus().catch(() => {});
        }
        overlayRef.current = card;
        setOverlay(card);
        if (held.width >= SETTINGS_WIDTH) return;
        const placed = { baseWidth: held.baseWidth, ...(await spreadWindow(SETTINGS_WIDTH).catch(() => held)) };
        if (spreadRef.current !== held) return;
        spreadRef.current = placed;
        setSpread(placed);
      }),
    [awayRef, behavior, holdWindow, queueMenu],
  );

  const backToRing = useCallback(() => {
    if (withoutRing.current) {
      void closeMenu();
      return;
    }
    overlayRef.current = 'radial';
    setOverlay('radial');
  }, [closeMenu]);

  const isClosing = useCallback(() => menuClosing.current, []);

  // Stepping back (fullscreen, lock screen) or being dragged away closes the menu.
  useEffect(() => {
    if (away) void closeMenu();
  }, [away, closeMenu]);
  // Another program in front: the menu goes (like a native one).
  useEffect(() => {
    const stop = getCurrentWindow().onFocusChanged(({ payload: focused }) => {
      if (!focused && overlayRef.current) void closeMenu();
    });
    return () => void stop.then((unlisten) => unlisten());
  }, [closeMenu]);

  return { overlay, spread, overlayRef, spreadRef, isClosing, closeMenu, resizePet, openRadial, openCard, backToRing };
}
