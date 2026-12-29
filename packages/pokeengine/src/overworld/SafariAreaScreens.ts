/** Las dos pantallas de la Zona Safari a gusto del jugador: el tablero para cambiar las zonas y la lista de objetos que se pueden poner. */
import { text as tr, type AreaBoardController, type AreaObjectsController } from '@pokejs/core';
import type Phaser from 'phaser';
import { DEPTH } from '../constants';
import { TEXT_COLORS, type GbaText } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import { enterHelp } from '../help/enterHelp';
import type { PadButton } from '../input/VirtualPad';
import { Layer } from '../menus/frameScreen';
import { DialogMenu } from './DialogMenu';
import type { GameCornerHost } from './GameCorner';
import { Keys, curtainOf } from './PhotoScreens';

/** Las capas: el fondo, las miniaturas, el cursor, los avisos y los menús. */
const BACK = DEPTH.ui + 60;
const [ITEMS, CURSOR, NOTICE, MENU] = [BACK + 1, BACK + 2, BACK + 4, BACK + 6] as const;
/** Los seis huecos de un tablero: sus columnas, y el centro del primero y lo que hay de uno a otro en cada fondo. */
const GRID = { columns: 3, spots: 6, board: { x: 48, y: 56, right: 72, down: 72 }, wood: { x: 40, y: 56, right: 80, down: 72 } } as const;
/** El rótulo de arriba: dónde va el nombre, la página del tablero de madera y las cuentas de objetos, con el color de cada clase. */
const HEAD = { x: 4, y: 1, page: 110, counts: 104, step: 27, colors: [0x78d060, 0x207838, 0xb07050, 0x58a8f8, 0xc8c8c8] } as const;
/** La lista: dónde empieza, lo que baja cada renglón y cuántos caben; el dibujo del elegido y el recuadro de lo que se dice de él. */
const LIST = { x: 20, y: 8, line: 16, rows: 6, picture: [214, 56], about: [8, 106], arrow: 94 } as const;
const ABOUT = { left: 0, top: 13, width: 30, height: 7 } as const;
/** La ventana de los avisos, en casillas. */
const WINDOW = { left: 1, top: 15, width: 28, height: 4 } as const;
const [FADE, ARROWS] = [16, ['up', 'down', 'left', 'right']] as const;
const CURSOR_COLOR = 0xf83800;

/** Adónde va el cursor por los seis huecos: da la vuelta por los cuatro lados. */
export const moveAreaCursor = (at: number, button: PadButton): number => {
  const [column, row] = [at % GRID.columns, Math.floor(at / GRID.columns)];
  if (button === 'up' || button === 'down') return (1 - row) * GRID.columns + column;
  return row * GRID.columns + ((column + (button === 'left' ? GRID.columns - 1 : 1)) % GRID.columns);
};

/** Lo que comparten las dos pantallas: su capa, los botones, los avisos y los menús. */
abstract class AreaScreen {
  protected readonly layer: Layer;

  /** Pone el fondo. */
  constructor(protected readonly host: GameCornerHost, protected readonly keys: Keys, backdrop: string) {
    this.layer = new Layer(host.scene, 'safari', MENU - 0.5);
    this.layer.image(backdrop, 0, 0, BACK, 0);
  }

  /** Quita la pantalla. */
  destroy(): void {
    this.layer.destroy();
  }

  /** El ruido de los menús. */
  protected sound(): void {
    this.host.audio()?.playSound('SE_SELECT');
  }

  /** Enseña un aviso abajo mientras dura `body`, y lo quita. */
  protected async saying<T>(value: string, body: () => Promise<T>): Promise<T> {
    const shown = new Layer(this.host.scene, 'safari', NOTICE + 1);
    shown.keep(new GbaWindow(this.host.scene, WINDOW, { depth: NOTICE }));
    shown.text(value, WINDOW.left * 8, WINDOW.top * 8 + 1, { colors: TEXT_COLORS.dark });
    try {
      return await body();
    } finally {
      shown.destroy();
    }
  }

  /** Un menú a la derecha, encima del aviso. Devuelve el puesto elegido; con B, -1. */
  protected menu(items: readonly string[]): Promise<number> {
    const [width, height] = [DialogMenu.widthFor(items), items.length * 2];
    return this.keys.menu(new DialogMenu(this.host.scene, items, { left: 28 - width, top: 13 - height, width, height }, MENU, true, 0, () => this.sound()));
  }

  /** Una pregunta de sí o no. */
  protected async sure(question: string): Promise<boolean> {
    return this.saying(question, async () => (await this.menu([tr('gText_Yes'), tr('gText_No')])) === 0);
  }

  /** Un marco del tamaño de una miniatura. */
  protected frame(width: number, height: number, color: number): Phaser.GameObjects.Rectangle {
    return this.layer.keep(this.host.scene.add.rectangle(0, 0, width, height).setStrokeStyle(2, color).setDepth(CURSOR).setScrollFactor(0));
  }
}

/** Seis miniaturas de zonas con un cursor. */
abstract class AreaGrid extends AreaScreen {
  protected readonly icons: readonly Phaser.GameObjects.Image[];
  protected readonly cursor: Phaser.GameObjects.Rectangle;
  protected readonly name: GbaText;

  /** Pone las miniaturas en los huecos de ese fondo. */
  constructor(host: GameCornerHost, keys: Keys, protected readonly board: AreaBoardController, protected readonly place: 'board' | 'wood', protected at: number) {
    super(host, keys, place);
    this.icons = Array.from({ length: GRID.spots }, (_, i) => this.layer.image('areas', ...this.spot(i), ITEMS));
    this.cursor = this.frame(66, 66, CURSOR_COLOR);
    this.name = this.layer.text('', HEAD.x, HEAD.y, { colors: TEXT_COLORS.white });
  }

  /** El centro de un hueco. */
  protected spot(i: number): readonly [number, number] {
    const { x, y, right, down } = GRID[this.place];
    return [x + (i % GRID.columns) * right, y + Math.floor(i / GRID.columns) * down];
  }

  /** Pone unas zonas en los huecos, el cursor en su sitio y el nombre de la que señala. */
  protected show(areas: readonly number[]): void {
    this.icons.forEach((icon, i) => icon.setFrame(areas[i] ?? 0));
    this.cursor.setPosition(...this.spot(this.at));
    this.name.setText(this.board.kinds[areas[this.at] ?? 0] ?? '');
  }
}

/** Las doce zonas, en dos páginas de seis: se elige la que se pone. */
class AreaPicker extends AreaGrid {
  private page: number;
  private readonly number: GbaText;

  /** Se abre por la que hay puesta. */
  constructor(host: GameCornerHost, keys: Keys, board: AreaBoardController, current: number) {
    super(host, keys, board, 'wood', current % GRID.spots);
    this.page = Math.floor(current / GRID.spots);
    this.number = this.layer.text('', HEAD.page, HEAD.y - 1, { colors: TEXT_COLORS.dark });
    this.draw();
  }

  /** Cuántas páginas hay. */
  private get pages(): number {
    return Math.ceil(this.board.kinds.length / GRID.spots);
  }

  /** Dibuja la página. */
  private draw(): void {
    this.show(Array.from({ length: GRID.spots }, (_, i) => this.page * GRID.spots + i));
    this.number.setText(`${this.page + 1}/${this.pages}`);
  }

  /** La zona elegida, o `null` si se vuelve atrás. */
  async run(): Promise<number | null> {
    for (;;) {
      const button = await this.keys.next(['a', 'b', ...ARROWS]);
      this.sound();
      if (button === 'a') return this.page * GRID.spots + this.at;
      if (button === 'b') return null;
      const column = this.at % GRID.columns;
      // Por los lados se pasa de página.
      if ((button === 'right' && column === GRID.columns - 1) || (button === 'left' && column === 0)) this.page = (this.page + 1) % this.pages;
      this.at = moveAreaCursor(this.at, button);
      this.draw();
    }
  }
}

/** Las seis zonas puestas: se cambia una por otra, o dos de sitio. */
class AreaBoard extends AreaGrid {
  private readonly counts: readonly GbaText[];
  /** La que se está cambiando de sitio, señalada aparte. */
  private readonly mark: Phaser.GameObjects.Rectangle;

  /** Pone el tablero con el cursor en `at`. */
  constructor(host: GameCornerHost, keys: Keys, board: AreaBoardController, at: number) {
    super(host, keys, board, 'board', at);
    this.mark = this.frame(66, 66, 0xffffff).setVisible(false);
    // Las cuentas de objetos, cada una con el color de su clase: solo cuando ya se pueden poner.
    this.counts = board.counts(at) === null ? [] : HEAD.colors.map((color, i) => {
      const x = HEAD.counts + i * HEAD.step;
      this.layer.keep(host.scene.add.rectangle(x, HEAD.y + 8, 7, 7, color).setStrokeStyle(1, 0xffffff).setDepth(ITEMS).setScrollFactor(0));
      return this.layer.text('', x + 6, HEAD.y, { colors: TEXT_COLORS.white });
    });
    this.draw();
  }

  /** Dibuja las zonas como están. */
  private draw(): void {
    this.show(this.board.areas());
    const counts = this.board.counts(this.at) ?? [];
    this.counts.forEach((shown, i) => shown.setText(String(counts[i] ?? 0)));
  }

  /** Mueve el cursor hasta que se pulsa A (devuelve si ha sido A) o B. */
  private async choose(): Promise<boolean> {
    for (;;) {
      const button = await this.keys.next(['a', 'b', ...ARROWS]);
      this.sound();
      if (button === 'a' || button === 'b') return button === 'a';
      this.at = moveAreaCursor(this.at, button);
      this.draw();
    }
  }

  /** Qué hueco se quiere cambiar por otra zona; `null`, se sale. */
  async run(): Promise<number | null> {
    for (;;) {
      if (!(await this.choose())) return null;
      const choice = await this.saying(tr('safariBoard.what'), () => this.menu(['swap', 'sort', 'quit'].map((id) => tr(`safariBoard.${id}`))));
      // Al cambiarla se van los objetos que tenga: se avisa.
      const objects = (this.board.counts(this.at) ?? []).some((n) => n > 0);
      if (choice === 0 && (!objects || (await this.sure(tr('safariBoard.removed'))))) return this.at;
      if (choice === 1) await this.sort();
      if (choice === 2) return null;
    }
  }

  /** Cambia dos zonas de sitio, con sus objetos. */
  private async sort(): Promise<void> {
    const from = this.at;
    this.mark.setPosition(...this.spot(from)).setVisible(true);
    const chosen = await this.choose();
    this.mark.setVisible(false);
    if (chosen && this.at !== from) this.board.swap(from, this.at);
    // Si se deja, el cursor vuelve a donde estaba.
    if (!chosen) this.at = from;
    this.draw();
  }
}

/** La lista de objetos: a la izquierda los nombres, a la derecha el dibujo del señalado y abajo lo que se dice de él. */
class ObjectList extends AreaScreen {
  private readonly names: readonly GbaText[];
  private readonly picture: Phaser.GameObjects.Image;
  private readonly about: GbaText;
  private readonly hand: GbaText;
  private readonly arrows: { readonly up: ScrollArrow; readonly down: ScrollArrow };
  private at = 0;
  private top = 0;

  /** Pone la lista por el primero. */
  constructor(host: GameCornerHost, keys: Keys, private readonly list: AreaObjectsController) {
    super(host, keys, 'list');
    const { scene } = host;
    this.names = Array.from({ length: LIST.rows }, (_, i) => this.layer.text('', LIST.x, LIST.y + i * LIST.line, { colors: TEXT_COLORS.dark }));
    this.hand = this.layer.text('▶', LIST.x - 10, LIST.y, { colors: TEXT_COLORS.dark });
    this.picture = this.layer.keep(scene.add.image(LIST.picture[0], LIST.picture[1], '__DEFAULT').setDepth(ITEMS).setScrollFactor(0));
    this.layer.keep(scene.add.rectangle(ABOUT.left * 8, ABOUT.top * 8, ABOUT.width * 8, ABOUT.height * 8, 0xf8f8f8).setOrigin(0).setStrokeStyle(2, 0xa85030).setDepth(ITEMS).setScrollFactor(0));
    this.about = this.layer.text('', LIST.about[0], LIST.about[1], { colors: TEXT_COLORS.dark });
    this.arrows = { up: this.layer.keep(new ScrollArrow(scene, LIST.arrow, LIST.y, 'up', CURSOR)), down: this.layer.keep(new ScrollArrow(scene, LIST.arrow, LIST.y + LIST.rows * LIST.line, 'down', CURSOR)) };
    this.draw();
  }

  /** Cuántos renglones hay: los objetos y el de volver. */
  private get rows(): number {
    return this.list.objects.length + 1;
  }

  /** Dibuja la parte de la lista que se ve. */
  private draw(): void {
    this.names.forEach((line, i) => line.setText(this.list.objects[this.top + i]?.name ?? (this.top + i === this.list.objects.length ? tr('safariBoard.back') : '')));
    this.hand.setPosition(LIST.x - 10, LIST.y + (this.at - this.top) * LIST.line);
    const chosen = this.list.objects[this.at];
    if (chosen) this.picture.setTexture(`safari:${chosen.look.image}`, 0);
    this.picture.setVisible(chosen !== undefined);
    // En el de volver se dice cuántos caben todavía.
    this.about.setText(chosen?.about ?? tr('safariList.left', { STR_VAR_1: String(this.list.left) }));
    this.arrows.up.sprite.setVisible(this.top > 0);
    this.arrows.down.sprite.setVisible(this.top + LIST.rows < this.rows);
  }

  /** El objeto que se pone, o `null`. */
  async run(): Promise<number | null> {
    for (;;) {
      const button = await this.keys.next(['a', 'b', 'up', 'down']);
      this.sound();
      const chosen = this.list.objects[this.at];
      if (button === 'b' || (button === 'a' && !chosen)) return null;
      if (button === 'a' && chosen) {
        // El aviso va encima de la explicación. Si no se puede poner aquí, se dice por qué.
        this.about.setText('');
        if (chosen.problem) await this.saying(tr(`safariList.${chosen.problem}`), () => this.keys.next(['a', 'b']));
        else if (await this.sure(tr('safariList.place', { STR_VAR_1: chosen.name }))) return chosen.id;
        this.draw();
        continue;
      }
      this.at = (this.at + (button === 'up' ? this.rows - 1 : 1)) % this.rows;
      // La ventana sigue al cursor.
      this.top = Math.min(this.at, Math.max(this.top, this.at - LIST.rows + 1));
      this.draw();
    }
  }
}

/** Abre una de estas pantallas con la del juego en negro: `body` recibe los botones y cómo pasar de una a otra con el telón. */
const opened = async <T>(host: GameCornerHost, images: () => void, body: (keys: Keys, show: <S extends AreaScreen | null>(next: () => S) => Promise<S>) => Promise<T>): Promise<T> => {
  const { scene } = host;
  await host.loadOnce(images);
  const leaveHelp = enterHelp(scene, { place: () => null });
  const keys = new Keys(host);
  // La cámara deja de estar en negro con el telón ya puesto.
  const curtain = curtainOf(scene, 1);
  scene.cameras.main.resetFX();
  let current: AreaScreen | null = null;
  /** Mueve el telón hasta dejarlo abierto o cerrado, si no lo está ya. */
  const fade = async (to: number): Promise<void> => {
    const from = curtain.alpha;
    if (from !== to) await keys.frames((age) => {
      curtain.setAlpha(from + ((to - from) * age) / FADE);
      return age >= FADE;
    });
  };
  try {
    return await body(keys, async (next) => {
      await fade(1);
      current?.destroy();
      const shown = next();
      current = shown;
      // Al acabar se queda en negro: lo quita el guion.
      if (shown) await fade(0);
      return shown;
    });
  } finally {
    // Se queda en negro, y los botones vuelven al juego.
    scene.cameras.main.fadeOut(0);
    host.setCapture(null);
    leaveHelp();
    curtain.destroy();
  }
};

/** El tablero de las zonas (safari_area_customizer), hasta que se sale. Se abre y se cierra en negro. */
export const openAreaBoard = (host: GameCornerHost, board: AreaBoardController): Promise<void> => {
  const { scene } = host;
  /** Lo que hay que cargar. */
  const images = (): void => {
    for (const name of ['board', 'wood']) if (!scene.textures.exists(`safari:${name}`)) scene.load.image(`safari:${name}`, `${host.assetsBase}safari/${name}.png`);
    if (!scene.textures.exists('safari:areas')) scene.load.spritesheet('safari:areas', `${host.assetsBase}safari/areas.png`, { frameWidth: 64, frameHeight: 64 });
  };
  return opened(host, images, async (keys, show) => {
    for (let at = 0; ;) {
      const spot = await (await show(() => new AreaBoard(host, keys, board, at))).run();
      if (spot === null) break;
      at = spot;
      const area = await (await show(() => new AreaPicker(host, keys, board, board.areas()[at] ?? 0))).run();
      if (area !== null) board.put(at, area);
    }
    await show(() => null);
  });
};

/** La lista de objetos que se pueden poner (safari_decoration): cuál se elige, o `null`. Se abre y se cierra en negro. */
export const openAreaObjects = (host: GameCornerHost, list: AreaObjectsController): Promise<number | null> => {
  const { scene } = host;
  /** Lo que hay que cargar: el fondo y el dibujo de cada objeto. */
  const images = (): void => {
    if (!scene.textures.exists('safari:list')) scene.load.image('safari:list', `${host.assetsBase}safari/list.png`);
    for (const { look } of list.objects) if (!scene.textures.exists(`safari:${look.image}`)) scene.load.spritesheet(`safari:${look.image}`, `${host.assetsBase}${look.image}`, { frameWidth: look.width, frameHeight: look.height });
  };
  return opened(host, images, async (keys, show) => {
    const chosen = await (await show(() => new ObjectList(host, keys, list))).run();
    await show(() => null);
    return chosen;
  });
};
