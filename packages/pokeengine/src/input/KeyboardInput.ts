import Phaser from 'phaser';
import { errorText, type Direction, type IGameCommandBus } from '@pokejs/core';
import type { PadButton, VirtualPad } from './VirtualPad';
import { bindKeys, type BoundKeys } from './KeyMap';

const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

/** De dónde viene una pulsación: teclado físico o mando virtual (táctil). */
export type InputSource = 'keyboard' | 'pad';

/**
 * Entrada del mapa (driving side): teclado + mando virtual -> GameCommand.
 * Mantener pulsado = pasos continuos; un toque corto también cuenta (se guarda
 * hasta que el motor puede procesarlo). Teclas en `KeyMap.ts` (configurables en
 * OPCIONES); B mantenido = correr, como en el original.
 */
export class KeyboardInput {
  private readonly keys: BoundKeys | null;
  private pendingDirection: Direction | null = null;
  private pendingButton: PadButton | null = null;

  constructor(
    scene: Phaser.Scene,
    private readonly bus: IGameCommandBus,
    private readonly pad: VirtualPad | null = null,
    /** Si devuelve true, la pulsación ya la ha usado otro (p. ej. el cuadro de diálogo) y no llega al bus. */
    private readonly intercept: ((button: PadButton, source: InputSource) => boolean) | null = null,
    /** Avisos al jugador (SELECT sin objeto registrado). */
    private readonly notice: ((message: string) => void) | null = null,
  ) {
    const accept = (button: PadButton, source: InputSource): void => {
      if (this.intercept?.(button, source)) return;
      if ((DIRECTIONS as readonly string[]).includes(button)) this.pendingDirection = button as Direction;
      else this.pendingButton = button;
    };
    this.keys = bindKeys(scene, (button) => accept(button, 'keyboard'));
    const stopPad = pad?.onPress((button) => accept(button, 'pad'));
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => stopPad?.());
  }

  /** Llamar desde Scene.update(). */
  update(): void {
    if (this.bus.busy) return;
    const direction = this.heldDirection() ?? this.pendingDirection;
    if (direction) {
      this.pendingDirection = null;
      void this.bus.dispatch({ type: 'player.move', direction, running: this.isRunning(), ...(this.isDown('a') ? { creep: true } : {}) });
      return;
    }
    const button = this.pendingButton;
    this.pendingButton = null;
    switch (button) {
      case 'a':
        void this.bus.dispatch({ type: 'player.interact' });
        break;
      case 'b':
        void this.bus.dispatch({ type: 'ui.cancel' });
        break;
      case 'start':
        void this.bus.dispatch({ type: 'ui.open_menu', menu: 'start' });
        break;
      case 'r':
        void this.bus.dispatch({ type: 'dexnav.search_registered' });
        break;
      case 'select':
        // SELECT usa el objeto registrado (la bici, la caña…); sin ninguno, o donde no se puede, avisa (como el original).
        void this.bus.dispatch({ type: 'item.use_registered' }).then((r) => {
          if (!r.ok && !/busy|^command\./.test(r.error.code)) this.notice?.(errorText(r.error));
        });
        break;
      default:
        break;
    }
  }

  /** ¿Está pulsado ese botón, en el teclado o en el mando? */
  isDown(button: PadButton): boolean {
    return (this.keys?.isDown(button) ?? false) || (this.pad?.isDown(button) ?? false);
  }

  /** Correr: B mantenido (teclado o mando), como en el original. */
  isRunning(): boolean {
    return this.isDown('b') || (this.keys?.isRunHeld() ?? false);
  }

  /** La dirección que se mantiene pulsada ahora (teclado o mando). */
  heldDirection(): Direction | null {
    return DIRECTIONS.find((d) => this.isDown(d)) ?? null;
  }
}
