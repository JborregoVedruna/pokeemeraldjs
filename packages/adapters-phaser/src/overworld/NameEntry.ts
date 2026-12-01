import Phaser from 'phaser';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import type { PadButton } from '../input/VirtualPad';

const ROWS = ['ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZ.,-!', 'abcdefghij', 'klmnopqrst', "uvwxyz?' ", '0123456789'] as const;
const COLS = 10;
const CELL = { w: 14, h: 12 } as const;
const GRID = { x: (SCREEN_WIDTH - COLS * CELL.w) / 2, y: 40 } as const;
/** Fila de botones bajo la rejilla: BORRAR y OK. */
const ACTIONS = ['BORRAR', 'OK'] as const;
const FONT = { fontFamily: 'monospace', fontSize: '10px', color: '#1d1d2b' } as const;

/**
 * Pantalla de escribir nombre (motes): rejilla de letras manejable con la
 * cruceta y A (añadir) / B (borrar) / Start (aceptar), o escribiendo
 * directamente con el teclado físico (Intro acepta, Retroceso borra).
 */
export class NameEntry {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly cells: Phaser.GameObjects.Text[] = [];
  private readonly field: Phaser.GameObjects.Text;
  private readonly cursor: Phaser.GameObjects.Rectangle;
  private row = 0;
  private col = 0;
  private value: string;
  private resolve: ((value: string) => void) | null = null;
  private readonly onKey: (e: KeyboardEvent) => void;

  constructor(private readonly scene: Phaser.Scene, prompt: string, initial: string, private readonly maxLength: number) {
    this.value = initial.slice(0, maxLength);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.objects.push(o);
      return o;
    };
    add(scene.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0xf8f8f0).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.ui + 20).setInteractive());
    add(scene.add.text(8, 6, prompt, { ...FONT, fontStyle: 'bold' }).setScrollFactor(0).setDepth(DEPTH.ui + 21));
    this.field = add(scene.add.text(8, 22, '', { ...FONT, fontSize: '11px' }).setScrollFactor(0).setDepth(DEPTH.ui + 21));
    this.cursor = add(scene.add.rectangle(0, 0, CELL.w, CELL.h).setOrigin(0).setStrokeStyle(1, 0xe76f51).setScrollFactor(0).setDepth(DEPTH.ui + 21));
    ROWS.forEach((chars, r) => {
      [...chars.padEnd(COLS, ' ')].forEach((ch, c) => {
        const cell = add(
          scene.add
            .text(GRID.x + c * CELL.w + 4, GRID.y + r * CELL.h + 1, ch, FONT)
            .setScrollFactor(0)
            .setDepth(DEPTH.ui + 21)
            .setInteractive({ useHandCursor: true }),
        );
        cell.on('pointerdown', () => {
          this.moveTo(r, c);
          this.press();
        });
        this.cells.push(cell);
      });
    });
    ACTIONS.forEach((label, i) => {
      const button = add(
        scene.add
          .text(GRID.x + i * 76, GRID.y + ROWS.length * CELL.h + 6, label, { ...FONT, backgroundColor: '#e6e0c8', padding: { x: 6, y: 2 } })
          .setScrollFactor(0)
          .setDepth(DEPTH.ui + 21)
          .setInteractive({ useHandCursor: true }),
      );
      button.on('pointerdown', () => {
        this.moveTo(ROWS.length, i);
        this.press();
      });
    });
    this.onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') this.finish();
      else if (e.key === 'Backspace') this.erase();
      else if (e.key === 'ArrowUp') this.move(0, -1);
      else if (e.key === 'ArrowDown') this.move(0, 1);
      else if (e.key === 'ArrowLeft') this.move(-1, 0);
      else if (e.key === 'ArrowRight') this.move(1, 0);
      else if (e.key.length === 1) this.type(e.key);
      else return;
      e.preventDefault();
    };
    scene.input.keyboard?.on('keydown', this.onKey);
    this.render();
  }

  /** Resuelve con el texto al aceptar. */
  result(): Promise<string> {
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  /** Botones del mando (o teclas mapeadas que no son del teclado físico). */
  handle(button: PadButton): void {
    if (button === 'up') this.move(0, -1);
    else if (button === 'down') this.move(0, 1);
    else if (button === 'left') this.move(-1, 0);
    else if (button === 'right') this.move(1, 0);
    else if (button === 'a') this.press();
    else if (button === 'b') this.erase();
    else if (button === 'start') this.finish();
  }

  destroy(): void {
    this.scene.input.keyboard?.off('keydown', this.onKey);
    for (const o of this.objects) o.destroy();
    this.objects.length = 0;
  }

  private move(dx: number, dy: number): void {
    const rows = ROWS.length + 1;
    const row = (this.row + dy + rows) % rows;
    const cols = row === ROWS.length ? ACTIONS.length : COLS;
    const col = dy !== 0 ? Math.min(this.col, cols - 1) : (this.col + dx + cols) % cols;
    this.moveTo(row, col);
  }

  private moveTo(row: number, col: number): void {
    this.row = row;
    this.col = col;
    this.render();
  }

  private press(): void {
    if (this.row === ROWS.length) {
      if (this.col === 0) this.erase();
      else this.finish();
      return;
    }
    const ch = ROWS[this.row]?.[this.col];
    if (ch) this.type(ch);
  }

  private type(ch: string): void {
    if (this.value.length >= this.maxLength) return;
    this.value += ch;
    this.render();
  }

  private erase(): void {
    this.value = this.value.slice(0, -1);
    this.render();
  }

  private finish(): void {
    const resolve = this.resolve;
    this.resolve = null;
    resolve?.(this.value);
  }

  private render(): void {
    const blanks = '_'.repeat(Math.max(0, this.maxLength - this.value.length));
    this.field.setText(`${this.value}${blanks}`);
    if (this.row === ROWS.length) {
      this.cursor.setPosition(GRID.x + this.col * 76 - 1, GRID.y + ROWS.length * CELL.h + 5).setSize(52, 16);
    } else {
      this.cursor.setPosition(GRID.x + this.col * CELL.w, GRID.y + this.row * CELL.h).setSize(CELL.w, CELL.h);
    }
  }
}
