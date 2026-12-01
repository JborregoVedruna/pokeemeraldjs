/** Datos para sustituir los códigos de control de los textos del juego. */
export interface TextContext {
  readonly playerName: string;
  readonly rivalName: string;
  readonly strVars: readonly string[];
}

/**
 * Convierte un texto de pokeemerald en páginas legibles:
 * {PLAYER}, {RIVAL} y {STR_VAR_n} se sustituyen; \n y \l son saltos de línea;
 * \p empieza página nueva; el resto de códigos ({COLOR …}, {PAUSE …}) se eliminan.
 */
export const formatScriptText = (raw: string, ctx: TextContext): string[] => {
  const replaced = raw
    .replace(/\{PLAYER\}/g, ctx.playerName)
    .replace(/\{RIVAL\}/g, ctx.rivalName)
    .replace(/\{STR_VAR_([1-3])\}/g, (_m, n: string) => ctx.strVars[Number(n) - 1] ?? '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/\\"/g, '"');
  return replaced
    .split(/\\p/)
    .map((page) => page.replace(/\\[nl]/g, '\n').trim())
    .filter((page) => page.length > 0);
};
