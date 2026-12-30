import { MAX_PLACED, text as tr, type DressUpController, type FashionPhoto, type PlacedAccessory } from '@pokejs/core';
import type Phaser from 'phaser';
import { DEPTH } from '../constants';
import { TEXT_COLORS, type GbaText } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { enterHelp } from '../help/enterHelp';
import type { PadButton } from '../input/VirtualPad';
import { Layer } from '../menus/frameScreen';
import { DialogMenu } from './DialogMenu';
import type { GameCornerHost } from './GameCorner';
import { Keys, curtainOf } from './PhotoScreens';

/** Las capas: el fondo, el escenario y lo que se pone detrás y delante del Pokémon, las ventanas y los menús. */
const BACK = DEPTH.ui + 60;
const [STAGE, BEHIND, MON, FRONT, PANEL, MENU] = [BACK + 1, BACK + 2, BACK + 3, BACK + 4, BACK + 6, BACK + 8] as const;
/** El color que hay detrás de todo. */
const WALL = 0x98c8f0;
/** El escenario: lo que mide su dibujo, y dónde va su esquina mientras se viste y al mirar la foto. */
const SCENE = { width: 112, height: 128, dressing: [6, 6], photo: [64, 4] } as const;
/** Lo que mide el cuadro de cada accesorio en su lámina. */
const PIECE = 64;
/** La lista, en casillas, y sus renglones a la vista. */
const LIST = { rect: { left: 16, top: 3, width: 13, height: 12 }, rows: 6, height: 16, title: [124, 4] } as const;
/** La línea de abajo. */
const LINE = { x: 6, y: 138, second: 148 } as const;
/** Lo que anda por fotograma lo que se lleva en la mano, y de un toque; y los fotogramas que hay que mantener el botón para que corra. */
const HAND = { speed: 2, tap: 1, delay: 12 } as const;
/** Fotogramas del telón. */
const FADE = 16;
const ARROWS = ['up', 'down', 'left', 'right'] as const;
/** Las dos listas. */
const TABS = ['accessory', 'backdrop'] as const;

/** Desde qué renglón se enseña una lista para que se vea el señalado. */
export const firstRow = (at: number, count: number, rows: number = LIST.rows): number => Math.max(0, Math.min(at - Math.floor(rows / 2), count - rows));

/** Lo que no se sale del escenario. */
export const onStage = (x: number, y: number): { x: number; y: number } => ({ x: Math.max(0, Math.min(SCENE.width, x)), y: Math.max(0, Math.min(SCENE.height, y)) });

/** Un Pokémon vestido, en un sitio de la pantalla. */
class Stage {
  private pieces: Phaser.GameObjects.Image[] = [];
  private readonly backdrop: Phaser.GameObjects.Image;
  private readonly mon: Phaser.GameObjects.Image;

  /** `corner`: su esquina de arriba a la izquierda. */
  constructor(private readonly layer: Layer, private readonly corner: readonly [number, number], front: string) {
    const { scene } = layer;
    this.backdrop = layer.image('backdrops', corner[0], corner[1], STAGE, 0);
    this.mon = layer.keep(scene.add.image(0, 0, front, 0).setDepth(MON).setScrollFactor(0));
    // Lo que se sale del escenario no se ve.
    const shape = layer.keep(scene.make.graphics({}, false).setScrollFactor(0)).fillRect(corner[0], corner[1], SCENE.width, SCENE.height);
    this.mask = shape.createGeometryMask();
    this.mon.setMask(this.mask);
  }
  private readonly mask: Phaser.Display.Masks.GeometryMask;

  /** Dibuja la foto; `lit`, el que se lleva en la mano (o -1, el Pokémon), parpadea. */
  draw({ backdrop, at, items }: FashionPhoto, lit: number | null = null, blink = false): void {
    const [left, top] = this.corner;
    this.backdrop.setFrame(backdrop);
    this.mon.setPosition(left + at.x, top + at.y).setAlpha(lit === -1 && blink ? 0.5 : 1);
    for (const piece of this.pieces) piece.destroy();
    // Los de detrás quedan debajo del Pokémon; entre ellos, el último encima.
    this.pieces = items.map(({ id, x, y, behind }, i) =>
      this.layer.image('accessories', left + x, top + y, (behind ? BEHIND : FRONT) + i / 100).setFrame(id).setMask(this.mask).setAlpha(lit === i && blink ? 0.5 : 1));
  }
}

/** El vestidor (dress_up.c), con botones: a la izquierda el Pokémon y a la derecha la lista de accesorios o la de fondos. */
class DressingRoom {
  private readonly layer: Layer;
  private readonly stage: Stage;
  private readonly title: GbaText;
  private readonly rows: readonly { readonly name: GbaText; readonly count: GbaText }[];
  private readonly cursor: GbaText;
  private readonly lines: readonly [GbaText, GbaText];
  private photo: FashionPhoto;
  /** Qué lista se ve y qué renglón se señala en cada una. */
  private tab = 0;
  private readonly at: [number, number] = [0, 0];
  private notice: string | null = null;

  /** Pone la pantalla con el Pokémon sin nada. */
  constructor(private readonly host: GameCornerHost, private readonly box: DressUpController, private readonly keys: Keys, front: string) {
    const { scene } = host;
    const layer = this.layer = new Layer(scene, 'fashion', MENU - 0.5);
    layer.keep(scene.add.rectangle(0, 0, 240, 160, WALL).setOrigin(0).setDepth(BACK).setScrollFactor(0));
    this.photo = box.start;
    this.stage = new Stage(layer, SCENE.dressing, front);
    layer.keep(new GbaWindow(scene, LIST.rect, { depth: PANEL }));
    this.title = layer.text('', LIST.title[0], LIST.title[1], { font: 'small', colors: TEXT_COLORS.dark });
    const [x, y] = [LIST.rect.left * 8, LIST.rect.top * 8];
    this.cursor = layer.text('▶', x, y, { colors: TEXT_COLORS.dark });
    this.rows = Array.from({ length: LIST.rows }, (_, i) => ({
      name: layer.text('', x + 8, y + i * LIST.height, { colors: TEXT_COLORS.dark }),
      count: layer.text('', x + LIST.rect.width * 8 - 14, y + i * LIST.height, { colors: TEXT_COLORS.dark }),
    }));
    this.lines = [layer.text('', LINE.x, LINE.y, { font: 'small', colors: TEXT_COLORS.dark }), layer.text('', LINE.x, LINE.second, { font: 'small', colors: TEXT_COLORS.dark })];
    this.draw();
  }

  /** Quita la pantalla. */
  destroy(): void {
    this.layer.destroy();
  }

  /** Los renglones de la lista que se ve: su número, su nombre y, en los accesorios, los que quedan sin poner. */
  private get list(): readonly { readonly id: number; readonly name: string; readonly count: number | null }[] {
    if (this.tab === 1) return this.box.backdrops.map((id) => ({ id, name: tr(`wardrobe.backdrop.${id}`), count: null }));
    return this.box.accessories.map(({ id, count }) => ({ id, name: tr(`wardrobe.accessory.${id}`), count: count - this.photo.items.filter((item) => item.id === id).length }));
  }

  /** El renglón señalado. */
  private get row(): number {
    return this.at[this.tab as 0 | 1];
  }

  /** Se viste hasta que se acaba. Devuelve la foto, o `null` si no se guarda (DRESS_UP_UI_*). */
  async run(): Promise<FashionPhoto | null> {
    if (this.box.tutorial) await this.explain();
    for (;;) {
      this.draw();
      const button = await this.keys.next(['a', 'b', 'start', 'select', 'l', 'r', ...ARROWS]);
      this.sound();
      if (button === 'a') await this.pick();
      else if (button === 'select') await this.adjust();
      else if (button === 'b' || button === 'start') {
        // Primero, si ya está; y después, si se guarda.
        if (!(await this.ask('ready'))) continue;
        return (await this.ask('save')) ? this.photo : null;
      } else this.browse(button);
    }
  }

  /** Anda por la lista; a los lados, y con L y R, se cambia a la otra. */
  private browse(button: PadButton): void {
    const count = this.list.length;
    if (button === 'up' || button === 'down') {
      if (count > 0) this.at[this.tab as 0 | 1] = (this.row + (button === 'up' ? -1 : 1) + count) % count;
    } else this.tab = 1 - this.tab;
  }

  /** A en la lista: pone ese fondo, o coge ese accesorio para colocarlo. */
  private async pick(): Promise<void> {
    const chosen = this.list[this.row];
    if (!chosen) return;
    if (chosen.count === null) {
      this.photo = { ...this.photo, backdrop: chosen.id };
      return;
    }
    if (chosen.count <= 0) return;
    if (this.photo.items.length >= MAX_PLACED) {
      this.sound('SE_FAILURE');
      this.notice = tr('wardrobe.full');
      return;
    }
    // Aparece en medio del escenario, encima de todo.
    this.photo = { ...this.photo, items: [...this.photo.items, { id: chosen.id, x: SCENE.width / 2, y: SCENE.height / 2 }] };
    await this.carry(this.photo.items.length - 1);
  }

  /** SELECT: se elige algo de lo que ya hay en el escenario (el Pokémon también) para moverlo. */
  private async adjust(): Promise<void> {
    let at = this.photo.items.length - 1;
    for (;;) {
      const count = this.photo.items.length + 1;
      const button = await this.wait(at, 'wardrobe.help_adjust', ['a', 'b', 'select', ...ARROWS]);
      this.sound();
      if (button === 'b' || button === 'select') return;
      if (button === 'a') return this.carry(at);
      // El -1 es el Pokémon.
      at = ((at + 1 + (button === 'up' || button === 'left' ? -1 : 1) + count) % count) - 1;
    }
  }

  /** Lleva algo por el escenario: A lo deja, B lo quita (al Pokémon lo devuelve a su sitio) y SELECT lo pasa detrás o delante. */
  private async carry(at: number): Promise<void> {
    const before = this.photo.at;
    for (;;) {
      const button = await this.wait(at, at < 0 ? 'wardrobe.help_mon' : 'wardrobe.help_carry', ['a', 'b', 'select'], () => this.move(at));
      this.sound(button === 'a' ? 'SE_BALL_TRAY_BALL' : undefined);
      if (button === 'a') return;
      if (button === 'b') {
        this.photo = at < 0 ? { ...this.photo, at: before } : { ...this.photo, items: this.photo.items.filter((_, i) => i !== at) };
        return;
      }
      this.change(at, ({ behind, ...item }) => (behind ? item : { ...item, behind: true }));
    }
  }

  /** Cambia uno de los que hay puestos. */
  private change(at: number, by: (item: PlacedAccessory) => PlacedAccessory): void {
    this.photo = { ...this.photo, items: this.photo.items.map((item, i) => (i === at ? by(item) : item)) };
  }

  /** Un fotograma de llevar algo: con un toque anda un punto y, si se mantiene, sigue. */
  private move(at: number): void {
    const [dx, dy] = (['left', 'right', 'up', 'down'] as const).reduce(([x, y], way) => {
      // Cuánto lleva pulsado ese lado.
      this.heldFor[way] = this.host.held?.(way) ? this.heldFor[way] + 1 : 0;
      const step = this.heldFor[way] > HAND.delay ? HAND.speed : 0;
      return way === 'left' ? [x - step, y] : way === 'right' ? [x + step, y] : way === 'up' ? [x, y - step] : [x, y + step];
    }, [this.tapped.x, this.tapped.y]);
    this.tapped = { x: 0, y: 0 };
    if (at < 0) this.photo = { ...this.photo, at: onStage(this.photo.at.x + dx, this.photo.at.y + dy) };
    else this.change(at, (item) => ({ ...item, ...onStage(item.x + dx, item.y + dy) }));
  }
  private tapped = { x: 0, y: 0 };
  private readonly heldFor = { left: 0, right: 0, up: 0, down: 0 };

  /** Espera a uno de esos botones con algo parpadeando. `each`: lo que se hace en cada fotograma. */
  private async wait(at: number, help: string, accept: readonly PadButton[], each: () => void = () => undefined): Promise<PadButton> {
    let found: PadButton | null = null;
    this.say(tr(help));
    while (this.keys.take());
    await this.keys.frames((age) => {
      const button = this.keys.take();
      if (button && accept.includes(button)) found = button;
      else if (button) this.tapped = { x: button === 'left' ? -HAND.tap : button === 'right' ? HAND.tap : 0, y: button === 'up' ? -HAND.tap : button === 'down' ? HAND.tap : 0 };
      each();
      this.stage.draw(this.photo, at, age % 32 < 16);
      return found !== null;
    });
    return found as unknown as PadButton;
  }

  /** Lo que se explica la primera vez, por partes. */
  private async explain(): Promise<void> {
    for (const page of ['1', '2', '3']) {
      this.draw();
      this.say(tr(`wardrobe.tutorial_${page}`));
      await this.keys.next(['a', 'b']);
      this.sound();
    }
  }

  /** Una pregunta de sí o no. */
  private async ask(id: 'ready' | 'save'): Promise<boolean> {
    this.say(tr(`wardrobe.ask_${id}`));
    const items = [tr('gText_Yes'), tr('gText_No')];
    const width = DialogMenu.widthFor(items);
    return (await this.keys.menu(new DialogMenu(this.host.scene, items, { left: 28 - width, top: 11, width, height: 4 }, MENU, true, 0, () => this.sound()))) === 0;
  }

  /** Escribe en las dos líneas de abajo. */
  private say(value: string): void {
    const [first = '', second = ''] = value.split('\n');
    this.lines[0].setText(first);
    this.lines[1].setText(second);
  }

  /** El ruido de los menús. */
  private sound(id = 'SE_SELECT'): void {
    this.host.audio()?.playSound(id);
  }

  /** Dibuja el escenario, la lista y la ayuda. */
  private draw(): void {
    const { list, row } = this;
    this.stage.draw(this.photo);
    this.title.setText(tr(`wardrobe.tab_${TABS[this.tab]}`, { STR_VAR_1: String(this.photo.items.length), STR_VAR_2: String(MAX_PLACED) }));
    const first = firstRow(row, list.length);
    this.rows.forEach(({ name, count }, i) => {
      const shown = list[first + i];
      // El que ya está puesto (el fondo) o se ha gastado, en gris.
      const off = shown && (shown.count === null ? shown.id === this.photo.backdrop : shown.count <= 0);
      name.setText(shown?.name ?? '').setAlpha(off ? 0.5 : 1);
      count.setText(shown && shown.count !== null ? String(shown.count) : '').setAlpha(off ? 0.5 : 1);
    });
    this.cursor.setVisible(list.length > 0).setY(LIST.rect.top * 8 + (row - first) * LIST.height);
    this.say(this.notice ?? tr(list.length > 0 ? 'wardrobe.help_list' : 'wardrobe.none'));
    this.notice = null;
  }
}

/** Carga los accesorios, los fondos y el retrato del Pokémon. Devuelve la textura del retrato. */
const load = async (host: GameCornerHost, picture: string): Promise<string> => {
  const { scene } = host;
  const front = `fashion:front:${picture}`;
  await host.loadOnce(() => {
    if (!scene.textures.exists(front)) scene.load.spritesheet(front, `${host.assetsBase}${picture}`, { frameWidth: 64, frameHeight: 64 });
    if (!scene.textures.exists('fashion:accessories')) scene.load.spritesheet('fashion:accessories', `${host.assetsBase}fashion/accessories.png`, { frameWidth: PIECE, frameHeight: PIECE });
    if (!scene.textures.exists('fashion:backdrops')) scene.load.spritesheet('fashion:backdrops', `${host.assetsBase}fashion/backdrops.png`, { frameWidth: SCENE.width, frameHeight: SCENE.height });
  });
  return front;
};

/** Enseña algo entre dos telones y devuelve lo que conteste. */
const between = async <T>(host: GameCornerHost, keys: Keys, open: () => { run(): Promise<T>; destroy(): void }): Promise<T> => {
  const curtain = curtainOf(host.scene, 0);
  /** Cierra el telón o lo abre. */
  const pull = (close: boolean): Promise<void> => keys.frames((age) => {
    curtain.setAlpha(close ? age / FADE : 1 - age / FADE);
    return age >= FADE;
  });
  const leaveHelp = enterHelp(host.scene, { place: () => null });
  try {
    await pull(true);
    const screen = open();
    await pull(false);
    const answer = await screen.run();
    await pull(true);
    screen.destroy();
    await pull(false);
    return answer;
  } finally {
    host.setCapture(null);
    leaveHelp();
    curtain.destroy();
  }
};

/** Viste a un Pokémon. Devuelve la foto que se guarda, o `null`. */
export const openDressUp = async (host: GameCornerHost, box: DressUpController): Promise<FashionPhoto | null> => {
  const front = await load(host, box.picture);
  const keys = new Keys(host);
  return between(host, keys, () => new DressingRoom(host, box, keys, front));
};

/** Enseña una foto con su título debajo (accessory_portrait.c), hasta que se pulsa A o B. */
export const showFashionPhoto = async (host: GameCornerHost, photo: FashionPhoto, view: { readonly picture: string; readonly title: string }): Promise<void> => {
  const front = await load(host, view.picture);
  const keys = new Keys(host);
  await between(host, keys, () => {
    const layer = new Layer(host.scene, 'fashion', PANEL + 1);
    const [x, y] = SCENE.photo;
    // El marco blanco, y debajo el nombre y el título.
    layer.keep(host.scene.add.rectangle(0, 0, 240, 160, WALL).setOrigin(0).setDepth(BACK).setScrollFactor(0));
    layer.keep(host.scene.add.rectangle(x - 3, y - 3, SCENE.width + 6, SCENE.height + 6, 0xffffff).setOrigin(0).setStrokeStyle(1, 0x506878).setDepth(BACK + 0.5).setScrollFactor(0));
    new Stage(layer, SCENE.photo, front).draw(photo);
    layer.text(view.title ? tr('wardrobe.caption', { STR_VAR_1: photo.mon.name, STR_VAR_2: view.title }) : photo.mon.name, 120, 139, { colors: TEXT_COLORS.dark, align: 'center' });
    return { run: async () => void (await keys.next(['a', 'b'])), destroy: () => layer.destroy() };
  });
};
