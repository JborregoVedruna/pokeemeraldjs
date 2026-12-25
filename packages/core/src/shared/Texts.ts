import coreEn from '../text/core-en.json';

/**
 * Textos del juego por clave (CLAUDE.md, sección 6): cada idioma es una tabla de ficheros `-en.json`
 * (después, sus gemelos `-sp.json`). `core` trae la suya (text/core-en.json); la interfaz y el pipeline
 * añaden las suyas (los textos del original, strings-en.json, con sus símbolos gText_*).
 */
export type Language = 'en' | 'sp';

type Table = Readonly<Record<string, string>>;

const tables: Record<Language, Table[]> = { en: [coreEn as Table], sp: [] };
let active: Language = 'en';

/** Añade textos a un idioma (los últimos registrados tienen prioridad). */
export const registerTexts = (language: Language, table: Table): void => {
  tables[language] = [...tables[language], table];
};

/** Elige el idioma de los textos. */
export const setTextLanguage = (language: Language): void => {
  active = language;
};

/** El idioma de los textos. */
export const textLanguage = (): Language => active;

/** El texto de esa clave en el idioma elegido o, si le falta, en inglés. */
const lookup = (key: string): string | undefined => {
  for (const language of [active, 'en'] as const) {
    const list = tables[language];
    for (let i = list.length - 1; i >= 0; i--) {
      const value = list[i]?.[key];
      if (value !== undefined) return value;
    }
  }
  return undefined;
};

/** El texto de la clave tal como está en el fichero (con sus códigos de control), o null. */
export const rawText = (key: string): string | null => lookup(key) ?? null;

/** ¿Hay texto para esta clave? */
export const hasText = (key: string): boolean => lookup(key) !== undefined;

/**
 * Glifos especiales del charmap del original ({LV}, {PK}, {MN}, flechas…): se dejan como código para que la
 * fuente del juego dibuje su glifo (la interfaz los convierte al pintar el texto).
 */
const GLYPH_CODES = new Set([
  'LV', 'LV_2', 'PK', 'MN', 'PKMN', 'ID', 'NO', 'PP', 'POKEBLOCK', 'UP_ARROW', 'DOWN_ARROW', 'LEFT_ARROW', 'RIGHT_ARROW',
  'UP_ARROW_2', 'DOWN_ARROW_2', 'LEFT_ARROW_2', 'RIGHT_ARROW_2', 'PLUS', 'EQUALS', 'SUPER_E', 'SUPER_ER', 'SUPER_RE',
  'UNK_SPACER', 'CIRCLE_1', 'CIRCLE_2', 'CIRCLE_3', 'A_BUTTON', 'B_BUTTON', 'L_BUTTON', 'R_BUTTON', 'START_BUTTON',
  'SELECT_BUTTON', 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT', 'DPAD_UPDOWN', 'DPAD_LEFTRIGHT', 'DPAD_NONE',
]);

type Vars = Readonly<Record<string, string | number>>;

/**
 * Páginas del texto de la clave en el idioma activo (o en inglés si falta). Sustituye `{nombre}` por `vars`
 * (también los del original, como `{STR_VAR_1}`), convierte los glifos ({LV}) y los saltos (`\n`, `\l`),
 * corta en páginas por `\p` y quita el resto de códigos de control del original ({PAUSE_UNTIL_PRESS},
 * {COLOR …}). Sin texto, devuelve la clave (así se ve en pantalla qué falta).
 */
export const textPages = (key: string, vars: Vars = {}): string[] => pagesOf(key, vars, false);

/** Las páginas de un texto con sus variables puestas. `clears`: separa también donde el original borra el cuadro. */
const pagesOf = (key: string, vars: Vars, clears: boolean): string[] => clean(lookup(key) ?? key, vars, clears);

/** Un texto tal como está en el fichero, ya con sus variables, sin sus códigos y en páginas. */
const clean = (source: string, vars: Vars, clears: boolean): string[] => {
  const raw = source
    .replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (m, name: string) => (vars[name] !== undefined ? String(vars[name]) : m))
    .replace(/\{([A-Z][A-Z0-9_]*)(?: [^}]*)?\}/g, (m, name: string) => (((GLYPH_CODES.has(name) || name.startsWith('EMOJI_')) && !m.includes(' ')) || (clears && /^\{CLEAR(_TO)? \d+\}$/.test(m)) ? m : ''))
    .replace(/\\[nl]/g, '\n')
    .replace(/\\"/g, '"')
    // En el charmap del original, ¥ es el glifo del Pokédólar.
    .replace(/¥/g, '₽');
  const pages = raw.split('\\p').map((page) => page.replace(/^\n+|\n+$/g, ''));
  const kept = pages.filter((page) => page.length > 0);
  return kept.length > 0 ? kept : [''];
};

/**
 * El texto de la clave en una sola cadena (las páginas, separadas por un salto de línea). Conserva los huecos de los textos
 * que se dibujan de una vez ({CLEAR n}, {CLEAR_TO n}); en los cuadros de diálogo (`textPages`), que van letra a letra, no.
 */
export const text = (key: string, vars: Vars = {}): string => pagesOf(key, vars, true).join('\n');

/** Una página con el color en que va ({COLOR BLUE}: su nombre en el original), o `null` si no lo dice. */
export interface StyledPage { readonly text: string; readonly color: string | null }

/** Como `textPages`, pero con el color de cada página, que vale para las siguientes hasta que cambie. */
export const styledPages = (key: string, vars: Vars = {}): StyledPage[] => {
  let color: string | null = null;
  return (lookup(key) ?? key).split('\\p').flatMap((page) => {
    color = /\{COLOR (\w+)\}/.exec(page)?.[1] ?? color;
    return clean(page, vars, false).map((text) => ({ text, color }));
  });
};

/** Varias claves seguidas (p. ej. las opciones de un menú). */
export const texts = (keys: readonly string[]): string[] => keys.map((key) => text(key));

/**
 * Texto para el jugador de un error del dominio: el de la clave `error.<código>` si existe; si no, el mensaje
 * del error (que es para el desarrollador y está en español).
 */
export const errorText = (error: { readonly code: string; readonly message: string }): string =>
  hasText(`error.${error.code}`) ? text(`error.${error.code}`) : error.message;
