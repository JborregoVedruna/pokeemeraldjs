import { fieldGen, type FieldRuled } from '../config/FieldRules';
import { feature, type FeatureConfig } from '../config/Features';
import type { Brand } from '../../shared/Brand';
import type { AbilityId } from './Ability';
import type { GrowthRate } from './GrowthRate';
import type { MoveId } from './Move';
import type { PokemonType } from './PokemonType';
import type { BaseStats, EffortValues } from './Stats';

/** Identificador estable (p. ej. "bulbasaur"), derivado de SPECIES_* en el pipeline. */
export type SpeciesId = Brand<string, 'SpeciesId'>;
/** Marca un texto como identificador de especie. */
export const SpeciesId = (value: string): SpeciesId => value as SpeciesId;

/** Proporción de hembras en 1/254 (MON_MALE = 0, MON_FEMALE = 254, MON_GENDERLESS = 255). */
export type GenderRatio = number;
export const GENDERLESS: GenderRatio = 255;

export interface LevelUpMove {
  readonly level: number;
  readonly moveId: MoveId;
}

/**
 * Cómo evoluciona (EVO_* de pokeemerald-expansion). `level` con nivel 0 y condiciones
 * cubre la amistad, la hora, conocer un movimiento…; `split` es la segunda especie que
 * aparece al evolucionar otra (Nincada → Shedinja).
 */
export type EvolutionMethod =
  | { readonly kind: 'level'; readonly level: number }
  | { readonly kind: 'item'; readonly itemId: string }
  | { readonly kind: 'trade' }
  | { readonly kind: 'battle_end' }
  /** EVO_LEVEL_BATTLE_ONLY: al subir de nivel en un combate, no con Caramelos Raros (Tandemaus). */
  | { readonly kind: 'battle_level'; readonly level: number }
  | { readonly kind: 'split'; readonly from: SpeciesId }
  /** EVO_SPIN: el jugador gira sobre sí mismo. */
  | { readonly kind: 'spin'; readonly spin: string }
  /** EVO_SCRIPT_TRIGGER: lo pide un script (`tryspecialevo EVO_TRIGGER_*`). */
  | { readonly kind: 'script'; readonly trigger: string }
  | { readonly kind: 'other'; readonly raw: string };

/** Condiciones adicionales (CONDITIONS({IF_*, …})): todas deben cumplirse. */
export type EvolutionCondition =
  | { readonly kind: 'min_friendship'; readonly value: number }
  | { readonly kind: 'hold_item'; readonly itemId: string }
  | { readonly kind: 'knows_move'; readonly moveId: string }
  | { readonly kind: 'knows_move_type'; readonly type: string }
  | { readonly kind: 'time'; readonly time: 'morning' | 'day' | 'evening' | 'night'; readonly not?: boolean }
  | { readonly kind: 'region'; readonly region: string; readonly not?: boolean }
  | { readonly kind: 'gender'; readonly gender: 'male' | 'female' }
  | { readonly kind: 'personality'; readonly part: 'upper_mod10' | 'mod100'; readonly op: 'lt' | 'eq' | 'gt'; readonly value: number }
  | { readonly kind: 'attack_vs_defense'; readonly op: 'lt' | 'eq' | 'gt' }
  | { readonly kind: 'min_beauty'; readonly value: number }
  | { readonly kind: 'in_map_section'; readonly mapSection: string }
  | { readonly kind: 'in_map'; readonly mapId: string }
  | { readonly kind: 'species_in_party'; readonly speciesId: string }
  | { readonly kind: 'bag_item_count'; readonly itemId: string; readonly count: number }
  /** Alguno del equipo es de ese tipo (Pancham). */
  | { readonly kind: 'type_in_party'; readonly type: string }
  /** El tiempo del mapa: 'rain' o 'fog' (Sliggoo). */
  | { readonly kind: 'map_weather'; readonly weather: string }
  /** Toxel: naturalezas movidas (forma Agudo) o tranquilas (forma Grave). */
  | { readonly kind: 'nature'; readonly mood: 'amped' | 'low_key' }
  /** Le faltan al menos esos PS (Yamask de Galar). */
  | { readonly kind: 'missing_hp'; readonly value: number }
  /** Críticos en un mismo combate (Farfetch'd de Galar). */
  /** Pasos dados con él el primero de los que pueden luchar. */
  | { readonly kind: 'overworld_steps'; readonly count: number }
  | { readonly kind: 'critical_hits'; readonly count: number }
  /** Lo que lleva la cuenta del Pokémon (evolutionTracker): PS perdidos por retroceso (Basculin). */
  | { readonly kind: 'recoil_damage'; readonly value: number }
  /** … veces que ha usado un movimiento (Primeape, Stantler). */
  | { readonly kind: 'used_move'; readonly moveId: string; readonly count: number }
  /** … rivales de una especie con un objeto que ha debilitado (Bisharp). */
  | { readonly kind: 'defeat_with_item'; readonly speciesId: string; readonly itemId: string; readonly count: number }
  | { readonly kind: 'other'; readonly raw: string };

export interface Evolution {
  readonly into: SpeciesId;
  readonly method: EvolutionMethod;
  readonly conditions?: readonly EvolutionCondition[];
}

/**
 * Tipo de forma alternativa (flags de gSpeciesInfo): regionales, Megas, regresión primigenia,
 * Gigamax, Ultraexplosión, Teracristal, dominantes (totem) y el resto (formas propias de la especie).
 */
export type SpeciesFormKind =
  | 'alola' | 'galar' | 'hisui' | 'paldea'
  | 'mega' | 'primal' | 'gigantamax' | 'ultra_burst' | 'tera' | 'totem' | 'other';

/**
 * Cambio de forma (src/data/pokemon/form_change_tables.h): `method` es FORM_CHANGE_* sin el prefijo
 * y en minúsculas (`battle_mega_evolution_item`, `overworld_weather`…); `args`, los parámetros tal cual
 * (objeto, clima, movimiento…).
 */
export interface FormChange {
  readonly method: string;
  readonly into: SpeciesId;
  readonly args?: readonly string[];
}

/** Datos de especie extraídos de src/data/pokemon/species_info/*.h (gSpeciesInfo). */
export interface Species {
  readonly id: SpeciesId;
  readonly nationalDex: number;
  readonly name: string;
  readonly types: readonly [PokemonType] | readonly [PokemonType, PokemonType];
  readonly baseStats: BaseStats;
  readonly abilities: readonly AbilityId[];
  readonly hiddenAbility: AbilityId | null;
  readonly catchRate: number;
  readonly baseExpYield: number;
  readonly evYield: EffortValues;
  readonly genderRatio: GenderRatio;
  readonly eggCycles: number;
  readonly baseFriendship: number;
  /** Ultraente (isUltraBeast): solo la Ente Ball los captura bien. */
  readonly ultraBeast?: boolean;
  /** Legendario mayor, legendario menor y paradoja (isRestrictedLegendary, isSubLegendary, isParadox). */
  readonly restrictedLegendary?: true;
  readonly subLegendary?: true;
  readonly paradox?: true;
  /** Una forma que nunca sale al azar: Mega, Gigamax, primigenia, dominante, de Teracristal o que no se puede intercambiar. */
  readonly neverRandom?: true;
  /** Objetos que puede llevar en estado salvaje (itemCommon, itemRare). */
  readonly wildItems?: { readonly common?: string; readonly rare?: string };
  readonly growthRate: GrowthRate;
  readonly heightDm: number;
  /** Posición en combate (frontPicYOffset, backPicYOffset, enemyMonElevation). */
  readonly battlePic?: {
    readonly frontY: number; readonly backY: number; readonly elevation: number;
    /** Ancho y alto de lo dibujado, de frente y de espaldas. */
    readonly frontSize?: readonly [number, number]; readonly backSize?: readonly [number, number];
    /** Sombra del rival: desplazamiento y tamaño (0-3); null si no tiene. */
    readonly shadow?: readonly [number, number, number] | null;
  };
  readonly weightHg: number;
  /** Número en la Pokédex regional (ausente si no está en ella). */
  readonly regionalDex?: number;
  /** Datos de la Pokédex: categoría ("Pokémon Geco") y descripción. */
  readonly category?: string;
  readonly description?: string;
  /** Singular (Jirachi, Deoxys…): no cuenta para completar la Pokédex regional. */
  readonly mythical?: boolean;
  /** No puede entrar en el Frente Batalla (isFrontierBanned). */
  readonly frontierBanned?: boolean;
  readonly levelUpMoves: readonly LevelUpMove[];
  /** Lo que se le puede enseñar: en el catálogo, todo lo que sabe expansion; ya cargado, lo de las MT, MO y tutores del juego (`taughtHere`). */
  readonly teachableMoves?: readonly MoveId[];
  readonly evolutions: readonly Evolution[];
  readonly sprites: SpeciesSprites;
  /** Los dibujos de Game Boy Advance, si tiene (`graphics.gbaSprites`: con su sitio en combate y su animación; `graphics.gbaIcons`). */
  readonly gba?: {
    readonly sprites?: Pick<SpeciesSprites, 'front' | 'frontShiny' | 'back' | 'backShiny' | 'frontFrames'>;
    readonly battlePic?: NonNullable<Species['battlePic']>;
    readonly icon?: string;
  };
  /** Grupos huevo (EGG_GROUP_* sin el prefijo, en minúsculas): `monster`, `water_1`, `ditto`, `no_eggs_discovered`… */
  readonly eggGroups?: readonly string[];
  /** Vuela, pero no lucha en los combates aéreos de X e Y (`skyBattle.strict`). */
  readonly skyBattleBanned?: true;
  /** Cuántos de sus IV son siempre perfectos (perfectIVCount): los legendarios, tres desde la 6.ª generación. */
  readonly perfectIvs?: number;
  /** Con `pokemon.singleHp`: tiene siempre 1 PS. */
  readonly singleHp?: true;
  /** Con `stats.friendshipBoost`, su amistad le sube las estadísticas. */
  readonly friendshipBoost?: true;
  /** Movimientos huevo (eggMoveLearnset): los que puede heredar de sus padres al criar. */
  readonly eggMoves?: readonly MoveId[];
  /** Solo en las formas alternativas: la especie base (la que cuenta en la Pokédex). */
  readonly baseSpecies?: SpeciesId;
  /** Solo en las formas alternativas: de qué tipo de forma se trata. */
  readonly formKind?: SpeciesFormKind;
  /** Teratipo obligado (Ogerpon, Terapagos). */
  readonly forceTeraType?: string;
  /** Solo en la especie base: sus formas alternativas, en el orden del original. */
  readonly forms?: readonly SpeciesId[];
  /** Cómo cambia de forma (Mega, Gigamax, clima, objetos…), si puede. */
  readonly formChanges?: readonly FormChange[];
}

/** Especie que cuenta en la Pokédex: la base para las formas alternativas. */
export const pokedexSpeciesId = (species: Pick<Species, 'id' | 'baseSpecies'>): SpeciesId => species.baseSpecies ?? species.id;

/** Rutas relativas a /assets generadas por el data-pipeline. */
export interface SpeciesSprites {
  /** Hoja vertical de 64x64 por frame (anim_front). */
  readonly front: string;
  readonly frontShiny: string;
  readonly frontFrames: number;
  readonly back: string;
  readonly backShiny: string;
  /** Icono de menú: 32x32 por frame, 2 frames. */
  readonly icon: string;
  /** Sprite en el mapa (hoja de 3×4 como las de personajes), normal y variocolor, y su tamaño de fotograma. */
  readonly overworld?: string;
  readonly overworldShiny?: string;
  readonly overworldSize?: number;
  readonly overworldShadow?: 's' | 'm' | 'l';
  /** Huellas que deja (TRACKS_*); sin él, pisadas. */
  readonly overworldTracks?: 'none' | 'bike' | 'slither' | 'spot' | 'bug';
  /**
   * Diferencias de las hembras (P_GENDER_DIFFERENCES: frontPicFemale, backPicFemale, paletteFemale, iconSpriteFemale):
   * solo lo que cambia; lo demás es lo de la especie.
   */
  readonly female?: Partial<Pick<SpeciesSprites, 'front' | 'frontShiny' | 'frontFrames' | 'back' | 'backShiny' | 'icon' | 'overworld' | 'overworldShiny'>>;
}

/** LEGENDARY_PERFECT_IV_COUNT: los IV perfectos que se dan desde la 6.ª generación. */
const LEGENDARY_IVS = 3;

/** Lo que cambia en una especie con la generación elegida para cada regla de fuera del combate. */
const speciesByGeneration = (species: Species, rules: FieldRuled): Species => {
  let out = species;
  // P_LEGENDARY_PERFECT_IVS: antes de la 6.ª, los legendarios no los tienen (los que los tienen todos, sí).
  if (species.perfectIvs === LEGENDARY_IVS && fieldGen(rules, 'legendaryIvs') < 6) {
    const { perfectIvs: _none, ...rest } = out;
    out = rest;
  }
  const older = fieldGen(rules, 'friendshipEvolution') < 8;
  const free = fieldGen(rules, 'splitEvolutionBall') < 4;
  if (!older && !free) return out;
  return {
    ...out,
    evolutions: out.evolutions.map((evo) => {
      if (!evo.conditions) return evo;
      // P_FRIENDSHIP_EVO_THRESHOLD: 220 de amistad en vez de 160. P_SHEDINJA_BALL: sin la Ball de la mochila.
      const conditions = evo.conditions
        .filter((c) => !(free && evo.method.kind === 'split' && c.kind === 'bag_item_count'))
        .map((c) => (older && c.kind === 'min_friendship' && c.value === FRIENDSHIP_EVOLUTION.now ? { ...c, value: FRIENDSHIP_EVOLUTION.before } : c));
      return { ...evo, conditions };
    }),
  };
};
/** FRIENDSHIP_EVO_THRESHOLD: la amistad que hace evolucionar, desde la 8.ª generación y antes. */
const FRIENDSHIP_EVOLUTION = { now: 160, before: 220 } as const;

/** Una especie con lo que piden las funciones opcionales: sus reglas y sus dibujos. */
export const speciesWith = (base: Species, features: FeatureConfig | undefined): Species => {
  const from = features ? { features } : {};
  const ruled = speciesByGeneration(base, from);
  const single = feature(from, 'pokemon.singleHp') && ruled.baseStats.hp === 1;
  const boost = feature(from, 'stats.friendshipBoost');
  // Si no cambia nada, la misma ficha.
  const species: Species = !single && !boost ? ruled : { ...ruled, ...(single ? { singleHp: true as const } : {}), ...(boost ? { friendshipBoost: true as const } : {}) };
  const { gba } = species;
  const sprites = gba?.sprites && feature(from, 'graphics.gbaSprites');
  const icon = gba?.icon && feature(from, 'graphics.gbaIcons') ? gba.icon : null;
  if (!sprites && !icon) return species;
  const { female, ...own } = species.sprites;
  // En el estilo de GBA, machos y hembras son iguales (P_GENDER_DIFFERENCES && !P_GBA_STYLE_SPECIES_GFX); en el mapa, no.
  const differences = !female ? undefined : sprites
    ? { ...(female.overworld ? { overworld: female.overworld } : {}), ...(female.overworldShiny ? { overworldShiny: female.overworldShiny } : {}), ...(female.icon && !icon ? { icon: female.icon } : {}) }
    : icon ? { ...female, icon } : female;
  return {
    ...species,
    ...(sprites && gba?.battlePic ? { battlePic: gba.battlePic } : {}),
    sprites: { ...own, ...(sprites ? gba!.sprites : {}), ...(icon ? { icon } : {}), ...(differences ? { female: differences } : {}) } as SpeciesSprites,
  };
};
