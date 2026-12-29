import Phaser from 'phaser';
import { rawText, text as tr } from '@pokejs/core';
import { wrapText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { rightAligned } from '../gba/MoneyText';
import type { PadButton } from '../input/VirtualPad';
import { BATTLE_UI_KEY, type BattleInterfaceData } from './BattleHud';

/** Un movimiento en la ventana de movimientos. */
export interface MoveSlotView {
  readonly name: string;
  readonly pp: number;
  readonly maxPp: number;
  readonly type: string;
  /** Símbolo de eficacia contra el objetivo tras "PP" (B_SHOW_EFFECTIVENESS), p. ej. "{CIRCLE_DOT}"; vacío si no. */
  readonly effectiveness?: string;
}

/** Lo que enseña la ventana de información de un movimiento. */
export interface MoveInfo {
  /** DAMAGE_CATEGORY_*: 0 físico, 1 especial, 2 de estado. */
  readonly category: number;
  readonly power: number;
  readonly accuracy: number;
  readonly description: string;
}

/** Lo que el menú de movimientos hace con START y el cursor (HandleInputChooseMove con las mecánicas). */
export interface MoveMenuHooks {
  /** START: enciende o apaga la mecánica; devuelve los movimientos que se ven ahora (o null si no cambia nada). */
  readonly onStart: (index: number) => readonly MoveSlotView[] | null;
  /** El cursor pasa a otro movimiento. */
  readonly onCursor: (index: number) => void;
  /** Vista del movimiento Z del marcado (MoveSelectionDisplayZMove), o null si se ven los cuatro. */
  readonly special: (index: number) => { readonly name: string; readonly line: string; readonly type: string } | null;
  /** B: true si solo apaga el movimiento Z y el menú sigue abierto. */
  readonly onCancel: () => boolean;
}

/** GetCurrentPPToMaxPPState (battle_message.c): 0 amarillo, 1 naranja, 2 rojo, 3 normal. */
export const ppState = (pp: number, max: number): number => {
  if (max === pp) return 3;
  if (max <= 2) return pp > 1 ? 3 : 2 - pp;
  if (max <= 7) return pp > 2 ? 3 : 2 - pp;
  if (pp === 0) return 2;
  if (pp <= Math.floor(max / 4)) return 1;
  if (pp > Math.floor(max / 2)) return 3;
  return 0;
};

/** Lo que devuelve `chooseMove` si se han cambiado dos movimientos de sitio (están en `swapped`). */
export const SWAP_MOVES = -2;

type Pending = { readonly kind: 'action' | 'move' | 'yesno'; readonly resolve: (index: number) => void; readonly cancellable: boolean; readonly count: number };

/**
 * El cuadro de texto del combate (gBattleTextboxTilemap y sStandardBattleWindowTemplates de battle_bg.c):
 * - mensaje: ventana 2,15 de 26×4 (blanco con sombra sobre el cuadro);
 * - acción: "¿Qué hará X?" en 1,15 y LUCHA/MOCHILA/POKéMON/HUIR en 17,15 con el cursor en 16+7·col, 15+2·fila;
 * - movimientos: los cuatro en 2/11,15/17 (fuente estrecha), el cursor en 1+9·col, PP en 21,15, los que
 *   quedan en 25,15 (color según lo que queda) y TIPO/ en 21,17.
 */
export class BattleWindows {
  private readonly box: Phaser.GameObjects.Image;
  private readonly message: GbaText;
  private objects: { destroy(): void }[] = [];
  private cursorImg: Phaser.GameObjects.Image | null = null;
  private pending: Pending | null = null;
  private index = 0;
  private moves: readonly MoveSlotView[] = [];
  private detail: { destroy(): void }[] = [];
  private readonly data: BattleInterfaceData | undefined;

  /** Baja el cuadro vacío `y` píxeles (la entrada con un compañero del Frente). */
  offsetBox(y: number): void {
    this.box.setY(this.boxY + y);
  }
  private boxY = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly depth: number) {
    this.data = scene.cache.json.get(BATTLE_UI_KEY) as BattleInterfaceData | undefined;
    this.box = scene.add.image(0, 0, 'battle:textbox_msg').setOrigin(0).setDepth(depth);
    this.message = new GbaText(scene, 16, 15 * 8 + 1, '', { colors: this.colors('message'), wrapWidth: 26 * 8 }).setDepth(depth + 1);
  }

  /** Los colores de la letra del cuadro o de los menús. */
  private colors(kind: 'message' | 'menu'): TextColors {
    return this.data?.[kind] ?? (kind === 'message' ? TEXT_COLORS.white : TEXT_COLORS.dark);
  }

  /** ¿Se está eligiendo algo? */
  get isChoosing(): boolean {
    return this.pending !== null;
  }

  /** ¿Se está eligiendo movimiento y L enseña o quita su descripción? */
  get describesMoves(): boolean {
    return this.pending?.kind === 'move' && this.describe !== null;
  }

  /** El texto partido en las páginas de dos líneas que caben en el cuadro. */
  pagesOf(text: string): string[] {
    const lines = wrapText('normal', text, 26 * 8).split('\n');
    const pages: string[] = [];
    for (let i = 0; i < lines.length; i += 2) pages.push(lines.slice(i, i + 2).join('\n'));
    return pages;
  }

  /** El cuadro de quien habla desde fuera (BtlCtrl_DrawVoiceoverMessageFrame): el marco del jugador y el texto oscuro en 2,15. */
  private voice: { readonly window: GbaWindow; readonly text: GbaText } | null = null;

  /** Cambia al cuadro de quien comenta el combate, o vuelve al normal. */
  voiceover(on: boolean): void {
    this.clearMenu();
    this.voice?.window.destroy();
    this.voice?.text.destroy();
    this.voice = null;
    this.message.setVisible(!on);
    this.box.setVisible(!on);
    if (!on) return this.setMessage('');
    this.voice = {
      window: new GbaWindow(this.scene, { left: 1, top: 15, width: 28, height: 4 }, { depth: this.depth + 2 }),
      text: new GbaText(this.scene, 16, 15 * 8 + 1, '', { colors: TEXT_COLORS.dark, wrapWidth: 26 * 8 }).setDepth(this.depth + 3),
    };
  }

  /** Cuadro de mensaje (BG0_Y = 0) con el texto dado. */
  setMessage(text: string): void {
    this.clearMenu();
    if (this.voice) {
      this.voice.text.setText(text);
      return;
    }
    this.box.setTexture('battle:textbox_msg');
    this.message.setVisible(true).setText(text);
  }

  /** Las bolas que quedan, si el menú las dice (`battle.menu.contest`). */
  balls = 0;

  /**
   * Acción (BG0_Y = 160): devuelve 0 LUCHA, 1 MOCHILA, 2 POKéMON, 3 HUIR (en la Zona Safari, `menu` es
   * gText_SafariZoneMenu: BALL, POKéCUBO, ACERCARSE, HUIR).
   */
  chooseAction(prompt: string, initial: number, cancellable = false, menu = 'gText_BattleMenu', /** B lleva el cursor a HUIR (B_QUICK_MOVE_CURSOR_TO_RUN). */ bToRun = false): Promise<number> {
    this.bToRun = bToRun;
    this.clearMenu();
    this.box.setTexture('battle:textbox_action');
    this.message.setVisible(false);
    const put = (x: number, y: number, value: string, colors: TextColors): void => {
      this.objects.push(new GbaText(this.scene, x, y, value, { colors }).setDepth(this.depth + 1));
    };
    put(8 + 1, 15 * 8 + 1, prompt, this.colors('message'));
    // gText_BattleMenu: "Battle{CLEAR_TO 56}Bag\nPokémon{CLEAR_TO 56}Run".
    const [l1 = '', l2 = ''] = (rawText(menu) ?? '').replace('{balls}', String(this.balls)).replace(/{(?:PALETTE|COLOR)[^}]*}/g, '').split('\n');
    const split = (line: string): [string, string] => {
      const m = /^(.*?)\{CLEAR_TO 56\}(.*)$/.exec(line);
      return m ? [m[1] ?? '', m[2] ?? ''] : [line, ''];
    };
    const [a, b] = split(l1);
    const [c, d] = split(l2);
    const x0 = 17 * 8;
    put(x0, 15 * 8 + 1, a, this.colors('menu'));
    put(x0 + 56, 15 * 8 + 1, b, this.colors('menu'));
    put(x0, 17 * 8 + 1, c, this.colors('menu'));
    put(x0 + 56, 17 * 8 + 1, d, this.colors('menu'));
    this.index = initial;
    this.placeCursor();
    return new Promise((resolve) => {
      this.pending = { kind: 'action', resolve, cancellable, count: 4 };
    });
  }

  /** Movimientos (BG0_Y = 320): índice del elegido o -1 con B. */
  chooseMove(moves: readonly MoveSlotView[], initial: number, hooks: MoveMenuHooks | null = null, describe: ((index: number) => MoveInfo | null) | null = null): Promise<number> {
    this.clearMenu();
    this.describe = describe;
    this.showInfoTab(!!describe);
    this.box.setTexture('battle:textbox_move');
    this.message.setVisible(false);
    this.hooks = hooks;
    this.index = Math.min(initial, moves.length - 1);
    this.drawMoves(moves);
    return new Promise((resolve) => {
      this.pending = { kind: 'move', resolve, cancellable: true, count: moves.length };
    });
  }

  private bToRun = false;
  /** ¿Se pueden cambiar de sitio los movimientos con SELECT? */
  canSwap = false;
  /** Los dos huecos que se acaban de cambiar. */
  swapped: readonly [number, number] = [0, 0];
  /** El hueco que se está moviendo, y su cursor. */
  private moving: number | null = null;
  private movingCursor: Phaser.GameObjects.Image | null = null;
  private hooks: MoveMenuHooks | null = null;
  private describe: ((index: number) => MoveInfo | null) | null = null;
  /** La ventana con la descripción del movimiento (B_SHOW_MOVE_DESCRIPTION, con L). */
  private info: { destroy(): void }[] | null = null;
  private infoTab: Phaser.GameObjects.Image | null = null;

  /** La pestaña "L" de la izquierda (sSpriteTemplate_MoveInfoWindow): entra a un píxel por fotograma. */
  private showInfoTab(on: boolean): void {
    this.infoTab?.destroy();
    this.infoTab = null;
    if (!on || !this.scene.textures.exists('battle:move_info_window')) return;
    this.infoTab = this.scene.add.image(-14, 92, 'battle:move_info_window').setDepth(this.depth - 1);
    this.scene.tweens.add({ targets: this.infoTab, x: 14, duration: (28 * 1000) / 60 });
  }

  /** MoveSelectionDisplayMoveDescription: categoría, potencia, precisión y descripción (ventana 1,7 de 18×6). */
  private openInfo(): void {
    const m = this.describe?.(this.index);
    if (!m) return;
    const { scene } = this;
    const depth = this.depth + 10;
    const colors = this.colors('menu');
    const put = (x: number, y: number, value: string): GbaText => new GbaText(scene, 8 + x, 57 + y, value, { font: 'narrow', colors }).setDepth(depth + 1);
    const number = (n: number): string => (n < 2 ? tr('gText_BattleSwitchWhich5') : String(n));
    this.info = [
      new GbaWindow(scene, { left: 1, top: 7, width: 18, height: 6 }, { depth }),
      put(3, 0, tr('battle.move_category')), put(56, 0, `${tr('battle.move_power')}${number(m.power)}`), put(108, 0, `${tr('battle.move_accuracy')}${number(m.accuracy)}`),
      put(0, 16, wrapText('narrow', m.description, 18 * 8)),
      scene.add.image(38, 64, 'summary:category_icons', m.category).setDepth(depth + 1),
    ];
  }

  /** Cierra la descripción del movimiento. */
  private closeInfo(): void {
    for (const o of this.info ?? []) o.destroy();
    this.info = null;
  }

  /** Los cuatro nombres, el cursor y el detalle; con un movimiento Z a la vista, su nombre y su potencia o efecto. */
  private drawMoves(moves: readonly MoveSlotView[]): void {
    this.clearMenu();
    this.moves = moves;
    const special = this.hooks?.special(this.index) ?? null;
    if (special) {
      const put = (row: number, value: string): void => {
        this.objects.push(new GbaText(this.scene, 16, row * 8 + 1, value, { font: 'narrow', colors: this.colors('menu') }).setDepth(this.depth + 1));
      };
      put(15, special.name);
      put(17, special.line);
      this.cursorImg = this.scene.add.image(8, 15 * 8, 'battle:cursor').setOrigin(0).setDepth(this.depth + 2);
      this.drawDetail({ name: special.name, pp: 1, maxPp: 1, type: special.type });
      return;
    }
    const spots = [[16, 15], [88, 15], [16, 17], [88, 17]] as const;
    spots.forEach(([x, row], i) => {
      const m = moves[i];
      this.objects.push(new GbaText(this.scene, x, row * 8 + 1, m ? m.name : '-', { font: 'narrow', colors: this.colors('menu') }).setDepth(this.depth + 1));
    });
    this.placeCursor('move');
    this.drawDetail();
  }

  /**
   * Cuadro SÍ/NO (HandleBattleWindow(YESNOBOX_X_Y) con el marco elegido en OPCIONES, gText_BattleYesNoChoice en
   * B_WIN_YESNO y el cursor en 25, 9+2·fila); el mensaje sigue a la vista. Devuelve true si se elige SÍ (B = NO).
   */
  askYesNo(): Promise<boolean> {
    return this.askTwo(tr('gText_BattleYesNoChoice'), { left: 25, width: 4 });
  }

  /** El mismo cuadro con otras dos opciones (B_CATCH_OR_NOT: capturar o no); B es la segunda. */
  askTwo(options: string, at: { readonly left: number; readonly width: number }): Promise<boolean> {
    for (const o of this.objects) o.destroy();
    this.objects = [];
    this.cursorImg?.destroy();
    this.cursorImg = null;
    this.objects.push(new GbaWindow(this.scene, { left: at.left, top: 9, width: at.width, height: 4 }, { depth: this.depth + 1 }));
    const [yes = '', no = ''] = options.split('\n');
    this.objects.push(new GbaText(this.scene, (at.left + 1) * 8, 9 * 8 + 1, yes, { colors: this.colors('menu') }).setDepth(this.depth + 2));
    this.objects.push(new GbaText(this.scene, (at.left + 1) * 8, 11 * 8 + 1, no, { colors: this.colors('menu') }).setDepth(this.depth + 2));
    this.index = 0;
    this.yesNoLeft = at.left;
    return new Promise((resolve) => {
      this.pending = { kind: 'yesno', resolve: (i) => resolve(i === 0), cancellable: true, count: 2 };
      this.placeCursor();
    });
  }

  /** Lleva el cursor a esa opción, con su sonido (las flechas, o quien enseña un combate). */
  steer(next: number): void {
    const p = this.pending;
    if (!p || next === this.index || next >= p.count) return;
    this.index = next;
    this.sound();
    this.placeCursor();
    if (p.kind !== 'move') return;
    this.hooks?.onCursor(next);
    this.drawDetail();
  }

  /** Botones mientras hay un menú abierto; devuelve si se han usado. */
  handle(button: PadButton): boolean {
    const p = this.pending;
    if (!p) return false;
    if (p.kind === 'yesno') {
      if ((button === 'up' && this.index === 1) || (button === 'down' && this.index === 0)) {
        this.index = 1 - this.index;
        this.sound();
        this.placeCursor();
      } else if (button === 'a') this.closeYesNo(this.index);
      else if (button === 'b') {
        this.sound();
        this.closeYesNo(1);
      }
      return true;
    }
    if (p.kind === 'move' && this.info) {
      if (button === 'l' || button === 'a' || button === 'b') {
        this.closeInfo();
        this.sound();
      }
      return true;
    }
    if (p.kind === 'move' && button === 'l' && this.describe) {
      this.openInfo();
      return true;
    }
    if (p.kind === 'move' && this.hooks) {
      if (button === 'start') {
        const views = this.hooks.onStart(this.index);
        if (views) {
          this.sound();
          this.drawMoves(views);
        }
        return true;
      }
      if (button === 'b' && this.hooks.onCancel()) {
        this.sound();
        this.drawMoves(this.moves);
        return true;
      }
      // Con el movimiento Z a la vista no se mueve el cursor.
      if (button !== 'a' && button !== 'b' && this.hooks.special(this.index)) return true;
    }
    if (p.kind === 'move' && this.canSwap && this.handleSwap(button, p.count)) return true;
    let next = this.index;
    if (button === 'left' && this.index & 1) next = this.index - 1;
    else if (button === 'right' && !(this.index & 1)) next = this.index + 1;
    else if (button === 'up' && this.index & 2) next = this.index - 2;
    else if (button === 'down' && !(this.index & 2)) next = this.index + 2;
    else if (button === 'a') {
      this.finish(this.index);
      return true;
    } else if (button === 'b') {
      if (p.cancellable) this.finish(-1);
      else if (p.kind === 'action' && this.bToRun && this.index !== 3) {
        this.index = 3;
        this.sound();
        this.placeCursor();
      }
      return true;
    }
    this.steer(next);
    return true;
  }

  /** HandleMoveSwitching: SELECT coge un movimiento; A o SELECT lo cambia por el que se señala y B lo suelta. */
  private handleSwap(button: PadButton, count: number): boolean {
    if (this.moving === null) {
      if (button !== 'select' || count < 2) return false;
      this.moving = this.index;
      this.movingCursor = this.scene.add.image(this.cursorImg?.x ?? 0, this.cursorImg?.y ?? 0, 'battle:cursor').setOrigin(0).setAlpha(0.5).setDepth(this.depth + 1);
      this.sound();
      return true;
    }
    if (!['a', 'b', 'select'].includes(button)) return false;
    const from = this.moving;
    this.moving = null;
    this.movingCursor?.destroy();
    this.movingCursor = null;
    this.sound();
    if (button === 'b' || from === this.index) return true;
    this.swapped = [from, this.index];
    this.finish(SWAP_MOVES);
    return true;
  }

  /** Cierra el menú abierto sin elegir (por ejemplo, si el combate cambia). */
  cancel(): void {
    this.finish(-1);
  }

  /** Cierra el cuadro SÍ/NO (HandleBattleWindow(..., WINDOW_CLEAR)) y responde. */
  private closeYesNo(value: number): void {
    const p = this.pending;
    this.pending = null;
    if (value === 0) this.sound();
    for (const o of this.objects) o.destroy();
    this.objects = [];
    this.cursorImg?.destroy();
    this.cursorImg = null;
    p?.resolve(value);
  }

  /** Cierra el menú con lo elegido. */
  private finish(value: number): void {
    this.closeInfo();
    this.showInfoTab(false);
    const p = this.pending;
    this.pending = null;
    if (value >= 0) this.sound();
    p?.resolve(value);
  }

  /** El sonido del cursor. */
  private sound(): void {
    const audio = this.scene.registry.get('pokejs.audio') as { playSfx?: (id: string) => void } | undefined;
    audio?.playSfx?.('select');
  }

  /** Columna del cuadro de dos opciones abierto. */
  private yesNoLeft = 25;

  /** Pone el cursor en la opción elegida. */
  private placeCursor(kind?: 'move'): void {
    this.cursorImg?.destroy();
    const p = kind ?? this.pending?.kind ?? (this.box.texture.key === 'battle:textbox_move' ? 'move' : 'action');
    if (p === 'yesno') {
      this.cursorImg = this.scene.add.image(this.yesNoLeft * 8, (9 + this.index * 2) * 8, 'battle:cursor').setOrigin(0).setDepth(this.depth + 3);
      return;
    }
    const col = this.index & 1;
    const row = this.index & 2 ? 1 : 0;
    // ActionSelectionCreateCursorAt / MoveSelectionCreateCursorAt: casillas 1 y 2 del cuadro.
    const x = p === 'move' ? (9 * col + 1) * 8 : (7 * col + 16) * 8;
    const y = (15 + row * 2) * 8;
    this.cursorImg = this.scene.add.image(x, y, 'battle:cursor').setOrigin(0).setDepth(this.depth + 2);
  }

  /** Vuelve a dibujar el detalle del movimiento marcado (al cambiar de objetivo cambia la eficacia). */
  showMoveDetail(view: MoveSlotView): void {
    this.moves = this.moves.map((m, i) => (i === this.index ? view : m));
    this.drawDetail();
  }

  /** PP y TIPO del movimiento marcado. */
  private drawDetail(shown?: MoveSlotView): void {
    for (const o of this.detail) o.destroy();
    this.detail = [];
    const m = shown ?? this.moves[this.index];
    if (!m) return;
    const menu = this.colors('menu');
    const pp = this.data?.pp[ppState(m.pp, m.maxPp)] ?? menu;
    const put = (x: number, y: number, value: string, colors: TextColors, font: 'normal' | 'narrow'): void => {
      this.detail.push(new GbaText(this.scene, x, y, value, { colors, font }).setDepth(this.depth + 1));
    };
    put(21 * 8, 15 * 8 + 1, `${tr('gText_MoveInterfacePP')}${m.effectiveness ?? ''}`, menu, 'narrow');
    put(25 * 8 + 2, 15 * 8 + 1, `${rightAligned(m.pp, 2)}/${rightAligned(m.maxPp, 2)}`, pp, 'normal');
    put(21 * 8, 17 * 8 + 1, `${tr('gText_MoveInterfaceType')}${m.type}`, menu, 'narrow');
  }

  /** Quita el menú dibujado. */
  private clearMenu(): void {
    for (const o of [...this.objects, ...this.detail]) o.destroy();
    this.objects = [];
    this.detail = [];
    this.cursorImg?.destroy();
    this.cursorImg = null;
  }
}
