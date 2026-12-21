import { assetAsBlobUrl } from '../../utils/characterPortraits';

/**
 * What a pet made of a picture looks like: a cut-out figure (transparent around it) stands free,
 * any other picture gets a rounded frame. Read once from a small copy of the picture.
 */
export interface PictureShape {
  width: number;
  height: number;
  /** Stands free: the drawn part of the picture (shares of its size) and its mask. */
  cutout: { left: number; top: number; right: number; bottom: number; mask: Uint8Array; columns: number; rows: number } | null;
}

const MASK = 96;
const SOLID = 24;
/** A frameless picture is transparent along at least this share of its upper edge and sides. */
const OPEN_EDGE = 0.7;

/** The shape from the alpha values of a small copy (`columns` × `rows`). */
export function shapeFromAlpha(alpha: ArrayLike<number>, columns: number, rows: number, width: number, height: number): PictureShape {
  const mask = new Uint8Array(columns * rows);
  let [left, top, right, bottom] = [columns, rows, -1, -1];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      if ((alpha[y * columns + x] ?? 0) <= SOLID) continue;
      mask[y * columns + x] = 1;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  // The upper edge and the sides: a figure may well be cut off at the lower edge.
  let open = 0;
  for (let x = 0; x < columns; x += 1) open += mask[x] ? 0 : 1;
  for (let y = 0; y < rows; y += 1) open += (mask[y * columns] ? 0 : 1) + (mask[y * columns + columns - 1] ? 0 : 1);
  if (right < 0 || open / (columns + 2 * rows) < OPEN_EDGE) return { width, height, cutout: null };
  return {
    width,
    height,
    cutout: { left: left / columns, top: top / rows, right: (right + 1) / columns, bottom: (bottom + 1) / rows, mask, columns, rows },
  };
}

/** Whether a cut-out covers the point (shares of the whole picture). */
export function coversPoint(shape: PictureShape, x: number, y: number): boolean {
  if (x < 0 || x >= 1 || y < 0 || y >= 1) return false;
  if (!shape.cutout) return true;
  const { mask, columns, rows } = shape.cutout;
  return mask[Math.floor(y * rows) * columns + Math.floor(x * columns)] === 1;
}

/** A picture ready to show with its shape. Asset files come as blobs, whose pixels may be read. */
export async function loadPicture(source: string): Promise<{ url: string; shape: PictureShape }> {
  const url = await assetAsBlobUrl(source).catch(() => source);
  const image = new window.Image();
  image.src = url;
  await image.decode();
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height) throw new Error('empty picture');
  const scale = MASK / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return { url, shape: { width, height, cutout: null } };
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  try {
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const alpha = Uint8Array.from({ length: canvas.width * canvas.height }, (_, i) => data[i * 4 + 3]!);
    return { url, shape: shapeFromAlpha(alpha, canvas.width, canvas.height, width, height) };
  } catch {
    // A picture from another server: shown in its frame.
    return { url, shape: { width, height, cutout: null } };
  }
}
