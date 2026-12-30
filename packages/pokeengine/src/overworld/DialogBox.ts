import { text as tr } from '@pokejs/core';
import Phaser from 'phaser';
import { DEPTH, REGISTRY_KEYS } from '../constants';
import { enterHelp } from '../help/enterHelp';
import type { InputSource } from '../input/KeyboardInput';
import type { PadButton } from '../input/VirtualPad';
import type { BattleCatalog, ListRequest, MenuPicture, NamingRequest, QuantityRequest } from '@pokejs/core';
import { DialogMenu } from './DialogMenu';
import { ListMenu } from './ListMenu';
import { AmountPicker } from './AmountPicker';
import { MoneyBox } from './MoneyBox';
import { SavingsBox } from './SavingsBox';
import { NameEntry, type NamingTarget } from './NameEntry';
import { QuantityPicker } from './QuantityPicker';
import { autoScrollFrames, framesPerChar } from '../menus/settings';
import { measureText, nameBoxColors, wrapText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow, type WindowRect } from '../gba/GbaWindow';

/** La ventana del cuadro de diálogo, en casillas de 8×8 (sStandardTextBox_WindowTemplates: 2,15 de 27×4). */
export const WINDOW: WindowRect = { left: 2, top: 15, width: 27, height: 4 };
/** Otras formas del cuadro: con otra hoja de casillas dispuesta igual o, en su sitio, una ventana como las de los menús. */
export type DialogSkin = { readonly sheet: string } | { readonly window: WindowRect };
/** sDownArrowYCoords: la flecha de "sigue" sube y baja. */
export const ARROW_Y = [0, 1, 2, 1] as const;
/** Caracteres escritos por cada tic de la máquina de escribir (~60 por segundo). */
const CHARS_PER_TICK = 1;
const TICK_MS = 1000 / 60;

/**
 * Cuadro de diálogo del mapa: páginas con efecto máquina de escribir, espera de
 * A para avanzar, pregunta Sí/No y menús de elección. Toda la entrada le llega
 * por `handle` (teclado y mando virtual) o por el puntero.
 */
export class DialogBox {
  private box: GbaWindow;
  private rect: WindowRect = WINDOW;
  private readonly text: GbaText;
  private readonly arrow: Phaser.GameObjects.Image;
  private typing: { full: string; shown: number; timer: Phaser.Time.TimerEvent; resolve: () => void } | null = null;
  private waitingA: (() => void) | null = null;
  private nameEntry: NameEntry | null = null;
  private list: ListMenu | null = null;
  private quantity: QuantityPicker | AmountPicker | null = null;
  private readonly money: MoneyBox;
  private readonly coins: MoneyBox;
  private readonly battlePoints: MoneyBox;
  private readonly powder: MoneyBox;
  private readonly savings: SavingsBox;
  /** Pantalla que se queda con los botones mientras está abierta (escena de evolución…). */
  capture: ((button: PadButton) => boolean) | null = null;
  /**
   * Cambia la forma del cuadro o vuelve a la del juego (`null`).
   * @param skin La textura de otra hoja (7 casillas de ancho, como graphics/text_window/message_box.png) o la ventana de menú que lo sustituye.
   */
  setSkin(skin: DialogSkin | null): void {
    const visible = this.box.visible;
    this.box.destroy();
    this.rect = skin && 'window' in skin ? skin.window : WINDOW;
    this.box = new GbaWindow(this.scene, this.rect, { depth: DEPTH.ui, ...(skin && 'window' in skin ? {} : { frame: 'dialog' as const, ...(skin ? { skin: skin.sheet } : {}) }) }).setVisible(visible);
    this.text.setPosition(this.rect.left * 8, this.rect.top * 8 + 1);
  }
  private overlay: { objects: Phaser.GameObjects.GameObject[]; resolve: () => void } | null = null;

  constructor(private readonly scene: Phaser.Scene) {
    this.box = new GbaWindow(scene, WINDOW, { frame: 'dialog', depth: DEPTH.ui }).setVisible(false);
    // Por encima de los marcos de cartel, que se dibujan sobre este cuadro.
    this.text = new GbaText(scene, WINDOW.left * 8, WINDOW.top * 8 + 1, '', { font: 'normal', colors: TEXT_COLORS.dark })
      .setScrollFactor(0)
      .setDepth(DEPTH.ui + 1)
      .setVisible(false);
    // La flecha se dibuja donde acaba el texto (TextPrinterDrawDownArrow, en currentX/currentY).
    this.arrow = scene.add.image(0, 0, 'gba:down_arrow').setOrigin(0).setScrollFactor(0).setDepth(DEPTH.ui + 1).setVisible(false);
    if (scene.textures.exists('gba:down_arrow')) this.arrow.setCrop(0, 0, 8, 16);
    let arrowStep = 0;
    scene.time.addEvent({
      delay: (8 * 1000) / 60,
      loop: true,
      callback: () => {
        arrowStep = (arrowStep + 1) % ARROW_Y.length;
        const dy = ARROW_Y[arrowStep] ?? 0;
        this.arrow.setCrop(0, dy, 8, 16);
        this.arrow.setDisplayOrigin(0, dy);
      },
    });
    this.money = new MoneyBox(scene);
    this.coins = new MoneyBox(scene, 'coins');
    this.battlePoints = new MoneyBox(scene, 'battle_points');
    this.powder = new MoneyBox(scene, 'powder');
    this.savings = new SavingsBox(scene);
    scene.input.on('pointerdown', () => {
      if (this.overlay) return this.closeOverlay();
      if (!this.dialogMenu && !this.nameEntry && !this.list && !this.quantity) this.handle('a');
    });
  }

  /** ¿Está el cuadro (o un menú) en pantalla? Mientras lo esté, se queda con toda la entrada. */
  get isActive(): boolean {
    return this.box.visible || this.dialogMenu !== null || this.nameEntry !== null || this.list !== null || this.quantity !== null || this.overlay !== null;
  }

  /** Hay un texto fijo de `showInstant` (no espera botones: los deja pasar al menú). */
  private instant = false;

  /** Atiende un botón. Devuelve si era para el diálogo. */
  handle(button: PadButton, source: InputSource = 'pad'): boolean {
    if (this.capture?.(button)) return true;
    if (this.nameEntry) {
      // Las letras del teclado físico las escribe la propia pantalla (antes de llegar aquí); el resto de
      // teclas (cruceta, A, B, START, SELECT) y el mando llegan como botones.
      void source;
      this.nameEntry.handle(button);
      return true;
    }
    if (this.overlay) {
      if (button === 'a' || button === 'b') this.closeOverlay();
      return true;
    }
    if (this.list) {
      this.list.handle(button);
      return true;
    }
    if (this.quantity) {
      this.quantity.handle(button);
      return true;
    }
    if (this.dialogMenu) {
      this.dialogMenu.handle(button);
      return true;
    }
    if (!this.isActive || this.passThrough || this.instant) return false;
    // CancelSignPostMessageBox: con un cartel, la cruceta hacia otro lado (o START) lo cierra.
    if (this.leaveSign && ['down', 'left', 'right', 'start'].includes(button)) {
      const leave = this.leaveSign;
      this.leaveSign = null;
      if (this.typing) this.finishTyping();
      this.waitingA = null;
      leave();
      return button === 'start';
    }
    if (button === 'a' || button === 'b') {
      if (this.typing) this.finishTyping();
      else if (this.waitingA) {
        const resolve = this.waitingA;
        this.waitingA = null;
        this.arrow.setVisible(false);
        resolve();
      }
    }
    return true;
  }

  /** Una dirección que se mantiene pulsada: mueve las listas, las cantidades y las letras. */
  repeat(button: PadButton): void {
    if (this.nameEntry ?? this.list ?? this.quantity) this.handle(button);
  }

  /** El color de lo siguiente que se escriba (el de quien habla); `null`, el de siempre. */
  ink: TextColors | null = null;

  private leaveSign: (() => void) | null = null;

  /** Un cartel: con su marco y, si el jugador se va, devuelve false (los primeros seis fotogramas no cuentan). */
  async showSign(pages: readonly string[], waitForButton = true): Promise<boolean> {
    const board = this.scene.textures.exists('gba:signpost') ? new GbaWindow(this.scene, WINDOW, { frame: 'sign', depth: DEPTH.ui }) : null;
    const left = new Promise<false>((resolve) => void this.scene.time.delayedCall((6 * 1000) / 60, () => void (this.leaveSign = () => resolve(false))));
    try {
      return await Promise.race([this.show(pages, 'none', waitForButton), left]);
    } finally {
      this.leaveSign = null;
      this.signs.push(...(board ? [board] : []));
    }
  }
  /** Los marcos de cartel a la vista: se quitan al cerrar el cuadro. */
  private signs: GbaWindow[] = [];

  /**
   * Escribe las páginas una a una esperando A; con `yesno` pregunta en la última y devuelve la respuesta.
   * @param more Sigue más texto detrás: la última página también espera con la flecha (los textos que acaban en `\\p`).
   */
  async show(pages: readonly string[], ask: 'none' | 'yesno', waitForButton = true, speaker?: string, more = false): Promise<boolean> {
    this.instant = false;
    this.open();
    this.showSpeaker(speaker);
    for (let i = 0; i < pages.length; i++) {
      // En el cuadro caben dos líneas: si la página tiene más (una línea larga que no cabe, o
      // las que el original desplaza con \l), se avanza de línea en línea esperando A.
      const lines = this.wrap(pages[i] ?? '');
      const screens = Math.max(1, lines.length - 1);
      for (let k = 0; k < screens; k++) {
        const shown = lines.length <= 2 ? lines.join('\n') : `${lines[k] ?? ''}\n${lines[k + 1] ?? ''}`;
        await this.type(shown, k === 0 ? 0 : (lines[k] ?? '').length + 1);
        const last = i === pages.length - 1 && k === screens - 1;
        if (last && ask === 'yesno') return this.yesNo();
        if (last && !waitForButton) return true;
        // Con el avance automático, lo que no es el final pasa solo (TextPrinterWaitAutoMode).
        const auto = last ? null : autoScrollFrames();
        const pressed = this.waitForA(!last || more);
        await (auto === null ? pressed : Promise.race([pressed, this.after(auto)]));
        this.waitingA = null;
        this.arrow.setVisible(false);
      }
    }
    return true;
  }

  /** Espera ese número de fotogramas. */
  private after(frames: number): Promise<void> {
    return new Promise((resolve) => this.scene.time.delayedCall((frames * 1000) / 60, () => resolve()));
  }

  /** El recuadro con el nombre del que habla (PrepareNamebox y WindowFunc_DrawNamebox), encima del cuadro a la izquierda. */
  private nameBox: Phaser.GameObjects.GameObject[] = [];
  /** Cómo es de ancho, en casillas: lo que ocupe el nombre hasta `max`, o siempre `max`. */
  nameBoxRules = { dynamic: true, max: 8 };
  /** Pone el nombre de quien habla, o lo quita. */
  private showSpeaker(name: string | undefined): void {
    for (const o of this.nameBox) o.destroy();
    this.nameBox = [];
    const key = 'gba:name_box';
    if (!name || !this.scene.textures.exists(key)) return;
    const { dynamic, max } = this.nameBoxRules;
    const px = measureText('small', name);
    const width = dynamic ? Math.min(max, Math.ceil(px / 8)) : max;
    const texture = this.scene.textures.get(key);
    // La hoja: esquina, borde y esquina, arriba y abajo.
    for (let n = 0; n < 6; n++) if (!texture.has(`t${n}`)) texture.add(`t${n}`, 0, (n % 3) * 8, Math.floor(n / 3) * 8, 8, 8);
    for (let col = 0; col < width + 2; col++) for (const row of [0, 1]) {
      const tile = row * 3 + (col === 0 ? 0 : col === width + 1 ? 2 : 1);
      this.nameBox.push(this.scene.add.image(8 + col * 8, 104 + row * 8, key, `t${tile}`).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.ui + 1));
    }
    this.nameBox.push(new GbaText(this.scene, 16 + Math.max(0, Math.floor((width * 8 - px) / 2)), 104, name, { font: 'small', colors: nameBoxColors() }).setScrollFactor(0).setDepth(DEPTH.ui + 2));
  }

  /** Líneas que ocupa un texto en el cuadro (respeta los saltos y parte las que no caben). */
  private wrap(page: string): string[] {
    return wrapText('normal', page, this.rect.width * 8).split('\n').map((l) => l.replace(/\s+$/, '')).filter((l, i, all) => l.length > 0 || i < all.length - 1);
  }

  /**
   * Menú de opciones. Con `prompt` vacío se mantiene el mensaje que ya hay en el cuadro.
   * Devuelve el índice, o -1 si se cancela con B (solo si `cancellable`).
   */
  async choose(
    prompt: string,
    options: readonly string[],
    settings: {
      readonly cancellable?: boolean;
      readonly initial?: number;
      readonly window?: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
      readonly descriptions?: readonly string[];
      readonly visible?: number;
      readonly icons?: readonly (string | null)[];
      readonly pictures?: readonly (MenuPicture | null)[];
      readonly descriptionWindow?: { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
      readonly anchor?: { readonly left: number; readonly top: number };
    } = {},
  ): Promise<number> {
    if (settings.anchor && !settings.window) {
      // ConvertPixelWidthToTileWidth + ScriptMenu_AdjustLeftCoordFromWidth (ancho máximo 28) y el marco en +1, +1.
      const px = Math.max(0, ...options.map((o) => measureText('normal', o)));
      const width = Math.min(28, Math.floor((px + 9) / 8) + 1);
      const left = settings.anchor.left + width > 28 ? Math.max(0, 28 - width) : settings.anchor.left;
      const { anchor, ...rest } = settings;
      return this.choose(prompt, options, { ...rest, window: { left: left + 1, top: anchor.top + 1, width, height: options.length * 2 } });
    }
    if (prompt || !this.box.visible) {
      this.open();
      await this.type(prompt);
    }
    this.arrow.setVisible(false);
    // Multichoice: a la derecha, encima del cuadro de diálogo (su marco empieza en la fila 14).
    if (settings.window) {
      const { descriptions, icons, descriptionWindow } = settings;
      const extras: { destroy(): void }[] = [];
      // ShowFrontierExchangeCornerItemIconWindow: el icono de la opción en su ventana de 4×4 en (2, 9), centrado en (36, 92).
      let icon: Phaser.GameObjects.Image | null = null;
      if (icons) {
        extras.push(new GbaWindow(this.scene, { left: 2, top: 9, width: 4, height: 4 }, { depth: DEPTH.ui + 10 }));
        await this.loadIcons(icons);
      }
      // La ventana de la descripción del tutor (ShowBattleFrontierTutorWindow).
      let windowText: GbaText | null = null;
      if (descriptionWindow) {
        extras.push(new GbaWindow(this.scene, descriptionWindow, { depth: DEPTH.ui + 10 }));
        windowText = new GbaText(this.scene, descriptionWindow.left * 8, descriptionWindow.top * 8 + 1, '', { colors: TEXT_COLORS.dark }).setDepth(DEPTH.ui + 11).setScrollFactor(0);
        extras.push(windowText);
      }
      // MultichoiceDynamicEventShowSprite_OnInit: la ventana del dibujo, dos casillas a la derecha del menú.
      const { pictures } = settings;
      const beside = { left: settings.window.left + settings.window.width + 2, top: settings.window.top };
      let picture: Phaser.GameObjects.Image | null = null;
      if (pictures) {
        extras.push(new GbaWindow(this.scene, { ...beside, width: 4, height: 4 }, { depth: DEPTH.ui + 10 }), { destroy: () => picture?.destroy() });
        await this.loadIcons(pictures.map((p) => p?.path ?? null));
      }
      const describe = descriptions || icons || pictures ? (i: number): void => {
        if (descriptions && windowText) windowText.setText(descriptions[i] ?? '');
        else if (descriptions) {
          // La descripción de la opción marcada, en el cuadro (como el menú del PC).
          this.open();
          this.text.setText(descriptions[i] ?? '');
        }
        if (pictures) {
          // Centrado en la ventana; de los de dos fotogramas, el primero.
          picture?.destroy();
          const shown = pictures[i];
          const at = { x: beside.left * 8 + 16 - (shown?.size ?? 0) / 2, y: beside.top * 8 + 16 - (shown?.size ?? 0) / 2 };
          picture = shown && this.scene.textures.exists(`items:${shown.path}`)
            ? this.scene.add.image(at.x, at.y, `items:${shown.path}`).setOrigin(0).setCrop(0, 0, shown.size, shown.size).setDepth(DEPTH.ui + 12).setScrollFactor(0) : null;
        }
        if (icons) {
          icon?.destroy();
          icon = null;
          const path = icons[i];
          if (path && this.scene.textures.exists(`items:${path}`)) icon = this.scene.add.image(36, 92, `items:${path}`).setDepth(DEPTH.ui + 12).setScrollFactor(0);
        }
      } : undefined;
      try {
        return await this.runMenu(options, settings.window, settings.cancellable ?? false, settings.initial ?? 0, describe, settings.visible);
      } finally {
        (icon as Phaser.GameObjects.Image | null)?.destroy();
        for (const o of extras) o.destroy();
      }
    }
    const width = Math.min(28, DialogMenu.widthFor(options));
    const height = options.length * 2;
    const top = Math.max(1, 13 - height);
    return this.runMenu(options, { left: 29 - width, top, width, height }, settings.cancellable ?? false, settings.initial ?? 0);
  }

  private dialogMenu: DialogMenu | null = null;

  /** Carga los iconos de objetos o adornos que aún no estén (con la clave `items:<ruta>`, como la mochila). */
  private async loadIcons(paths: readonly (string | null)[]): Promise<void> {
    const missing = [...new Set(paths.filter((p): p is string => !!p && !this.scene.textures.exists(`items:${p}`)))];
    if (missing.length === 0) return;
    for (const p of missing) this.scene.load.image(`items:${p}`, p);
    await new Promise<void>((resolve) => {
      this.scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.scene.load.start();
    });
  }

  /** Un menú de opciones en ese sitio; −1 si se cancela. */
  private async runMenu(items: readonly string[], rect: { left: number; top: number; width: number; height: number }, cancellable: boolean, initial = 0, onChange?: (index: number) => void, visible?: number): Promise<number> {
    this.dialogMenu?.cancel();
    const menu = new DialogMenu(this.scene, items, rect, DEPTH.ui + 10, cancellable, initial, () => this.playSelect(), onChange, visible);
    this.dialogMenu = menu;
    try {
      return await menu.done;
    } finally {
      if (this.dialogMenu === menu) this.dialogMenu = null;
    }
  }

  /** El sonido de elegir. */
  private playSelect(): void {
    const audio = this.scene.registry.get(REGISTRY_KEYS.audio) as { playSfx?: (id: string) => void } | undefined;
    audio?.playSfx?.('select');
  }

  /** Lista con desplazamiento (tienda, PC): la descripción de la fila marcada se ve en el cuadro. */
  async chooseFromList(request: ListRequest): Promise<number> {
    this.typing?.timer.remove();
    this.typing = null;
    this.open();
    this.arrow.setVisible(false);
    const list = new ListMenu(this.scene, request, (description) => this.text.setText(description));
    this.list = list;
    try {
      return await list.result();
    } finally {
      list.destroy();
      this.list = null;
    }
  }

  /** Cantidad (1..max) junto al mensaje que ya hay en el cuadro; 0 si se cancela. */
  async chooseQuantity(request: QuantityRequest): Promise<number> {
    this.arrow.setVisible(false);
    return this.pick(new QuantityPicker(this.scene, request));
  }

  /** Una cantidad grande, cifra a cifra, junto al mensaje que ya hay; 0 si se cancela. */
  async chooseAmount(max: number): Promise<number> {
    this.arrow.setVisible(false);
    return this.pick(new AmountPicker(this.scene, max));
  }

  /** Espera a que se elija la cantidad y quita su ventana. */
  private async pick(picker: QuantityPicker | AmountPicker): Promise<number> {
    this.quantity = picker;
    try {
      return await picker.result();
    } finally {
      picker.destroy();
      this.quantity = null;
    }
  }

  /** Muestra objetos a pantalla completa hasta que se pulse A o B (o se toque la pantalla). */
  holdOverlay(objects: Phaser.GameObjects.GameObject[]): Promise<void> {
    this.closeOverlay();
    return new Promise((resolve) => {
      this.overlay = { objects, resolve };
    });
  }

  /** Quita lo que hay encima del texto (menú o lista). */
  private closeOverlay(): void {
    const overlay = this.overlay;
    if (!overlay) return;
    this.overlay = null;
    for (const o of overlay.objects) o.destroy();
    overlay.resolve();
  }

  /** Enseña el dinero; `null`, lo quita. */
  showMoney(amount: number | null): void {
    this.money.show(amount);
  }

  /** Enseña las fichas del Casino; `null`, las quita. */
  showCoins(amount: number | null): void {
    this.coins.show(amount);
  }

  /** Enseña el polvo de bayas; `null`, lo quita. */
  showBerryPowder(amount: number | null): void {
    this.powder.show(amount);
  }

  /** Enseña los ahorros; `null`, los quita. */
  showSavings(view: { readonly saved: number; readonly held: number } | null): void {
    this.savings.show(view);
  }

  /** Enseña los Puntos de Batalla; `null`, los quita. */
  showBattlePoints(amount: number | null): void {
    this.battlePoints.show(amount);
  }

  /** Pantalla de nombre del original (naming_screen.c) para el jugador, un Pokémon, una caja… */
  async askText(prompt: string, initial: string, maxLength: number, naming?: NamingRequest): Promise<string> {
    this.close();
    void prompt;
    if (!(await NameEntry.load(this.scene))) return initial;
    const target = await this.namingTarget(naming ?? { kind: 'player' });
    const entry = new NameEntry(this.scene, target, initial, maxLength);
    this.nameEntry = entry;
    const leaveHelp = enterHelp(this.scene, { place: () => 'naming' });
    try {
      return await entry.result();
    } finally {
      leaveHelp();
      entry.destroy();
      this.nameEntry = null;
    }
  }

  /** El sprite del jugador en el mapa, del índice de personajes (en la portada aún no está cargado). */
  private async playerSprite(gender: 'male' | 'female'): Promise<{ readonly path: string; readonly w: number; readonly h: number }> {
    const { cache, load } = this.scene;
    if (!cache.json.exists('characters')) {
      load.json('characters', 'characters/index.json');
      await new Promise<void>((resolve) => {
        load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        load.start();
      });
    }
    const index = cache.json.get('characters') as {
      readonly player: Readonly<Record<'male' | 'female', { readonly normal: string }>>; readonly sprites?: Readonly<Record<string, { readonly frameWidth: number; readonly frameHeight: number }>>;
    } | undefined;
    const name = index?.player[gender].normal ?? '';
    // Lo que mide cada postura lo dice el índice (los hay de 32 de ancho); si no, lo de siempre.
    const size = index?.sprites?.[name];
    return { path: `characters/${name}.png`, w: size?.frameWidth ?? 16, h: size?.frameHeight ?? 32 };
  }

  /** Icono de quien se nombra (sIconFunctions): el sprite del jugador, el icono del Pokémon o el del PC. */
  private async namingTarget(naming: NamingRequest): Promise<NamingTarget> {
    const catalog = this.scene.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined;
    const icon =
      naming.kind === 'mon' && naming.speciesId
        ? { path: catalog?.species.get(naming.speciesId)?.sprites.icon, w: 32, h: 32 }
        : naming.kind === 'box'
          ? { path: 'naming_screen/pc_icon_off.png', w: 16, h: 24 }
          : naming.kind === 'rival'
            ? { path: 'naming_screen/rival.png', w: 16, h: 32 }
          : naming.kind === 'player'
            ? await this.playerSprite(naming.playerGender ?? 'male')
            : null;
    if (icon?.path && !this.scene.textures.exists(`naming:icon:${icon.path}`)) {
      this.scene.load.spritesheet(`naming:icon:${icon.path}`, icon.path, { frameWidth: icon.w, frameHeight: icon.h });
      await new Promise<void>((resolve) => {
        this.scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.scene.load.start();
      });
    }
    return { ...naming, ...(icon?.path ? { iconPath: icon.path } : {}) };
  }

  /** Cierra el diálogo. */
  close(): void {
    this.instant = false;
    this.showSpeaker(undefined);
    this.typing?.timer.remove();
    this.typing = null;
    this.waitingA = null;
    this.dialogMenu?.cancel();
    this.money.show(null);
    for (const s of this.signs.splice(0)) s.destroy();
    for (const o of [this.box, this.text, this.arrow]) o.setVisible(false);
  }

  // ------------------------------------------------------------------------

  /** Abre el cuadro, vacío. */
  private open(): void {
    this.box.setVisible(true);
    this.text.setVisible(true).setText('');
    this.text.setColors(this.ink ?? TEXT_COLORS.dark);
  }

  /** Pregunta sí o no debajo del texto que ya está puesto. */
  ask(): Promise<boolean> {
    return this.yesNo();
  }

  /** CreateYesNoMenu de los scripts (yesnobox 20, 8): ventana 21,9 de 5×4; B es NO. */
  private async yesNo(): Promise<boolean> {
    return (await this.runMenu([tr('gText_Yes'), tr('gText_No')], { left: 21, top: 9, width: 5, height: 4 }, true)) === 0;
  }

  /** Texto fijo al instante, sin esperar (las descripciones de un menú: AddTextPrinterParameterized2 sin velocidad). */
  showInstant(page: string): void {
    this.open();
    this.instant = true;
    const typing = this.typing;
    this.typing = null;
    typing?.timer.remove();
    typing?.resolve();
    this.text.setText(this.wrap(page).slice(0, 2).join('\n'));
    this.arrow.setVisible(false);
  }

  /** Escribe letra a letra a la velocidad elegida. `alreadyShown`: las que ya estaban. */
  private type(full: string, alreadyShown = 0): Promise<void> {
    this.typing?.timer.remove();
    const perLetter = framesPerChar();
    this.text.setText(perLetter === 0 ? full : full.slice(0, alreadyShown));
    this.arrow.setVisible(false);
    if (perLetter === 0) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = this.scene.time.addEvent({
        delay: TICK_MS * perLetter,
        loop: true,
        callback: () => {
          const typing = this.typing;
          if (!typing) return;
          typing.shown = Math.min(typing.full.length, typing.shown + CHARS_PER_TICK);
          this.text.setText(typing.full.slice(0, typing.shown));
          if (typing.shown >= typing.full.length) this.finishTyping();
        },
      });
      this.typing = { full, shown: alreadyShown, timer, resolve };
    });
  }

  /** Escribe de golpe lo que falta. */
  private finishTyping(): void {
    const typing = this.typing;
    if (!typing) return;
    typing.timer.remove();
    this.typing = null;
    this.text.setText(typing.full);
    typing.resolve();
  }

  /** Con el texto a la vista, deja pasar los botones a quien los espere (un menú propio de la pantalla). */
  private passThrough = false;
  /** Deja que los botones sigan llegando al mapa. */
  setPassThrough(on: boolean): void {
    this.passThrough = on;
  }

  /** Espera A o B con el texto ya escrito (sin cerrar el cuadro). `more`: sigue más texto detrás. */
  waitForButton(more = false): Promise<void> {
    return this.waitForA(more);
  }

  /** Espera a A; si queda texto, con la flecha al final de la última línea escrita (TextPrinterWaitWithDownArrow). */
  private waitForA(more: boolean): Promise<void> {
    const lines = this.text.text.split('\n');
    const last = lines[lines.length - 1] ?? '';
    this.arrow.setPosition(this.text.x + measureText('normal', last), this.text.y + (lines.length - 1) * 16);
    this.arrow.setVisible(more);
    return new Promise((resolve) => {
      this.waitingA = resolve;
    });
  }
}
