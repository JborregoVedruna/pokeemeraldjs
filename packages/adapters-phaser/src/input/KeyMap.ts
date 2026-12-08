import { text as tr } from '@pokejs/core';
import Phaser from 'phaser';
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

const load = (): void => {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE);
    if (raw) bindings = { ...DEFAULT_KEYS, ...(JSON.parse(raw) as Partial<Record<KeyAction, string[]>>) };
  } catch {
    bindings = { ...DEFAULT_KEYS };
  }
};
load();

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

export const onKeyBindingsChange = (fn: () => void): (() => void) => {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
};

/** Nombre corto de una tecla para mostrarla en OPCIONES. */
export const keyLabel = (code: string): string => {
  const named: Readonly<Record<string, string>> = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    ShiftLeft: tr('keys.name.ShiftLeft'), ShiftRight: tr('keys.name.ShiftRight'), ControlLeft: tr('keys.name.ControlLeft'), ControlRight: tr('keys.name.ControlRight'),
    AltLeft: tr('keys.name.AltLeft'), AltRight: tr('keys.name.AltRight'), Space: tr('keys.name.Space'), Enter: tr('keys.name.Enter'), Backspace: tr('keys.name.Backspace'),
    Escape: tr('keys.name.Escape'), Tab: tr('keys.name.Tab'), CapsLock: tr('keys.name.CapsLock'),
  };
  return named[code] ?? code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'NUM ').toUpperCase();
};

// ------------------------------------------------------------- estado global del teclado

const held = new Set<string>();
const pressListeners = new Set<(code: string) => void>();
const fastListeners = new Set<(active: boolean) => void>();
let installed = false;
/** Estado toggle de Bloq Mayús (o botón táctil) para el avance rápido sin mantener pulsada la tecla. */
let fastToggled = false;
const notifyFast = (): void => {
  for (const l of fastListeners) l(fastToggled);
};
/** Mientras se está asignando una tecla en OPCIONES, la pulsación no llega al juego. */
let capture: ((code: string) => void) | null = null;

const isBound = (code: string): boolean => KEY_ACTIONS.some((a) => bindings[a].includes(code));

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
    if (e.code === 'CapsLock' && !typing && !isBound('CapsLock')) {
      fastToggled = !fastToggled;
      notifyFast();
    }
    held.add(e.code);
    for (const l of pressListeners) l(e.code);
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());
};

/** La siguiente tecla que se pulse (para asignarla); no llega al juego. */
export const captureNextKey = (): Promise<string> => {
  install();
  return new Promise((resolve) => {
    capture = resolve;
  });
};

export const isActionHeld = (action: KeyAction): boolean => {
  install();
  return bindings[action].some((c) => held.has(c));
};

/** Avance rápido activo: tecla configurada mantenida (Mayús izq.) o toggle con Bloq Mayús / botón táctil. */
export const isFastForwardActive = (): boolean => isActionHeld('fast') || fastToggled;

export const isFastForwardToggled = (): boolean => fastToggled;

export const toggleFastForward = (): boolean => {
  fastToggled = !fastToggled;
  notifyFast();
  return fastToggled;
};

export const onFastForwardChange = (fn: (active: boolean) => void): (() => void) => {
  install();
  fastListeners.add(fn);
  return () => fastListeners.delete(fn);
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
/** MODO BOTONES L=A (OPCIONES): el botón L hace de A. Lo fija la pantalla de opciones. */
let lAsA = false;
export const setLEqualsA = (on: boolean): void => {
  lAsA = on;
};
const lEqualsA = (): boolean => lAsA;

export const bindKeys = (scene: Phaser.Scene, onPress: (button: PadButton) => void): BoundKeys => {
  install();
  const listener = (code: string): void => {
    if (!scene.sys.isActive()) return;
    for (const action of KEY_ACTIONS) {
      if (action !== 'fast' && bindings[action].includes(code)) onPress(action === 'l' && lEqualsA() ? 'a' : action);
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
