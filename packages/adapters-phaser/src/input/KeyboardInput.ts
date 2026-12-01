import Phaser from 'phaser';
import type { Direction, IGameCommandBus } from '@pokejs/core';
import type { PadButton, VirtualPad } from './VirtualPad';

const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

/** De dónde viene una pulsación: teclado físico o mando virtual (táctil). */
export type InputSource = 'keyboard' | 'pad';

/**
 * Entrada del mapa (driving side): teclado + mando virtual -> GameCommand.
 * Mantener pulsado = pasos continuos; un toque corto también cuenta (se guarda
 * hasta que el motor puede procesarlo). X/Mayús = correr; Z/Intro = A; Esc = B;
 * Retroceso o Start = menú; Select = equipo.
 */
export class KeyboardInput {
  private readonly cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private readonly run: Phaser.Input.Keyboard.Key;
  private readonly a: Phaser.Input.Keyboard.Key[];
  private readonly b: Phaser.Input.Keyboard.Key;
  private readonly start: Phaser.Input.Keyboard.Key;
  private pendingDirection: Direction | null = null;
  private pendingButton: PadButton | null = null;

  constructor(
    scene: Phaser.Scene,
    private readonly bus: IGameCommandBus,
    private readonly pad: VirtualPad | null = null,
    /** Si devuelve true, la pulsación ya la ha usado otro (p. ej. el cuadro de diálogo) y no llega al bus. */
    private readonly intercept: ((button: PadButton, source: InputSource) => boolean) | null = null,
  ) {
    const kb = scene.input.keyboard;
    if (!kb) throw new Error('Teclado no disponible en esta escena');
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.cursors = kb.createCursorKeys();
    this.run = kb.addKey(K.X);
    this.a = [kb.addKey(K.Z), kb.addKey(K.ENTER)];
    this.b = kb.addKey(K.ESC);
    this.start = kb.addKey(K.BACKSPACE);

    const remember = (direction: Direction) => () => {
      if (this.intercept?.(direction, 'keyboard')) return;
      this.pendingDirection = direction;
    };
    const press = (button: PadButton) => () => {
      if (this.intercept?.(button, 'keyboard')) return;
      this.pendingButton = button;
    };
    this.cursors.up.on('down', remember('up'));
    this.cursors.down.on('down', remember('down'));
    this.cursors.left.on('down', remember('left'));
    this.cursors.right.on('down', remember('right'));
    for (const key of this.a) key.on('down', press('a'));
    this.b.on('down', press('b'));
    this.start.on('down', press('start'));

    const stopPad = pad?.onPress((button) => {
      if (this.intercept?.(button, 'pad')) return;
      if ((DIRECTIONS as readonly string[]).includes(button)) this.pendingDirection = button as Direction;
      else this.pendingButton = button;
    });

    // Las escenas se reutilizan: sin esto, cada reinicio añadiría otro oyente a las mismas teclas.
    const keys = [this.cursors.up, this.cursors.down, this.cursors.left, this.cursors.right, ...this.a, this.b, this.start];
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      keys.forEach((k) => k.removeAllListeners('down'));
      stopPad?.();
    });
  }

  /** Llamar desde Scene.update(). */
  update(): void {
    if (this.bus.busy) return;
    const direction = this.heldDirection() ?? this.pendingDirection;
    if (direction) {
      this.pendingDirection = null;
      void this.bus.dispatch({ type: 'player.move', direction, running: this.isRunning() });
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
      case 'select':
        // SELECT usa el objeto registrado (la bici, la caña…); sin ninguno, abre el equipo.
        void this.bus.dispatch({ type: 'item.use_registered' }).then((r) => {
          if (!r.ok && r.error.code === 'item.none_registered') void this.bus.dispatch({ type: 'ui.open_menu', menu: 'party' });
        });
        break;
      default:
        break;
    }
  }

  /** Correr: X/Mayús en teclado, o mantener B pulsado en el mando (como en el original). */
  private isRunning(): boolean {
    return this.run.isDown || this.cursors.shift.isDown || (this.pad?.isDown('b') ?? false);
  }

  private heldDirection(): Direction | null {
    for (const d of DIRECTIONS) {
      if (this.cursors[d].isDown || this.pad?.isDown(d)) return d;
    }
    return null;
  }
}
