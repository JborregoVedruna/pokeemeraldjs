import type { Species } from '../pokemon/Species';
import type { RandomSource } from '../services/RandomSource';
import type { TilePositionData } from '../world/TilePosition';
import type { EncounterTable } from '../world/WorldMap';

/** Dónde se busca (ENCOUNTER_TYPE_*): en la hierba o la cueva, en el agua, o los que solo salen buscándolos. */
export type DexNavArea = 'land' | 'water' | 'hidden';

/** Lo que da un nivel de búsqueda a partir de `from` (SEARCHLEVELn_*): probabilidades en %. */
export interface DexNavLevel {
  readonly from: number;
  /** Un movimiento huevo en el primer hueco. */
  readonly move: number;
  /** La habilidad oculta, si ya se ha capturado uno. */
  readonly ability: number;
  /** Una, dos o tres estrellas de potencial: esos IV al máximo. */
  readonly stars: readonly [number, number, number];
}

/** El DexNav del juego (dexnav.h y dexnav.c). */
export interface DexNavConfig {
  readonly timeoutSeconds: number;
  /** A esta distancia o menos no se puede correr; a esta otra hay que ir despacio; más allá de la última se pierde la señal. */
  readonly sneaking: number;
  readonly creeping: number;
  readonly maxProximity: number;
  readonly chainMax: number;
  /** El modo detector: cada cuántos pasos se mira y con qué probabilidad aparece uno, y si es de los que no salen de otra manera. */
  readonly detector: { readonly steps: number; readonly rate: number; readonly hiddenOdds: number };
  readonly levels: readonly DexNavLevel[];
  readonly scripts: Readonly<Record<'battle' | 'notFound' | 'tooFast' | 'gotAway' | 'lostSignal' | 'tooDark', string>>;
}

/** Lo que guarda la partida. */
export interface DexNavData {
  readonly chain: number;
  /** El que se busca con R. */
  readonly registered: { readonly species: string; readonly area: DexNavArea } | null;
  /** Nivel de búsqueda de cada especie (0-255). */
  readonly searchLevels: Readonly<Record<string, number>>;
  /** Pasos del modo detector. */
  readonly steps: number;
}
export const NO_DEXNAV: DexNavData = { chain: 0, registered: null, searchLevels: {}, steps: 0 };

/** Lo que se va a encontrar: se decide al empezar a buscarlo. */
export interface DexNavFind {
  readonly level: number;
  /** Movimientos (el primero puede ser uno de huevo); null: los de su nivel. */
  readonly eggMove: string | null;
  readonly heldItem: string | null;
  /** Lugar de su habilidad en la especie: 0, 1 o 2 (la oculta). */
  readonly ability: 0 | 1 | 2;
  readonly stars: number;
}

/** Las especies de una tabla, sin repetir (DexNavLoadEncounterData). */
export const speciesOf = (table: EncounterTable | undefined): string[] =>
  !table || (table.method !== 'hidden' && table.rate === 0) ? [] : [...new Set(table.slots.map((s) => String(s.speciesId)))];

/** Lo que da el nivel de búsqueda alcanzado: el último escalón que no lo supera. */
const levelFor = (config: DexNavConfig, searchLevel: number): DexNavLevel | undefined => [...config.levels].reverse().find((l) => searchLevel >= l.from);

/** GetEncounterLevelFromMapData y DexNavTryGenerateMonLevel: el nivel, con lo que suma la cadena; null si ahí no sale. */
export const dexNavLevel = (table: EncounterTable | undefined, species: string, chain: number, random: RandomSource): number | null => {
  const slots = table?.slots.filter((s) => String(s.speciesId) === species) ?? [];
  if (slots.length === 0) return null;
  const min = Math.min(...slots.map((s) => s.minLevel));
  const max = Math.max(...slots.map((s) => s.maxLevel));
  return Math.min(100, min + random.nextInt(max - min + 1) + Math.floor(chain / 5) + (random.nextInt(100) < 4 ? 10 : 0));
};

/** DexNavGenerateHeldItem: el corriente (50 % y medio punto por nivel) o el raro (5 % y medio punto por nivel). */
const heldItem = (species: Species, searchLevel: number, random: RandomSource): string | null => {
  const roll = random.nextInt(100);
  const influence = searchLevel >> 1;
  const common = species.wildItems?.common ?? null;
  const rare = species.wildItems?.rare ?? null;
  if (common === rare) return common;
  if (!rare) return roll < 50 ? common : null;
  if (roll >= 50 + influence + 5 + searchLevel) return null;
  return roll > 5 + influence ? common : rare;
};

/** Lo que tendrá el que se busca según el nivel de búsqueda de su especie. `eggMoves`: los de su primera etapa. */
export const dexNavFind = (
  config: DexNavConfig, species: Species, searchLevel: number, level: number, caught: boolean, eggMoves: readonly string[], random: RandomSource,
): DexNavFind => {
  const odds = levelFor(config, searchLevel);
  const eggMove = eggMoves.length > 0 && random.nextInt(100) < (odds?.move ?? 0) ? eggMoves[random.nextInt(eggMoves.length)]! : null;
  const item = heldItem(species, searchLevel, random);
  const hidden = random.nextInt(100) < (odds?.ability ?? 0) && caught && species.hiddenAbility !== null;
  const ability = hidden ? 2 : species.abilities.length > 1 ? (random.nextInt(2) as 0 | 1) : 0;
  const roll = random.nextInt(100);
  const [one, two, three] = odds?.stars ?? [0, 0, 0];
  const stars = roll < one ? 1 : roll < one + two ? 2 : roll < one + two + three ? 3 : 0;
  return { level, eggMove, heldItem: item, ability, stars };
};

/** CalculateDexNavShinyRolls: las tiradas de más para que sea variocolor. */
export const dexNavShinyRolls = (chain: number, random: RandomSource): number => (chain >= 100 ? 10 : chain >= 50 ? 5 : 0) + (random.nextInt(100) < 4 ? 4 : 0);

/** Una casilla en la que puede esconderse. */
export interface DexNavTile extends TilePositionData {
  /** Con cuánta facilidad se elige: 1 entre `scale`, `chance` veces. */
  readonly scale: number;
  readonly chance: number;
}

/**
 * DexNavPickTile: qué casillas de alrededor del jugador valen. `small`: el rastreo corto (el modo detector y los que se
 * mueven); `buffer`: lo cerca que no puede estar (más, si se corre o se va en bici).
 */
export const dexNavTiles = (
  player: TilePositionData, options: { readonly area: 'land' | 'water'; readonly size: number; readonly small: boolean; readonly buffer: number; readonly cave: boolean },
  fits: (x: number, y: number) => boolean,
): DexNavTile[] => {
  const out: DexNavTile[] = [];
  const offset = -7 + (options.small ? 5 : 0);
  for (let y = player.y + offset; y < player.y + offset + options.size; y++) {
    for (let x = player.x + offset; x < player.x + offset + options.size; x++) {
      const distance = Math.abs(x - player.x) + Math.abs(y - player.y);
      if (distance <= options.buffer || !fits(x, y)) continue;
      // En el original las coordenadas llevan los 7 del borde del mapa.
      const scale = options.area === 'water' ? (320 - (options.small ? 200 : 0) - (distance >> 1)) & 0xff
        : options.cave ? (440 - (options.small ? 200 : 0) - (distance >> 1) - 2 * (x + y + 14)) & 0xff
          : 100 - distance * 2;
      out.push({ x, y, scale: Math.max(1, scale), chance: options.area === 'water' ? 2 : options.cave ? 1 : 6 });
    }
  }
  return out;
};

/** Elige entre las que salen en el sorteo. */
export const pickDexNavTile = (tiles: readonly DexNavTile[], random: RandomSource): TilePositionData | null => {
  const drawn = tiles.filter((t) => random.nextInt(t.scale) < t.chance);
  const tile = drawn[random.nextInt(Math.max(1, drawn.length))];
  return tile ? { x: tile.x, y: tile.y } : null;
};

/** GetMovementProximityBySearchLevel: a qué distancia se mueven los que se mueven. */
export const dexNavRunsAt = (searchLevel: number): number => (searchLevel < 20 ? 2 : searchLevel < 50 ? 3 : 4);
