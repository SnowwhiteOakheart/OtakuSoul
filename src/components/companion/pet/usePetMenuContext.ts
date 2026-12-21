import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { PetFigure } from '../../avatar/avatarStage';
import { api } from '../../../services/api';
import { loadHiddenParts, loadWornAccessories, saveHiddenParts, saveWornAccessories, toggledPart } from '../../../services/desktopPet';
import blossomUrl from '../../../assets/pet/blossom.glb?url';
import { installedAccessories, wearAccessories, wearBesides } from '../../avatar/wornAccessories';
import type { MotionPackItem } from '../../../types/generated/MotionPackItem';
import type { AvatarMotion } from '../../../types';
import { lacksPetMotions, recommendedMotionPack } from '../../../utils/motionPacks';

export type PetLookTargets = Awaited<ReturnType<typeof api.getPetLookTargets>>;

/** What the menu needs beyond the pet's state. */
export interface PetMenuContext {
  /** The motion pack it offers (a 3D figure without walking or sitting motions). */
  motionPack: MotionPackItem | null;
  /** The program in front before the menu opened (the pet itself never counts). */
  lastApp: string;
  /** What the pet can be shown besides the whole screen. */
  lookTargets: PetLookTargets;
  /** The model's parts (clothes, accessories) that can be hidden. */
  parts: string[];
  /** The pet's height when the menu opened (marks the chosen size). */
  height: number;
  /** The downloaded accessories (hub) it can wear. */
  accessories: { id: string; name: string }[];
}

interface MenuContextOptions {
  /** The shown 3D model ('' = none) and whether its motions lack walking or sitting. */
  modelPath: string;
  motions: Pick<AvatarMotion, 'kind' | 'role'>[] | null;
  language: string;
  stageRef: RefObject<PetFigure | null>;
  currentHeight: () => number;
  /** Wears the blossom the bond brought (`petUnlocks.ts`). */
  blossom: boolean;
}

let blossomFile: Promise<ArrayBuffer> | null = null;
/** The blossom, shipped with the app (read once). */
const readBlossom = () => (blossomFile ??= fetch(blossomUrl).then((file) => file.arrayBuffer()));

/**
 * The menu's context, read fresh each time it opens (`loadMenuContext`), and the parts the
 * model hides: `togglePart` shows or hides one and remembers it for the model.
 */
export function usePetMenuContext({ modelPath, motions, language, stageRef, currentHeight, blossom }: MenuContextOptions) {
  const [menuContext, setMenuContext] = useState<PetMenuContext>({ motionPack: null, lastApp: '', lookTargets: { window: null, area: false }, parts: [], height: 0, accessories: [] });
  /** Bumped when a part is shown or hidden, so the settings card shows it. */
  const [, setPartsVersion] = useState(0);

  const loadMenuContext = async (): Promise<PetMenuContext> => {
    const motionPack =
      modelPath && motions && lacksPetMotions(motions)
        ? recommendedMotionPack((await api.getMotionPacks(language).catch(() => [])) ?? [])
        : null;
    const lastApp = await api.getPetLastApp().catch(() => '');
    const lookTargets = await api.getPetLookTargets().catch(() => ({ window: null, area: false }));
    // Only 3D figures wear accessories (a stage that can put them on the head).
    const accessories = modelPath && stageRef.current?.setAccessories
      ? (await installedAccessories(language)).map(({ id, name }) => ({ id, name }))
      : [];
    const next = { motionPack, lastApp, lookTargets, parts: stageRef.current?.listParts?.() ?? [], height: currentHeight(), accessories };
    setMenuContext(next);
    return next;
  };

  // The parts hidden for this model stay hidden, its accessories stay on.
  useEffect(() => {
    if (!modelPath) return;
    stageRef.current?.setHiddenParts?.(loadHiddenParts(modelPath));
    void wearAccessories(stageRef.current, modelPath);
  }, [modelPath, stageRef]);

  // The blossom goes on and off with the bond, on whichever figure it has.
  useEffect(() => {
    if (!blossom) return undefined;
    let live = true;
    void readBlossom().then(
      (bytes) => {
        if (!live) return;
        wearBesides([{ id: 'pet-blossom', bytes }]);
        void wearAccessories(stageRef.current, modelPath);
      },
      () => (blossomFile = null),
    );
    return () => {
      live = false;
      wearBesides([]);
      void wearAccessories(stageRef.current, modelPath);
    };
  }, [blossom, modelPath, stageRef]);

  const togglePart = useCallback(
    (name: string) => {
      if (!modelPath) return;
      const next = toggledPart(loadHiddenParts(modelPath), name);
      saveHiddenParts(modelPath, next);
      stageRef.current?.setHiddenParts?.(next);
      setPartsVersion((version) => version + 1);
    },
    [modelPath, stageRef],
  );

  const toggleAccessory = useCallback(
    (id: string) => {
      if (!modelPath) return;
      const next = toggledPart(loadWornAccessories(modelPath), id);
      saveWornAccessories(modelPath, next);
      void wearAccessories(stageRef.current, modelPath, next);
      setPartsVersion((version) => version + 1);
    },
    [modelPath, stageRef],
  );

  const undress = useCallback(() => {
    if (!modelPath) return;
    saveWornAccessories(modelPath, []);
    void wearAccessories(stageRef.current, modelPath, []);
    setPartsVersion((version) => version + 1);
  }, [modelPath, stageRef]);

  /** The parts hidden for the shown model now (read after each toggle). */
  const hiddenParts = modelPath ? loadHiddenParts(modelPath) : [];
  /** The accessories the shown model wears now. */
  const wornAccessories = modelPath ? loadWornAccessories(modelPath) : [];

  return { menuContext, loadMenuContext, togglePart, hiddenParts, toggleAccessory, undress, wornAccessories };
}
