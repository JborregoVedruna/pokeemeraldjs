import type Phaser from 'phaser';
import type { BattleWindows } from './BattleWindows';

/** Cómo acaba una página: sigue sola tras una pausa (o con A), espera al botón ({PAUSE_UNTIL_PRESS}, "\\p") o se queda escrita. */
export type PageEnd = 'auto' | 'press' | 'keep';

/** Lo que espera el texto antes de seguir solo (TextPrinterWaitAutoMode). */
const AUTO_SCROLL = 49;

/** Escribe letra a letra en el cuadro del combate; lo usan el combate y la escena de evolución. */
export class BattleText {
  private next: (() => void) | null = null;
  /** Sin nadie a los botones (gTextFlags.autoScroll): también siguen solas las páginas que esperarían a A. */
  handsFree = false;

  constructor(private readonly scene: Phaser.Scene, private readonly windows: () => BattleWindows | null, /** Lo que esperan los textos, sobre 16 (B_WAIT_TIME_MULTIPLIER). */ private readonly waitTime: () => number = () => 16) {}

  /** A o B: termina de escribir la página o pasa a la siguiente. */
  advance(): void {
    this.next?.();
  }

  /** Olvida lo que se estuviera diciendo en el combate anterior, si se dejó a medias. */
  reset(): void {
    this.next = null;
    this.handsFree = false;
  }

  /** Lo que no cabe en las dos líneas del cuadro pasa a otra página. */
  private split(pages: readonly string[]): string[] {
    return pages.filter((p) => p.length > 0).flatMap((page) => this.windows()?.pagesOf(page) ?? [page]);
  }

  /** Dice varias páginas. `end`: si la última espera a A o sigue sola. */
  async say(pages: readonly string[], end: PageEnd = 'auto'): Promise<void> {
    for (const page of this.split(pages)) await this.page(page, end);
  }

  /** La última página se queda escrita mientras se elige SÍ o NO. */
  async ask(asked: readonly string[]): Promise<boolean> {
    const pages = this.split(asked);
    for (const page of pages.slice(0, -1)) await this.page(page);
    await this.page(pages[pages.length - 1] ?? '', 'keep');
    return (await this.windows()?.askYesNo()) ?? false;
  }

  /** Escribe una página y espera a que se lea. */
  page(message: string, end: PageEnd = 'auto'): Promise<void> {
    const windows = this.windows();
    if (!windows) return Promise.resolve();
    const { scene } = this;
    return new Promise((resolve) => {
      let shown = 0;
      let done = false;
      let hold: Phaser.Time.TimerEvent | null = null;
      windows.setMessage('');
      const finish = (): void => {
        if (done) return;
        done = true;
        this.next = null;
        hold?.remove(false);
        resolve();
      };
      const typed = (): void => {
        timer.remove(false);
        windows.setMessage(message);
        if (end === 'keep') return finish();
        // Los mensajes del combate siguen solos tras una pausa (B_WAIT_TIME_LONG), o al pulsar A.
        if (end === 'auto') hold = scene.time.delayedCall((1000 * this.waitTime()) / 16, finish);
        else if (this.handsFree) hold = scene.time.delayedCall((AUTO_SCROLL * 1000) / 60, finish);
        this.next = finish;
      };
      const timer = scene.time.addEvent({
        delay: (1000 / 60) * 2,
        repeat: Math.max(0, message.length - 1),
        callback: () => {
          shown++;
          windows.setMessage(message.slice(0, shown));
          if (shown >= message.length) typed();
        },
      });
      this.next = typed;
      if (message.length === 0) typed();
    });
  }
}
