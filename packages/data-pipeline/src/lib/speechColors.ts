import type { SpeechColorsConfig, SpeechInk, Voice } from '@pokejs/core';
import { loadPalette } from './gbaGraphics';
import type { OriginalSource } from './OriginalSource';

/** Los dibujos que en expansion se llaman de otra forma que en el original. */
const RENAMED: Readonly<Record<string, string>> = { HO_OH: 'HOOH', CUT_TREE: 'CUTTABLE_TREE', ROCK_SMASH_ROCK: 'BREAKABLE_ROCK' };

/** NPC_TEXT_COLOR_* por su número. */
const CODES: readonly Voice[] = ['male', 'female', 'mon', 'neutral'];

/** La voz de cada dibujo en la tabla del original: cada entrada lleva dos (el del comentario es el segundo). */
const voiceTable = (code: string): ReadonlyMap<string, Voice> => {
  const voice = (name: string): Voice => name.toLowerCase() as Voice;
  // Cada fila da la voz de dos dibujos seguidos: el del índice y el que nombra su comentario.
  const rows = [...code.matchAll(/\[OBJ_EVENT_GFX_(\w+) \/ 2\]\s*=\s*COLORS\(NPC_TEXT_COLOR_(\w+),\s*NPC_TEXT_COLOR_(\w+)\),?\s*(?:\/\/\s*OBJ_EVENT_GFX_(\w+))?/g)];
  if (rows.length === 0) throw new Error('dynamic_placeholder_text_util.c: sin la tabla de colores');
  return new Map(rows.flatMap(([, one = '', a = '', b = '', two]) => [[one, voice(a)] as const, ...(two ? [[two, voice(b)] as const] : [])]));
};

/**
 * El color del texto según quién habla (sTextColorTable y AddTextPrinterDiffStyle de pokefirered): expansion lo escribe todo igual.
 * @param ids Los dibujos de personaje de expansion por orden de número.
 */
export const speechColorsConfig = (original: OriginalSource, ids: readonly string[]): SpeechColorsConfig => {
  const voices: Record<string, Voice> = {};
  for (const [name, voice] of voiceTable(original.read('src/dynamic_placeholder_text_util.c'))) {
    // Los que no hablan con voz propia no hace falta apuntarlos: es lo que se supone de quien no está.
    if (voice === 'neutral') continue;
    const own = RENAMED[name] ?? name;
    // Los que están en los dos juegos llevan _FRLG en el de Kanto.
    for (const id of [`OBJ_EVENT_GFX_${own}_FRLG`, `OBJ_EVENT_GFX_${own}`]) {
      const number = ids.indexOf(id);
      if (number < 0) continue;
      // Por su nombre y por su número, que es lo que se sabe de los que dependen de una variable.
      voices[id.replace('OBJ_EVENT_GFX_', '').toLowerCase()] = voice;
      voices[String(number)] = voice;
    }
  }
  // Los colores, de la paleta con la que el original escribe en sus ventanas.
  const palette = loadPalette(original.path('graphics/text_window/stdpal_0.pal'));
  const color = (index: number): number => (palette[index] ?? [0, 0, 0]).reduce((n, c) => n * 256 + c, 0);
  // TEXT_COLOR_BLUE y TEXT_COLOR_RED, los dos con la sombra TEXT_COLOR_LIGHT_GRAY.
  const ink = (index: number): SpeechInk => ({ fg: color(index), shadow: color(3) });
  return { voices, codes: CODES, inks: { male: ink(8), female: ink(4) } };
};
