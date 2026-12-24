import type Phaser from 'phaser';
import { hasText, text as tr } from '@pokejs/core';
import { GbaText, type TextColors } from '../../gba/GbaText';
import { Layer } from '../frameScreen';
import { everyFrame } from '../screenFx';
import { MENU_DEPTH, type MenuContext } from '../ui';
import type { MonColors } from './monText';

interface TextFill {
  readonly fg: number;
  readonly shadow: number;
  readonly fill: number;
}
type MonListColors = MonColors & { readonly fill: number };

/** Lo que exporta el pipeline (pokenav_screens.json). */
export interface PokenavData {
  readonly help: TextFill & { readonly line: number };
  readonly message: TextFill;
  readonly info: TextFill;
  readonly call: { readonly list: TextFill; readonly name: TextFill; readonly field: TextColors; readonly info: TextFill; readonly message: TextFill };
  readonly condition: { readonly text: TextColors; readonly male: TextColors; readonly female: TextColors; readonly list: MonListColors; readonly info: TextFill };
  readonly ribbons: {
    readonly list: MonListColors;
    readonly info: TextFill;
    readonly name: MonListColors;
    readonly index: TextFill;
    readonly description: TextFill;
    /** Las cintas en el orden en que se enseñan: su dibujo, su paleta (1 a 5) y si son de las de regalo. */
    readonly icons: readonly { readonly id: string; readonly icon: number; readonly palette: number; readonly gift: boolean }[];
  };
  /** Planos de las ciudades, por la casilla de la zona en la que está el cursor. */
  readonly cities: readonly { readonly section: string; readonly index: number; readonly image: string }[];
  /** FLAG_VISITED_* de cada ciudad. */
  readonly cityFlags: Readonly<Record<string, string>>;
  /** Zonas que no están en el mapa hasta tener su flag. */
  readonly hidden: Readonly<Record<string, string>>;
  readonly landmarks: readonly { readonly section: string; readonly index: number; readonly names: readonly { readonly text: string; readonly flag: string | null }[] }[];
  readonly layout: readonly (readonly string[])[];
}

/** Letreros de la izquierda: los de las pantallas y los de sus apartados. */
export type MainHeader = 'main_menu' | 'condition' | 'ribbons' | 'match_call' | 'region_map';
export type SubHeader = 'party' | 'search' | 'cool' | 'beauty' | 'cute' | 'smart' | 'tough';
export type HelpBar = 'none' | 'map_zoomed_out' | 'map_zoomed_in' | 'map_zoomed_out_canfly' | 'map_zoomed_in_canfly' | 'condition_mon_list' | 'condition_mon_status' | 'condition_markings' | 'mc_trainer_list' | 'mc_call_menu' | 'mc_check_page' | 'ribbons_mon_list' | 'ribbons_list' | 'ribbons_check';

/** Capas: la cabecera, la barra de ayuda y el icono que gira no se apagan con el fundido. */
export const DEPTH = { back: MENU_DEPTH, device: MENU_DEPTH + 1, sprites: MENU_DEPTH + 2, window: MENU_DEPTH + 4, text: MENU_DEPTH + 5, icons: MENU_DEPTH + 7, left: MENU_DEPTH + 8, fade: MENU_DEPTH + 100, header: MENU_DEPTH + 101 } as const;

const MAIN_HEADERS: Record<MainHeader, readonly string[]> = {
  main_menu: ['left_main_menu_0', 'left_main_menu_1'],
  condition: ['left_condition_0', 'left_condition_1'],
  ribbons: ['left_ribbons_0', 'left_ribbons_1'],
  match_call: ['left_match_call_0', 'left_match_call_1'],
  region_map: ['left_region_map_0', 'left_region_map_1', 'left_region_map_2'],
};
const SUB_HEADERS: readonly SubHeader[] = ['party', 'search', 'cool', 'beauty', 'cute', 'smart', 'tough'];
export const SHELL_IMAGES = ['header', ...Object.values(MAIN_HEADERS).flat(), ...SUB_HEADERS.map((s) => `left_${s}`)];

/** Movimiento del original en coma fija: `steps` pasos y, en el siguiente fotograma, la posición exacta. */
export const slide = (scene: Phaser.Scene, from: number, to: number, steps: number, place: (x: number) => void): Promise<void> => {
  const speed = Math.trunc((16 * (to - from)) / steps);
  place(from);
  return everyFrame(scene, (f) => {
    place(f < steps ? (16 * from + speed * (f + 1)) >> 4 : to);
    return f >= steps;
  }).done;
};

/**
 * Lo que no cambia de una pantalla a otra del POKéNAV (pokenav_main_menu.c): la cabecera, que sube y deja ver la barra de
 * ayuda, el icono que gira, los letreros de la izquierda y el fundido.
 */
export class PokenavShell {
  private readonly layer: Layer;
  private readonly bar: Phaser.GameObjects.Container;
  private readonly help: GbaText;
  private readonly icon: Phaser.GameObjects.Sprite;
  private readonly rect: Phaser.GameObjects.Rectangle;
  private readonly main: readonly [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
  private readonly sub: Phaser.GameObjects.Image;
  private scrollY = 0;

  constructor(readonly ctx: MenuContext, readonly data: PokenavData) {
    const { scene } = ctx;
    this.layer = new Layer(scene, 'pokenav', DEPTH.text);
    this.rect = this.layer.keep(scene.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.fade));
    // DrawHelpBar: 128×16 en la fila 22, con una línea más clara arriba.
    const { help } = data;
    this.help = new GbaText(scene, 8, 177, '', { colors: help });
    this.bar = this.layer.keep(scene.add.container(0, 0, [
      scene.add.image(0, 0, 'pokenav:header').setOrigin(0),
      scene.add.rectangle(8, 176, 128, 16, help.fill).setOrigin(0),
      scene.add.rectangle(8, 176, 128, 1, help.line).setOrigin(0),
      this.help,
    ]).setScrollFactor(0).setDepth(DEPTH.header).setVisible(false));
    if (!scene.anims.exists('pokenav:spin')) scene.anims.create({ key: 'pokenav:spin', frames: scene.anims.generateFrameNumbers('pokenav:nav_icon', { start: 0, end: 7 }), frameRate: 60 / 8, repeat: -1 });
    this.icon = this.layer.keep(scene.add.sprite(220, 12, 'pokenav:nav_icon', 0).setScrollFactor(0).setDepth(DEPTH.header).setVisible(false).play('pokenav:spin'));
    const hidden = (name: string): Phaser.GameObjects.Image => this.layer.image(name, 0, 0, DEPTH.left).setVisible(false);
    this.main = [hidden('left_main_menu_0'), hidden('left_main_menu_1')];
    this.sub = hidden('left_party');
  }

  /** Coloca la barra de arriba con su icono. */
  private placeBar(y: number): void {
    this.scrollY = y;
    this.bar.setY(-Math.floor(y));
    this.icon.setY(12 - Math.floor(y));
  }

  /** LoopedTask_SlideMenuHeaderUp y …Down: 32 píxeles, a uno y medio por fotograma. */
  slideHeader(direction: 'up' | 'down'): Promise<void> {
    const step = direction === 'up' ? 1.5 : -1.5;
    return everyFrame(this.ctx.scene, (f) => {
      if (direction === 'up' && f < 2) return false;
      this.placeBar(Math.max(0, Math.min(32, this.scrollY + step)));
      return this.scrollY === 0 || this.scrollY === 32;
    }).done;
  }

  /** Cambia la ayuda de abajo. */
  setHelp(text: HelpBar): void {
    this.help.setText(text !== 'none' && hasText(`pokenav.help.${text}`) ? tr(`pokenav.help.${text}`) : '');
  }

  /** El icono, para la pantalla de llamadas (GetSpinningPokenavSprite) o de vuelta a su sitio. */
  get spinner(): Phaser.GameObjects.Sprite {
    return this.icon;
  }
  /** Devuelve el icono que gira a su sitio. */
  resetSpinner(): void {
    this.icon.setPosition(220, 12 - Math.floor(this.scrollY)).setDepth(DEPTH.header).setVisible(true);
  }

  /** PokenavFadeScreen: a negro o desde negro, en 8 fotogramas; `all`, también la cabecera (al encenderlo y al apagarlo). */
  async fade(direction: 'in' | 'out', { all = false, frames = 8 } = {}): Promise<void> {
    if (all) this.rect.setDepth(DEPTH.header + 1);
    this.bar.setVisible(true);
    this.icon.setVisible(true);
    const [from, to] = direction === 'in' ? [1, 0] : [0, 1];
    await everyFrame(this.ctx.scene, (f) => {
      this.rect.setAlpha(from + ((to - from) * (f + 1)) / frames);
      return f >= frames - 1;
    }).done;
    if (direction === 'in') this.rect.setDepth(DEPTH.fade);
  }

  /** ShowLeftHeaderGfx: el letrero entra por la izquierda o, en el mapa, por la derecha. */
  showMain(name: MainHeader, { right = false, zoomed = false, top }: { readonly right?: boolean; readonly zoomed?: boolean; readonly top?: number } = {}): Promise<void> {
    const parts = MAIN_HEADERS[name];
    this.main[0].setTexture(`pokenav:${parts[0]}`);
    this.setZoomed(name, zoomed);
    return this.moveMain(right ? 256 : -96, right ? 160 : 32, top ?? (right ? 16 : 48), name);
  }
  /** UpdateRegionMapRightHeaderTiles: "FULL VIEW" o "ZOOM VIEW". */
  setZoomed(name: MainHeader, zoomed: boolean): void {
    const parts = MAIN_HEADERS[name];
    this.main[1].setTexture(`pokenav:${parts[zoomed ? 2 : 1] ?? parts[1]}`);
  }
  /** Desliza la cabecera grande. */
  private moveMain(from: number, to: number, y: number, name: MainHeader): Promise<void> {
    const gap = name === 'region_map' ? 56 : 64;
    return slide(this.ctx.scene, from, to, 12, (x) => this.main.forEach((image, i) => image.setPosition(x + i * gap, y).setVisible(x >= -16 && x <= 256)));
  }
  /** Se lleva la cabecera grande. */
  hideMain(name: MainHeader): Promise<void> {
    return this.moveMain(32, -96, this.main[0].y, name);
  }
  /** Trae la cabecera pequeña, por la izquierda o por la derecha. */
  showSub(name: SubHeader, { right = false, top = 48 } = {}): Promise<void> {
    this.sub.setTexture(`pokenav:left_${name}`);
    return this.moveSub(right ? 256 : -96, right ? 192 : 16, top + 18);
  }
  /** Desliza la cabecera pequeña. */
  private moveSub(from: number, to: number, y: number): Promise<void> {
    return slide(this.ctx.scene, from, to, 12, (x) => this.sub.setPosition(x + 16, y).setVisible(x >= -16 && x <= 256));
  }
  /** Se lleva la cabecera pequeña. */
  hideSub(right = false): Promise<void> {
    return this.moveSub(right ? 192 : 16, right ? 256 : -96, this.sub.y);
  }
  /** SetLeftHeaderSpritesInvisibility */
  clearLeft(): void {
    this.main.forEach((m) => m.setVisible(false));
    this.sub.setVisible(false);
  }

  /** Quita el PokéNav. */
  destroy(): void {
    this.layer.destroy();
  }
}
