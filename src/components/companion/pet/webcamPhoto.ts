import type { TranslationKey } from '../../../i18n';
import { errorMessage } from '../../../utils/errors';

/** The longest side of the photo sent along (enough for a vision model, small to send). */
export const WEBCAM_MAX_SIDE = 640;
/** The camera adjusts its exposure for a moment before the photo. */
const SETTLE_MS = 700;
/** A camera that does not deliver a picture by then counts as failed. */
const READY_LIMIT_MS = 8000;

/** Width and height of the photo for a camera picture of `width` × `height`, at most `max` a side. */
export function photoSize(width: number, height: number, max = WEBCAM_MAX_SIDE): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * Turns the camera on, takes one photo and turns it off again at once (also on failure): a
 * downscaled JPEG `data:` URL. Nothing is stored; the photo still needs the user's yes.
 */
export async function takeWebcamPhoto(): Promise<string> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  const video = document.createElement('video');
  try {
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await Promise.race([
      video.play(),
      new Promise((_, reject) => window.setTimeout(() => reject(new Error('camera-timeout')), READY_LIMIT_MS)),
    ]);
    await new Promise((resolve) => window.setTimeout(resolve, SETTLE_MS));
    const size = photoSize(video.videoWidth, video.videoHeight);
    if (!size.width) throw new Error('camera-empty');
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('camera-empty');
    context.drawImage(video, 0, 0, size.width, size.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  }
}

/** Why the camera gave no photo, in plain words (no permission, no camera, anything else). */
export function webcamTrouble(
  e: unknown,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): string {
  const name = e instanceof Error ? e.name : '';
  const message = e instanceof Error ? e.message : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return t('pet.webcamDenied');
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || message === 'no-camera') return t('pet.webcamMissing');
  return t('pet.webcamFailed', { error: errorMessage(e) });
}
