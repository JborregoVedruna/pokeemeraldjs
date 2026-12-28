/** `NEW_BARK_ELMS_LAB_1F` -> `NewBarkElmsLab1F`: los números y las plantas (1F, B2F) se quedan como están. */
export const pascal = (name: string): string =>
  name.split('_').filter(Boolean).map((w) => (/^(B?\d+[A-Z]?\d*|[NSEW]|NE|NW|SE|SW|PC|TV|SS)$/.test(w) ? w : (w[0] ?? '') + w.slice(1).toLowerCase())).join('');

/** El nombre de un mapa en el motor: `MAP_NEW_BARK` -> `NewBark`. */
export const mapName = (constant: string): string => pascal(constant.replace(/^MAP_/, ''));
