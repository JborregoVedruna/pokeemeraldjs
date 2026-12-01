import Phaser from 'phaser';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { BattleMenu } from '../battle/BattleMenu';
import type { InputSource } from '../input/KeyboardInput';
import type { PadButton } from '../input/VirtualPad';
import type { ListRequest, QuantityRequest } from '@pokejs/core';
import { ListMenu } from './ListMenu';
import { MoneyBox } from './MoneyBox';
import { NameEntry } from './NameEntry';
import { QuantityPicker } from './QuantityPicker';
import { FRAMES_PER_CHAR, getOptions } from '../menus/settings';

const BOX = { x: 4, y: SCREEN_HEIGHT - 46, width: SCREEN_WIDTH - 8, height: 42 } as const;
/** Caracteres escritos por cada tic de la máquina de escribir (~60 por segundo). */
const CHARS_PER_TICK = 1;
const TICK_MS = 1000 / 60;

/**
 * Cuadro de diálogo del mapa: páginas con efecto máquina de escribir, espera de
 * A para avanzar, pregunta Sí/No y menús de elección. Toda la entrada le llega
 * por `handle` (teclado y mando virtual) o por el puntero.
 */
export class DialogBox {
  private readonly box: Phaser.GameObjects.Rectangle;
  private readonly text: Phaser.GameObjects.Text;
  private readonly arrow: Phaser.GameObjects.Text;
  private readonly menu: BattleMenu;
  private typing: { full: string; shown: number; timer: Phaser.Time.TimerEvent; resolve: () => void } | null = null;
  private waitingA: (() => void) | null = null;
  private nameEntry: NameEntry | null = null;
  private list: ListMenu | null = null;
  private quantity: QuantityPicker | null = null;
  private readonly money: MoneyBox;
  private readonly coins: MoneyBox;
  private readonly powder: MoneyBox;
  /** Pantalla completa (mapa de Hoenn) que se cierra con A o B. */
  /** Pantalla que se queda con los botones mientras está abierta (escena de evolución…). */
  capture: ((button: PadButton) => boolean) | null = null;
  private overlay: { objects: Phaser.GameObjects.GameObject[]; resolve: () => void } | null = null;

  constructor(private readonly scene: Phaser.Scene) {
    this.box = scene.add
      .rectangle(BOX.x, BOX.y, BOX.width, BOX.height, 0xffffff)
      .setOrigin(0)
      .setStrokeStyle(2, 0x1d1d2b)
      .setScrollFactor(0)
      .setDepth(DEPTH.ui)
      .setVisible(false);
    this.text = scene.add
      .text(BOX.x + 8, BOX.y + 5, '', { fontFamily: 'monospace', fontSize: '10px', color: '#1d1d2b', wordWrap: { width: BOX.width - 20 }, lineSpacing: 3 })
      .setScrollFactor(0)
      .setDepth(DEPTH.ui + 1)
      .setVisible(false);
    this.arrow = scene.add
      .text(BOX.x + BOX.width - 12, BOX.y + BOX.height - 13, '▼', { fontFamily: 'monospace', fontSize: '8px', color: '#e76f51' })
      .setScrollFactor(0)
      .setDepth(DEPTH.ui + 1)
      .setVisible(false);
    scene.tweens.add({ targets: this.arrow, alpha: 0.2, duration: 400, yoyo: true, repeat: -1 });
    this.menu = new BattleMenu(scene, DEPTH.ui + 10);
    this.money = new MoneyBox(scene);
    this.coins = new MoneyBox(scene, 'FICHAS', '', 34);
    this.powder = new MoneyBox(scene, 'POLVO', '', 4);
    scene.input.on('pointerdown', () => {
      if (this.overlay) return this.closeOverlay();
      if (!this.menu.isOpen && !this.nameEntry && !this.list && !this.quantity) this.handle('a');
    });
  }

  /** ¿Está el cuadro (o un menú) en pantalla? Mientras lo esté, se queda con toda la entrada. */
  get isActive(): boolean {
    return this.box.visible || this.menu.isOpen || this.nameEntry !== null || this.list !== null || this.quantity !== null || this.overlay !== null;
  }

  /** Recibe una pulsación. Devuelve true si la ha consumido. */
  handle(button: PadButton, source: InputSource = 'pad'): boolean {
    if (this.capture?.(button)) return true;
    if (this.nameEntry) {
      // El teclado físico escribe directamente (lo atiende la propia pantalla).
      if (source === 'pad') this.nameEntry.handle(button);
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
    if (this.menu.isOpen) {
      if (button === 'up') this.menu.move(0, -1);
      else if (button === 'down') this.menu.move(0, 1);
      else if (button === 'left') this.menu.move(-1, 0);
      else if (button === 'right') this.menu.move(1, 0);
      else if (button === 'a') this.menu.confirm();
      else if (button === 'b') this.menu.cancel();
      return true;
    }
    if (!this.isActive || this.passThrough) return false;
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

  /** Escribe las páginas una a una esperando A; con `yesno` pregunta en la última y devuelve la respuesta. */
  async show(pages: readonly string[], ask: 'none' | 'yesno', waitForButton = true): Promise<boolean> {
    this.open();
    for (let i = 0; i < pages.length; i++) {
      await this.type(pages[i] ?? '');
      const last = i === pages.length - 1;
      if (last && ask === 'yesno') return this.yesNo();
      if (last && !waitForButton) return true;
      await this.waitForA();
    }
    return true;
  }

  /**
   * Menú de opciones. Con `prompt` vacío se mantiene el mensaje que ya hay en el cuadro.
   * Devuelve el índice, o -1 si se cancela con B (solo si `cancellable`).
   */
  async choose(prompt: string, options: readonly string[], settings: { readonly cancellable?: boolean; readonly initial?: number } = {}): Promise<number> {
    if (prompt || !this.box.visible) {
      this.open();
      await this.type(prompt);
    }
    this.arrow.setVisible(false);
    const longest = Math.max(...options.map((o) => o.length));
    const width = Math.min(SCREEN_WIDTH - 8, Math.max(64, longest * 6 + 24));
    const height = options.length * 14 + 10;
    const index = await this.menu.open(
      options.map((label) => ({ label })),
      { x: SCREEN_WIDTH - width - 4, y: BOX.y - height - 2, width, height, columns: 1, rowHeight: 14 },
      settings.cancellable ?? false,
      settings.initial ?? 0,
    );
    return index ?? -1;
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
    const picker = new QuantityPicker(this.scene, request);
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

  private closeOverlay(): void {
    const overlay = this.overlay;
    if (!overlay) return;
    this.overlay = null;
    for (const o of overlay.objects) o.destroy();
    overlay.resolve();
  }

  showMoney(amount: number | null): void {
    this.money.show(amount);
  }

  showCoins(amount: number | null): void {
    this.coins.show(amount);
  }

  showBerryPowder(amount: number | null): void {
    this.powder.show(amount);
  }

  /** Pantalla de escribir un nombre. */
  async askText(prompt: string, initial: string, maxLength: number): Promise<string> {
    this.close();
    const entry = new NameEntry(this.scene, prompt, initial, maxLength);
    this.nameEntry = entry;
    try {
      return await entry.result();
    } finally {
      entry.destroy();
      this.nameEntry = null;
    }
  }

  close(): void {
    this.typing?.timer.remove();
    this.typing = null;
    this.waitingA = null;
    this.menu.close(null);
    this.money.show(null);
    for (const o of [this.box, this.text, this.arrow]) o.setVisible(false);
  }

  // ------------------------------------------------------------------------

  private open(): void {
    this.box.setVisible(true);
    this.text.setVisible(true).setText('');
  }

  private async yesNo(): Promise<boolean> {
    const index = await this.menu.open(
      [{ label: 'SÍ' }, { label: 'NO' }],
      { x: SCREEN_WIDTH - 52, y: BOX.y - 40, width: 48, height: 38, columns: 1, rowHeight: 14 },
      true,
    );
    // B en una pregunta equivale a "NO", como en el original.
    return index === 0;
  }

  private type(full: string): Promise<void> {
    this.typing?.timer.remove();
    this.text.setText('');
    this.arrow.setVisible(false);
    return new Promise((resolve) => {
      const timer = this.scene.time.addEvent({
        delay: TICK_MS * (FRAMES_PER_CHAR[getOptions().textSpeed] ?? 1),
        loop: true,
        callback: () => {
          const typing = this.typing;
          if (!typing) return;
          typing.shown = Math.min(typing.full.length, typing.shown + CHARS_PER_TICK);
          this.text.setText(typing.full.slice(0, typing.shown));
          if (typing.shown >= typing.full.length) this.finishTyping();
        },
      });
      this.typing = { full, shown: 0, timer, resolve };
    });
  }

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
  setPassThrough(on: boolean): void {
    this.passThrough = on;
  }

  /** Espera A o B con el texto ya escrito (sin cerrar el cuadro). */
  waitForButton(): Promise<void> {
    return this.waitForA();
  }

  private waitForA(): Promise<void> {
    this.arrow.setVisible(true);
    return new Promise((resolve) => {
      this.waitingA = resolve;
    });
  }
}
