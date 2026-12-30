/** La voz grabada con la que grita un Pokémon (sav_chatot.c): un segundo de sonido, a pocas muestras y pocos niveles, guardado como texto. */

/** Cuántas muestras tiene la grabación y cuántas son por segundo. */
export const VOICE = { samples: 2000, rate: 2000 } as const;
/** Por debajo de este volumen no se ha oído a nadie. */
const SILENCE = 0.02;
/** Las letras con las que se guarda cada muestra, de la más baja a la más alta. */
const LEVELS = '0123456789abcdef';

/** La grabación de la partida: qué especie grita con ella y sus muestras. */
export interface VoiceCry {
  readonly species: string;
  readonly data: string;
}

/**
 * Guarda unas muestras (de -1 a 1) con dieciséis niveles cada una (Chatot_Encode). Antes se suben hasta el máximo: el micrófono
 * del navegador da menos volumen que el de la consola y con tan pocos niveles se perdería. `null`, si no se oye nada.
 */
export const encodeVoice = (samples: ArrayLike<number>): string | null => {
  // El punto más alto, para saber cuánto hay que subirlo.
  let peak = 0;
  for (let i = 0; i < Math.min(samples.length, VOICE.samples); i++) peak = Math.max(peak, Math.abs(samples[i] ?? 0));
  if (peak < SILENCE) return null;
  // Lo que falte hasta el segundo queda en silencio (el nivel 8).
  return Array.from({ length: VOICE.samples }, (_, i) => LEVELS[Math.max(0, Math.min(15, Math.round(((samples[i] ?? 0) / peak) * 7.5) + 8))]).join('');
};

/** Las muestras de una grabación, de -1 a 1 (Chatot_Decode). */
export const decodeVoice = (data: string): Float32Array => Float32Array.from(data, (letter) => (LEVELS.indexOf(letter) - 8) / 8);
