import * as THREE from 'three';

/**
 * Longest texture edge for the desktop pet. The figure is a few hundred pixels high there, while a
 * 2048 texture takes 16 MB decoded and about 21 MB more on the graphics card (a VRoid figure has
 * five to nine of them); a quarter of that shows no difference at this size.
 */
export const PET_TEXTURE_EDGE = 1024;

/** Size that fits `edge` with the same proportions, or null when it already does. */
export function limitedSize(width: number, height: number, edge: number): { width: number; height: number } | null {
  const longest = Math.max(width, height);
  if (longest <= edge) return null;
  const scale = edge / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Every texture the materials below `root` use: plain properties and shader uniforms (MToon). */
export function texturesOf(root: THREE.Object3D): Set<THREE.Texture> {
  const found = new Set<THREE.Texture>();
  const add = (value: unknown) => {
    if (value instanceof THREE.Texture) found.add(value);
  };
  root.traverse((node) => {
    const material = (node as THREE.Mesh).material;
    if (!material) return;
    for (const one of Array.isArray(material) ? material : [material]) {
      for (const value of Object.values(one)) add(value);
      const uniforms = (one as THREE.ShaderMaterial).uniforms;
      if (uniforms) for (const uniform of Object.values(uniforms)) add(uniform?.value);
    }
  });
  return found;
}

/**
 * Frees a model nobody will show again: its decoded pictures (closed at once, the garbage collector
 * only sees their small handles and lets them lie) and its geometry.
 */
export function freeModel(root: THREE.Object3D) {
  for (const texture of texturesOf(root)) {
    const picture: unknown = texture.source.data;
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && picture instanceof ImageBitmap) picture.close();
  }
  root.traverse((node) => (node as THREE.Mesh).geometry?.dispose());
}

/**
 * Shrinks the pictures of a freshly loaded model to `edge` and frees the originals. Call it before
 * the model is drawn. Textures often share one picture (`Source`), which is shrunk once; a picture
 * that cannot be shrunk stays as it is.
 */
export async function limitTextures(root: THREE.Object3D, edge: number): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof ImageBitmap === 'undefined') return;
  const sources = new Set([...texturesOf(root)].map((texture) => texture.source));
  await Promise.all(
    [...sources].map(async (source) => {
      const picture: unknown = source.data;
      if (!(picture instanceof ImageBitmap)) return;
      const size = limitedSize(picture.width, picture.height, edge);
      if (!size) return;
      try {
        source.data = await createImageBitmap(picture, {
          resizeWidth: size.width,
          resizeHeight: size.height,
          resizeQuality: 'high',
          // As three.js loads them: colours beside transparent pixels stay, no colour profile.
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        });
        source.needsUpdate = true;
        picture.close();
      } catch (e) {
        console.warn('Textur bleibt in voller Größe:', e);
      }
    }),
  );
}
