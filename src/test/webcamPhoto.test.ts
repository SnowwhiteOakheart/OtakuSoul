import { describe, expect, it } from 'vitest';
import { photoSize, WEBCAM_MAX_SIDE } from '../components/companion/pet/webcamPhoto';

describe('Webcam-Foto', () => {
  it('verkleinert auf höchstens 640 Pixel an der längsten Seite', () => {
    expect(photoSize(1280, 720)).toEqual({ width: WEBCAM_MAX_SIDE, height: 360 });
    expect(photoSize(720, 1280)).toEqual({ width: 360, height: WEBCAM_MAX_SIDE });
  });

  it('vergrößert kleine Bilder nicht und lehnt leere ab', () => {
    expect(photoSize(320, 240)).toEqual({ width: 320, height: 240 });
    expect(photoSize(0, 480)).toEqual({ width: 0, height: 0 });
  });
});
