import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { freeModel, limitedSize, limitTextures, PET_TEXTURE_EDGE, texturesOf } from '../components/avatar/textureLimit';

class FakeBitmap {
  closed = false;
  constructor(public width: number, public height: number) {}
  close() {
    this.closed = true;
  }
}

const textureOf = (picture: FakeBitmap) => new THREE.Texture(picture as unknown as HTMLImageElement);

afterEach(() => vi.unstubAllGlobals());

describe('texture limit of the desktop pet', () => {
  it('keeps the proportions and leaves small pictures alone', () => {
    expect(limitedSize(2048, 2048, 1024)).toEqual({ width: 1024, height: 1024 });
    expect(limitedSize(4096, 1024, 1024)).toEqual({ width: 1024, height: 256 });
    expect(limitedSize(1024, 512, 1024)).toBeNull();
  });

  it('finds textures in properties, uniforms and material lists', () => {
    const [map, uniform] = [textureOf(new FakeBitmap(8, 8)), textureOf(new FakeBitmap(8, 8))];
    const plain = new THREE.MeshBasicMaterial({ map });
    const shader = new THREE.ShaderMaterial({ uniforms: { shade: { value: uniform }, amount: { value: 1 } } });
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), [plain, shader]));
    expect(texturesOf(root)).toEqual(new Set([map, uniform]));
  });

  it('frees the pictures and geometry of a dropped model', () => {
    vi.stubGlobal('ImageBitmap', FakeBitmap);
    const picture = new FakeBitmap(64, 64);
    const geometry = new THREE.BufferGeometry();
    const disposed = vi.fn();
    geometry.addEventListener('dispose', disposed);
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: textureOf(picture) })));
    freeModel(root);
    expect(picture.closed).toBe(true);
    expect(disposed).toHaveBeenCalledTimes(1);
  });

  it('shrinks a shared picture once, frees the original and survives a failure', async () => {
    const make = vi.fn(async (_picture: FakeBitmap, o: { resizeWidth: number; resizeHeight: number }) => new FakeBitmap(o.resizeWidth, o.resizeHeight));
    vi.stubGlobal('ImageBitmap', FakeBitmap);
    vi.stubGlobal('createImageBitmap', make);
    const large = new FakeBitmap(2048, 1024);
    const map = textureOf(large);
    const shared = map.clone();
    const root = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map, emissiveMap: shared }));
    await limitTextures(root, PET_TEXTURE_EDGE);
    expect(make).toHaveBeenCalledTimes(1);
    expect(large.closed).toBe(true);
    expect(map.source.data).toMatchObject({ width: 1024, height: 512 });
    expect(shared.source.data).toBe(map.source.data);

    const broken = new FakeBitmap(4096, 4096);
    const other = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: textureOf(broken) }));
    make.mockRejectedValueOnce(new Error('kein Speicher'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await limitTextures(other, PET_TEXTURE_EDGE);
    expect(broken.closed).toBe(false);
    expect((other.material as THREE.MeshBasicMaterial).map!.source.data).toBe(broken);
  });
});
