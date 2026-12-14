import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { api } from './api';
import type { FigureMap } from '../components/avatar/figureStream';

/** Answers of the Godot figure (`modules/godot_figure.rs`). */
const FIGURE_EVENT = 'pet:figure';
/** After a figure goes, Godot stays this long for the next one (another model, a reload). */
const CLOSE_AFTER_MS = 4000;

interface FigureAnswer {
  type: 'opened' | 'failed' | 'lost' | 'shot';
  reason?: string;
}

/** An accessory's file; where it sits comes with every picture. */
export interface FigureAccessory {
  id: string;
  path: string;
}

/** Counts pictures over all figures of this window; the app drops overtaken ones. */
let sequence = 0;
let closing: ReturnType<typeof setTimeout> | null = null;

/**
 * This window's figure as Godot draws it: opened with the model's nodes, then one `frame` per
 * picture. `onLost` is called once when Godot cannot show it (any more); the pet then draws it itself.
 */
export class GodotFigure {
  private ready = false;
  private gone = false;
  private busy = false;
  private stopListening: (() => void) | null = null;
  private away = false;
  private hidden: [number, number][] = [];
  private worn: FigureAccessory[] = [];
  private toon = false;
  /** Stands or sits on the ground: its soles are drawn right on it (no frame here to keep away from). */
  grounded = true;

  constructor(
    private readonly path: string,
    private readonly onLost: (reason: string) => void,
  ) {}

  async open(map: FigureMap) {
    if (this.gone) return;
    if (closing) clearTimeout(closing);
    closing = null;
    try {
      const stop = await getCurrentWebviewWindow().listen<FigureAnswer>(FIGURE_EVENT, ({ payload }) => this.answer(payload));
      if (this.gone) {
        stop();
        return;
      }
      this.stopListening = stop;
      await api.openPetFigure({
        path: this.path,
        nodes: map.nodes.map(({ node }) => node),
        rest: map.nodes.flatMap(({ rest }) => [rest.x, rest.y, rest.z]),
        morphs: map.morphs.map(({ node, mesh }) => [node, mesh.morphTargetInfluences!.length]),
      });
    } catch (error) {
      this.lose(String(error));
    }
  }

  private answer(answer: FigureAnswer) {
    // Only test runs ask for a picture.
    if (answer.type === 'shot') return;
    if (answer.type !== 'opened') {
      this.lose(answer.reason ?? answer.type);
      return;
    }
    this.ready = true;
    if (this.away) this.change({ type: 'away', on: true });
    if (this.hidden.length) this.change({ type: 'parts', hidden: this.hidden });
    if (this.toon) this.change({ type: 'toon', on: true });
    if (this.worn.length) this.change({ type: 'wear', items: this.worn });
  }

  /** Gives up on Godot for this model. */
  lose(reason: string) {
    if (this.gone) return;
    console.warn('Godot zeichnet die Figur nicht:', reason);
    this.close();
    this.onLost(reason);
  }

  private change(message: Record<string, unknown>) {
    api.changePetFigure(message).catch((error: unknown) => this.lose(String(error)));
  }

  /** Whether a picture sent now is shown: not while one is on its way. */
  get wantsFrame() {
    return this.ready && !this.busy && !this.away;
  }

  frame(data: Float32Array) {
    if (!this.wantsFrame) return;
    const bytes = new Uint8Array(4 + data.byteLength);
    sequence += 1;
    new DataView(bytes.buffer).setUint32(0, sequence, true);
    bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), 4);
    this.busy = true;
    api
      .sendPetFigureFrame(bytes)
      .catch((error: unknown) => this.lose(String(error)))
      .finally(() => {
        this.busy = false;
      });
  }

  setAway(away: boolean) {
    if (away === this.away) return;
    this.away = away;
    if (this.ready) this.change({ type: 'away', on: away });
  }

  /** Parts not drawn, as glTF node and part of its mesh. */
  setHidden(hidden: [number, number][]) {
    if (JSON.stringify(hidden) === JSON.stringify(this.hidden)) return;
    this.hidden = hidden;
    if (this.ready) this.change({ type: 'parts', hidden });
  }

  /** Cel-shaded look of a plain glTF figure. */
  setToon(on: boolean) {
    if (on === this.toon) return;
    this.toon = on;
    if (this.ready) this.change({ type: 'toon', on });
  }

  /** The accessories in the order their places come with each picture. */
  wear(items: FigureAccessory[]) {
    if (JSON.stringify(items) === JSON.stringify(this.worn)) return;
    this.worn = items;
    if (this.ready) this.change({ type: 'wear', items });
  }

  close() {
    if (this.gone) return;
    this.gone = true;
    this.stopListening?.();
    if (this.ready) api.changePetFigure({ type: 'away', on: true }).catch(() => {});
    this.ready = false;
    if (closing) clearTimeout(closing);
    closing = setTimeout(() => {
      closing = null;
      api.closePetFigure().catch(() => {});
    }, CLOSE_AFTER_MS);
  }
}
