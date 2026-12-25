import type Phaser from 'phaser';
import type { StyledPage } from '@pokejs/core';
import { framesPerChar } from '../menus/settings';
import { measureText } from './GbaFonts';
import { TEXT_COLORS, type GbaText, type TextColors } from './GbaText';

/** El color de cada nombre de los textos ({COLOR BLUE}). */
const NAMED: Readonly<Record<string, TextColors>> = { DARK_GRAY: TEXT_COLORS.dark, WHITE: TEXT_COLORS.white, RED: TEXT_COLORS.red, GREEN: TEXT_COLORS.green, BLUE: TEXT_COLORS.blue };

/** Lo que cabe de una vez en la ventana: dos líneas; `from`, desde qué letra se escribe (lo de antes ya estaba). */
interface Screenful { readonly text: string; readonly from: number; readonly colors: TextColors }

/** La altura de la flecha, que sube y baja (sDownArrowYCoords). */
const ARROW_Y = [0, 1, 2, 1] as const;

/**
 * Escribe un texto letra a letra, un paso por fotograma (RunTextPrinters): para las pantallas que siguen atendiendo los botones mientras se
 * escribe. Con A o B se completa y, donde hay más, espera con la flecha roja a que se pase.
 */
export class TextPrinter {
  private queue: readonly Screenful[] = [];
  private letters = 0;
  private frame = 0;
  private perLetter = 0;
  private waiting = false;

  /**
   * @param arrow La flecha de «hay más» (`gba:down_arrow`).
   * @param plain El color de lo que no dice el suyo.
   */
  constructor(private readonly text: GbaText, private readonly arrow: Phaser.GameObjects.Image, private readonly plain: TextColors = TEXT_COLORS.dark) {
    arrow.setVisible(false);
  }

  /** ¿Queda algo por escribir o por pasar? */
  get active(): boolean {
    return this.queue.length > 0;
  }

  /**
   * Empieza a escribir.
   * @param perLetter Fotogramas por letra; sin decirlo, los de la opción VELOCIDAD DEL TEXTO. Con 0 sale de golpe.
   */
  start(pages: readonly StyledPage[], perLetter: number = framesPerChar()): void {
    this.queue = pages.flatMap((page) => {
      const lines = page.text.split('\n');
      const colors = (page.color ? NAMED[page.color] : undefined) ?? this.plain;
      return Array.from({ length: Math.max(1, lines.length - 1) }, (_, k) => ({ text: lines.slice(k, k + 2).join('\n'), from: k === 0 ? 0 : (lines[k] ?? '').length + 1, colors }));
    });
    this.perLetter = perLetter;
    this.begin();
  }

  /** Borra lo escrito y deja de escribir. */
  clear(): void {
    this.queue = [];
    this.begin();
  }

  /** Un fotograma; `press`: se ha pulsado A o B. */
  tick(press: boolean): void {
    const now = this.queue[0];
    if (!now) return;
    this.frame++;
    if (this.waiting) {
      if (press) {
        this.queue = this.queue.slice(1);
        this.begin();
      } else this.bounce();
      return;
    }
    if (press || this.perLetter === 0) this.letters = now.text.length;
    else if (this.frame % this.perLetter === 0) this.letters++;
    this.text.setText(now.text.slice(0, this.letters));
    if (this.letters < now.text.length) return;
    if (this.queue.length === 1) this.queue = [];
    else this.wait(now.text);
  }

  /** Prepara lo siguiente. */
  private begin(): void {
    const now = this.queue[0];
    this.waiting = false;
    this.frame = 0;
    this.letters = now?.from ?? 0;
    this.arrow.setVisible(false);
    this.text.setColors(now?.colors ?? this.plain).setText(now?.text.slice(0, this.letters) ?? '');
  }

  /** Pone la flecha detrás de la última letra. */
  private wait(shown: string): void {
    const lines = shown.split('\n');
    this.waiting = true;
    this.frame = 0;
    this.arrow.setPosition(this.text.x + measureText('normal', lines[lines.length - 1] ?? ''), this.text.y + (lines.length - 1) * 16).setVisible(true);
    this.bounce();
  }

  /** La flecha sube y baja. */
  private bounce(): void {
    const y = ARROW_Y[Math.floor(this.frame / 8) % ARROW_Y.length] ?? 0;
    this.arrow.setCrop(0, y, 8, 16).setDisplayOrigin(0, y);
  }
}
