// Cálculos de la pantalla de nombre (naming_screen.c) sin Phaser, para poder probarlos.

/**
 * Posición de cada letra de una fila del teclado (sNamingScreenKeyboardText): el texto avanza el ancho de cada
 * letra y {CLEAR n} avanza n píxeles más (EXT_CTRL_CODE_CLEAR).
 */
export const keyboardRowLayout = (text: string, width: (ch: string) => number): { ch: string; x: number }[] => {
  const keys: { ch: string; x: number }[] = [];
  let x = 0;
  for (const m of text.matchAll(/\{CLEAR (\d+)\}|([^{])/gu)) {
    if (m[1] !== undefined) x += Number(m[1]);
    else if (m[2] !== undefined) {
      keys.push({ ch: m[2], x });
      x += width(m[2]);
    }
  }
  return keys;
};
