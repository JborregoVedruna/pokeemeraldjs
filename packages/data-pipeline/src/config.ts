import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

/** Raíz del monorepo pokejs (packages/data-pipeline/src -> ../../..). */
export const REPO_ROOT = resolve(here, '../../..');

/**
 * Ubicación de pokeemerald-expansion. Por defecto, carpeta hermana del monorepo:
 *   Cliente/pokejs/pokeemerald-expansion-master
 *   Cliente/pokejs/pokejs   <- este repo
 * Se puede sobrescribir con POKEEMERALD_PATH.
 */
export const SOURCE_ROOT = resolve(
  process.env['POKEEMERALD_PATH'] ?? resolve(REPO_ROOT, '..', 'pokeemerald-expansion-master'),
);

/** Salida intermedia (ignorada por git) y destino final servido por Astro. */
export const OUT_DIR = resolve(REPO_ROOT, 'packages/data-pipeline/out');
export const WEB_PUBLIC_DATA = resolve(REPO_ROOT, 'apps/web/public/data');
export const WEB_PUBLIC_ASSETS = resolve(REPO_ROOT, 'apps/web/public/assets');

/** Rutas relativas a SOURCE_ROOT (verificadas contra el repositorio real). */
export const SOURCE_PATHS = {
  speciesInfo: 'src/data/pokemon/species_info.h',
  speciesInfoDir: 'src/data/pokemon/species_info',
  levelUpLearnsets: 'src/data/pokemon/level_up_learnsets',
  experienceTables: 'src/data/pokemon/experience_tables.h',
  movesInfo: 'src/data/moves_info.h',
  /** En expansion la tabla de tipos vive aquí (no en battle_main.c). */
  typesInfo: 'src/data/types_info.h',
  speciesConstants: 'include/constants/species.h',
  movesConstants: 'include/constants/moves.h',
  metatileBehaviors: 'include/constants/metatile_behaviors.h',
  wildEncounters: 'src/data/wild_encounters.json',
  trainersParty: 'src/data/trainers.party',
  mapsDir: 'data/maps',
  layoutsDir: 'data/layouts',
  layoutsJson: 'data/layouts/layouts.json',
  tilesetsDir: 'data/tilesets',
  pokemonGraphics: 'graphics/pokemon',
} as const;

export type SourcePathKey = keyof typeof SOURCE_PATHS;

/** Alcance inicial de la FASE 2. */
export const INITIAL_SCOPE = {
  nationalDexMax: 151,
  /** Especies extra fuera del rango (iniciales de Hoenn para la escena del profesor). */
  extraSpecies: ['SPECIES_TREECKO', 'SPECIES_TORCHIC', 'SPECIES_MUDKIP'],
  maps: [
    'InsideOfTruck',
    'LittlerootTown',
    'Route101',
    'LittlerootTown_BrendansHouse_1F',
    'LittlerootTown_BrendansHouse_2F',
    'LittlerootTown_MaysHouse_1F',
    'LittlerootTown_MaysHouse_2F',
    'LittlerootTown_ProfessorBirchsLab',
    // FASE 8: el combate con el rival (Ruta 103) y los primeros entrenadores (Ruta 102).
    'OldaleTown',
    'OldaleTown_House1',
    'OldaleTown_House2',
    'OldaleTown_PokemonCenter_1F',
    'OldaleTown_Mart',
    'Route103',
    'Route102',
    // FASE 9: hasta la primera medalla (Rustboro).
    'PetalburgCity',
    'PetalburgCity_Gym',
    'PetalburgCity_House1',
    'PetalburgCity_House2',
    'PetalburgCity_Mart',
    'PetalburgCity_PokemonCenter_1F',
    'PetalburgCity_WallysHouse',
    'Route104',
    'Route104_MrBrineysHouse',
    'Route104_PrettyPetalFlowerShop',
    'PetalburgWoods',
    'RustboroCity',
    'RustboroCity_Gym',
    'RustboroCity_PokemonCenter_1F',
    'RustboroCity_Mart',
    'RustboroCity_PokemonSchool',
    'RustboroCity_DevonCorp_1F',
    'RustboroCity_CuttersHouse',
    'RustboroCity_House1',
    'RustboroCity_House2',
    'RustboroCity_House3',
    'RustboroCity_Flat1_1F',
    'RustboroCity_Flat2_1F',
    'Route116',
    'Route116_TunnelersRestHouse',
    // Hasta Dewford: Túnel Ferrusturf (Peeko), Devon (presidente) y el barco del señor Briney.
    'RusturfTunnel',
    'RustboroCity_DevonCorp_2F',
    'RustboroCity_DevonCorp_3F',
    // Rutas marítimas por las que pasa el barco (y que se recorrerán con Surf).
    'Route105',
    'Route106',
    'DewfordTown',
    'DewfordTown_Gym',
    'DewfordTown_PokemonCenter_1F',
    'DewfordTown_Hall',
    'DewfordTown_House1',
    'DewfordTown_House2',
    // FASE 13: hasta la 3ª medalla (Mauville).
    'GraniteCave_1F',
    'GraniteCave_B1F',
    'GraniteCave_B2F',
    'GraniteCave_StevensRoom',
    'Route107',
    'Route108',
    'Route109',
    'Route109_SeashoreHouse',
    'SlateportCity',
    'SlateportCity_Harbor',
    'SlateportCity_House',
    'SlateportCity_Mart',
    'SlateportCity_NameRatersHouse',
    'SlateportCity_OceanicMuseum_1F',
    'SlateportCity_OceanicMuseum_2F',
    'SlateportCity_PokemonCenter_1F',
    'SlateportCity_PokemonFanClub',
    'SlateportCity_SternsShipyard_1F',
    'SlateportCity_SternsShipyard_2F',
    'Route110',
    'Route110_SeasideCyclingRoadNorthEntrance',
    'Route110_SeasideCyclingRoadSouthEntrance',
    'Route110_TrickHouseEntrance',
    'Route110_TrickHouseEnd',
    'Route110_TrickHouseCorridor',
    'Route110_TrickHousePuzzle1',
    'MauvilleCity',
    'MauvilleCity_BikeShop',
    'MauvilleCity_GameCorner',
    'MauvilleCity_Gym',
    'MauvilleCity_House1',
    'MauvilleCity_House2',
    'MauvilleCity_Mart',
    'MauvilleCity_PokemonCenter_1F',
    'Route117',
    'Route117_PokemonDayCare',
    'VerdanturfTown',
    'VerdanturfTown_FriendshipRatersHouse',
    'VerdanturfTown_House',
    'VerdanturfTown_Mart',
    'VerdanturfTown_PokemonCenter_1F',
    'VerdanturfTown_WandasHouse',
    // Pisos de arriba de los Centros (sala de conexión) y de los pisos de Rustboro, el Barco Abandonado y Nuevo Mauville.
    'OldaleTown_PokemonCenter_2F',
    'PetalburgCity_PokemonCenter_2F',
    'RustboroCity_PokemonCenter_2F',
    'DewfordTown_PokemonCenter_2F',
    'SlateportCity_PokemonCenter_2F',
    'MauvilleCity_PokemonCenter_2F',
    'VerdanturfTown_PokemonCenter_2F',
    'RustboroCity_Flat1_2F',
    'RustboroCity_Flat2_2F',
    'RustboroCity_Flat2_3F',
    'AbandonedShip_Deck',
    'AbandonedShip_Corridors_1F',
    'AbandonedShip_Corridors_B1F',
    'AbandonedShip_Rooms_1F',
    'AbandonedShip_Rooms_B1F',
    'AbandonedShip_Rooms2_1F',
    'AbandonedShip_Rooms2_B1F',
    'AbandonedShip_Room_B1F',
    'AbandonedShip_CaptainsOffice',
    'AbandonedShip_HiddenFloorCorridors',
    'AbandonedShip_HiddenFloorRooms',
    'AbandonedShip_Underwater1',
    'AbandonedShip_Underwater2',
    'NewMauville_Entrance',
    'NewMauville_Inside',
  ],
} as const;
