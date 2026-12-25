import type { DemoScript, DemoStep } from '@pokejs/core';
import type { ButtonQueue } from '../menus/ButtonQueue';

/** La demostración se ha visto hasta el final: la pantalla que se enseñaba se cierra. */
export class DemoEnded extends Error {
  constructor() {
    super('Se acabó la demostración');
  }
}

/** Lo que hace quien enseña además de pulsar botones. */
export interface AutopilotActions {
  /** Dice un texto y acaba cuando quien mira lo ha leído. */
  say(key: string): Promise<unknown>;
  /** Oscurece la pantalla, salvo lo que se queda a la luz. */
  shade(step: Extract<DemoStep, { readonly shade: number }>): void;
  /** No queda nada por hacer y la pantalla sigue abierta. */
  end(): void;
}

/**
 * Quien maneja una pantalla él solo (Task_WallyTutorialBagMenu, Task_Bag_TeachyTv*): mientras la pantalla espera un botón, cada tantos
 * fotogramas pulsa el siguiente o dice algo.
 */
export class Autopilot {
  private waited = 0;
  private step = 0;
  private busy = false;

  constructor(private readonly queue: ButtonQueue, private readonly script: DemoScript, private readonly actions: AutopilotActions) {}

  /** Un fotograma. */
  tick(): void {
    if (this.busy || !this.queue.waiting) return;
    const { steps, every } = this.script;
    let next = steps[this.step];
    // Cambiar la luz no lleva tiempo.
    for (; typeof next === 'object' && 'shade' in next; next = steps[++this.step]) this.actions.shade(next);
    if (++this.waited < every) return;
    this.waited = 0;
    this.step++;
    if (next === undefined) this.finish();
    else if (typeof next === 'string') this.queue.push(next);
    else void this.talk(next.say);
  }

  /** Dice algo; si era lo último, se acabó. */
  private async talk(key: string): Promise<void> {
    this.busy = true;
    await this.actions.say(key);
    this.busy = false;
    if (this.step >= this.script.steps.length) this.finish();
  }

  /** Lo deja. */
  private finish(): void {
    this.busy = true;
    this.actions.end();
  }
}
