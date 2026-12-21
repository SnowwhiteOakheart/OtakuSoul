import { api } from '../../services/api';
import { loadAccessoryFit, loadWornAccessories, onWornAccessoriesChange } from '../../services/desktopPet';
import type { AccessoryItem } from '../../types/generated/AccessoryItem';
import type { WornAccessory } from './accessoryRig';

/** Anything that can wear accessories: the avatar stage of the chat, the manager or the pet. */
type Wearer = { setAccessories?: (items: readonly WornAccessory[]) => void };

/** The newest call of `wearAccessories` per wearer: an older one that finishes later changes nothing. */
const wearing = new WeakMap<Wearer, number>();

/** Worn besides the stored choice in this window (the pet's blossom, no accessory of the hub). */
let besides: readonly WornAccessory[] = [];

/** Sets what is worn besides; the next `wearAccessories` puts it on. */
export function wearBesides(items: readonly WornAccessory[]) {
  besides = items;
}

/** Files read once per session (a few KB each). */
const files = new Map<string, Promise<ArrayBuffer>>();

const bytesOf = (path: string) => {
  let read = files.get(path);
  if (!read) {
    read = api.readFileBinary(path).then((bytes) => bytes.slice().buffer as ArrayBuffer);
    read.catch(() => files.delete(path));
    files.set(path, read);
  }
  return read;
};

/** The downloaded accessories (from the hub), named in `language`. */
export async function installedAccessories(language: string): Promise<AccessoryItem[]> {
  const all = await api.getAccessories(language).catch(() => [] as AccessoryItem[]);
  return (all ?? []).filter((item) => !!item.path);
}

/**
 * Puts on `stage` what the model wears (an id whose file is gone is left out); `ids` overrides the
 * stored choice. Returns the ids worn.
 */
export async function wearAccessories(stage: Wearer | null, modelPath: string, ids = loadWornAccessories(modelPath)) {
  if (!stage?.setAccessories || !modelPath) return [];
  const call = (wearing.get(stage) ?? 0) + 1;
  wearing.set(stage, call);
  const installed = ids.length > 0 ? await installedAccessories('en') : [];
  const worn = installed.filter((item) => ids.includes(item.id));
  // A file that cannot be read is left out, the others are worn.
  const read = await Promise.all(
    worn.map((item) =>
      bytesOf(item.path!).then(
        (bytes): WornAccessory => ({ id: item.id, bytes, fit: loadAccessoryFit(modelPath, item.id) }),
        () => null,
      ),
    ),
  );
  const items = [...read.filter((item): item is WornAccessory => item !== null), ...besides];
  if (call !== wearing.get(stage)) return items.map((item) => item.id);
  stage.setAccessories(items);
  return items.map((item) => item.id);
}

/**
 * Wears the stored choice for `modelPath` now and again whenever it changes (in this window or
 * another: the avatar manager, the pet menu). Returns the function that stops following.
 */
export function followWornAccessories(stage: Wearer, modelPath: string): () => void {
  void wearAccessories(stage, modelPath);
  return onWornAccessoriesChange((model) => {
    if (model === undefined || model === modelPath) void wearAccessories(stage, modelPath);
  });
}
