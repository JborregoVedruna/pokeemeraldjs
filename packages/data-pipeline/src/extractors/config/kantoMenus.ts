import type { GameConfig } from '@pokejs/core';
import type { SourceContext } from '../../lib/SourceContext';

/** MULTI_B_PRESSED: lo que devuelve un menú al salir. */
const CANCEL = 127;

/** Los destinos del Seagallop (DrawSeagallopDestinationMenu, script_menu.c): Ciudad Carmín y las siete islas, en dos páginas. */
export const travelMenu = (source: SourceContext): NonNullable<GameConfig['specials']['travelMenu']> => {
  const places = [...(/sSeagallopDestStrings\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/data/script_menu.h'))?.[1] ?? '').matchAll(/\[SEAGALLOP_(\w+)\]\s*=\s*(?:(gText_\w+)|COMPOUND_STRING)/g)]
    .map((m) => m[2] ?? `seagallop.${(m[1] ?? '').toLowerCase()}`);
  if (places.length === 0) throw new Error('script_menu.h: sin los destinos del barco');
  const ids = source.read('include/constants/seagallop.h');
  const id = (name: string): number => Number(new RegExp(`#define SEAGALLOP_${name}\\s+(\\d+)`).exec(ids)?.[1] ?? 0);
  const [four, five] = [id('FOUR_ISLAND'), id('FIVE_ISLAND')];
  return {
    places,
    pages: [
      { first: places.map(() => id('VERMILION_CITY')), count: 4 },
      // La segunda empieza en la Isla Quinta; si se sale de ella o de las de después, en la Cuarta.
      { first: places.map((_, from) => (from < five ? five : four)), count: 3 },
    ],
    other: 'script_menu.sText_Other', exit: 'gText_Exit', more: id('MORE'), cancel: CANCEL,
  };
};

/** Lo que dice el PROF. OAK según cuántos Pokémon de Kanto se hayan atrapado (birch_pc.c); a Mew no lo cuenta. */
export const dexRatings = (source: SourceContext, regionalSize: number): NonNullable<GameConfig['pokedex']['ratings']> => {
  const body = /static const u8 \*GetProfOaksRatingMessageByCount\(u16 count\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/birch_pc.c'))?.[1] ?? '';
  return {
    steps: [...body.matchAll(/if \(count < ([^)]+)\)\s*return (\w+);/g)].map((m) => ({ below: /^\d+$/.test(m[1] ?? '') ? Number(m[1]) : regionalSize - 1, text: m[2] ?? '' })),
    complete: /return (\w+);\s*$/.exec(body.trim())?.[1] ?? '', uncounted: 'mew',
  };
};
