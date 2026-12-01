/**
 * Opciones del jugador (option_menu.c): se guardan en el navegador, fuera de la partida,
 * y se aplican al arrancar.
 */
export interface GameOptions {
  /** Velocidad del texto: 0 lenta, 1 media, 2 rápida. */
  textSpeed: 0 | 1 | 2;
  music: boolean;
  sounds: boolean;
}

const KEY = 'pokejs.options';
const DEFAULTS: GameOptions = { textSpeed: 2, music: true, sounds: true };
/** Fotogramas por letra de cada velocidad (lenta 8, media 4, rápida 1, como en el original). */
export const FRAMES_PER_CHAR = [8, 4, 1] as const;

let current: GameOptions = { ...DEFAULTS };
const listeners = new Set<(o: GameOptions) => void>();

export const loadOptions = (): GameOptions => {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) current = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<GameOptions>) };
  } catch {
    current = { ...DEFAULTS };
  }
  return current;
};

export const getOptions = (): GameOptions => current;

export const setOptions = (next: GameOptions): void => {
  current = { ...next };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(current));
  } catch {
    /* navegación privada: solo para esta sesión */
  }
  for (const l of listeners) l(current);
};

export const onOptionsChange = (fn: (o: GameOptions) => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Ranuras de guardado y la última usada (la que se ofrece primero). */
export const SAVE_SLOTS = ['ranura-1', 'ranura-2', 'ranura-3'] as const;
const LAST_SLOT_KEY = 'pokejs.lastSlot';

export const getLastSlot = (): string | null => {
  try {
    return globalThis.localStorage?.getItem(LAST_SLOT_KEY) ?? null;
  } catch {
    return null;
  }
};

export const setLastSlot = (slot: string): void => {
  try {
    globalThis.localStorage?.setItem(LAST_SLOT_KEY, slot);
  } catch {
    /* sin almacenamiento persistente */
  }
};
