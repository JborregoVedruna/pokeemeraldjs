import { text as tr } from '@pokejs/core';
import Phaser from 'phaser';
import { FastForwardToggle } from './fastForwardToggle';
import type { PadButton } from './VirtualPad';

/** Lo que se puede asignar a teclas: los botones de la consola y el avance rápido. */
export type KeyAction = PadButton | 'fast';
export const KEY_ACTIONS: readonly KeyAction[] = ['up', 'down', 'left', 'right', 'a', 'b', 'l', 'r', 'start', 'select', 'fast'];

/**
 * Teclas por defecto (KeyboardEvent.code, que distingue la Mayúscula izquierda de la derecha):
 * WASD o flechas para moverse, Espacio = A, C = B (mantenerla corre, como B en el original),
 * Q = L, E = R, Intro = START, Retroceso = SELECT y Mayús izquierda = avance rápido (Bloq Mayús lo activa/desactiva).
 */
export const DEFAULT_KEYS: Readonly<Record<KeyAction, readonly string[]>> = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  a: ['Space'],
  b: ['KeyC'],
  l: ['KeyQ'],
  r: ['KeyE'],
  start: ['Enter'],
  select: ['Backspace'],
  fast: ['ShiftLeft'],
};

// v3: cambiaron las teclas por defecto (Espacio = A, C = B, Mayús izq. = avance rápido).
const STORAGE = 'pokejs.keys.v3';
let bindings: Record<KeyAction, readonly string[]> = { ...DEFAULT_KEYS };
const changeListeners = new Set<() => void>();

/** Lee las teclas guardadas; sin ellas, las de siempre. */
const load = (): void => {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE);
    if (raw) bindings = { ...DEFAULT_KEYS, ...(JSON.parse(raw) as Partial<Record<KeyAction, string[]>>) };
  } catch {
    bindings = { ...DEFAULT_KEYS };
  }
};
load();

/** Las teclas de cada acción. */
export const getKeyBindings = (): Readonly<Record<KeyAction, readonly string[]>> => bindings;

/** Cambia las teclas (se guardan en el navegador, fuera de la partida). */
export const setKeyBindings = (next: Readonly<Record<KeyAction, readonly string[]>>): void => {
  bindings = { ...next };
  try {
    globalThis.localStorage?.setItem(STORAGE, JSON.stringify(bindings));
  } catch {
    /* sin almacenamiento: solo para esta sesión */
  }
  for (const l of changeListeners) l();
};

/** Avisa cuando cambien las teclas. Devuelve cómo dejar de escuchar. */
export const onKeyBindingsChange = (fn: () => void): (() => void) => {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
};

/** Teclas con nombre propio en ui-en.json (`keys.name.<code>`); las demás se muestran por su letra o número. */
const NAMED_KEYS: ReadonlySet<string> = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  'AltLeft', 'AltRight', 'Space', 'Enter', 'Backspace', 'Escape', 'Tab', 'CapsLock',
]);

/** Nombre corto de una tecla para mostrarla en OPCIONES (KEYBOARD). */
export const keyLabel = (code: string): string =>
  NAMED_KEYS.has(code) ? tr(`keys.name.${code}`) : code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'NUM ').toUpperCase();

// ------------------------------------------------------------- estado global del teclado

const held = new Set<string>();
const pressListeners = new Set<(code: string) => void>();
let installed = false;
/** Avance rápido activado con Bloq Mayús o el botón táctil FF (sin mantener tecla). */
const fastToggle = new FastForwardToggle(typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
/** Bloq Mayús alterna el avance rápido salvo que se haya asignado a un botón o se esté escribiendo. */
const capsToggles = (e: KeyboardEvent, typing: boolean): boolean => e.code === 'CapsLock' && !typing && !isBound('CapsLock');
/** Mientras se está asignando una tecla en OPCIONES, la pulsación no llega al juego. */
let capture: ((code: string) => void) | null = null;

/** Mira cada botón que se pulsa con el teclado antes que el juego; si devuelve `true`, se lo queda. */
let guard: ((button: PadButton) => boolean) | null = null;

/** Pone quien mira los botones del teclado antes que el juego. Devuelve cómo quitarlo. */
export const setKeyGuard = (next: (button: PadButton) => boolean): (() => void) => {
  install();
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
};

/** ¿Se queda alguien con esa tecla? */
const isGuarded = (code: string): boolean => KEY_ACTIONS.some((a) => a !== 'fast' && bindings[a].includes(code) && (guard?.(a) ?? false));

/** ¿Hace algo esa tecla? */
const isBound = (code: string): boolean => KEY_ACTIONS.some((a) => bindings[a].includes(code));

/** Empieza a escuchar el teclado, una sola vez. */
const install = (): void => {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  // Si se asigna Ctrl a un botón del juego, Ctrl+W/Ctrl+Q cerrarían la pestaña al
  // correr con WASD y el navegador no deja bloquearlo: si se cierra mientras se mantiene un
  // Ctrl/Cmd asignado a una acción, se pide confirmación antes de salir.
  window.addEventListener('beforeunload', (e) => {
    const modifierHeld = [...held].some((c) => /^(Control|Meta)/.test(c) && isBound(c));
    if (!modifierHeld) return;
    e.preventDefault();
    e.returnValue = '';
  });
  window.addEventListener('keydown', (e) => {
    if (capture) {
      e.preventDefault();
      const c = capture;
      capture = null;
      c(e.code);
      return;
    }
    // Las teclas del juego no hacen lo del navegador (Espacio desplaza, Retroceso…), salvo
    // mientras se escribe en un campo de texto de la página.
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (isBound(e.code) && !typing) e.preventDefault();
    if (e.repeat) return;
    if (capsToggles(e, typing)) fastToggle.capsLock('down');
    held.add(e.code);
    if (isGuarded(e.code)) return;
    for (const l of pressListeners) l(e.code);
  });
  window.addEventListener('keyup', (e) => {
    held.delete(e.code);
    // En macOS, desactivar Bloq Mayús solo da keyup (ver FastForwardToggle).
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (capsToggles(e, typing)) fastToggle.capsLock('up');
  });
  window.addEventListener('blur', () => held.clear());
};

/** La siguiente tecla que se pulse (para asignarla); no llega al juego. */
export const captureNextKey = (): Promise<string> => {
  install();
  return new Promise((resolve) => {
    capture = resolve;
  });
};

/** ¿Está pulsada la tecla de esa acción? */
export const isActionHeld = (action: KeyAction): boolean => {
  install();
  return bindings[action].some((c) => held.has(c));
};

/** Avance rápido activo: tecla configurada mantenida (Mayús izq.) o toggle con Bloq Mayús / botón táctil. */
export const isFastForwardActive = (): boolean => isActionHeld('fast') || fastToggle.active;

/** ¿Está puesto el avance rápido con Bloq Mayús? */
export const isFastForwardToggled = (): boolean => fastToggle.active;

/** Pone o quita el avance rápido. */
export const toggleFastForward = (): boolean => fastToggle.toggle();

/** Avisa cuando se ponga o se quite el avance rápido. Devuelve cómo dejar de escuchar. */
export const onFastForwardChange = (fn: (active: boolean) => void): (() => void) => {
  install();
  return fastToggle.onChange(fn);
};

export interface BoundKeys {
  isDown(button: PadButton): boolean;
  isRunHeld(): boolean;
  destroy(): void;
}

/**
 * Pulsaciones de los botones para una escena (solo mientras está activa): `onPress` recibe
 * cada una. Se quitan al apagar la escena (las escenas se reutilizan).
 */

export const bindKeys = (scene: Phaser.Scene, onPress: (button: PadButton) => void): BoundKeys => {
  install();
  const listener = (code: string): void => {
    if (!scene.sys.isActive()) return;
    for (const action of KEY_ACTIONS) {
      if (action !== 'fast' && bindings[action].includes(code)) onPress(action);
    }
  };
  pressListeners.add(listener);
  const destroy = (): void => {
    pressListeners.delete(listener);
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, destroy);
  return {
    isDown: (button) => scene.sys.isActive() && isActionHeld(button),
    // Correr es mantener B (en el teclado, la tecla de B).
    isRunHeld: () => false,
    destroy,
  };
};
