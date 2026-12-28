import type { HeartGoldSource } from './source';

/** Lo que dice el profesor de una Pokédex según los capturados: hasta cuántos y qué texto, y el de cuando está completa. */
export interface DexRating {
  readonly upTo: readonly (readonly [count: number, message: number])[];
  readonly complete: { readonly male: number; readonly female: number };
}

/** Las frases de `GetOakJohtoDexRating` y `GetOakNationalDexRating` (`src/field_misc_util.c`), en ese orden. */
export const dexRatings = (source: HeartGoldSource): readonly DexRating[] => ['GetOakJohtoDexRating', 'GetOakNationalDexRating'].map((name) => {
  const body = new RegExp(`u16 ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source.text('src/field_misc_util.c'))?.[1] ?? '';
  const [female = 0, male = 0] = [...body.matchAll(/return msg_\d+_(\d+)/g)].slice(-2).map((m) => Number(m[1]));
  return { upTo: [...body.matchAll(/count <= (\d+)\) \{\s*return msg_\d+_(\d+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const), complete: { male, female } };
});
