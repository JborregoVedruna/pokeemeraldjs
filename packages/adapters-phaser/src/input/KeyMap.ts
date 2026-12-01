import Phaser from 'phaser';
import type { PadButton } from './VirtualPad';

const K = Phaser.Input.Keyboard.KeyCodes;

/**
 * Teclas de cada botón de la consola. La cruceta va con las flechas o con WASD;
 * A = Z/Intro/Espacio, B = X/Esc (mantener B corre, como en el original),
 * START = Retroceso/Q y SELECT = C.
 */
export const KEY_BINDINGS: Readonly<Record<PadButton, readonly number[]>> = {
  up: [K.UP, K.W],
  down: [K.DOWN, K.S],
  left: [K.LEFT, K.A],
  right: [K.RIGHT, K.D],
  a: [K.Z, K.ENTER, K.SPACE],
  b: [K.X, K.ESC],
  start: [K.BACKSPACE, K.Q],
  select: [K.C],
};

/** Teclas que hacen correr además de B. */
export const RUN_KEYS: readonly number[] = [K.SHIFT];

export interface BoundKeys {
  isDown(button: PadButton): boolean;
  isRunHeld(): boolean;
  destroy(): void;
}

/**
 * Registra las teclas de todos los botones en una escena: `onPress` recibe cada
 * pulsación. Los oyentes se quitan al apagar la escena (las escenas se reutilizan).
 */
export const bindKeys = (scene: Phaser.Scene, onPress: (button: PadButton) => void): BoundKeys | null => {
  const kb = scene.input.keyboard;
  if (!kb) return null;
  const keys = new Map<PadButton, Phaser.Input.Keyboard.Key[]>();
  const all: Phaser.Input.Keyboard.Key[] = [];
  for (const [button, codes] of Object.entries(KEY_BINDINGS) as [PadButton, readonly number[]][]) {
    const list = codes.map((code) => kb.addKey(code, true, false));
    list.forEach((key) => key.on('down', () => onPress(button)));
    keys.set(button, list);
    all.push(...list);
  }
  const run = RUN_KEYS.map((code) => kb.addKey(code, true, false));
  const destroy = (): void => all.forEach((k) => k.removeAllListeners('down'));
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, destroy);
  return {
    isDown: (button) => (keys.get(button) ?? []).some((k) => k.isDown),
    isRunHeld: () => run.some((k) => k.isDown),
    destroy,
  };
};
