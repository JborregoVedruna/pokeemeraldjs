import Phaser from 'phaser';
import { text as tr, type RecapPress, type RecapScreen } from '@pokejs/core';
import { REGISTRY_KEYS, SCENE_KEYS } from '../constants';
import { GbaText, type GbaTextStyle } from '../gba/GbaText';
import { enterHelp } from '../help/enterHelp';
import { bindKeys } from '../input/KeyMap';
import type { PadButton, VirtualPad } from '../input/VirtualPad';
import { everyFrame } from '../menus/screenFx';

/** Las bandas y las rayas de la ventana (stdpal_4.pal y graphics/quest_log/description_window.png). */
const COLORS = { band: 0x415a6a, line: 0xa4a4a4, edge: 0x838383 } as const;
const BAND = { height: 16, bottom: 144 } as const;
const WINDOW = { y: 112, height: 48 } as const;
const WIDTH = 240;
/** Las letras de 14 de alto, blancas. */
const LETTERS: GbaTextStyle = { font: 'short', colors: { fg: 0xffffff, shadow: 0xa4a4a4 } };
/** Dónde empieza el texto según sus líneas (sQuestLogTextLineYCoords). */
const TEXT_Y = [17, 10, 3] as const;
/** Lo que tardan en irse las bandas y lo que se espera luego. */
const LEAVE = { bands: 16, wait: 32 } as const;

/** Los colores de la cámara del mapa: `gray` de 0 (los suyos) a 1 (grises, con los pesos de TintPalette_GrayScale). */
export const grayMatrix = (gray: number): number[] => {
  const weights = [0.3, 0.59, 0.1133];
  return [0, 1, 2, 3].flatMap((row) => [0, 1, 2, 3, 4].map((column) => {
    if (row === 3 || column > 2) return row === column ? 1 : 0;
    return (row === column ? 1 - gray : 0) + (weights[column] ?? 0) * gray;
  }));
};

/** Lo que mide cada banda mientras se van: la de arriba se encoge hacia arriba y la de abajo, hacia abajo. */
export const bandsAt = (frame: number): { readonly top: number; readonly bottom: number } => {
  const left = Math.max(0, BAND.height - frame);
  return { top: left, bottom: left };
};

/** Lo que recibe la pantalla. */
export interface RecapSceneData {
  /** El mapa que se ve debajo, que se pone en gris. */
  readonly world: Phaser.Scene;
  /** Saca el cartel del mapa. */
  readonly announce: () => void;
}

/** Las bandas y los textos del resumen de la aventura, encima del mapa en gris (quest_log.c). */
export class RecapScene extends Phaser.Scene implements RecapScreen {
  private request!: RecapSceneData;
  private tint: Phaser.FX.ColorMatrix | null = null;
  private bands: Phaser.GameObjects.Rectangle[] = [];
  private title: GbaText | null = null;
  private shown: { destroy(): void }[] = [];
  private waiting: ((press: RecapPress) => void)[] = [];

  constructor() {
    super({ key: SCENE_KEYS.recap });
  }

  /** Guarda lo que se pide. */
  init(data: RecapSceneData): void {
    this.request = data;
    this.shown = [];
    this.waiting = [];
  }

  /** Pone el mapa en gris y las bandas, todo tapado de negro hasta el primer fundido. */
  create(): void {
    this.cameras.main.fadeOut(1, 0, 0, 0);
    enterHelp(this, { place: () => null });
    this.tint = this.request.world.cameras.main.postFX?.addColorMatrix() ?? null;
    this.setGray(1);
    this.bands = [this.add.rectangle(0, 0, WIDTH, BAND.height, COLORS.band).setOrigin(0), this.add.rectangle(0, BAND.bottom + BAND.height, WIDTH, BAND.height, COLORS.band).setOrigin(0, 1)];
    this.title = new GbaText(this, 2, 2, '', LETTERS);
    const pad = this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined;
    const listen = (button: PadButton): void => this.pressed(button);
    bindKeys(this, listen);
    const stop = pad?.onPress(listen);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => stop?.());
  }

  /** La banda de arriba, con las escenas que quedan. */
  header(remaining: number): void {
    this.title?.setText(tr('gText_QuestLog_PreviouslyOnYourQuest') + (remaining > 0 ? String(remaining) : ''));
  }

  /** La ventana de abajo con lo que se cuenta. */
  describe(text: string | null): void {
    for (const o of this.shown) o.destroy();
    this.shown = [];
    if (text === null) return;
    const bar = (y: number, height: number, color: number): Phaser.GameObjects.Rectangle => this.add.rectangle(0, WINDOW.y + y, WIDTH, height, color).setOrigin(0);
    const lines = Math.min(TEXT_Y.length, text.split('\n').length);
    this.shown = [
      bar(0, WINDOW.height, COLORS.edge), bar(1, WINDOW.height - 2, COLORS.line), bar(2, WINDOW.height - 4, COLORS.band),
      new GbaText(this, 2, WINDOW.y + (TEXT_Y[lines - 1] ?? 0), text, LETTERS),
    ];
  }

  /** Espera a A (la siguiente) o B (dejarlo). */
  press(): Promise<RecapPress> {
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  /** Se van las bandas mientras vuelve el color y, al final, sale el cartel del mapa si se pide. */
  async close({ mapName }: { readonly mapName: boolean }): Promise<void> {
    this.describe(null);
    this.title?.setText('');
    await everyFrame(this, (frame) => {
      const { top, bottom } = bandsAt(frame + 1);
      this.bands[0]?.setSize(WIDTH, top);
      this.bands[1]?.setSize(WIDTH, bottom).setOrigin(0, 1);
      this.setGray(1 - Math.min(1, (frame + 1) / LEAVE.bands));
      return frame + 1 >= LEAVE.bands + LEAVE.wait;
    }).done;
    const { world, announce } = this.request;
    if (this.tint) world.cameras.main.postFX?.remove(this.tint as unknown as Phaser.FX.Controller);
    this.tint = null;
    if (mapName) announce();
    this.scene.stop();
  }

  /** Un botón: solo valen A y B. */
  private pressed(button: PadButton): void {
    if (button !== 'a' && button !== 'b') return;
    const waiting = this.waiting;
    this.waiting = [];
    for (const resolve of waiting) resolve(button === 'a' ? 'next' : 'stop');
  }

  /** Cuánto gris tiene el mapa. */
  private setGray(gray: number): void {
    this.tint?.set(grayMatrix(gray));
  }
}
