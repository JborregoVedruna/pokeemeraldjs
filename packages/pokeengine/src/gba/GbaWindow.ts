import Phaser from 'phaser';

/** Tamaño de una casilla del GBA. */
export const TILE = 8;

/** Ventana del original en casillas (WindowTemplate: tilemapLeft/Top, width, height). */
export interface WindowRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface GbaWindowOptions {
  /** 'std': marco de menú (el tipo elegido en OPCIONES); 'dialog': el del cuadro de diálogo; 'none': solo el fondo. */
  /** 'sign': el de los carteles (gSignpostWindow_Gfx). */
  readonly frame?: 'std' | 'dialog' | 'sign' | 'none';
  /** Color del fondo de la ventana (PIXEL_FILL(1) = blanco de std_menu.pal); -1 sin fondo. */
  readonly fill?: number;
  readonly depth?: number;
  /** Con `dialog`: otra hoja de casillas en vez de la del juego (la de la minería). */
  readonly skin?: string;
}

/** Tipo de marco de las ventanas (OPCIONES > MARCO, 1..20). */
let frameType = 1;
/** Elige el marco de las ventanas, del 1 al 20. */
export const setFrameType = (n: number): void => {
  frameType = Math.max(1, Math.min(20, Math.round(n)));
};
/** El marco elegido. */
export const getFrameType = (): number => frameType;

/** El fotograma de una casilla de esa hoja; lo crea si no existe. */
const tileFrame = (scene: Phaser.Scene, key: string, tile: number, columns: number): string => {
  const name = `t${tile}`;
  const texture = scene.textures.get(key);
  if (!texture.has(name)) texture.add(name, 0, (tile % columns) * TILE, Math.floor(tile / columns) * TILE, TILE, TILE);
  return name;
};

/**
 * Ventana del original: el fondo de la ventana y su marco alrededor (WindowFunc_DrawStandardFrame y
 * WindowFunc_DrawDialogueFrame de menu.c), dibujados con las casillas de graphics/text_window.
 */
export class GbaWindow extends Phaser.GameObjects.Container {
  constructor(scene: Phaser.Scene, readonly rect: WindowRect, options: GbaWindowOptions = {}) {
    super(scene, 0, 0);
    const { left, top, width, height } = rect;
    const fill = options.fill ?? 0xffffff;
    const kind = options.frame ?? 'std';
    if (fill >= 0) {
      // El cuadro de diálogo pinta también la columna de su izquierda (casilla 9 desde left - 1).
      const x0 = kind === 'dialog' ? left - 1 : left;
      const w = kind === 'dialog' ? width + 1 : width;
      this.add(scene.add.rectangle(x0 * TILE, top * TILE, w * TILE, height * TILE, fill).setOrigin(0));
    }
    if (kind === 'std') this.drawStd(left, top, width, height);
    else if (kind === 'dialog') this.drawDialog(left, top, width, height, options.skin);
    else if (kind === 'sign') this.drawSign(left, top, width, height);
    if (options.depth !== undefined) this.setDepth(options.depth);
    this.setScrollFactor(0);
    scene.add.existing(this);
  }

  /** Coordenadas en píxeles del interior (donde se escribe). */
  get inner(): { x: number; y: number; width: number; height: number } {
    return { x: this.rect.left * TILE, y: this.rect.top * TILE, width: this.rect.width * TILE, height: this.rect.height * TILE };
  }

  /** Pone una casilla del marco, quizá estirada o dada la vuelta. */
  private tile(key: string, columns: number, tile: number, tx: number, ty: number, w = 1, h = 1, flipY = false, flipX = false): void {
    if (!this.scene.textures.exists(key)) return;
    const frame = tileFrame(this.scene, key, tile, columns);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) this.add(this.scene.add.image((tx + x) * TILE, (ty + y) * TILE, key, frame).setOrigin(0).setFlip(flipX, flipY));
  }

  /** Dibuja el marco elegido en OPCIONES. */
  private drawStd(left: number, top: number, width: number, height: number): void {
    const key = `gba:frame:${frameType}`;
    const t = (tile: number, x: number, y: number, w = 1, h = 1) => this.tile(key, 3, tile, x, y, w, h);
    t(0, left - 1, top - 1);
    t(1, left, top - 1, width, 1);
    t(2, left + width, top - 1);
    t(3, left - 1, top, 1, height);
    t(5, left + width, top, 1, height);
    t(6, left - 1, top + height);
    t(7, left, top + height, width, 1);
    t(8, left + width, top + height);
  }

  /** WindowFunc_DrawSignFrame. */
  private drawSign(left: number, top: number, width: number, height: number): void {
    const t = (tile: number, x: number, y: number, w = 1, h = 1, flipX = false, flipY = false) => this.tile('gba:signpost', 5, tile, x, y, w, h, flipY, flipX);
    for (const flipY of [false, true]) {
      const y = flipY ? top + height : top - 1;
      t(0, left - 2, y, 1, 1, false, flipY);
      t(1, left - 1, y, 1, 1, false, flipY);
      t(4, left, y, width - 1, 1, false, flipY);
      t(1, left + width - 1, y, 1, 1, true, flipY);
      t(0, left + width, y, 1, 1, true, flipY);
    }
    t(2, left - 2, top, 1, height);
    t(3, left - 1, top, 1, height);
    t(3, left + width - 1, top, 1, height, true);
    t(2, left + width, top, 1, height, true);
  }

  /** WindowFunc_DrawDialogueFrame. `key`: otra hoja de casillas con la misma disposición (la de la minería). */
  private drawDialog(left: number, top: number, width: number, height: number, key = 'gba:message_box'): void {
    const t = (tile: number, x: number, y: number, w = 1, h = 1, flip = false) => this.tile(key, 7, tile, x, y, w, h, flip);
    t(1, left - 2, top - 1);
    t(3, left - 1, top - 1);
    t(4, left, top - 1, width - 1, 1);
    t(5, left + width - 1, top - 1);
    t(6, left + width, top - 1);
    t(7, left - 2, top, 1, height);
    t(10, left + width, top, 1, height);
    t(1, left - 2, top + height, 1, 1, true);
    t(3, left - 1, top + height, 1, 1, true);
    t(4, left, top + height, width - 1, 1, true);
    t(5, left + width - 1, top + height, 1, 1, true);
    t(6, left + width, top + height, 1, 1, true);
  }
}

/** Una ventana con su marco y su fondo. Sin opciones: blanca, con el marco elegido en OPCIONES. */
export const gbaWindow = (scene: Phaser.Scene, rect: WindowRect, options: GbaWindowOptions = {}): GbaWindow => new GbaWindow(scene, rect, options);
