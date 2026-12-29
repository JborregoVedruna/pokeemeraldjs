import { text as tr, type PhotoAlbumController } from '@pokejs/core';
import type Phaser from 'phaser';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { enterHelp } from '../help/enterHelp';
import type { PadButton } from '../input/VirtualPad';
import { Layer } from '../menus/frameScreen';
import { everyFrame } from '../menus/screenFx';
import { DialogMenu } from './DialogMenu';
import type { GameCornerHost } from './GameCorner';

/** Las capas: el papel, las fotos, el cursor, los avisos y el telón. */
const BACK = DEPTH.ui + 60;
const [ICONS, CURSOR, MESSAGE, CURTAIN] = [BACK + 1, BACK + 2, BACK + 3, BACK + 8] as const;
/** Dónde va cada foto en la libreta: las columnas, con el lomo en medio, y las filas. Miden 40 puntos. */
const COLUMNS = [24, 72, 128, 176] as const;
const ROWS = [8, 48, 88] as const;
const ICON = 40;
/** Las fotos de una hoja, y las que hay en cada una de sus dos páginas. */
const [PER_SHEET, PER_PAGE] = [12, 6] as const;
/** Las cifras de las dos páginas, en las esquinas de abajo. */
const NUMBERS = [[15, 123], [215, 123]] as const;
/** La ventana de los avisos, en casillas. */
const NOTICE = { left: 1, top: 15, width: 28, height: 4 } as const;
/** Las esquinas del visor: a qué distancia del borde van y lo que miden sus lados. */
const FINDER = { margin: 12, length: 18, line: 2 } as const;
/** Los tiempos, en fotogramas: antes y después del disparo, y lo que tarda en cerrarse el objetivo. */
const TIME = { wait: 30, shutter: 6, fade: 16 } as const;
/** El color del cursor. */
const CURSOR_COLOR = 0xf83800;
/** Hacia dónde mira la cámara desde el jugador, en puntos: al centro del grupo. */
export const PHOTO_CENTER = { x: 16, y: -8 } as const;

/** Dónde cae una foto: su columna y su fila en la hoja (sPhotoAlbumSlotGridPositions: primero toda la página de la izquierda). */
export const photoCell = (index: number): readonly [column: number, row: number] => {
  const at = index % PER_SHEET;
  return [Math.floor(at / PER_PAGE) * 2 + (at % 2), Math.floor((at % PER_PAGE) / 2)];
};
/** La foto que hay en una casilla de una hoja. */
const photoAt = (sheet: number, column: number, row: number): number => sheet * PER_SHEET + Math.floor(column / 2) * PER_PAGE + row * 2 + (column % 2);

/** Las fotos a las que se puede ir por los lados: la de la columna `column` o, si se sale de la hoja, la de la de al lado. */
const aside = (sheet: number, column: number, row: number): readonly number[] => {
  if (column < 0) return sheet > 0 ? [photoAt(sheet - 1, COLUMNS.length - 1, row)] : [];
  // En la hoja siguiente puede no haber tantas filas: entonces, a la primera.
  return column < COLUMNS.length ? [photoAt(sheet, column, row)] : [photoAt(sheet + 1, 0, row), photoAt(sheet + 1, 0, 0)];
};

/** Adónde va el cursor. Por los lados se pasa de hoja; arriba y abajo se da la vuelta. Solo se puede ir a donde hay foto. */
export const movePhotoCursor = (index: number, button: PadButton, count: number): number => {
  const [column, row] = photoCell(index);
  const sheet = Math.floor(index / PER_SHEET);
  // La que toca y, si ahí no hay foto, las siguientes en la misma dirección.
  const tries = button === 'up' || button === 'down'
    ? [1, 2].map((n) => photoAt(sheet, column, (row + (button === 'up' ? ROWS.length - n : n)) % ROWS.length))
    : aside(sheet, column + (button === 'left' ? -1 : 1), row);
  return tries.find((i) => i < count) ?? index;
};

/** Los botones que se pulsan en estas pantallas, en orden, y los fotogramas que pasan. */
export class Keys {
  private readonly queue: PadButton[] = [];
  /** Se queda con los botones del juego. */
  constructor(readonly host: GameCornerHost) {
    host.setCapture((button) => {
      this.queue.push(button);
      return true;
    });
  }
  /** Fotogramas hasta que se cumpla. */
  frames(until: (age: number) => boolean): Promise<void> {
    return everyFrame(this.host.scene, (age) => until(age + 1)).done;
  }
  /** El siguiente botón de la cola, si hay. */
  take(): PadButton | null {
    return this.queue.shift() ?? null;
  }
  /** Espera a uno de esos botones; lo pulsado antes no cuenta. */
  async next(accept: readonly PadButton[]): Promise<PadButton> {
    this.queue.length = 0;
    let found: PadButton | undefined;
    await this.frames(() => {
      const button = this.queue.shift();
      if (button && accept.includes(button)) found = button;
      return found !== undefined;
    });
    return found as PadButton;
  }
  /** Lleva los botones a un menú hasta que se elige. */
  async menu(menu: DialogMenu): Promise<number> {
    let answer: number | null = null;
    void menu.done.then((index) => { answer = index; });
    this.queue.length = 0;
    await this.frames(() => {
      const button = this.queue.shift();
      if (button && answer === null) menu.handle(button);
      return answer !== null;
    });
    return answer ?? -1;
  }
}

/** Una ventana con texto abajo; devuelve cómo quitarla. */
const notice = (scene: Phaser.Scene, value: string): (() => void) => {
  const parts = [new GbaWindow(scene, NOTICE, { depth: MESSAGE }), new GbaText(scene, NOTICE.left * 8, NOTICE.top * 8 + 1, value, { colors: TEXT_COLORS.dark }).setDepth(MESSAGE + 1).setScrollFactor(0)];
  return () => { for (const part of parts) part.destroy(); };
};

/** Lo que tapa la pantalla de negro. */
export const curtainOf = (scene: Phaser.Scene, alpha: number): Phaser.GameObjects.Rectangle =>
  scene.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0, alpha).setOrigin(0).setScrollFactor(0).setDepth(CURTAIN);

/** El álbum abierto (photo_album_app.c). */
class PhotoAlbum {
  private readonly layer: Layer;
  private readonly icons: Phaser.GameObjects.Image[];
  private readonly numbers: GbaText[];
  private readonly arrows: { readonly left: ScrollArrow; readonly right: ScrollArrow };
  private readonly cursor: Phaser.GameObjects.Rectangle;
  /** La foto que se está cambiando de sitio, señalada aparte. */
  private readonly mark: Phaser.GameObjects.Rectangle;
  private readonly keys: Keys;

  /** Pone la libreta por la hoja de la foto `at`. */
  constructor(private readonly host: GameCornerHost, private readonly album: PhotoAlbumController, private at: number) {
    const { scene } = host;
    this.keys = new Keys(host);
    this.layer = new Layer(scene, 'photos', ICONS + 0.5);
    this.layer.image('page', 0, 0, BACK, 0);
    // Los doce huecos de una hoja, las cifras de sus páginas y las flechas para pasarla.
    this.icons = Array.from({ length: PER_SHEET }, (_, i) => {
      const [column, row] = photoCell(i);
      return this.layer.image('icons', COLUMNS[column] ?? 0, ROWS[row] ?? 0, ICONS, 0);
    });
    this.numbers = NUMBERS.map(([x, y]) => this.layer.text('', x, y, { font: 'small', colors: TEXT_COLORS.dark }));
    this.arrows = { left: this.layer.keep(new ScrollArrow(scene, 5, 70, 'left', CURSOR)), right: this.layer.keep(new ScrollArrow(scene, 235, 70, 'right', CURSOR)) };
    /** Un marco del tamaño de una foto. */
    const frame = (color: number): Phaser.GameObjects.Rectangle => this.layer.keep(scene.add.rectangle(0, 0, ICON, ICON - 6).setOrigin(0).setStrokeStyle(2, color).setScrollFactor(0).setDepth(CURSOR));
    this.mark = frame(0x3868f8).setVisible(false);
    this.cursor = frame(CURSOR_COLOR);
    this.draw();
  }

  /** Quita la pantalla y devuelve los botones. */
  destroy(): void {
    this.host.setCapture(null);
    this.layer.destroy();
  }

  /** Mira el álbum hasta que se elige una foto para verla (su número) o se cierra (`null`). */
  async run(): Promise<number | null> {
    for (;;) {
      if (this.album.photos().length === 0) return null;
      const button = await this.keys.next(['a', 'b', 'up', 'down', 'left', 'right']);
      if (button === 'b') return null;
      if (button !== 'a') {
        this.move(button);
        continue;
      }
      // Lo que se sabe de la foto, y qué hacer con ella.
      const choice = await this.choose(this.album.photos()[this.at]?.caption ?? '', ['view', 'move', 'delete', 'cancel']);
      if (choice === 0) return this.at;
      if (choice === 1) await this.swap();
      if (choice === 2) await this.remove();
    }
  }

  /** Cambia la foto por otra: se señala la primera y se elige la segunda. */
  private async swap(): Promise<void> {
    const from = this.at;
    const place = (): unknown => this.mark.setPosition(this.cursor.x, this.cursor.y).setVisible(Math.floor(from / PER_SHEET) === Math.floor(this.at / PER_SHEET));
    place();
    // El aviso taparía la última fila: se lee y se quita.
    await this.tell('switchWith');
    for (;;) {
      const button = await this.keys.next(['a', 'b', 'up', 'down', 'left', 'right']);
      if (button === 'a' || button === 'b') {
        this.mark.setVisible(false);
        if (button === 'b' || from === this.at) return;
        this.album.swap(from, this.at);
        this.draw();
        return this.tell('switched');
      }
      this.move(button);
      this.mark.setVisible(Math.floor(from / PER_SHEET) === Math.floor(this.at / PER_SHEET));
    }
  }

  /** Borra la foto, si se confirma. */
  private async remove(): Promise<void> {
    if (await this.choose(tr('photos.askDelete'), ['yes', 'no']) !== 0) return;
    this.album.remove(this.at);
    this.at = Math.max(0, Math.min(this.at, this.album.photos().length - 1));
    this.draw();
  }

  /** Mueve el cursor. */
  private move(button: PadButton): void {
    const next = movePhotoCursor(this.at, button, this.album.photos().length);
    if (next === this.at) return;
    this.at = next;
    this.sound();
    this.draw();
  }

  /** Dibuja la hoja del cursor. */
  private draw(): void {
    const photos = this.album.photos();
    const sheet = Math.floor(this.at / PER_SHEET);
    // El primer dibujo de la tira es el hueco vacío.
    this.icons.forEach((icon, i) => {
      const photo = photos[sheet * PER_SHEET + i];
      icon.setFrame(photo ? photo.icon + 1 : 0);
    });
    this.numbers.forEach((number, i) => number.setText(String(sheet * 2 + i + 1)));
    this.arrows.left.setVisible(sheet > 0);
    this.arrows.right.setVisible((sheet + 1) * PER_SHEET < photos.length);
    const [column, row] = photoCell(this.at);
    this.cursor.setPosition(COLUMNS[column] ?? 0, (ROWS[row] ?? 0) + 1).setVisible(photos.length > 0);
  }

  /** Dice algo hasta que se pulsa un botón. */
  private async tell(id: string): Promise<void> {
    const close = notice(this.host.scene, tr(`photos.${id}`));
    await this.keys.next(['a', 'b']);
    close();
  }

  /** Un texto con sus opciones encima. Devuelve cuál (con B, -1). */
  private async choose(value: string, options: readonly string[]): Promise<number> {
    const close = notice(this.host.scene, value);
    const items = options.map((id) => tr(id === 'yes' ? 'gText_Yes' : id === 'no' ? 'gText_No' : `photos.${id}`));
    const [width, height] = [DialogMenu.widthFor(items), items.length * 2];
    const answer = await this.keys.menu(new DialogMenu(this.host.scene, items, { left: 29 - width, top: 13 - height, width, height }, MESSAGE + 2, true, 0, () => this.sound()));
    close();
    return answer;
  }

  /** El ruido de los menús. */
  private sound(): void {
    this.host.audio()?.playSound('SE_SELECT');
  }
}

/** Abre el álbum desde negro y lo cierra a negro. */
export const openPhotoAlbum = async (host: GameCornerHost, album: PhotoAlbumController, at: number): Promise<number | null> => {
  const { scene } = host;
  await host.loadOnce(() => {
    if (!scene.textures.exists('photos:page')) scene.load.image('photos:page', `${host.assetsBase}photos/page.png`);
    if (!scene.textures.exists('photos:icons')) scene.load.spritesheet('photos:icons', `${host.assetsBase}photos/icons.png`, { frameWidth: ICON, frameHeight: ICON });
  });
  const leaveHelp = enterHelp(scene, { place: () => null });
  const screen = new PhotoAlbum(host, album, at);
  // La cámara deja de estar en negro con el telón ya puesto.
  const curtain = curtainOf(scene, 1);
  scene.cameras.main.resetFX();
  /** El telón, que se abre o se cierra. */
  const fade = (open: boolean): Promise<void> => everyFrame(scene, (age) => {
    curtain.setAlpha(open ? 1 - (age + 1) / TIME.fade : (age + 1) / TIME.fade);
    return age + 1 >= TIME.fade;
  }).done;
  try {
    await fade(true);
    const picked = await screen.run();
    await fade(false);
    // Se queda en negro para lo que venga detrás.
    scene.cameras.main.fadeOut(0);
    return picked;
  } finally {
    leaveHelp();
    screen.destroy();
    curtain.destroy();
  }
};

/** Las cuatro esquinas y la cruz del visor de la cámara (camera_viewfinder.png), en blanco. */
const viewfinder = (scene: Phaser.Scene): Phaser.GameObjects.Graphics => {
  const { margin, length, line } = FINDER;
  const drawing = scene.add.graphics().setScrollFactor(0).setDepth(MESSAGE).fillStyle(0xffffff, 1);
  for (const [x, dx] of [[margin, 1], [SCREEN_WIDTH - margin, -1]] as const) for (const [y, dy] of [[margin, 1], [SCREEN_HEIGHT - margin, -1]] as const) {
    // Cada esquina, con su lado tumbado y su lado de pie.
    drawing.fillRect(dx > 0 ? x : x - length, dy > 0 ? y : y - line, length, line).fillRect(dx > 0 ? x : x - line, dy > 0 ? y : y - length, line, length);
  }
  return drawing.fillRect(SCREEN_WIDTH / 2 - 6, SCREEN_HEIGHT / 2, 13, 1).fillRect(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2 - 6, 1, 13);
};

/** Una foto con su escena ya puesta: se hace (`shutter`) o se mira hasta que se pulsa algo. Empieza y acaba en negro. */
export const showPhoto = async (host: GameCornerHost, { shutter, caption, many }: { readonly shutter?: string; readonly caption?: string; readonly many?: boolean }): Promise<number> => {
  const { scene } = host;
  const leaveHelp = enterHelp(scene, { place: () => null });
  const keys = new Keys(host);
  const curtain = curtainOf(scene, 1);
  scene.cameras.main.resetFX();
  /** El telón, en tantos fotogramas. */
  const fade = (open: boolean, frames: number): Promise<void> => keys.frames((age) => {
    curtain.setAlpha(open ? 1 - age / frames : age / frames);
    return age >= frames;
  });
  try {
    if (shutter !== undefined) {
      const finder = viewfinder(scene);
      await fade(true, TIME.fade);
      // Medio segundo para posar, el disparo (el objetivo se cierra y se abre) y otro medio.
      await keys.frames((age) => age >= TIME.wait);
      host.audio()?.playSound(shutter);
      await fade(false, TIME.shutter);
      await fade(true, TIME.shutter);
      await keys.frames((age) => age >= TIME.wait);
      await fade(false, TIME.fade);
      finder.destroy();
      return 0;
    }
    const close = notice(scene, caption ?? '');
    const arrows = many ? [new ScrollArrow(scene, 6, 60, 'left', MESSAGE), new ScrollArrow(scene, SCREEN_WIDTH - 6, 60, 'right', MESSAGE)] : [];
    await fade(true, TIME.fade);
    const button = await keys.next(['a', 'b', ...(many ? (['left', 'right'] as const) : [])]);
    await fade(false, TIME.fade);
    close();
    for (const arrow of arrows) arrow.destroy();
    return button === 'left' ? -1 : button === 'right' ? 1 : 0;
  } finally {
    // La cámara se queda en negro, y los botones vuelven al juego.
    scene.cameras.main.fadeOut(0);
    curtain.destroy();
    host.setCapture(null);
    leaveHelp();
  }
};
