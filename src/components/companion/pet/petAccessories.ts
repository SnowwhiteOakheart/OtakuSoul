import { api } from '../../../services/api';
import { loadWornAccessories } from '../../../services/desktopPet';
import type { AccessoryItem } from '../../../types/generated/AccessoryItem';
import type { PetFigure } from '../../avatar/avatarStage';

/** The newest call of `wearAccessories`: an older one that finishes later changes nothing. */
let wearing = 0;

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
  return all.filter((item) => !!item.path);
}

/**
 * Puts on `stage` what the model wears (an id whose file is gone is left out); `ids` overrides the
 * stored choice. Returns the ids worn.
 */
export async function wearAccessories(stage: PetFigure | null, modelPath: string, ids = loadWornAccessories(modelPath)) {
  if (!stage?.setAccessories || !modelPath) return [];
  const call = ++wearing;
  const installed = ids.length > 0 ? await installedAccessories('en') : [];
  const worn = installed.filter((item) => ids.includes(item.id));
  // A file that cannot be read is left out, the others are worn.
  const read = await Promise.all(
    worn.map((item) =>
      bytesOf(item.path!).then(
        (bytes) => ({ id: item.id, bytes }),
        () => null,
      ),
    ),
  );
  const items = read.filter((item): item is { id: string; bytes: ArrayBuffer } => item !== null);
  if (call !== wearing) return items.map((item) => item.id);
  stage.setAccessories(items);
  return items.map((item) => item.id);
}
