/** Los árboles que se sacuden con Golpe Cabeza (`headbutt.json`, src/field/headbutt.c), con los Pokémon de las dos versiones. */
import type { EncounterSlot, ShakeTreesConfig, ShakeTreesMap, SpeciesId, TreeCells, TreeKind } from '@pokejs/core';
import { speciesId } from './ids';
import type { HeartGoldSource } from './source';

interface Mon {
  readonly species: string | { readonly gold: string; readonly silver: string };
  readonly minLevel: number;
  readonly maxLevel: number;
}
interface Entry {
  readonly Map: string;
  readonly CommonMons: readonly Mon[];
  readonly RareMons: readonly Mon[];
  readonly SecretMons: readonly Mon[];
  readonly Trees: readonly (readonly { readonly x: number; readonly y: number }[])[];
  readonly SecretTrees: Entry['Trees'];
}
/** Un mapa del juego y dónde empieza en las coordenadas del original. */
export interface TreePlace {
  readonly name: string;
  readonly origin: { readonly x: number; readonly z: number };
}

/** Cuánto sale cada uno de los seis, de cien (EncounterSlot_WildMonSlotRoll_Headbutt). */
const WEIGHTS = [50, 15, 15, 10, 5, 5] as const;
const KINDS: Readonly<Record<string, TreeKind | null>> = { TREETYPE_COMMON: 'common', TREETYPE_RARE: 'rare', TREETYPE_NONE: null };

/** Cómo es cada árbol según cuántos hay (`sRareTreeLUT_*`). */
export const treeKinds = (code: string): ShakeTreesConfig['kinds'] =>
  ['1', '2', '3', '4', '5Plus'].map((name) => {
    const body = new RegExp(`sRareTreeLUT_${name}\\[\\]\\[\\d\\] = \\{([\\s\\S]*?)\\n\\};`).exec(code)?.[1] ?? '';
    // La de un solo árbol trae dos filas de más: solo cuenta la última cifra.
    return [...body.matchAll(/\{([^{}]*)\}/g)].slice(0, 10).map((row) => [...(row[1] ?? '').matchAll(/TREETYPE_\w+/g)].map((t) => KINDS[t[0]] ?? null));
  });

/** Los árboles de los mapas que tienen alguno. `placeOf` da el mapa del código del fichero (`R29`). */
export const readShakeTrees = (source: HeartGoldSource, placeOf: (code: string) => TreePlace | null, warn: (message: string) => void): ShakeTreesConfig => {
  const maps: Record<string, ShakeTreesMap> = {};
  for (const entry of source.json<{ tables: Entry[] }>('files/arc/headbutt.json').tables) {
    // La mayoría de los mapas no tiene ninguno.
    if (entry.Trees.length + entry.SecretTrees.length === 0) continue;
    const place = placeOf(entry.Map);
    if (!place) {
      warn(`Árboles de un mapa que no está: ${entry.Map}`);
      continue;
    }
    // Las casillas, contadas desde la esquina del mapa y no desde la del mundo.
    const cells = (trees: Entry['Trees']): TreeCells[] => trees.map((tree) => tree.map(({ x, y }) => [x - place.origin.x, y - place.origin.z] as const));
    // Lo que cambia entre las dos versiones se reparte a medias.
    const slots = (mons: readonly Mon[]): EncounterSlot[] => mons.flatMap(({ species, minLevel, maxLevel }, i) => {
      const both = typeof species === 'string' ? [species] : [...new Set([species.gold, species.silver])];
      return both.map((s) => ({ speciesId: speciesId(s) as SpeciesId, minLevel, maxLevel, weight: ((WEIGHTS[i] ?? 0) * 2) / both.length }));
    }).filter((s) => s.speciesId !== 'none' && s.weight > 0);
    maps[place.name] = {
      trees: cells(entry.Trees), secretTrees: cells(entry.SecretTrees),
      slots: { common: slots(entry.CommonMons), rare: slots(entry.RareMons), secret: slots(entry.SecretMons) },
    };
  }
  return { kinds: treeKinds(source.text('src/field/headbutt.c')), maps };
};
