import type { PlayerState } from '../player/PlayerState';
import { unownLetter } from '../pokemon/FormChanges';
import type { RandomSource } from '../services/RandomSource';

/** Qué letras de Unown pueden salir: las de cada bandera que se tenga y, en algunos mapas, solo las suyas. */
export interface LetterWildsConfig {
  /** Las letras (0, la A; 26, el !; 27, el ?) que se sueltan con cada bandera. */
  readonly groups: readonly { readonly flag: string; readonly letters: readonly number[] }[];
  readonly maps: Readonly<Record<string, readonly number[]>>;
  /** La canción de la radio con la que la mitad de las veces sale una que falte. */
  readonly song?: string;
}

/** Cuántas veces de cien sale una que falta con su canción puesta. */
const NEW_LETTER_CHANCE = 50;

/** Las letras que pueden salir en ese mapa; sin ninguna, no hay salvajes (EncounterGen_CanGenerateUnownEncounter). */
export const wildLetters = (config: LetterWildsConfig, player: Pick<PlayerState, 'hasFlag'>, mapId: string): readonly number[] =>
  config.maps[mapId] ?? config.groups.flatMap(({ flag, letters }) => (player.hasFlag(flag) ? letters : []));

/** Una personalidad al azar que da una de esas letras (EncounterGen_ChooseUnownForm). `caught`: las que ya se han tenido, si suena su canción. */
export const letterPersonality = (letters: readonly number[], caught: readonly number[] | null, random: RandomSource): number => {
  const missing = caught ? letters.filter((letter) => !caught.includes(letter)) : [];
  const pool = missing.length > 0 && random.nextInt(100) < NEW_LETTER_CHANCE ? missing : letters;
  const letter = pool[random.nextInt(pool.length)] ?? 0;
  const base = random.nextUint32();
  // La letra sale de dos bits de cada byte: se prueban las combinaciones hasta dar con ella.
  for (let i = 0; i < 256; i++) {
    const bits = (i & 3) | ((i & 12) << 6) | ((i & 48) << 12) | ((i & 192) << 18);
    const value = ((base & ~0x03030303) | bits) >>> 0;
    if (unownLetter(value) === letter) return value;
  }
  return base;
};
