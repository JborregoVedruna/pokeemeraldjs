import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

/** Raíz del monorepo pokejs (packages/data-pipeline/src -> ../../..). */
export const REPO_ROOT = resolve(here, '../../..');

/**
 * Ubicación de pokeemerald-expansion. Por defecto, carpeta hermana del monorepo:
 *   Cliente/pokejs/pokeemerald-expansion
 *   Cliente/pokejs/pokejs   <- este repo
 * Se puede sobrescribir con POKEEMERALD_PATH.
 */
export const SOURCE_ROOT = resolve(
  process.env['POKEEMERALD_PATH'] ?? resolve(REPO_ROOT, '..', 'pokeemerald-expansion'),
);

/**
 * El decompilado de Rojo Fuego (pret/pokefirered), carpeta hermana también: de él sale lo que expansion no conserva. Solo hace falta para
 * extraer Rojo Fuego. Se puede cambiar con POKEFIRERED_PATH.
 */
export const FIRERED_ROOT = resolve(process.env['POKEFIRERED_PATH'] ?? resolve(REPO_ROOT, '..', 'pokefirered'));

/** Como qué juego se lee el decompilado (GAME_VERSION): con `--version=firered`, Rojo Fuego (Kanto y las Islas Sete, en packages/pokefirered/public). */
export type SourceVersion = 'emerald' | 'firered';
export const SOURCE_VERSION: SourceVersion = process.argv.includes('--version=firered') || process.env['POKEJS_SOURCE_VERSION'] === 'firered' ? 'firered' : 'emerald';

/** Donde escriben los extractores (ignorado por git); al acabar se reparte entre el motor y el juego (`lib/distribute.ts`). */
export const OUT_DIR = resolve(REPO_ROOT, 'packages/data-pipeline/out', SOURCE_VERSION);
export const OUT_DATA = resolve(OUT_DIR, 'data');
export const OUT_ASSETS = resolve(OUT_DIR, 'assets');
/** Los ficheros comunes, en el motor, y los del juego. */
export const ENGINE_PUBLIC = resolve(REPO_ROOT, 'packages/pokeengine/public');
export const GAME_PUBLIC = resolve(REPO_ROOT, `packages/poke${SOURCE_VERSION}/public`);
/** Dibujos hechos a mano, que el extractor no genera ni toca. */
export const isHandMade = (path: string): boolean => path.startsWith('assets/pokejs/');

/** Rutas relativas a SOURCE_ROOT (verificadas contra el repositorio real). */
export const SOURCE_PATHS = {
  speciesInfo: 'src/data/pokemon/species_info.h',
  speciesInfoDir: 'src/data/pokemon/species_info',
  levelUpLearnsets: 'src/data/pokemon/level_up_learnsets',
  formSpeciesTables: 'src/data/pokemon/form_species_tables.h',
  formChangeTables: 'src/data/pokemon/form_change_tables.h',
  eggMoves: 'src/data/pokemon/egg_moves.h',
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

/** Restos sin acceso en el original: casas a las que no lleva ninguna puerta. */
const FIRERED_UNUSED = ['Route6_UnusedHouse_Frlg', 'Route19_UnusedHouse_Frlg'];

/** Los mapas de Kanto y las Islas Sete: todas las carpetas `*_Frlg` del decompilado menos los restos (ninguna, si no está el decompilado). */
const fireRedMaps = (): string[] => {
  const dir = resolve(SOURCE_ROOT, 'data/maps');
  return existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith('_Frlg') && !FIRERED_UNUSED.includes(name)).sort() : [];
};

/** Alcance inicial de la FASE 2. */
const EMERALD_SCOPE = {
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
    // FASE 16: hasta la 5ª medalla (Rutas 111–114, Fallarbor, Senda Ígnea, Cascada Meteoro, Monte Cenizo, Camino
    // Abrupto, Lavacalda, Torre Espejismo y el gimnasio de Petalburg). Sin las Carpas Batalla (FASE 23) ni lo de
    // después de la Liga (Cueva de Máximo, Paso del Desierto, Ruinas del Desierto: FASE 22).
    'Route111',
    'Route111_OldLadysRestStop',
    'Route111_WinstrateFamilysHouse',
    'Route112',
    'Route112_CableCarStation',
    'Route113',
    'Route113_GlassWorkshop',
    'Route114',
    // Ruta 115 (de Rustboro a las Cataratas Meteoro; se exporta en la FASE 22 por un hueco de la FASE 13/16).
    'Route115',
    'Route114_FossilManiacsHouse',
    'Route114_FossilManiacsTunnel',
    'Route114_LanettesHouse',
    'FallarborTown',
    'FallarborTown_CozmosHouse',
    'FallarborTown_Mart',
    'FallarborTown_MoveRelearnersHouse',
    'FallarborTown_PokemonCenter_1F',
    'FallarborTown_PokemonCenter_2F',
    'FieryPath',
    'JaggedPass',
    // Guarida Magma (desde la Senda Escarpada; hueco de la FASE 18 hecho antes de la FASE 22).
    'MagmaHideout_1F',
    ...['1R', '2R', '3R'].flatMap((r) => [`MagmaHideout_2F_${r}`, `MagmaHideout_3F_${r}`]),
    'MagmaHideout_4F',
    'LavaridgeTown',
    'LavaridgeTown_Gym_1F',
    'LavaridgeTown_Gym_B1F',
    'LavaridgeTown_HerbShop',
    'LavaridgeTown_House',
    'LavaridgeTown_Mart',
    'LavaridgeTown_PokemonCenter_1F',
    'LavaridgeTown_PokemonCenter_2F',
    'MeteorFalls_1F_1R',
    'MeteorFalls_1F_2R',
    'MeteorFalls_B1F_1R',
    'MeteorFalls_B1F_2R',
    'MtChimney',
    'MtChimney_CableCarStation',
    'MirageTower_1F',
    'MirageTower_2F',
    'MirageTower_3F',
    'MirageTower_4F',
    // FASE 18: hasta la 6ª medalla (Rutas 118–121, Instituto Meteorológico, Fortree, Monte Pírico, Lilycove y la
    // Guarida Aqua). Sin la Zona Safari (FASE 19) ni el Salón de Concursos (FASE 20; el vestíbulo sí, que está en
    // Lilycove).
    'Route118',
    'Route119',
    'Route119_House',
    'Route119_WeatherInstitute_1F',
    'Route119_WeatherInstitute_2F',
    'Route120',
    'Route121',
    'Route121_SafariZoneEntrance',
    // Al Monte Pírico se llega surfeando por la 122; la 123 la une con la 118.
    'Route122',
    'Route123',
    'Route123_BerryMastersHouse',
    'ScorchedSlab',
    'FortreeCity',
    'FortreeCity_DecorationShop',
    'FortreeCity_Gym',
    ...[1, 2, 3, 4, 5].map((n) => `FortreeCity_House${n}`),
    'FortreeCity_Mart',
    'FortreeCity_PokemonCenter_1F',
    'FortreeCity_PokemonCenter_2F',
    'MtPyre_Exterior',
    ...[1, 2, 3, 4, 5, 6].map((n) => `MtPyre_${n}F`),
    'MtPyre_Summit',
    'LilycoveCity',
    'LilycoveCity_ContestLobby',
    'LilycoveCity_CoveLilyMotel_1F',
    'LilycoveCity_CoveLilyMotel_2F',
    'LilycoveCity_DepartmentStoreElevator',
    'LilycoveCity_DepartmentStoreRooftop',
    ...[1, 2, 3, 4, 5].map((n) => `LilycoveCity_DepartmentStore_${n}F`),
    'LilycoveCity_Harbor',
    ...[1, 2, 3, 4].map((n) => `LilycoveCity_House${n}`),
    'LilycoveCity_LilycoveMuseum_1F',
    'LilycoveCity_LilycoveMuseum_2F',
    'LilycoveCity_MoveDeletersHouse',
    'LilycoveCity_PokemonCenter_1F',
    'LilycoveCity_PokemonCenter_2F',
    'LilycoveCity_PokemonTrainerFanClub',
    'AquaHideout_1F',
    'AquaHideout_B1F',
    'AquaHideout_B2F',
    // FASE 19: la Zona Safari (las zonas este y noreste se abren tras la Liga).
    'SafariZone_South',
    'SafariZone_Southwest',
    'SafariZone_North',
    'SafariZone_Northwest',
    'SafariZone_Southeast',
    'SafariZone_Northeast',
    'SafariZone_RestHouse',
    // FASE 20: el salón de concursos de Lilycove y las salas donde se celebran (DoContestHallWarp).
    'LilycoveCity_ContestHall',
    'ContestHall',
    'ContestHallCool',
    'ContestHallBeauty',
    'ContestHallCute',
    'ContestHallSmart',
    'ContestHallTough',
    // FASE 21: hasta la 8ª medalla (Rutas 124–134, Mossdeep y el Centro Espacial, el fondo marino, la Cueva
    // Submarina, Arrecípolis, la Cueva Abisal, el Pilar Celeste, Pacifidlog y la Cueva Cardumen). Sin la Cámara
    // Sellada, las cuevas Terra/Marina ni Ever Grande (FASE 22); MossdeepCity_GameCorner no se usa en Esmeralda.
    ...[124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134].map((n) => `Route${n}`),
    'Route124_DivingTreasureHuntersHouse',
    ...[124, 125, 126, 127, 128, 129, 134].map((n) => `Underwater_Route${n}`),
    'Underwater_SeafloorCavern',
    'Underwater_SootopolisCity',
    'MossdeepCity',
    // El Casino de Mossdeep (minijuegos inalámbricos: jugar es de la FASE MULTIJUGADOR; sin adaptador, el anciano lo dice).
    'MossdeepCity_GameCorner_1F',
    'MossdeepCity_GameCorner_B1F',
    'MossdeepCity_Gym',
    ...[1, 2, 3, 4].map((n) => `MossdeepCity_House${n}`),
    'MossdeepCity_Mart',
    'MossdeepCity_PokemonCenter_1F',
    'MossdeepCity_PokemonCenter_2F',
    'MossdeepCity_SpaceCenter_1F',
    'MossdeepCity_SpaceCenter_2F',
    'MossdeepCity_StevensHouse',
    'ShoalCave_HighTideEntranceRoom',
    'ShoalCave_HighTideInnerRoom',
    'ShoalCave_LowTideEntranceRoom',
    'ShoalCave_LowTideIceRoom',
    'ShoalCave_LowTideInnerRoom',
    'ShoalCave_LowTideLowerRoom',
    'ShoalCave_LowTideStairsRoom',
    'SeafloorCavern_Entrance',
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `SeafloorCavern_Room${n}`),
    'SootopolisCity',
    'SootopolisCity_Gym_1F',
    'SootopolisCity_Gym_B1F',
    ...[1, 2, 3, 4, 5, 6, 7].map((n) => `SootopolisCity_House${n}`),
    'SootopolisCity_LotadAndSeedotHouse',
    'SootopolisCity_Mart',
    'SootopolisCity_MysteryEventsHouse_1F',
    'SootopolisCity_MysteryEventsHouse_B1F',
    'SootopolisCity_PokemonCenter_1F',
    'SootopolisCity_PokemonCenter_2F',
    'CaveOfOrigin_Entrance',
    'CaveOfOrigin_1F',
    'CaveOfOrigin_B1F',
    'SkyPillar_Entrance',
    'SkyPillar_Outside',
    ...[1, 2, 3, 4, 5].map((n) => `SkyPillar_${n}F`),
    'SkyPillar_Top',
    'PacifidlogTown',
    ...[1, 2, 3, 4, 5].map((n) => `PacifidlogTown_House${n}`),
    'PacifidlogTown_PokemonCenter_1F',
    'PacifidlogTown_PokemonCenter_2F',
    // FASE 22: la Calle Victoria, Ever Grande y la Liga, y el post-game (Cámara Sellada y las cuevas de los Regi,
    // cuevas Terra y Marina, la Cueva de Máximo, el Pasadizo del Desierto, las cuevas Alterada y Artesana, el S.S.
    // Tidal, la Colina Entrenador y los puzles de la Casa Trampa). Las islas de evento, en la FASE 27.
    'VictoryRoad_1F',
    'VictoryRoad_B1F',
    'VictoryRoad_B2F',
    'EverGrandeCity',
    'EverGrandeCity_PokemonCenter_1F',
    'EverGrandeCity_PokemonCenter_2F',
    'EverGrandeCity_PokemonLeague_1F',
    'EverGrandeCity_PokemonLeague_2F',
    'EverGrandeCity_SidneysRoom',
    'EverGrandeCity_PhoebesRoom',
    'EverGrandeCity_GlaciasRoom',
    'EverGrandeCity_DrakesRoom',
    'EverGrandeCity_ChampionsRoom',
    ...[1, 2, 3, 4, 5].map((n) => `EverGrandeCity_Hall${n}`),
    'EverGrandeCity_HallOfFame',
    'Underwater_SealedChamber',
    'SealedChamber_OuterRoom',
    'SealedChamber_InnerRoom',
    'IslandCave',
    'DesertRuins',
    'AncientTomb',
    'Underwater_Route105',
    'TerraCave_Entrance',
    'TerraCave_End',
    'Underwater_MarineCave',
    'MarineCave_Entrance',
    'MarineCave_End',
    'MeteorFalls_StevensCave',
    'DesertUnderpass',
    'AlteringCave',
    'ArtisanCave_1F',
    'ArtisanCave_B1F',
    'SSTidalCorridor',
    'SSTidalLowerDeck',
    'SSTidalRooms',
    'TrainerHill_Entrance',
    ...[1, 2, 3, 4].map((n) => `TrainerHill_${n}F`),
    'TrainerHill_Roof',
    'TrainerHill_Elevator',
    ...[2, 3, 4, 5, 6, 7, 8].map((n) => `Route110_TrickHousePuzzle${n}`),
    // FASE 23: el Frente Batalla (sus siete instalaciones con vestíbulos, pasillos y salas, la recepción, las dos zonas
    // de fuera, el Centro Pokémon, la tienda, los salones, el Salón de Clasificación, el servicio de canje y la casa de
    // Scott) y las Carpas Batalla de Slateport, Verdanturf y Fallarbor.
    ...['ArenaBattleRoom', 'ArenaCorridor', 'ArenaLobby', 'DomeBattleRoom', 'DomeCorridor', 'DomeLobby', 'DomePreBattleRoom',
      'FactoryBattleRoom', 'FactoryLobby', 'FactoryPreBattleRoom', 'PalaceBattleRoom', 'PalaceCorridor', 'PalaceLobby',
      'PikeCorridor', 'PikeLobby', 'PikeRoomFinal', 'PikeRoomNormal', 'PikeRoomWildMons', 'PikeThreePathRoom',
      'PyramidFloor', 'PyramidLobby', 'PyramidTop', 'TowerBattleRoom', 'TowerCorridor', 'TowerElevator', 'TowerLobby',
      'TowerMultiBattleRoom', 'TowerMultiCorridor', 'TowerMultiPartnerRoom'].map((r) => `BattleFrontier_Battle${r}`),
    // Los 16 cuadros de 8×8 con que se arman los pisos de la Pirámide (GenerateBattlePyramidFloorLayout) y sus objetos.
    ...Array.from({ length: 16 }, (_, i) => `BattlePyramidSquare${String(i + 1).padStart(2, '0')}`),
    'BattleFrontier_ExchangeServiceCorner',
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `BattleFrontier_Lounge${n}`),
    'BattleFrontier_Mart',
    'BattleFrontier_OutsideEast',
    'BattleFrontier_OutsideWest',
    'BattleFrontier_PokemonCenter_1F',
    'BattleFrontier_PokemonCenter_2F',
    'BattleFrontier_RankingHall',
    'BattleFrontier_ReceptionGate',
    'BattleFrontier_ScottsHouse',
    ...['SlateportCity', 'VerdanturfTown', 'FallarborTown'].flatMap((t) => ['Lobby', 'Corridor', 'BattleRoom'].map((r) => `${t}_BattleTent${r}`)),
    // FASE 17: las bases secretas (4 de cada tipo: cuevas roja, marrón, azul y amarilla, árbol y arbusto).
    ...['RedCave', 'BrownCave', 'BlueCave', 'YellowCave', 'Tree', 'Shrub'].flatMap((kind) => [1, 2, 3, 4].map((n) => `SecretBase_${kind}${n}`)),
    // FASE 27: las islas de evento, a las que se va en barco desde Calagua con su billete (Isla Sur, Isla Origen, Isla
    // Lejana e Isla Ombligo) y las salas de conexión (vacías hasta la FASE MULTIJUGADOR).
    'SouthernIsland_Exterior',
    'SouthernIsland_Interior',
    'BirthIsland_Harbor',
    'BirthIsland_Exterior',
    'FarawayIsland_Entrance',
    'FarawayIsland_Interior',
    ...['Harbor', 'Exterior', 'Entrance', 'B1F', 'Fork', 'Up1', 'Up2', 'Up3', 'Up4', 'Top'].map((r) => `NavelRock_${r}`),
    ...Array.from({ length: 11 }, (_, i) => `NavelRock_Down${String(i + 1).padStart(2, '0')}`),
    'NavelRock_Bottom',
    'BattleColosseum_2P',
    'BattleColosseum_4P',
    'TradeCenter',
    'RecordCorner',
    'UnionRoom',
  ],
} as const;

/** Los mapas que se exportan de la versión que se está leyendo. */
export const INITIAL_SCOPE: { readonly maps: readonly string[] } = SOURCE_VERSION === 'firered' ? { maps: fireRedMaps() } : EMERALD_SCOPE;
