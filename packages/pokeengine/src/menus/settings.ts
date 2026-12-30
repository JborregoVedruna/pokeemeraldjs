import { GAME_RULES, parseRuleChoice, type RuleChoice } from '@pokejs/core';
import { setFrameType } from '../gba/GbaWindow';
import { FAST_FORWARD_SPEEDS } from '../input/fastForwardToggle';
import { DEFAULT_AUDIO } from './audioOption';

export { channelVolumes } from './audioOption';

export { FAST_FORWARD_SPEEDS };
/**
 * Opciones del jugador (option_menu.c): se guardan en el navegador, fuera de la partida,
 * y se aplican al arrancar.
 */
export interface GameOptions {
  /** Velocidad del texto: 0 lenta, 1 media, 2 rápida. */
  textSpeed: 0 | 1 | 2;
  /** AUDIO (extra propio): con sonido o en silencio todo (música, efectos y gritos), sin tocar MÚSICA ni EFECTOS. */
  audio: boolean;
  music: boolean;
  sounds: boolean;
  /** Velocidad del avance rápido (mientras se mantiene su tecla). */
  fastForward: number;
  /** ESCENA COMBATE (animaciones de los movimientos): sí/no. */
  battleScene: boolean;
  /** ESTILO COMBATE: CAMBIO (pregunta si cambiar al debilitar al rival) o FIJO. */
  battleStyle: 'shift' | 'set';
  /** SONIDO: MONO o ESTÉREO. */
  sound: 'mono' | 'stereo';
  /** MARCO de las ventanas (1..20). */
  frameType: number;
  /** REGLAS DE COMBATE: las del juego, las de una generación o cada una por su lado. */
  battleRules: RuleChoice;
}

const KEY = 'pokejs.options';
const DEFAULTS: GameOptions = { textSpeed: 1, audio: DEFAULT_AUDIO, music: true, sounds: true, fastForward: 20, battleScene: true, battleStyle: 'shift', sound: 'mono', frameType: 1, battleRules: GAME_RULES };
/** Fotogramas por letra de cada velocidad (lenta 8, media 4, rápida 1, como en el original). */
export const FRAMES_PER_CHAR = [8, 4, 1] as const;

/** Lo que cambia el juego en los textos (config/text.h): de golpe, y cuántos fotogramas esperan antes de pasar solos. */
let textRules: { readonly instant: () => boolean; readonly autoScrollFrames: number | null } = { instant: () => false, autoScrollFrames: null };
/** Las reglas del texto de este juego: si pasa solo, si va al instante… */
export const setTextRules = (rules: typeof textRules): void => {
  textRules = rules;
};
/** Fotogramas por letra con la velocidad elegida (0: el texto entero de golpe). */
export const framesPerChar = (): number => (textRules.instant() ? 0 : FRAMES_PER_CHAR[current.textSpeed] ?? 1);
/** Cuánto espera el texto para pasar solo, o `null` si no pasa. */
export const autoScrollFrames = (): number | null => textRules.autoScrollFrames;

let current: GameOptions = { ...DEFAULTS };
const listeners = new Set<(o: GameOptions) => void>();

/** Lee las opciones guardadas; las que falten, las de siempre. */
export const loadOptions = (): GameOptions => {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) current = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<GameOptions>) };
    current.battleRules = parseRuleChoice(current.battleRules);
    // Una velocidad guardada que ya no existe vuelve a la de por defecto.
    if (!(FAST_FORWARD_SPEEDS as readonly number[]).includes(current.fastForward)) current.fastForward = DEFAULTS.fastForward;
  } catch {
    current = { ...DEFAULTS };
  }
  setFrameType(current.frameType);
  return current;
};

/** Las opciones de ahora. */
export const getOptions = (): GameOptions => current;


/** Cambia las opciones, las guarda y avisa. */
export const setOptions = (next: GameOptions): void => {
  current = { ...next };
  setFrameType(current.frameType);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(current));
  } catch {
    /* navegación privada: solo para esta sesión */
  }
  for (const l of listeners) l(current);
};

/** Avisa cuando cambien las opciones. Devuelve cómo dejar de escuchar. */
export const onOptionsChange = (fn: (o: GameOptions) => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Dónde se guarda la partida: cada juego tiene una sola, como en el original (decidido el 2026-12-30). */
export const SAVE_SLOT = 'ranura-1';

let eventsKey = 'pokejs.events';

/** Dice de qué juego son los ajustes que no se comparten (`GameDefinition.saves`): cada uno recuerda sus eventos. */
export const useSettingsOf = (game = ''): void => {
  eventsKey = game ? `pokejs.${game}.events` : 'pokejs.events';
};

/** Los eventos especiales encendidos de este juego (EVENTOS del menú principal). De fábrica, ninguno. */
export const getActiveEvents = (): readonly string[] => {
  try {
    const saved: unknown = JSON.parse(globalThis.localStorage?.getItem(eventsKey) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

/** Enciende o apaga un evento y lo recuerda para la próxima vez. */
export const setEventActive = (id: string, on: boolean): void => {
  const others = getActiveEvents().filter((active) => active !== id);
  try {
    globalThis.localStorage?.setItem(eventsKey, JSON.stringify(on ? [...others, id] : others));
  } catch {
    /* sin almacenamiento no se puede recordar: se queda como estaba */
  }
};
