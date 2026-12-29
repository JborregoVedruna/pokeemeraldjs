import { text as tr, type PlacedSeal, type SealCaseController } from '@pokejs/core';
import type Phaser from 'phaser';
import { releaseMon } from '../battle/BallFx';
import { loadSealEffects, playSeals } from '../battle/SealFx';
import { DEPTH } from '../constants';
import { TEXT_COLORS, type GbaText } from '../gba/GbaText';
import { enterHelp } from '../help/enterHelp';
import type { PadButton } from '../input/VirtualPad';
import { Layer } from '../menus/frameScreen';
import { everyFrame } from '../menus/screenFx';
import { DialogMenu } from './DialogMenu';
import type { GameCornerHost } from './GameCorner';
import { Keys, curtainOf } from './PhotoScreens';

/** Las capas: el fondo, las cápsulas o los sellos, quien las lleva, el cursor, los menús y el telón. */
const BACK = DEPTH.ui + 60;
const [ITEMS, MONS, CURSOR, MENU] = [BACK + 1, BACK + 2, BACK + 4, BACK + 6] as const;
/** Las cápsulas, en tres filas de cuatro: el centro de la primera y lo que hay de una a otra. */
const GRID = { columns: 4, x: 36, y: 24, right: 56, down: 42 } as const;
/** La mesa de trabajo: el centro de la cápsula, dónde van los sellos de la caja y su cuenta, y la línea de abajo. */
const TABLE = { x: 174, y: 70, columns: [14, 58], rows: [23, 47, 71, 95], count: 14, page: [42, 118], line: [6, 147] } as const;
/** Los sellos de una página de la caja. */
const PAGE = 8;
/** El cursor suelto: cuánto anda por fotograma, cuánto salta de un toque y hasta dónde alcanza. */
const HAND = { speed: 2, tap: 4, reach: 11, left: 106, right: 236, top: 8, bottom: 138, tip: 13 } as const;
/** Fotogramas del telón y lo que se espera después de probar una cápsula. */
const TIME = { fade: 16, preview: 40 } as const;
const ARROWS = ['up', 'down', 'left', 'right'] as const;
/** La barra blanca de los avisos de la primera pantalla. */
const BAR = { x: 4, y: 141, width: 232, height: 18 } as const;

/** Adónde va el cursor por las cápsulas (BallCapsuleEditor_MoveCapsuleCursor): por los lados, de una en una; arriba y abajo se da la vuelta. */
export const moveCapsule = (at: number, button: PadButton, count: number): number => {
  const step = { right: 1, left: -1, down: GRID.columns, up: -GRID.columns }[button as 'up' | 'down' | 'left' | 'right'] ?? 0;
  return (at + step + count) % count;
};

/** El sello que se coge en un punto: el de más arriba de los que alcanza la mano; -1, ninguno. */
export const sealAt = (seals: readonly PlacedSeal[], x: number, y: number): number => seals.findLastIndex((seal) => Math.hypot(seal.x - x, seal.y - y) <= HAND.reach);

/** Los sellos de una cápsula en un texto, para saber si han cambiado. */
const signature = (seals: readonly PlacedSeal[]): string => seals.map(({ id, x, y }) => `${id},${x},${y}`).sort().join(';');

/** Lo que comparten las dos pantallas: su capa, los botones y los menús. */
abstract class SealScreen {
  protected readonly layer: Layer;

  /** Pone el fondo. */
  constructor(protected readonly host: GameCornerHost, protected readonly box: SealCaseController, protected readonly keys: Keys, backdrop: string) {
    this.layer = new Layer(host.scene, 'seals', MENU - 0.5);
    this.layer.image(backdrop, 0, 0, BACK, 0);
  }

  /** Quita la pantalla. */
  destroy(): void {
    this.layer.destroy();
  }

  /** Un menú abajo a la derecha, con el aviso que haya puesto. Devuelve lo elegido; con B, `null`. */
  protected async menu<T extends string>(options: readonly T[]): Promise<T | null> {
    const items = options.map((id) => tr(id === 'yes' ? 'gText_Yes' : id === 'no' ? 'gText_No' : `seals.${id}`));
    const [width, height] = [DialogMenu.widthFor(items), items.length * 2];
    const picked = await this.keys.menu(new DialogMenu(this.host.scene, items, { left: 28 - width, top: 16 - height, width, height }, MENU, true, 0, () => this.sound()));
    return options[picked] ?? null;
  }

  /** El ruido de los menús. */
  protected sound(id = 'SE_SELECT'): void {
    this.host.audio()?.playSound(id);
  }

  /** Los dibujos de unos sellos alrededor de un centro. */
  protected seal({ id, x, y }: PlacedSeal, centerX: number, centerY: number, depth = ITEMS): Phaser.GameObjects.Image {
    return this.layer.image('icons', centerX + x, centerY + y, depth).setFrame(id);
  }
}

/** Las doce cápsulas (BallCapsuleEditor_ModeSelect): se elige una para cambiarla, ponérsela a un Pokémon, quitársela o cambiarla de sitio. */
class CapsuleGrid extends SealScreen {
  private readonly capsules: Phaser.GameObjects.Image[];
  private readonly mons: Phaser.GameObjects.Sprite[];
  private readonly hands: readonly [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
  private readonly line: GbaText;

  /** Pone las cápsulas con el cursor en la número `at`. */
  constructor(host: GameCornerHost, box: SealCaseController, keys: Keys, private at: number) {
    super(host, box, keys, 'backdrop');
    const { scene } = host;
    const spots = box.capsules().map((_, i) => this.spot(i));
    // Las de las filas de arriba quedan por encima, como en el original.
    this.capsules = spots.map(([x, y], i) => this.layer.image('capsules', x, y, ITEMS - i / 100, 0.5));
    this.mons = spots.map(([x, y]) => this.layer.keep(scene.add.sprite(x, y - 4, '__DEFAULT').setDepth(MONS).setScrollFactor(0).setVisible(false)));
    this.hands = [this.layer.image('hands', 0, 0, CURSOR), this.layer.image('hands', 0, 0, CURSOR - 0.5).setFrame(1).setVisible(false)];
    this.layer.keep(scene.add.rectangle(BAR.x, BAR.y, BAR.width, BAR.height, 0xffffff).setOrigin(0).setStrokeStyle(1, 0x3868f8).setDepth(ITEMS).setScrollFactor(0));
    this.line = this.layer.text('', BAR.x + 6, BAR.y + 2, { colors: TEXT_COLORS.dark });
    this.draw();
  }

  /** El centro de una cápsula. */
  private spot(i: number): readonly [number, number] {
    return [GRID.x + (i % GRID.columns) * GRID.right, GRID.y + Math.floor(i / GRID.columns) * GRID.down];
  }

  /** Carga los iconos de quienes llevan alguna. */
  static async loadIcons(host: GameCornerHost, box: SealCaseController): Promise<void> {
    await host.loadOnce(() => {
      for (const { wearer } of box.capsules()) if (wearer?.icon && !host.scene.textures.exists(`seals:mon:${wearer.icon}`)) host.scene.load.spritesheet(`seals:mon:${wearer.icon}`, `${host.assetsBase}${wearer.icon}`, { frameWidth: 32, frameHeight: 32 });
    });
  }

  /** Lo que se quiere hacer: cambiar una cápsula, ponérsela a un Pokémon o, `null`, salir. */
  async run(): Promise<{ readonly edit: number } | { readonly capsule: number } | null> {
    for (;;) {
      this.line.setText(tr('seals.choose'));
      const button = await this.keys.next(['a', 'b', ...ARROWS]);
      if (button === 'b') return null;
      if (button !== 'a') {
        this.move(button);
        continue;
      }
      this.sound();
      this.line.setText(tr('seals.whatDo'));
      const { seals, wearer } = this.box.capsules()[this.at] ?? { seals: [], wearer: null };
      // Vacía y sin dueño, no se puede poner; si la lleva alguien, se le quita.
      const first = seals.length === 0 && !wearer ? [] : [wearer && seals.length > 0 ? ('remove' as const) : ('set' as const)];
      const choice = await this.menu([...first, 'edit', 'shift', 'quit'] as const);
      if (choice === 'edit') return { edit: this.at };
      if (choice === 'set') return { capsule: this.at };
      if (choice === 'remove') {
        this.box.remove(this.at);
        this.draw();
        await this.tell('removed');
      }
      if (choice === 'shift') await this.shift();
    }
  }

  /** Cambia dos cápsulas de sitio (BallCapsuleEditor_ModeSwitch). */
  private async shift(): Promise<void> {
    const from = this.at;
    this.hands[1].setPosition(...this.spot(from)).setVisible(true);
    this.line.setText(tr('seals.shiftWith'));
    let button = await this.keys.next(['a', 'b', ...ARROWS]);
    while (button !== 'a' && button !== 'b') {
      this.move(button);
      button = await this.keys.next(['a', 'b', ...ARROWS]);
    }
    this.hands[1].setVisible(false);
    if (button === 'b' || this.at === from) {
      this.at = from;
      this.draw();
      return;
    }
    this.box.shift(from, this.at);
    this.draw();
    await this.tell('shifted');
  }

  /** Mueve el cursor. */
  private move(button: PadButton): void {
    this.at = moveCapsule(this.at, button, this.capsules.length);
    this.sound();
    this.draw();
  }

  /** Dice algo hasta que se pulsa un botón. */
  private async tell(id: string): Promise<void> {
    this.line.setText(tr(`seals.${id}`));
    await this.keys.next(['a', 'b']);
  }

  /** Dibuja las cápsulas como están: con sellos o vacías, y con su Pokémon encima. */
  private draw(): void {
    this.box.capsules().forEach(({ seals, wearer }, i) => {
      this.capsules[i]?.setFrame(seals.length > 0 ? 1 : 0);
      const key = `seals:mon:${wearer?.icon ?? ''}`;
      const shown = wearer !== null && this.host.scene.textures.exists(key);
      if (shown) this.mons[i]?.setTexture(key, 0);
      this.mons[i]?.setVisible(shown);
    });
    this.hands[0].setPosition(...this.spot(this.at));
  }
}

/** La mesa donde se pegan los sellos (BallCapsuleEditor_ModeEdit): a la izquierda la caja y a la derecha la cápsula. */
class CapsuleTable extends SealScreen {
  private seals: PlacedSeal[];
  private placed: Phaser.GameObjects.Image[] = [];
  private readonly slots: readonly { readonly icon: Phaser.GameObjects.Image; readonly count: GbaText }[];
  private readonly frame: Phaser.GameObjects.Rectangle;
  private readonly hand: Phaser.GameObjects.Image;
  private readonly held: Phaser.GameObjects.Image;
  private readonly page: GbaText;
  private readonly line: GbaText;
  /** Dónde está el cursor de la caja; con `null`, la mano está sobre la cápsula. */
  private slot: number | null = 0;
  private sheet = 0;
  /** La mano, desde el centro de la cápsula, y el sello que lleva. */
  private x = 0;
  private y = 0;
  private holding: number | null = null;

  /** Pone la mesa con la cápsula `at`. */
  constructor(host: GameCornerHost, box: SealCaseController, keys: Keys, private readonly at: number) {
    super(host, box, keys, 'table');
    const { scene } = host;
    this.seals = [...(box.capsules()[at]?.seals ?? [])];
    this.slots = Array.from({ length: PAGE }, (_, i) => {
      const [x, y] = this.place(i);
      return { icon: this.layer.image('icons', x, y, ITEMS), count: this.layer.text('', x + TABLE.count, y - 6, { font: 'small', colors: TEXT_COLORS.dark }) };
    });
    this.frame = this.layer.keep(scene.add.rectangle(0, 0, 40, 23).setStrokeStyle(2, 0xf83800).setDepth(CURSOR).setScrollFactor(0));
    this.held = this.layer.image('icons', 0, 0, CURSOR - 0.5).setVisible(false);
    this.hand = this.layer.image('hand', 0, 0, CURSOR).setVisible(false);
    this.page = this.layer.text('', TABLE.page[0], TABLE.page[1], { font: 'small', colors: TEXT_COLORS.dark, align: 'center' });
    this.line = this.layer.text('', TABLE.line[0], TABLE.line[1], { font: 'small', colors: TEXT_COLORS.white });
    this.draw();
  }

  /** El centro de un hueco de la caja. */
  private place(i: number): readonly [number, number] {
    return [TABLE.columns[i % 2] ?? 0, TABLE.rows[Math.floor(i / 2)] ?? 0];
  }

  /** Las clases de sello que hay, con las que quedan sin pegar. */
  private get stock(): readonly { readonly id: number; readonly name: string; readonly count: number }[] {
    const used = [...this.seals.map(({ id }) => id), ...(this.holding === null ? [] : [this.holding])];
    return this.box.seals(this.at).map((kind) => ({ ...kind, count: kind.count - used.filter((id) => id === kind.id).length }));
  }

  /** Se pegan y se despegan sellos hasta que se acaba; lo que queda se guarda, o se deja todo como estaba. */
  async run(): Promise<void> {
    const before = signature(this.seals);
    for (;;) {
      const button = this.slot === null ? await this.fly() : await this.keys.next(['a', 'b', 'start', 'l', 'r', ...ARROWS]);
      if (button === 'a') this.act();
      else if (button === 'b' && this.holding !== null) this.putBack();
      else if (button === 'b' || button === 'start') {
        // Con B se pregunta si se deja sin cambiar; con START, qué hacer.
        const choice = button === 'b' ? 'cancel' : await this.menu(['preview', 'ok', 'cancel'] as const);
        if (choice === 'preview') await this.preview();
        if (choice === 'ok') {
          this.box.save(this.at, this.seals);
          return this.tell('finished');
        }
        if (choice === 'cancel') {
          if (signature(this.seals) === before) return;
          this.line.setText(tr('seals.askQuit').replace(/\n/g, ' '));
          if (await this.menu(['yes', 'no'] as const) === 'yes') return;
        }
      } else if (this.slot !== null) this.browse(button);
      this.draw();
    }
  }

  /** Mueve la mano sobre la cápsula hasta que se pulsa un botón o se vuelve a la caja por la izquierda. */
  private async fly(): Promise<PadButton | null> {
    let pressed: PadButton | null = null;
    await this.keys.frames(() => {
      const button = this.keys.take();
      for (const way of ARROWS) {
        // Un toque mueve un poco; si se mantiene, sigue.
        const step = button === way ? HAND.tap : this.host.held?.(way) ? HAND.speed : 0;
        if (way === 'left' || way === 'right') this.x += way === 'left' ? -step : step;
        else this.y += way === 'up' ? -step : step;
      }
      // Sin nada en la mano, por la izquierda se vuelve a la caja.
      if (this.holding === null && this.x < HAND.left - TABLE.x) {
        this.slot = 1;
        return true;
      }
      this.x = Math.max(HAND.left - TABLE.x, Math.min(HAND.right - TABLE.x, this.x));
      this.y = Math.max(HAND.top - TABLE.y, Math.min(HAND.bottom - TABLE.y, this.y));
      this.point();
      pressed = button && !(ARROWS as readonly PadButton[]).includes(button) ? button : null;
      return pressed !== null;
    });
    return pressed;
  }

  /** Anda por la caja: arriba y abajo por los huecos, y a los lados se pasa de página o se va a la cápsula. */
  private browse(button: PadButton | null): void {
    const slot = this.slot ?? 0;
    const pages = Math.max(1, Math.ceil(this.stock.length / PAGE));
    if (button === 'l' || button === 'r') this.sheet = (this.sheet + (button === 'l' ? -1 : 1) + pages) % pages;
    else if (button === 'up' || button === 'down') this.slot = (slot + (button === 'up' ? -2 : 2) + PAGE) % PAGE;
    else if (button === 'right' && slot % 2 === 1) [this.slot, this.x, this.y] = [null, -HAND.reach, 0];
    else if (button === 'left' && slot % 2 === 0) this.sheet = (this.sheet - 1 + pages) % pages;
    else if (button) this.slot = slot + (button === 'left' ? -1 : 1);
    this.sound();
  }

  /** A: coge el sello del hueco o el de debajo de la mano, o pega el que lleva. */
  private act(): void {
    if (this.slot !== null) {
      const kind = this.stock[this.sheet * PAGE + this.slot];
      if (!kind) return;
      if (kind.count <= 0) return this.warn('left');
      if (this.seals.length >= this.box.config.perCapsule) return this.warn('full');
      // La mano aparece ya con él en medio de la cápsula.
      [this.holding, this.slot, this.x, this.y] = [kind.id, null, 0, 0];
      return this.sound();
    }
    if (this.holding === null) {
      const index = sealAt(this.seals, this.x, this.y);
      const seal = this.seals[index];
      if (!seal) return;
      [this.holding, this.x, this.y] = [seal.id, seal.x, seal.y];
      this.seals.splice(index, 1);
      return this.sound();
    }
    // Fuera de la cápsula no se pega: vuelve a la caja.
    if (Math.hypot(this.x, this.y) > this.box.config.radius) return this.putBack();
    this.seals.push({ id: this.holding, x: Math.round(this.x), y: Math.round(this.y) });
    this.holding = null;
    this.sound('SE_BALL_TRAY_BALL');
  }

  /** Devuelve a la caja el sello que lleva la mano. */
  private putBack(): void {
    this.holding = null;
    this.slot = 0;
    this.sound();
  }

  /** Un aviso en la línea de abajo, hasta que se pulse algo. */
  private warn(id: string): void {
    this.sound('SE_FAILURE');
    this.notice = tr(`seals.${id}`);
  }
  private notice: string | null = null;

  /** Dice algo hasta que se pulsa un botón. */
  private async tell(id: string): Promise<void> {
    this.line.setText(tr(`seals.${id}`));
    await this.keys.next(['a', 'b']);
  }

  /** Pone la mano, y lo que lleva, en su sitio. */
  private point(): void {
    const [x, y] = [TABLE.x + this.x, TABLE.y + this.y];
    // Abierta, o cerrada si lleva algo (sAnims del cursor de las cajas).
    this.hand.setPosition(x, y - HAND.tip).setFrame(this.holding === null ? 0 : 3).setVisible(this.slot === null);
    this.held.setPosition(x, y).setVisible(this.slot === null && this.holding !== null);
    if (this.holding !== null) this.held.setFrame(this.holding);
  }

  /** Dibuja la caja, la cápsula y el cursor. */
  private draw(): void {
    const { stock } = this;
    this.slots.forEach(({ icon, count }, i) => {
      const kind = stock[this.sheet * PAGE + i];
      icon.setVisible(kind !== undefined).setFrame(kind?.id ?? 0).setAlpha(kind && kind.count > 0 ? 1 : 0.4);
      count.setText(kind ? tr('gText_xVar1', { STR_VAR_1: String(kind.count) }) : '');
    });
    this.page.setText(`${this.sheet + 1}/${Math.max(1, Math.ceil(stock.length / PAGE))}`);
    for (const image of this.placed) image.destroy();
    this.placed = this.seals.map((seal, i) => this.seal(seal, TABLE.x, TABLE.y, ITEMS + i / 100));
    const [x, y] = this.place(this.slot ?? 0);
    this.frame.setPosition(x + 11, y).setVisible(this.slot !== null);
    this.point();
    // Abajo, el nombre del sello señalado o el aviso que haya.
    const shown = this.slot === null ? this.holding ?? this.seals[sealAt(this.seals, this.x, this.y)]?.id : stock[this.sheet * PAGE + this.slot]?.id;
    this.line.setText(this.notice ?? stock.find(({ id }) => id === shown)?.name ?? '');
    this.notice = null;
  }

  /** BallCapsuleEditor_PreviewCapsule: un Pokémon del equipo sale de su bola con los sellos puestos. */
  private async preview(): Promise<void> {
    const { scene } = this.host;
    const mon = this.box.preview(this.at);
    if (!mon) return;
    const [front, ball] = [`seals:front:${mon.front}`, `battle:ball:${mon.ball}`];
    await this.host.loadOnce(() => {
      if (!scene.textures.exists(front)) scene.load.spritesheet(front, `${this.host.assetsBase}${mon.front}`, { frameWidth: 64, frameHeight: 64 });
      if (!scene.textures.exists(ball)) scene.load.spritesheet(ball, `${this.host.assetsBase}balls/${mon.ball}.png`, { frameWidth: 16, frameHeight: 16 });
    });
    const data = await loadSealEffects(scene, this.seals);
    // Encima de la mesa, el fondo de la otra pantalla.
    const stage = new Layer(scene, 'seals', MENU);
    const [x, y] = [184, 60];
    stage.image('backdrop', 0, 0, MENU, 0);
    const sprite = stage.keep(scene.add.sprite(x, y, front, 0).setDepth(MENU + 1).setScrollFactor(0).setVisible(false));
    const thrown = scene.add.image(x, y + 24, ball, 0).setDepth(MENU + 2).setScrollFactor(0);
    this.sound('SE_BALL_OPEN');
    // La bola suelta solo los sellos, sin sus partículas de siempre.
    const seals = data ? playSeals(scene, data, this.seals, x, y, MENU + 3) : Promise.resolve();
    await Promise.all([seals, releaseMon({ scene, styles: {}, ballTexture: ball, ballId: `${mon.ball}_ball`, sound: () => undefined, burst: () => undefined }, thrown, sprite, x, y + 24)]);
    await everyFrame(scene, (age) => age >= TIME.preview).done;
    stage.destroy();
  }
}

/** Abre las cápsulas desde el mapa. Devuelve la que se le quiere poner a un Pokémon, o `null` al salir. */
export const openSealCase = async (host: GameCornerHost, box: SealCaseController, at: number): Promise<{ readonly capsule: number } | null> => {
  const { scene } = host;
  await host.loadOnce(() => {
    // La mano es la de las cajas del PC.
    if (!scene.textures.exists('seals:hand')) scene.load.spritesheet('seals:hand', `${host.assetsBase}storage/hand_cursor.png`, { frameWidth: 32, frameHeight: 32 });
    for (const name of ['table', 'backdrop']) if (!scene.textures.exists(`seals:${name}`)) scene.load.image(`seals:${name}`, `${host.assetsBase}seals/${name}.png`);
    for (const [name, size] of [['icons', 24], ['capsules', 64], ['hands', 64]] as const) if (!scene.textures.exists(`seals:${name}`)) scene.load.spritesheet(`seals:${name}`, `${host.assetsBase}seals/${name}.png`, { frameWidth: size, frameHeight: size });
  });
  const leaveHelp = enterHelp(scene, { place: () => null });
  const keys = new Keys(host);
  const curtain = curtainOf(scene, 0);
  let current: SealScreen | null = null;
  /** Cambia de pantalla con el telón cerrado; `null`, vuelve al mapa. */
  const show = async <T extends SealScreen | null>(next: () => T): Promise<T> => {
    let shown = null as T;
    for (const open of [false, true]) {
      await keys.frames((age) => {
        curtain.setAlpha(open ? 1 - age / TIME.fade : age / TIME.fade);
        return age >= TIME.fade;
      });
      if (open) continue;
      current?.destroy();
      current = shown = next();
    }
    return shown;
  };
  try {
    for (;;) {
      await CapsuleGrid.loadIcons(host, box);
      const choice = await (await show(() => new CapsuleGrid(host, box, keys, at))).run();
      if (!choice || 'capsule' in choice) {
        await show(() => null);
        return choice;
      }
      // A la mesa con esa cápsula, y de vuelta.
      at = choice.edit;
      await (await show(() => new CapsuleTable(host, box, keys, at))).run();
    }
  } finally {
    host.setCapture(null);
    leaveHelp();
    curtain.destroy();
  }
};
