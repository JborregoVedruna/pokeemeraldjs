/** Datos para sustituir los códigos de control de los textos del juego. */
export interface TextContext {
  readonly playerName: string;
  readonly rivalName: string;
  readonly strVars: readonly string[];
}

/**
 * Glifos especiales del charmap del original ({LV}, {PK}, flechas, botones…): se dejan como código y los dibuja
 * la fuente del juego.
 */
const GLYPH_CODE = /^\{(LV|LV_2|PK|MN|PKMN|ID|NO|PP|POKEBLOCK|UP_ARROW|DOWN_ARROW|LEFT_ARROW|RIGHT_ARROW|PLUS|EQUALS|SUPER_E|SUPER_ER|SUPER_RE|[A-Z]+_BUTTON|DPAD_[A-Z]+|EMOJI_[A-Z]+)\}$/;

/** Los glifos ya los entiende la fuente del juego: se dejan tal cual (se conserva por compatibilidad). */
export const expandGlyphs = (raw: string): string => raw;

/** ¿Acaba esperando a que se pulse, con la flecha de que sigue más texto (`\\p`)? */
export const endsAsking = (raw: string): boolean => /\\p\s*$/.test(raw);

/**
 * Las páginas de un texto de script, con los nombres y las variables ya puestos (StringExpandPlaceholders):
 * {PLAYER}, {RIVAL} y {STR_VAR_n} se sustituyen; \n y \l son saltos de línea; \p empieza página nueva; el resto de
 * códigos ({COLOR …}, {PAUSE …}) se quitan.
 */
export const formatScriptText = (raw: string, ctx: TextContext): string[] => {
  const replaced = expandGlyphs(raw)
    .replace(/\{PLAYER\}/g, ctx.playerName)
    .replace(/\{RIVAL\}/g, ctx.rivalName)
    .replace(/\{STR_VAR_([1-3])\}/g, (_m, n: string) => ctx.strVars[Number(n) - 1] ?? '')
    .replace(/\{[^}]*\}/g, (m) => (GLYPH_CODE.test(m) ? m : ''))
    .replace(/\\"/g, '"');
  return replaced
    .split(/\\p/)
    .map((page) => page.replace(/\\[nl]/g, '\n').trim())
    .filter((page) => page.length > 0);
};
