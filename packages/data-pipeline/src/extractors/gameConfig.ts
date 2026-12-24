import { FIRERED_IGNORED, FIRERED_SPECIAL_ACTIONS, kantoConfig, mapPreviews } from './kanto';
import { fireRedStart } from './fireRed';
import { tutorMoves } from '../lib/tutors';
import type { FeatureId, RockSmashConfig, BehaviorScripts } from '@pokejs/core';
import { battleInfoConfig } from './battleInfo';
import { extractFeatures } from './features';
import { bringPickConfig } from './bringPick';
import { miningConfig } from './mining';
import { dexNavConfig } from './dexnav';
import { rareFishing, visibleWildConfig } from './visibleWild';
import { followersConfig, speciesIdOf } from './followers';
import { eventIslandsField, eventTickets } from './eventIslands';
import { readApprentice } from '../lib/apprentice';
import { readLounges } from '../lib/lounges';
import { readRankingHall } from '../lib/rankingHall';
import { readPike } from '../lib/pike';
import { easyChatWordId } from '../lib/easyChatWords';
import { readPyramid } from '../lib/pyramid';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { objectEventGfxIds } from '../lib/objectEvents';
import { join } from 'node:path';
import type { GameConfig, MetatileChange } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { constToId } from '../lib/names';
import { breedingSpecialMoves } from '../lib/breeding';
import { evalExpr, resolveConditionals } from '../lib/c/preprocessor';
import { EMERALD_SPECIAL_ACTIONS } from './emeraldSpecials';
import { parseMetatileRemap } from '../lib/metatileSpecials';
import { indexMapIds } from './scripts';
import { exportGameCornerAssets, gameCornerRules } from '../lib/gameCorner';

/**
 * Lo propio de Esmeralda que el motor necesita como datos (data/game_config.json):
 * iniciales, rival, casa, flags del sistema, música del motor y los `special`
 * de los scripts que solo necesitan una tabla. Lo que se puede leer del código
 * fuente se lee; el resto se documenta aquí con su origen.
 */
/** Los objetos de las rocas (rock_smash_items.h y GetRockSmashRandomItem de fldeff_rocksmash.c). */
const rockSmashConfig = (source: ExtractContext['source']): RockSmashConfig => {
  const text = source.read('src/data/rock_smash_items.h').replace(/\/\/[^\n]*/g, '');
  const list = (name: string): string[] => [...(new RegExp(`${name}\\[\\]\\s*=\\s*\\{([^}]*)\\}`).exec(text)?.[1] ?? '').matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
  const tables = (block: string): RockSmashConfig['gen4'] => {
    const of = (id: string): string[] => list(new RegExp(`ROCK_SMASH_ITEM_TABLE_${id}\\]\\s*=\\s*ROCK_SMASH_TABLE_STRUCT\\((\\w+)\\)`).exec(block)?.[1] ?? '');
    return { default: of('DEFAULT'), cliff: of('CLIFF'), ruins: of('RUINS'), fossil: of('FOSSIL') };
  };
  const [gen6 = '', gen4 = ''] = text.split(/#elif OW_ROCK_SMASH_ITEMS >= GEN_4/);
  const config = {
    gen4: tables(gen4), gen6: tables(gen6),
    weights: [...(/sGen4ItemTableWeights\[\]\s*=\s*\{([^}]*)\}/.exec(text)?.[1] ?? '').matchAll(/\d+/g)].map((m) => Number(m[0])),
    cliffMaps: ['SeafloorCavern_Room1', 'SeafloorCavern_Room2', 'SeafloorCavern_Room5'],
  };
  if (config.gen4.default.length !== config.weights.length || config.gen6.default.length === 0) throw new Error('rock_smash_items.h: no se han podido leer los objetos de las rocas');
  return config;
};

/** GetInteractedMetatileScript (field_control_avatar.c): el script de cada casilla con la que se interactúa. */
const behaviorScripts = (source: ExtractContext['source']): BehaviorScripts => {
  const src = source.read('src/field_control_avatar.c').replace(/\r/g, '');
  const start = src.indexOf('static const u8 *GetInteractedMetatileScript(struct MapPosition *position, u8 metatileBehavior, enum Direction direction)\n{');
  const body = resolveConditionals(src.slice(start, src.indexOf('\n}', start)), new Map(source.defines)).replace(/if \(IS_FRLG\)\s*return (\w+);\s*else\s*return \w+;/g, 'return $1;');
  const out: Record<string, { script: string; facing?: 'up' }> = {};
  for (const m of body.matchAll(/if \(MetatileBehavior_Is(\w+)\(metatileBehavior(, direction)?\) == TRUE\)\s*\{?([\s\S]*?)return (\w+);/g)) {
    const [, name = '', facing, between = '', script = ''] = m;
    // Los que solo valen de frente devuelven NULL si no se mira hacia arriba, y su script va después.
    const real = script === 'NULL' ? new RegExp(`MetatileBehavior_Is${name}\\([\\s\\S]*?return NULL;[\\s\\S]*?return (\\w+);`).exec(body)?.[1] ?? '' : script;
    const behavior = BEHAVIOR_OF_TEST[name];
    if (behavior && real) out[behavior] = { script: real, ...(facing || script === 'NULL' || /DIR_NORTH/.test(between) ? { facing: 'up' as const } : {}) };
  }
  return out as BehaviorScripts;
};
/** Los que en el motor no se llaman como su MetatileBehavior_Is… */
const BEHAVIOR_OF_TEST: Readonly<Record<string, string>> = {
  PlayerFacingTVScreen: 'television', PC: 'pc', RegionMap: 'region_map', RunningShoesManual: 'running_shoes_manual', PictureBookShelf: 'picture_bookshelf', BookShelf: 'bookshelf',
  PokeCenterBookShelf: 'pokecenter_bookshelf', Vase: 'vase', TrashCan: 'trash_can', ShopShelf: 'shop_shelf', Blueprint: 'blueprint', Questionnaire: 'questionnaire', Food: 'food',
  ImpressiveMachine: 'impressive_machine', Blueprints: 'blueprints', VideoGame: 'video_game', Burglary: 'burglary', TrainerTowerMonitor: 'tower_monitor', Computer: 'computer',
  Cabinet: 'cabinet', Kitchen: 'kitchen', Dresser: 'dresser', Snacks: 'snacks', Painting: 'painting', PowerPlantMachine: 'power_machine', Telephone: 'telephone',
  AdvertisingPoster: 'advertising_poster', TastyFood: 'tasty_food', Cup: 'cup', BlinkingLights: 'blinking_lights', NeatlyLinedUpTools: 'lined_up_tools',
  PlayerFacingCableClubWirelessMonitor: 'wireless_monitor', PlayerFacingBattleRecords: 'battle_records', IndigoPlateauSign1: 'indigo_sign_1', IndigoPlateauSign2: 'indigo_sign_2',
  PokeMartSign: 'pokemart_sign', PokemonCenterSign: 'pokemon_center_sign',
};

export const gameConfigExtractor: Extractor = {
  name: 'gameConfig',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    // Los tamaños de la Pokédex los calcula `species`; extrayendo solo este fichero se conservan los que tenía.
    const before = join(ctx.dataDir, 'game_config.json');
    const old = !ctx.state.pokedex && existsSync(before) ? JSON.parse(readFileSync(before, 'utf8')) as { regionalDexSize?: number; pokedex?: { regionalSize: number; nationalSize: number } } : null;
    const dex = ctx.state.pokedex ?? (old?.pokedex ? { ratingMax: old.regionalDexSize ?? 0, regionalSize: old.pokedex.regionalSize, nationalSize: old.pokedex.nationalSize } : null);

    // Iniciales: sStarterMon de starter_choose.c (GRASS/FIRE/WATER_STARTER con IS_FRLG = FALSE).
    const starterC = source.read('src/starter_choose.c');
    const starterDefines = new Map([...starterC.matchAll(/#define\s+(\w+_STARTER)\s+\(IS_FRLG \? (SPECIES_\w+)\s*:\s*(SPECIES_\w+)\s*\)/g)].map((m) => [m[1] ?? '', (source.version === 'firered' ? m[2] : m[3]) ?? '']));
    const starterBlock = /sStarterMon\[[^\]]*\]\s*=\s*\{([^}]*)\}/.exec(starterC)?.[1] ?? '';
    const starters = starterBlock.split(',').map((t) => t.trim()).filter(Boolean).map((t) => starterDefines.get(t) ?? t);
    if (starters.length === 0) warnings.push('No se encontraron los iniciales en starter_choose.c');

    // PC del jugador al empezar: sNewGamePCItems de player_pc.c.
    const pcC = source.read('src/player_pc.c');
    const pcBlock = /sNewGamePCItems\[\]\[2\]\s*=\s*\{([\s\S]*?)\n\};/.exec(pcC)?.[1] ?? '';
    const newGamePcItems = [...pcBlock.matchAll(/\{\s*(ITEM_\w+),\s*(\d+)\s*\}/g)]
      .filter((m) => m[1] !== 'ITEM_NONE')
      .map((m) => ({ item: (m[1] ?? '').replace(/^ITEM_/, '').toLowerCase(), quantity: Number(m[2]) }));

    const metatiles = new Map([...source.read('include/constants/metatile_labels.h').matchAll(/#define\s+(METATILE_\w+)\s+(0x[0-9a-fA-F]+|\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
    const metatile = (label: string): number => {
      const id = metatiles.get(label);
      if (id === undefined) warnings.push(`Falta ${label}`);
      return id ?? 0;
    };

    // Puertas de las salas del gimnasio de Petalburg (PetalburgGymSetDoorMetatiles de field_specials.c):
    // esquina superior de cada puerta por sala; la puerta abierta ocupa dos filas (+8 la de abajo).
    const doorsByRoom: Record<number, readonly (readonly [number, number])[]> = {
      1: [[1, 104], [7, 104]], 2: [[1, 78], [7, 78]], 3: [[1, 91], [7, 91]], 4: [[7, 39]],
      5: [[1, 52], [7, 52]], 6: [[1, 65]], 7: [[7, 13]], 8: [[1, 26]],
    };
    const openDoor = metatile('METATILE_PetalburgGym_SlidingDoor_Frame4');
    const doorTables: Record<string, readonly MetatileChange[]> = Object.fromEntries(
      Object.entries(doorsByRoom).map(([room, doors]) => [
        room,
        doors.flatMap(([x, y]) => [
          { x, y, metatile: openDoor, impassable: true },
          { x, y: y + 1, metatile: openDoor + 8, impassable: true },
        ]),
      ]),
    );

    // Pantalla del PC (PCTurnOnEffect_SetMetatile): según VAR_0x8004 = PC_LOCATION_OTHER / BRENDANS_HOUSE / MAYS_HOUSE.
    const pcScreen = (state: 'On' | 'Off'): Record<string, number> => ({
      0: metatile(`METATILE_Building_PC_${state}`),
      1: metatile(`METATILE_BrendansMaysHouse_BrendanPC_${state}`),
      2: metatile(`METATILE_BrendansMaysHouse_MayPC_${state}`),
    });

    // Movimientos de campo (gFieldMoveInfo de field_move.c): movimiento y medalla que lo desbloquea.
    const fieldMoveC = source.readPreprocessed('src/field_move.c');
    const fieldMoves: Record<string, { move: string; unlockFlag: string | null; feature?: FeatureId }> = {};
    // Los que el original deja sin poder usar si no se encienden (OW_*_FIELD_MOVE).
    const optionalMoves: Readonly<Record<string, FeatureId>> = { FIELD_MOVE_ROCK_CLIMB: 'fieldMoves.rockClimb', FIELD_MOVE_DEFOG: 'fieldMoves.defog' };
    for (const m of fieldMoveC.matchAll(/\[(FIELD_MOVE_\w+)\]\s*=\s*\{([\s\S]*?)\n\s*\},/g)) {
      const body = m[2] ?? '';
      const unlock = /\.unlockType\s*=\s*(\w+)/.exec(body)?.[1];
      const move = /\.moveID\s*=\s*(MOVE_\w+)/.exec(body)?.[1];
      const optional = optionalMoves[m[1] ?? ''];
      if (!move || (unlock === 'CANT_UNLOCK' && !optional)) continue;
      // .arg = IS_FRLG ? FLAG_TO_BADGE(A) : FLAG_TO_BADGE(B) -> B (Esmeralda); o FLAG_TO_BADGE(A).
      const flags = [...body.matchAll(/FLAG_TO_BADGE\((FLAG_\w+)\)/g)].map((f) => f[1] ?? '');
      const badge = unlock === 'BADGE_UNLOCK' ? (flags.length > 1 && source.version !== 'firered' ? flags[1] : flags[0]) ?? null : null;
      fieldMoves[m[1] ?? ''] = { move: move.replace(/^MOVE_/, '').toLowerCase(), unlockFlag: badge, ...(optional ? { feature: optional } : {}) };
    }
    if (!fieldMoves['FIELD_MOVE_SURF']) warnings.push('No se encontraron los movimientos de campo en field_move.c');
    // Movimientos de las MO: no se pueden olvidar.
    // (CannotForgetMove; con `moves.forgetHidden` sí se pueden.)
    const unforgettableMoves = [...source.read('src/data/items.h').matchAll(/\[ITEM_HM_(\w+)\]\s*=/g)].map((m) => (m[1] ?? '').toLowerCase());

    // Destinos de Vuelo (region_map.c): secciones de ciudad con flag de visitado y lugar de curación.
    const regionMapC = source.read('src/region_map.c');
    const sectionNames = new Map(
      (JSON.parse(source.read('src/data/region_map/region_map_sections.json')) as { map_sections: { id: string; name: string }[] }).map_sections.map((m) => [m.id, m.name] as const),
    );
    const healOfSection = new Map([...regionMapC.matchAll(/\[(MAPSEC_\w+)\]\s*=\s*\{[^}]*?(HEAL_LOCATION_\w+)\}/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const flyDestinations = [...regionMapC.matchAll(/case (MAPSEC_\w+):\s*return FlagGet\((FLAG_VISITED_\w+)\) \? MAPSECTYPE_CITY_CANFLY/g)].flatMap((m) => {
      const heal = healOfSection.get(m[1] ?? '');
      if (!heal || heal === 'HEAL_LOCATION_NONE') return [];
      // Excepciones por género del destino de Vuelo (Littleroot: fuera de la casa propia).
      const gendered = new RegExp(`case ${m[1]}:\\s*return \\(gSaveBlock2Ptr->playerGender == MALE \\? (HEAL_LOCATION_\\w+) : (HEAL_LOCATION_\\w+)\\)`).exec(regionMapC);
      return [{ name: sectionNames.get(m[1] ?? '') ?? m[1] ?? '', section: m[1] ?? '', visitedFlag: m[2] ?? '', healLocation: gendered?.[1] ?? heal, ...(gendered?.[2] ? { femaleHealLocation: gendered[2] } : {}) }];
    });
    if (flyDestinations.length === 0) warnings.push('No se encontraron destinos de Vuelo en region_map.c');

    // Horas de cada parte del día según OW_TIMES_OF_DAY (include/constants/rtc.h).
    const timesOfDay = (): GameConfig['timesOfDay'] => {
      const { defines } = source.readWithDefines('include/constants/rtc.h');
      const hours = (name: string): number => source.number(defines.get(name) ?? '0', defines);
      const range = (p: string): readonly [number, number] => [hours(`${p}_HOUR_BEGIN`), hours(`${p}_HOUR_END`)];
      return { morning: range('MORNING'), day: range('DAY'), evening: range('EVENING'), night: range('NIGHT') };
    };

    // MAP_X -> carpeta del mapa (id que usa el motor).
    const mapFolders = new Map<string, string>();
    for (const folder of readdirSync(join(source.root, 'data/maps'))) {
      const file = join(source.root, 'data/maps', folder, 'map.json');
      if (!existsSync(file)) continue;
      const id = (JSON.parse(readFileSync(file, 'utf8')) as { id?: string }).id;
      if (id) mapFolders.set(id, folder);
    }
    // GetMartEmployeeObjectEventId (field_specials.c): dependiente de cada tienda.
    const fieldSpecials = source.read('src/field_specials.c');
    const martTable = /sPokeMarts\[\]\[3\]\s*=\s*\{([\s\S]*?)\};/.exec(fieldSpecials)?.[1] ?? '';
    const martClerks: Record<string, string> = {};
    for (const m of martTable.matchAll(/MAP_GROUP\((MAP_\w+)\)[^,]*,\s*MAP_NUM\(\w+\)\s*,\s*(LOCALID_\w+)/g)) {
      const folder = mapFolders.get(m[1] ?? '');
      if (folder) martClerks[folder] = m[2] ?? '';
    }

    const tvDefines = source.readWithDefines('include/constants/tv.h').defines;
    const tvConst = (name: string): number => source.number(tvDefines.get(name) ?? '0', tvDefines);

    // Crianza (daycare.c, include/config/pokemon.h): longitud del ciclo de huevo (GetEggCycleLength), nivel al
    // eclosionar (EGG_HATCH_LEVEL) y habilidades que aceleran la eclosión (sIncreaseHatchingSpeedAbilities).
    const gen = (n: number): number => source.number(`GEN_${n}`);
    const cycleGen = source.number('P_EGG_CYCLE_LENGTH');
    const eggCycleLength = cycleGen >= gen(8) ? 128 : cycleGen === gen(4) ? 255 : cycleGen === gen(5) || cycleGen === gen(6) ? 257 : 256;
    const incubatorAbilities = [...(/sIncreaseHatchingSpeedAbilities\[\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/ow_abilities.c'))?.[1] ?? '').matchAll(/ABILITY_(\w+)/g)]
      .map((a) => (a[1] ?? '').toLowerCase())
      .filter((a) => a !== 'none');
    const breeding = {
      pendingEggFlag: 'FLAG_PENDING_DAYCARE_EGG',
      eggCycleLength,
      hatchLevel: source.number('P_EGG_HATCH_LEVEL') >= gen(4) ? 1 : 5,
      incubatorAbilities,
      scatterbugForm: constToId(source.resolve('P_SCATTERBUG_LINE_FORM_BREED'), 'SPECIES_'),
      ovalCharm: 'oval_charm',
      // Script que lanza el motor al eclosionar un huevo (TryStartStepCountScript).
      hatchScript: 'EventScript_EggHatch',
      specialMoveItems: breedingSpecialMoves(source).map(({ offspring, item, move }) => ({ offspring, item, move })),
      texts: {
        compatibility: ['gDaycareText_GetAlongVeryWell', 'gDaycareText_GetAlong', 'gDaycareText_DontLikeOther', 'gDaycareText_PlayOther'],
        hatched: 'gText_HatchedFromEgg',
        nicknamePrompt: 'gText_NicknameHatchPrompt',
        eggName: 'gText_EggNickname',
      },
    };

    // El Frente Batalla (frontier_util.c, include/constants/battle_frontier.h): las instalaciones y modos, las
    // variables, los estados del reto, los topes, los tamaños de equipo, los símbolos (FLAG_SYS_TOWER_SILVER + 2 · f),
    // los PB de sBattlePointAwards y los Ases de gFrontierBrainInfo.
    const frontierConfig = () => {
      const bf = source.read('include/constants/battle_frontier.h');
      const fu = source.read('include/constants/frontier_util.h');
      const glob = source.read('include/constants/global.h');
      const def = (text: string, name: string, fallback: number): number => Number(new RegExp(String.raw`#define\s+${name}\s+(\d+)\b`).exec(text)?.[1] ?? fallback);
      const camel = (s: string): string => s.toLowerCase().replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
      const code = source.read('src/frontier_util.c').replace(/\r/g, '');
      const awardsBody = /sBattlePointAwards\[[^\]]*\]\[[^\]]*\]\[\d+\]\s*=\s*\{([\s\S]*?)\n\};/.exec(code)?.[1] ?? '';
      const facilities = [...bf.matchAll(/#define\s+FRONTIER_FACILITY_(\w+)\s+(\d+)/g)].map((m) => (m[1] ?? '').toLowerCase());
      const modes = Object.fromEntries([...bf.matchAll(/#define\s+FRONTIER_MODE_(\w+)\s+(\d+)/g)].filter((m) => m[1] !== 'COUNT').map((m) => [camel(m[1] ?? ''), Number(m[2])]));
      const bpAwards = [...awardsBody.matchAll(/\[FRONTIER_FACILITY_(\w+)\][^\n]*\n\s*\{([\s\S]*?)\n    \}/g)].map((f) => {
        const out: number[][] = [];
        for (const m of (f[2] ?? '').matchAll(/\[FRONTIER_MODE_(\w+)\]\s*=\s*\{([^}]*)\}/g)) out[modes[camel(m[1] ?? '')] ?? 0] = (m[2] ?? '').split(',').map((x) => Number(x.trim()));
        return out;
      });
      const gfxIds = objectEventGfxIds(source.read('include/constants/event_objects.h'));
      const brainsBody = /gFrontierBrainInfo\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(code)?.[1] ?? '';
      const brains = [...brainsBody.matchAll(/\[FRONTIER_FACILITY_\w+\]\s*=\s*\{([\s\S]*?)\n    \}/g)].map((m, f) => {
        const b = m[1] ?? '';
        const nums = (field: string): number[] => [...(new RegExp(String.raw`\.${field}\s*=\s*\{([^}]*)\}`).exec(b)?.[1] ?? '').matchAll(/(\d+)\s*(?:<<\s*(\d+))?/g)].map((x) => (x[2] ? Number(x[1]) << Number(x[2]) : Number(x[1])));
        return {
          trainerId: /\.trainerId\s*=\s*(TRAINER_\w+)/.exec(b)?.[1] ?? '',
          gfx: (/\.objEventGfx\s*=\s*OBJ_EVENT_GFX_(\w+)/.exec(b)?.[1] ?? '').toLowerCase(),
          // El número de su gráfico (SetFrontierBrainObjEventGfx pone VAR_OBJ_GFX_ID_0).
          gfxNum: Math.max(0, gfxIds.indexOf(`OBJ_EVENT_GFX_${/\.objEventGfx\s*=\s*OBJ_EVENT_GFX_(\w+)/.exec(b)?.[1] ?? ''}`)),
          female: /\.isFemale\s*=\s*TRUE/.test(b),
          battledBit: nums('battledBit'),
          streakAppearances: nums('streakAppearances'),
          lost: [0, 1].map((i) => `frontier.brain_lost_${f}_${i}`),
          won: [0, 1].map((i) => `frontier.brain_won_${f}_${i}`),
        };
      });
      const trainerIndex = new Map([...source.read('include/constants/battle_frontier_trainers.h').matchAll(/#define\s+(FRONTIER_TRAINER_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
      const ranges = (name: string): number[][] => [...(new RegExp(String.raw`${name}\[\]\[2\]\s*=\s*\{([\s\S]*?)\};`).exec(code)?.[1] ?? '').matchAll(/\{\s*(FRONTIER_TRAINER_\w+)\s*,\s*(FRONTIER_TRAINER_\w+)\s*\}/g)]
        .map((m) => [trainerIndex.get(m[1] ?? '') ?? 0, trainerIndex.get(m[2] ?? '') ?? 0]);
      const flagNames = [...source.read('include/constants/flags.h').matchAll(/#define\s+(FLAG_SYS_(\w+)_(SILVER|GOLD))\s/g)].map((m) => m[1] ?? '');
      return {
        dataIds: Object.fromEntries([...fu.matchAll(/#define\s+FRONTIER_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
        facilities,
        modes,
        challengeStatus: Object.fromEntries([...bf.matchAll(/#define\s+CHALLENGE_STATUS_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
        brainStatus: Object.fromEntries([...fu.matchAll(/#define\s+FRONTIER_BRAIN_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
        places: {
          pyramidFloor: 'BattleFrontier_BattlePyramidFloor', pyramidTop: 'BattleFrontier_BattlePyramidTop',
          pikePaths: 'BattleFrontier_BattlePikeThreePathRoom', pikeNormal: 'BattleFrontier_BattlePikeRoomNormal', pikeWild: 'BattleFrontier_BattlePikeRoomWildMons',
          // AllocateFrontierPassData y ShowFrontierMap: el mapa del Pase junta los dos de fuera, el este 55 casillas más allá.
          passSections: ['MAPSEC_BATTLE_FRONTIER', 'MAPSEC_ARTISAN_CAVE'],
          outside: { BattleFrontier_OutsideWest: 0, BattleFrontier_OutsideEast: 55 },
          facilities: ['Tower', 'Dome', 'Palace', 'Arena', 'Factory', 'Pike', 'Pyramid'].map((name) => `BattleFrontier_Battle${name}`),
        },
        facilityVar: 'VAR_FRONTIER_FACILITY',
        battleModeVar: 'VAR_FRONTIER_BATTLE_MODE',
        challengeStatusVar: 'VAR_TEMP_0',
        maxPoints: def(bf, 'MAX_BATTLE_FRONTIER_POINTS', 9999),
        maxStreak: def(bf, 'MAX_STREAK', 9999),
        stagesPerChallenge: def(bf, 'FRONTIER_STAGES_PER_CHALLENGE', 7),
        maxLevel50: def(bf, 'FRONTIER_MAX_LEVEL_50', 50),
        maxLevelOpen: def(bf, 'FRONTIER_MAX_LEVEL_OPEN', 100),
        pikeRooms: def(source.read('include/constants/battle_pike.h'), 'NUM_PIKE_ROOMS', 14),
        partySizes: { singles: def(glob, 'FRONTIER_PARTY_SIZE', 3), doubles: def(glob, 'FRONTIER_DOUBLES_PARTY_SIZE', 4), multis: def(glob, 'FRONTIER_MULTI_PARTY_SIZE', 2) },
        symbolFlags: facilities.map((_, f): [string, string] => [flagNames[f * 2] ?? '', flagNames[f * 2 + 1] ?? '']),
        bpAwards,
        brains,
        frontierBrainTrainer: 'TRAINER_FRONTIER_BRAIN',
        // GetRandomScaledFrontierTrainerId (sFrontierTrainerIdRanges / Hard), GetFrontierTrainerFixedIvs,
        // FRONTIER_MONS_HIGH_TIER y FRONTIER_MIN_LEVEL_OPEN.
        trainerRanges: ranges('sFrontierTrainerIdRanges'),
        trainerRangesHard: ranges('sFrontierTrainerIdRangesHard'),
        fixedIvs: [
          ...[...(/u8 GetFrontierTrainerFixedIvs[\s\S]*?\n\}/.exec(code)?.[0] ?? '').matchAll(/trainerId <= (FRONTIER_TRAINER_\w+)\)[^\n]*\n\s*fixedIv = (\w+)/g)]
            .map((m) => ({ upTo: trainerIndex.get(m[1] ?? '') ?? 0, iv: m[2] === 'MAX_PER_STAT_IVS' ? 31 : Number(m[2]) })),
          { upTo: 9999, iv: 31 },
        ],
        highTierIndex: def(source.read('include/constants/battle_frontier_mons.h'), 'FRONTIER_MONS_HIGH_TIER', 849),
        minLevelOpen: def(bf, 'FRONTIER_MIN_LEVEL_OPEN', 60),
        towerFunctions: Object.fromEntries([...source.read('include/constants/battle_tower.h').matchAll(/#define\s+BATTLE_TOWER_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
        // BufferBattleTowerElevatorFloors (sBattleTowerStreakThresholds) y HideBattleTowerReporter (tv.c).
        elevatorThresholds: [...(/sBattleTowerStreakThresholds\[\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/field_specials.c'))?.[1] ?? '').matchAll(/\d+/g)].map(Number).filter((n) => n > 0),
        multiPartnerFlag: 'FLAG_CHOSEN_MULTI_BATTLE_NPC_PARTNER',
        reporter: { var: 'VAR_BRAVO_TRAINER_BATTLE_TOWER_ON', localId: 'LOCALID_TOWER_LOBBY_REPORTER', flag: 'FLAG_HIDE_BATTLE_TOWER_REPORTER', cancelFlag: 'FLAG_CANCEL_BATTLE_ROOM_CHALLENGE' },
        facilityIds: Object.fromEntries([...bf.matchAll(/#define\s+FACILITY_BATTLE_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
        // ShowPartnerCandidateMessage: los cinco textos (presentación, dos Pokémon, aceptar, rechazar) de cada clase.
        partnerTexts: Object.fromEntries([...(/sPartnerTrainerTextTables\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/battle_tower.c'))?.[1] ?? '').matchAll(/\{\s*(FACILITY_CLASS_\w+)\s*,\s*sPartnerTexts(\w+)\s*\}/g)]
          .map((m) => [m[1] ?? '', ['Intro', 'Mon1', 'Mon2Ask', 'Accept', 'Reject'].map((s) => `BattleFrontier_BattleTowerMultiPartnerRoom_Text_${m[2] ?? ''}${s}`)])),
        partnerMsgIds: Object.fromEntries([...source.read('include/constants/battle_tower.h').matchAll(/#define\s+PARTNER_MSGID_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
        // gNaturesInfo (pokemon.c): con qué probabilidad elige cada naturaleza un movimiento de ataque, defensa o apoyo
        // (con más y con menos de la mitad de PS: PALACE_STYLE acumulado), su frase al bajar de la mitad
        // (gBattlePalaceFlavorTextTable) y a quién ataca en dobles (PALACE_TARGET_*).
        palaceNatures: (() => {
          const code2 = source.read('src/pokemon.c');
          const flavorIds = Object.fromEntries([...(/gBattlePalaceFlavorTextTable\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/battle_message.c'))?.[1] ?? '').matchAll(/\[(B_MSG_\w+)\]\s*=\s*(STRINGID_\w+)/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
          const targets = Object.fromEntries([...source.read('include/pokemon.h').matchAll(/#define\s+(PALACE_TARGET_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
          return Object.fromEntries([...code2.matchAll(/\[NATURE_(\w+)\]\s*=\s*\{([\s\S]*?)\n    \}/g)].map((m) => {
            const b = m[2] ?? '';
            const p = (/PALACE_STYLE\((\d+),\s*(\d+),\s*(\d+),\s*(\d+)\)/.exec(b) ?? []).slice(1).map(Number);
            const [atk = 0, def = 0, atkLow = 0, defLow = 0] = p;
            return [(m[1] ?? '').toLowerCase(), {
              percents: [atk, atk + def, atkLow, atkLow + defLow],
              flavor: flavorIds[/\.battlePalaceFlavorText\s*=\s*(B_MSG_\w+)/.exec(b)?.[1] ?? ''] ?? '',
              target: targets[/\.battlePalaceSmokescreen\s*=\s*(PALACE_TARGET_\w+)/.exec(b)?.[1] ?? ''] ?? 0,
            }];
          }));
        })(),
        // Las Carpas (battle_tent.h y SetTentPtrsGetLevel): el modo de nivel FRONTIER_LVL_TENT, tres combates por reto,
        // el nivel mínimo y la lista de entrenadores de cada una (la Carpa usa las reglas de su instalación).
        tents: {
          lvlMode: [...(/enum\s+FrontierLevelMode\s*\{([^}]*)\}/.exec(source.read('include/constants/global.h'))?.[1] ?? '').matchAll(/FRONTIER_LVL_\w+/g)].map((m) => m[0]).indexOf('FRONTIER_LVL_TENT'),
          stages: def(source.read('include/constants/battle_tent.h'), 'TENT_STAGES_PER_CHALLENGE', 3),
          minLevel: def(source.read('include/constants/battle_tent.h'), 'TENT_MIN_LEVEL', 30),
          rosters: { palace: 'verdanturf', arena: 'fallarbor', factory: 'tent' },
        },
        // battle_palace.c y battle_tent.c: sus funciones, datos y premios (los de después de 41 seguidas en el Palacio).
        palace: (() => {
          const pc = source.read('src/battle_palace.c');
          const items = (name: string, c: string): string[] => [...(new RegExp(String.raw`${name}\[\]\s*=\s*\{([^}]*)\}`).exec(c)?.[1] ?? '').matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
          const h = source.read('include/constants/battle_palace.h');
          return {
            functions: Object.fromEntries([...h.matchAll(/#define\s+BATTLE_PALACE_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
            data: Object.fromEntries([...h.matchAll(/#define\s+PALACE_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
            earlyPrizes: items('sBattlePalaceEarlyPrizes', pc),
            latePrizes: items('sBattlePalaceLatePrizes', pc),
            latePrizeAfter: Number(/palaceWinStreaks\[battleMode\]\[lvlMode\]\s*>\s*(\d+)\)\s*\n\s*gSaveBlock2Ptr->frontier\.palacePrize/.exec(pc)?.[1] ?? 41),
          };
        })(),
        arena: (() => {
          const ac = source.read('src/battle_arena.c');
          const items = (name: string): string[] => [...(new RegExp(String.raw`${name}\[\]\s*=\s*\{([^}]*)\}`).exec(ac)?.[1] ?? '').matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
          const h = source.read('include/constants/battle_arena.h');
          return {
            functions: Object.fromEntries([...h.matchAll(/#define\s+BATTLE_ARENA_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
            data: Object.fromEntries([...h.matchAll(/#define\s+ARENA_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
            earlyPrizes: items('sShortStreakPrizeItems'),
            latePrizes: items('sLongStreakPrizeItems'),
            latePrizeAfter: Number(/arenaWinStreaks\[lvlMode\]\s*>\s*(\d+)\)/.exec(ac)?.[1] ?? 41),
          };
        })(),
        // battle_factory.c: funciones, datos, los rangos de Pokémon de alquiler por desafío (sInitialRentalMonPools,
        // por índice; los 8 primeros del nivel 50, los otros del abierto), los IV fijos (sFixedIVTable), los estilos de
        // cada efecto (gBattleMoveEffects.battleFactoryStyle) y cuántos movimientos hacen falta (sRequiredMoveCounts).
        factory: (() => {
          const fc = source.read('src/battle_factory.c');
          const h = source.read('include/constants/battle_factory.h');
          const mons = source.read('include/constants/battle_frontier_mons.h');
          const monIndex = new Map([...mons.matchAll(/#define\s+(FRONTIER_MONS?_\w+|NUM_FRONTIER_MONS)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
          const val = (expr: string): number => {
            const e = expr.trim();
            const minus = /^(\w+)\s*-\s*(\d+)$/.exec(e);
            if (minus) return (monIndex.get(minus[1] ?? '') ?? 0) - Number(minus[2]);
            return monIndex.get(e) ?? Number(e);
          };
          const ranges = [...(/sInitialRentalMonPools\[[^=]*=\s*\{([\s\S]*?)\n\};/.exec(fc)?.[1] ?? '').matchAll(/FRONTIER_MON_RANGE_POOL\(\s*([^,)]+),\s*([^)]+)\)/g)].map((m) => [val(m[1] ?? ''), val(m[2] ?? '')]);
          if (ranges.length !== 16) throw new Error(`Fábrica Batalla: ${ranges.length} rangos de alquiler en vez de 16`);
          const ivs = [...(/sFixedIVTable\[\]\[2\]\s*=\s*\{([\s\S]*?)\};/.exec(fc)?.[1] ?? '').matchAll(/\{\s*(\d+),\s*(\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])]);
          const styleNames = [...(/enum\s+FactoryStyle\s*\{([^}]*)\}/.exec(h)?.[1] ?? '').matchAll(/FACTORY_STYLE_(\w+)/g)].map((m) => m[1] ?? '');
          const effects = source.read('src/data/battle_move_effects.h');
          const effectStyles: Record<string, number> = {};
          for (const m of effects.matchAll(/\[EFFECT_(\w+)\]\s*=\s*\{([\s\S]*?)\n    \}/g)) {
            const st = /^\s*\.battleFactoryStyle\s*=\s*FACTORY_STYLE_(\w+)/m.exec(m[2] ?? '')?.[1];
            if (st) effectStyles[(m[1] ?? '').toLowerCase()] = styleNames.indexOf(st);
          }
          const required = [...(/sRequiredMoveCounts\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(fc)?.[1] ?? '').matchAll(/\[FACTORY_STYLE_(\w+)\s*-\s*1\]\s*=\s*(\d+)/g)].map((m) => Number(m[2]));
          return {
            functions: Object.fromEntries([...h.matchAll(/#define\s+BATTLE_FACTORY_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
            data: Object.fromEntries([...h.matchAll(/#define\s+FACTORY_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
            rentalRanges: ranges,
            fixedIvs: ivs,
            styles: styleNames,
            effectStyles,
            requiredMoveCounts: required,
            // enum Type (include/constants/pokemon.h): el orden de los tipos de GetOpponentMostCommonMonType.
            types: [...(/enum\s+__attribute__\(\(packed\)\)\s+Type\s*\{([^}]*)\}/.exec(source.read('include/constants/pokemon.h'))?.[1] ?? '').matchAll(/TYPE_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()).filter((t) => t !== 'number_of_mon_types'),
            pastRentalRanks: [...(/u8 GetNumPastRentalsRank[\s\S]*?\n\}/.exec(fc)?.[0] ?? '').matchAll(/rents\s*<\s*(\d+)/g)].map((m) => Number(m[1])),
          };
        })(),
        // battle_dome.c: funciones, datos, los cruces del torneo, las posiciones del cuadro y los umbrales de estilo.
        dome: (() => {
          const dc = source.read('src/battle_dome.c');
          const h = source.read('include/constants/battle_dome.h');
          const nums = (name: string): number[][] => {
            const body = new RegExp(String.raw`${name}\[[^\]]*\](?:\[[^\]]*\])?\s*=\s*\{([\s\S]*?)\n\};`).exec(dc)?.[1] ?? '';
            const rows = [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((v) => v.trim()).filter(Boolean));
            return rows.map((r) => r.map((v) => {
              const t = /(\d+)\s*\*\s*NAME_ROW_HEIGHT/.exec(v);
              if (t) return Number(t[1]) * Number(/#define NAME_ROW_HEIGHT\s+(\d+)/.exec(dc)?.[1] ?? 16);
              if (/TOURNEYWIN_NAMES_LEFT/.test(v)) return 0;
              if (/TOURNEYWIN_NAMES_RIGHT/.test(v)) return 1;
              // NUM_POSSIBLE_MATCH_TRAINERS(ronda) = 16 / (1 << (4 - ronda - 1)) y las DOME_ROUND* de battle_dome.h.
              const round = (name: string): number => Number(new RegExp(String.raw`#define\s+${name}\s+(\d+)`).exec(h)?.[1] ?? 0);
              const expr = v.replace(/NUM_POSSIBLE_MATCH_TRAINERS\((DOME_\w+)\)/g, (_, r: string) => String(16 / (1 << (4 - round(r) - 1)))).replace(/DOME_\w+/g, (r) => String(round(r)));
              const mul = /^(\d+)\s*\*\s*(\d+)$/.exec(expr);
              return mul ? Number(mul[1]) * Number(mul[2]) : Number(expr);
            }));
          };
          const flat = (name: string): number[] => (new RegExp(String.raw`${name}\[[^\]]*\]\s*=\s*\{([^}]*)\}`).exec(dc)?.[1] ?? '').split(',').map((v) => Number(v.trim())).filter((v) => !Number.isNaN(v));
          const pointNames = [...h.matchAll(/#define\s+MOVE_POINTS_(\w+)\s+(\d+)/g)].map((m) => m[1] ?? '');
          const thresholds = [...(/sBattleStyleThresholds\[[^\]]*\]\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(dc)?.[1] ?? '').matchAll(/\[DOME_BATTLE_STYLE_\w+\]\s*=\s*\{([^}]*)\}/g)]
            .map((m) => Object.fromEntries([...(m[1] ?? '').matchAll(/\[MOVE_POINTS_(\w+)\]\s*=\s*(\d+)/g)].map((x) => [pointNames.indexOf(x[1] ?? ''), Number(x[2])])));
          // sTourneyTreeLineSections: por entrenador y ronda, las casillas que se encienden ([x, y, entrada del tilemap]);
          // las secciones se escriben con macros LINESECTION_*(última casilla) y constantes LINE_* (paleta 6).
          const linePal = 6 << 12;
          const lineTiles = new Map([...dc.matchAll(/#define\s+(LINE_\w+)\s+\(LINE_PAL\s*\|\s*(0x[0-9A-Fa-f]+)\)/g)].map((m) => [m[1] ?? '', linePal | Number(m[2])]));
          const macros = new Map<string, { param: string | null; body: string }>();
          for (const m of dc.matchAll(/#define\s+(LINESECTION_\w+)(?:\((\w+)\))?[ \t]*((?:[^\n]*\\\r?\n)*[^\n]*)/g)) macros.set(m[1] ?? '', { param: m[2] ?? null, body: (m[3] ?? '').replace(/\\\r?\n/g, '\n') });
          const entries = (text: string, arg: string | null = null): number[][] => {
            const out: number[][] = [];
            for (const m of text.matchAll(/(LINESECTION_\w+)(?:\((\w+)\))?|\{\s*\.tile\s*=\s*(\w+),\s*\.y\s*=\s*(\d+),\s*\.x\s*=\s*(\d+)\s*\}/g)) {
              if (m[1]) {
                const mac = macros.get(m[1]);
                if (mac) out.push(...entries(mac.body, m[2] ?? null));
                continue;
              }
              let tile = m[3] ?? '';
              if (arg && tile === 'lastTile') tile = arg;
              out.push([Number(m[5]), Number(m[4]), lineTiles.get(tile) ?? 0]);
            }
            return out;
          };
          const sections: Record<string, number[][]> = {};
          for (const m of dc.matchAll(/static const struct TourneyTreeLineSection (\w+)\[\]\s*=\s*\{([\s\S]*?)\n\};/g)) sections[m[1] ?? ''] = entries(m[2] ?? '');
          const lineTable = [...(/sTourneyTreeLineSections\[[^\]]*\]\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(dc)?.[1] ?? '').matchAll(/\{([^{}]*)\}/g)]
            .map((m) => (m[1] ?? '').split(',').map((v) => v.trim()).filter(Boolean).map((name) => sections[name] ?? []));
          return {
            functions: Object.fromEntries([...h.matchAll(/#define\s+BATTLE_DOME_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
            data: Object.fromEntries([...h.matchAll(/#define\s+DOME_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
            playerWon: Number(/#define DOME_PLAYER_WON_MATCH\s+(\d+)/.exec(h)?.[1] ?? 1),
            playerRetired: Number(/#define DOME_PLAYER_RETIRED\s+(\d+)/.exec(h)?.[1] ?? 9),
            idToOpponentId: nums('sIdToOpponentId'),
            treeOpponentIds: flat('sTourneyTreeTrainerOpponentIds'),
            treeTrainerIds: flat('sTourneyTreeTrainerIds2'),
            pairedTrainerIds: flat('sTournamentIdToPairedTrainerIds'),
            lastMatchCardNum: flat('sLastMatchCardNum'),
            trainerRoundToLastMatchCard: nums('sTrainerAndRoundToLastMatchCardNum'),
            competitorRangeByMatch: nums('sCompetitorRangeByMatch'),
            namePositions: nums('sTrainerNamePositions'),
            pokeballCoords: nums('sTourneyTreePokeballCoords'),
            lineSections: lineTable,
            styleThresholds: thresholds,
            statTextOffsets: [0, 5, 9, 12, 14],
            // gTrainerClasses[gFacilityClassToTrainerClass[FACILITY_CLASS_BRENDAN]]: la clase del jugador en su ficha.
            playerClass: (() => {
              const cls = /\[FACILITY_CLASS_BRENDAN\]\s*=\s*(TRAINER_CLASS_\w+)/.exec(source.read('src/data/pokemon/trainer_class_lookups.h'))?.[1] ?? '';
              return new RegExp(String.raw`\[${cls}\]\s*=\s*\{\s*_\("([^"]*)"\)`).exec(source.read('src/battle_main.c'))?.[1] ?? '';
            })(),
            texts: { twoGood: 0, oneGood: 15, twoBad: 21, oneBad: 36, balanced: 42 },
          };
        })(),
        // El Aprendiz (apprentice.c).
        apprentice: readApprentice(source, camel, easyChatWordId(source)),
        // Los salones (field_specials.c): el maníaco, el jugador de apuestas y la niña de las naturalezas.
        lounges: readLounges(source),
        // El Salón de Clasificación (frontier_util.c: ShowRankingHallRecordsWindow).
        rankingHall: readRankingHall(source),
        // El Pike Batalla (battle_pike.c, lib/pike.ts).
        pike: readPike(source, camel, easyChatWordId(source), objectEventGfxIds(source.read('include/constants/event_objects.h'))),
        // La Pirámide Batalla (battle_pyramid.c, lib/pyramid.ts).
        pyramid: readPyramid(source, camel),
        tentFunctions: (() => {
          const th = source.read('include/constants/battle_tent.h');
          const tc = source.read('src/battle_tent.c');
          const out: Record<string, { functions: Record<string, number>; rewards: string[] }> = {};
          // Cada Carpa, por la instalación del Frente a la que se parece.
          for (const [tent, name] of [['VERDANTURF', 'palace'], ['FALLARBOR', 'arena'], ['SLATEPORT', 'factory']] as const) {
            const reward = new RegExp(String.raw`s${tent[0]}${tent.slice(1).toLowerCase()}TentRewards\[\]\s*=\s*\{([^}]*)\}`).exec(tc)?.[1] ?? '';
            out[name] = {
              functions: Object.fromEntries([...th.matchAll(new RegExp(String.raw`#define\s+${tent}_TENT_FUNC_(\w+)\s+(\d+)`, 'g'))].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
              rewards: [...reward.matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()),
            };
          }
          return out;
        })(),
        towerData: Object.fromEntries([...source.read('include/constants/battle_tower.h').matchAll(/#define\s+TOWER_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
      };
    };
    const mining = miningConfig(source);
    const kanto = source.version === 'firered' ? kantoConfig(source, metatile) : null;
    const config: GameConfig = {
      features: extractFeatures(source),
      bringPick: bringPickConfig(source),
      ...(mining ? { mining } : {}),
      ...(kanto ? { ferry: kanto.ferry, departingShip: kanto.departingShip } : {}),
      ...mapPreviews(source),
      dexNav: dexNavConfig(source),
      // ItemUseOutOfBattle_WailmerPail y _Berry: lo que se usa con algo que hay delante.
      itemTargets: [
        { item: 'wailmer_pail', facing: 'BattleFrontier_OutsideEast_EventScript_Sudowoodo', script: 'BattleFrontier_OutsideEast_EventScript_WaterSudowoodo' },
        { item: 'wailmer_pail', facing: 'BerryTreeScript', soil: 'growing', script: 'BerryTree_EventScript_ItemUseWailmerPail' },
        { pocket: 'berries', facing: 'BerryTreeScript', soil: 'empty', script: 'BerryTree_EventScript_ItemUsePlantBerry', consume: true },
      ],
      visibleWild: visibleWildConfig(source),
      rareFishing: rareFishing(source),
      battleEnvironments: battleEnvironments(source),
      naturalEnemies: Object.fromEntries([...(/bool32 IsNaturalEnemy\([\s\S]*?\n\}/.exec(source.read('src/battle_util.c'))?.[0] ?? '').matchAll(/case (SPECIES_\w+):\s*return \(speciesTarget == (SPECIES_\w+)\)/g)].map((m) => [speciesIdOf(source)(m[1] ?? ''), speciesIdOf(source)(m[2] ?? '')])),
      shinyCharm: { item: 'shiny_charm', rolls: source.number('I_SHINY_CHARM_ADDITIONAL_ROLLS') },
      followers: followersConfig(source, indexMapIds(source.root), speciesIdOf(source)),
      battleInfo: battleInfoConfig(source),
      breeding,
      unforgettableMoves,
      caps: (() => {
        const caps = source.read('src/caps.c');
        const list = (name: string): { flag: string; value: number }[] =>
          [...(new RegExp(`${name}\\[\\]\\[2\\]\\s*=\\s*\\{([\\s\\S]*?)\\n    \\};`).exec(caps)?.[1] ?? '').matchAll(/\{\s*(FLAG_\w+)\s*,\s*([^}]+)\}/g)]
            .map((m) => ({ flag: m[1] ?? '', value: Math.floor(source.number((m[2] ?? '0').replace('MAX_TOTAL_EVS', '510'))) }));
        return { level: list('sLevelCapFlagMap'), evs: list('sEvCapFlagMap') };
      })(),
      tutorMoves: tutorMoves(source).map((m) => m.replace(/^MOVE_/, '').toLowerCase()),
      rematch: {
        ...rematchConfig(source),
        // GetGameProgressFlags (vs_seeker.c) y IsValidLocationForVsSeeker (item_use.c).
        progressFlags: [...(/gameProgressFlags\[\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/vs_seeker.c'))?.[1] ?? '').matchAll(/FLAG_\w+/g)].map((m) => m[0]),
        seekerMaps: [...(/validIndoorLocations\[\]\s*=\s*\{([\s\S]*?)\n {4}\};/.exec(source.read('src/item_use.c'))?.[1] ?? '').matchAll(/MAP_GROUP\((MAP_\w+)\)/g)].flatMap((m) => indexMapIds(source.root).get(m[1] ?? '') ?? []),
      },
      rockSmash: rockSmashConfig(source),
      // Gabby y Ty (GetGabbyAndTyLocalIds de tv.c y EASY_CHAT_TYPE_GABBY_AND_TY).
      interviewers: {
        localIds: Object.fromEntries([...(/void GetGabbyAndTyLocalIds\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/tv.c'))?.[1] ?? '').matchAll(/case (\d+):\s*gSpecialVar_0x8004 = (LOCALID_\w+);\s*gSpecialVar_0x8005 = (LOCALID_\w+);/g)].map((m) => [m[1] ?? '', [m[2] ?? '', m[3] ?? ''] as const])),
        easyChatType: Number(/#define\s+EASY_CHAT_TYPE_GABBY_AND_TY\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 10),
      },
      // Teleférico (CableCarWarp de field_specials.c): VAR_0x8004 = 0 sube al Monte Cenizo; si no, baja a la Ruta 112.
      // CableCarWarp: el id de mapa (nombre de carpeta), como los warps de los scripts.
      // Bases secretas (secret_base.c y fldeff_misc.c).
      secretBases: (() => {
        const ids = indexMapIds(source.root);
        const secretBaseC = source.read('src/secret_base.c');
        // sSecretBaseEntrancePositions: mapa, warp de llegada y casilla delante del PC de cada grupo (en su orden).
        const block = /sSecretBaseEntrancePositions\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(secretBaseC)?.[1] ?? '';
        const groups = [...block.matchAll(/MAP_NUM\((MAP_\w+)\)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)].map((m) => ({
          map: ids.get(m[1] ?? '') ?? (m[1] ?? ''),
          warpId: Number(m[2]),
          pcX: Number(m[3]),
          pcY: Number(m[4]),
        }));
        // sSecretBaseEntranceMetatiles con el tipo de base de cada entrada (GetSecretBaseTypeInFrontOfPlayer).
        const types: Record<string, number> = Object.fromEntries([...source.read('include/constants/secret_bases.h').matchAll(/#define\s+(SECRET_BASE_(?:RED|BROWN|BLUE|YELLOW)_CAVE|SECRET_BASE_TREE|SECRET_BASE_SHRUB)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
        const entrances = [
          { closed: 'General_SecretBase_TreeLeft', open: 'General_SecretBase_VineLeft', type: 'SECRET_BASE_TREE' },
          { closed: 'General_SecretBase_TreeRight', open: 'General_SecretBase_VineRight', type: 'SECRET_BASE_TREE', flipX: true },
          { closed: 'General_RedCaveIndent', open: 'General_RedCaveOpen', type: 'SECRET_BASE_RED_CAVE' },
          { closed: 'General_YellowCaveIndent', open: 'General_YellowCaveOpen', type: 'SECRET_BASE_YELLOW_CAVE' },
          { closed: 'General_BlueCaveIndent', open: 'General_BlueCaveOpen', type: 'SECRET_BASE_BLUE_CAVE' },
          { closed: 'Fallarbor_BrownCaveIndent', open: 'Fallarbor_BrownCaveOpen', type: 'SECRET_BASE_BROWN_CAVE' },
          { closed: 'Fortree_SecretBase_Shrub', open: 'Fortree_SecretBase_ShrubOpen', type: 'SECRET_BASE_SHRUB' },
        ].map((e) => ({ closed: metatile(`METATILE_${e.closed}`), open: metatile(`METATILE_${e.open}`), type: types[e.type] ?? 0, ...(e.flipX ? { flipX: true } : {}) }));
        const cave = 'SecretBase_EventScript_CaveUseSecretPower';
        const decorationFlags = [...source.read('include/constants/flags.h').matchAll(/#define\s+(FLAG_DECORATION_\d+)\s/g)].map((m) => m[1] ?? '');
        const num = (name: string): number => Number(new RegExp(`#define\\s+${name}\\s+(\\d+)`).exec(source.read('include/constants/global.h'))?.[1] ?? 0);
        return {
          groups,
          entrances,
          metatiles: { pc: metatile('METATILE_SecretBase_PC'), pcOn: metatile('METATILE_SecretBase_PC_On'), registerPc: metatile('METATILE_SecretBase_RegisterPC'), ground: metatile('METATILE_SecretBase_Ground') },
          maxDecorations: num('DECOR_MAX_SECRET_BASE'),
          maxRoomDecorations: num('DECOR_MAX_PLAYERS_HOUSE'),
          scripts: {
            checkEntrance: 'SecretBase_EventScript_CheckEntrance',
            enter: 'SecretBase_EventScript_Enter',
            // DecorationMenuAction_Cancel: al cerrar el menú de adornos se vuelve al menú del PC.
            pcCancel: 'SecretBase_EventScript_PCCancel',
            // FieldCallback_SecretBaseCave / Tree / Shrub, por tipo de base.
            useSecretPower: {
              [types['SECRET_BASE_RED_CAVE'] ?? 1]: cave, [types['SECRET_BASE_BROWN_CAVE'] ?? 2]: cave, [types['SECRET_BASE_BLUE_CAVE'] ?? 3]: cave,
              [types['SECRET_BASE_YELLOW_CAVE'] ?? 4]: cave, [types['SECRET_BASE_TREE'] ?? 5]: 'SecretBase_EventScript_TreeUseSecretPower',
              [types['SECRET_BASE_SHRUB'] ?? 6]: 'SecretBase_EventScript_ShrubUseSecretPower',
            },
          },
          initializedVar: 'VAR_SECRET_BASE_INITIALIZED',
          decorationFlags,
          // SpriteCB_*EntranceInit/Open: sonido, fotograma en que se abre la entrada y duración (40).
          fieldEffects: {
            FLDEFF_USE_SECRET_POWER_CAVE: { sprite: 'secret_power_cave', sound: 'se_m_rock_throw', toggleAt: 20, duration: 40 },
            FLDEFF_USE_SECRET_POWER_TREE: { sprite: 'secret_power_tree', sound: 'se_m_scratch', toggleAt: 40, duration: 40 },
            FLDEFF_USE_SECRET_POWER_SHRUB: { sprite: 'secret_power_shrub', sound: 'se_m_poison_powder', toggleAt: 20, duration: 40 },
          },
          // Lo que hacen los adornos (fldeff_misc.c, SecretBasePerStepCallback, field_player_avatar.c).
          decorationEffects: {
            // PopSecretBaseBalloon: el metatile pasa a +1, +2 y +3 cada 7 fotogramas; el sonido, al pasar a +2.
            balloons: {
              [metatile('METATILE_SecretBase_RedBalloon')]: 'se_balloon_red',
              [metatile('METATILE_SecretBase_BlueBalloon')]: 'se_balloon_blue',
              [metatile('METATILE_SecretBase_YellowBalloon')]: 'se_balloon_yellow',
              [metatile('METATILE_SecretBase_MudBall')]: 'se_mud_ball',
            },
            // ShatterSecretBaseBreakableDoor: se abre al pisarla (hacia abajo enseguida, hacia arriba a los 8 fotogramas).
            breakableDoor: { bottomOpen: metatile('METATILE_SecretBase_BreakableDoor_BottomOpen'), topOpen: metatile('METATILE_SecretBase_BreakableDoor_TopOpen'), sound: 'se_breakable_door' },
            // PlaySecretBaseMusicNoteMatSound: la nota de cada alfombra a los 8 fotogramas.
            noteMats: {
              [metatile('METATILE_SecretBase_NoteMat_C_Low')]: 'se_note_c', [metatile('METATILE_SecretBase_NoteMat_D')]: 'se_note_d',
              [metatile('METATILE_SecretBase_NoteMat_E')]: 'se_note_e', [metatile('METATILE_SecretBase_NoteMat_F')]: 'se_note_f',
              [metatile('METATILE_SecretBase_NoteMat_G')]: 'se_note_g', [metatile('METATILE_SecretBase_NoteMat_A')]: 'se_note_a',
              [metatile('METATILE_SecretBase_NoteMat_B')]: 'se_note_b', [metatile('METATILE_SecretBase_NoteMat_C_High')]: 'se_note_c_high',
            },
            // DoSecretBaseGlitterMatSparkle: el destello con su sonido a los 8 fotogramas.
            glitterMat: { fieldEffect: 'sparkle', sound: 'se_m_heal_bell', soundAt: 8 },
            // DoPlayerMatJump (dos saltos en el sitio) y DoPlayerMatSpin (gira y retrocede).
            jumpMat: { sound: 'se_ledge', jumps: 2 },
            spinMat: { sound: 'se_warp_in' },
            // FldEff_SandPillar: la columna de arena delante del jugador; al empezar rompe la parte de arriba y deja suelo
            // en la base; 18 fotogramas después, la base rota.
            sandPillar: {
              trigger: 'FLDEFF_SAND_PILLAR',
              fieldEffect: 'sand_pillar',
              sound: 'se_m_rock_throw',
              topWall: metatile('METATILE_SecretBase_SandOrnament_TopWall'),
              wallTopMid: metatile('METATILE_SecretBase_Wall_TopMid'),
              brokenTop: metatile('METATILE_SecretBase_SandOrnament_BrokenTop'),
              ground: metatile('METATILE_SecretBase_Ground'),
              brokenBase: metatile('METATILE_SecretBase_SandOrnament_BrokenBase'),
              breakBaseAfter: 18,
            },
            // InteractWithShieldOrTVDecoration: VAR_RESULT y, en los escudos, los puntos y el metal.
            shieldsAndTvs: {
              [metatile('METATILE_SecretBase_GoldShield_Base1')]: { result: 0, number: 100, text: 'gText_Gold' },
              [metatile('METATILE_SecretBase_SilverShield_Base1')]: { result: 0, number: 50, text: 'gText_Silver' },
              [metatile('METATILE_SecretBase_TV')]: { result: 1 },
              [metatile('METATILE_SecretBase_RoundTV')]: { result: 2 },
              [metatile('METATILE_SecretBase_CuteTV')]: { result: 3 },
            },
          },
        };
      })(),
      // Casillas con script que el motor no trae (GetInteractedMetatileScript de field_control_avatar.c).
      behaviorScripts: {
        secret_base_pc: { script: 'SecretBase_EventScript_PC' },
        // Comedero de Pokécubos de la Zona Safari (MB_POKEBLOCK_FEEDER).
        pokeblock_feeder: { script: 'EventScript_PokeBlockFeeder' },
        secret_base_sand_ornament: { script: 'SecretBase_EventScript_SandOrnament' },
        secret_base_tv_shield: { script: 'SecretBase_EventScript_ShieldOrToyTV' },
      },
      cableCar: (() => {
        const ids = indexMapIds(source.root);
        const id = (c: string): string => ids.get(c) ?? c;
        return { up: { map: id('MAP_MT_CHIMNEY_CABLE_CAR_STATION'), x: 6, y: 4 }, down: { map: id('MAP_ROUTE112_CABLE_CAR_STATION'), x: 6, y: 4 } };
      })(),
      // Cartas (include/constants/items.h: ITEM_*_MAIL; MAIL_WORDS_COUNT; MAIL_COUNT - PARTY_SIZE en el PC;
      // EASY_CHAT_TYPE_MAIL).
      mail: {
        // IS_ITEM_MAIL (include/mail.h).
        items: [...(/#define IS_ITEM_MAIL[\s\S]*?\)\)\s*\n/.exec(source.read('include/mail.h'))?.[0] ?? '').matchAll(/ITEM_(\w+_MAIL)\b/g)].map((m) => (m[1] ?? '').toLowerCase()),
        words: Number(/#define\s+MAIL_WORDS_COUNT\s+(\d+)/.exec(source.read('include/constants/global.h'))?.[1] ?? 9),
        pcSlots: 10,
        easyChatType: Number(/#define\s+EASY_CHAT_TYPE_MAIL\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 4),
      },
      fieldMoves,
      starters,
      // CB2_GiveStarter (battle_setup.c): ScriptGiveMon(starterMon, 5, …).
      starterLevel: 5,
      // BATTLE_TYPE_FIRST_BATTLE (battle_controllers.c): CreateWildMon(SPECIES_ZIGZAGOON, 2).
      starterBattle: { species: 'SPECIES_ZIGZAGOON', level: 2 },
      // transferredSpecies: VAR_TEMP_TRANSFERRED_SPECIES es alias de VAR_TEMP_1 (vars.h) y los scripts se exportan con la de verdad.
      vars: { starterMon: 'VAR_STARTER_MON', pcBoxToSendMon: 'VAR_PC_BOX_TO_SEND_MON', transferredSpecies: 'VAR_TEMP_1' },
      audio: {
        wildBattle: 'mus_vs_wild',
        // BattleSetup_StartLegendaryBattle (battle_setup.c).
        legendaryBattle: {
          bySpecies: {
            groudon: 'mus_vs_kyogre_groudon', groudon_primal: 'mus_vs_kyogre_groudon', kyogre: 'mus_vs_kyogre_groudon', kyogre_primal: 'mus_vs_kyogre_groudon',
            rayquaza: 'mus_vs_rayquaza', rayquaza_mega: 'mus_vs_rayquaza',
            mew: 'mus_vs_mew',
            deoxys: 'mus_rg_vs_deoxys', deoxys_attack: 'mus_rg_vs_deoxys', deoxys_defense: 'mus_rg_vs_deoxys', deoxys_speed: 'mus_rg_vs_deoxys',
          },
          default: 'mus_rg_vs_legend',
        },
        wildVictory: 'mus_victory_wild',
        trainerVictory: 'mus_victory_trainer',
        caught: 'mus_caught',
        caughtIntro: 'mus_rg_caught_intro',
        obtainItem: 'mus_obtain_item',
        heal: 'mus_heal',
        shop: 'se_shop',
        // evolution_scene.c: MUS_EVOLUTION_INTRO y MUS_EVOLUTION durante la escena, MUS_EVOLVED al terminar, MUS_LEVEL_UP al aprender.
        evolutionIntro: 'mus_evolution_intro',
        evolution: 'mus_evolution',
        evolved: 'mus_evolved',
        levelUp: 'mus_level_up',
      },
      // El rival es May si el jugador es chico, Brendan si es chica.
      rivalName: { male: 'MAY', female: 'BRENDAN' },
      // DoWhiteOut sin lugar de curación guardado: la habitación del jugador.
      playerHome: { male: 'HEAL_LOCATION_LITTLEROOT_TOWN_BRENDANS_HOUSE_2F', female: 'HEAL_LOCATION_LITTLEROOT_TOWN_MAYS_HOUSE_2F' },
      newGamePcItems,
      // I_PREMIER_BALL_BONUS: una Premier Ball por cada 10 Balls.
      martBonusItem: 'premier_ball',
      wallpapers: wallpaperRules(source),
      eventTickets: eventTickets(source),
      storageName: { default: "SOMEONE'S PC", alternatives: [{ flag: 'FLAG_SYS_PC_LANETTE', name: "LANETTE'S PC" }] },
      flags: {
        // StartMenuPlayerNameCallback: con él, el nombre del jugador abre el Pase del Frente en vez de la ficha.
        frontierPass: 'FLAG_SYS_FRONTIER_PASS',
        pokenav: 'FLAG_SYS_POKENAV_GET',
        matchCall: 'FLAG_ADDED_MATCH_CALL_TO_POKENAV',
        pokedex: 'FLAG_SYS_POKEDEX_GET',
        clockSet: 'FLAG_SYS_CLOCK_SET',
        gameClear: 'FLAG_SYS_GAME_CLEAR',
        badges: Array.from({ length: 8 }, (_, i) => `FLAG_BADGE0${i + 1}_GET`),
        ribbonGet: 'FLAG_SYS_RIBBON_GET',
        boxFullShown: 'FLAG_SHOWN_BOX_WAS_FULL_MESSAGE',
      },
      // CountPlayerTrainerStars: Salón de la Fama (aquí, juego terminado); los cuadros del museo y los
      // símbolos del Frente Batalla se añaden con los concursos (FASE 20) y el Frente Batalla (FASE 23).
      trainerCard: { starFlags: ['FLAG_SYS_GAME_CLEAR'] },
      playerPics: { male: 'trainers/brendan.png', female: 'trainers/may.png' },
      playerGraphics: {
        standing: source.version === 'firered' ? { male: 'red_normal', female: 'green_normal' } : { male: 'rival_brendan_normal', female: 'rival_may_normal' },
        decorating: { male: 'brendan_decorating', female: 'may_decorating' },
      },
      battleScenes: source.version === 'firered' ? { scenes: { gym: 'gym', link: 'frontier' }, legendaries: [] } : {
        scenes: { gym: 'gym', magma: 'magma', aqua: 'aqua', sidney: 'sidney', phoebe: 'phoebe', glacia: 'glacia', drake: 'drake', frontier: 'frontier', link: 'frontier' },
        legendaries: ['groudon', 'kyogre', 'rayquaza'],
      },
      // tv.c: CheckForPlayersHouseNews, UpdateTVScreensOnMap, GetMomOrDadStringForTVMessage.
      tv: {
        showKinds: Object.fromEntries([...source.read('include/constants/tv.h').matchAll(/#define\s+TVSHOW_(\w+)\s+(\d+)/g)].map((m) => [m[2] ?? '', (m[1] ?? '').toLowerCase()])),
        interviewEasyChat: {
          interview: Number(/#define\s+EASY_CHAT_TYPE_INTERVIEW\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 5),
          fanClub: Number(/#define\s+EASY_CHAT_TYPE_FAN_CLUB\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 7),
          contest: Number(/#define\s+EASY_CHAT_TYPE_CONTEST_INTERVIEW\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 11),
          tower: Number(/#define\s+EASY_CHAT_TYPE_BATTLE_TOWER_INTERVIEW\s+(\d+)/.exec(source.read('include/constants/easy_chat.h'))?.[1] ?? 12),
        },
        playersHouse: { male: 'LittlerootTown_BrendansHouse_1F', female: 'LittlerootTown_MaysHouse_1F' },
        latiFlag: 'FLAG_SYS_TV_LATIAS_LATIOS',
        movieFlag: 'FLAG_SYS_TV_HOME',
        startFlag: 'FLAG_SYS_TV_START',
        watchFlag: 'FLAG_SYS_TV_WATCH',
        momOrDadVar: 'VAR_TEMP_3',
        houseNews: { none: tvConst('PLAYERS_HOUSE_TV_NONE'), lati: tvConst('PLAYERS_HOUSE_TV_LATI'), movie: tvConst('PLAYERS_HOUSE_TV_MOVIE') },
        screenOn: metatile('METATILE_Building_TV_On'),
        screenOff: metatile('METATILE_Building_TV_Off'),
        mom: 'MOM',
        dad: 'DAD',
        // sPokeOutbreakSpeciesList (mass_outbreak.c).
        outbreaks: [...(/sPokeOutbreakSpeciesList\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(source.read('src/mass_outbreak.c'))?.[1] ?? '').matchAll(/\[OUTBREAK_ID_\w+\]\s*=\s*\{([\s\S]*?)\}\s*,?\s*(?=\[|$)/g)].map((m) => {
          const body = m[1] ?? '';
          const field = (name: string): string => new RegExp(String.raw`\.${name}\s*=\s*([^,\n]+)`).exec(body)?.[1]?.trim() ?? '';
          return {
            species: field('species').replace(/^SPECIES_/, '').toLowerCase(),
            moves: [...(/\.moves\s*=\s*\{([^}]*)\}/.exec(body)?.[1] ?? '').matchAll(/MOVE_(\w+)/g)].map((mv) => (mv[1] ?? '').toLowerCase()),
            level: Number(field('level')),
            probability: Number(field('probability')),
            duration: Number(field('duration')),
            mapId: mapFolders.get(field('location')) ?? '',
          };
        }),
        // POKENEWS_* (include/constants/tv.h) y ShouldApplyPokeNewsEffect (tv.c).
        pokeNews: {
          kinds: tvConst('NUM_POKENEWS_TYPES'),
          countdown: tvConst('POKENEWS_COUNTDOWN'),
          // ShouldApplyPokeNewsEffect: la de Slateport, solo hablando con el gurú de la energía; la de Lilycove, en la azotea.
          sale: tvConst('POKENEWS_SLATEPORT'),
          places: [
            { kind: tvConst('POKENEWS_SLATEPORT'), mapId: mapFolders.get('MAP_SLATEPORT_CITY') ?? '', localIdName: 'LOCALID_SLATEPORT_ENERGY_GURU' },
            { kind: tvConst('POKENEWS_LILYCOVE'), mapId: mapFolders.get('MAP_LILYCOVE_CITY_DEPARTMENT_STORE_ROOFTOP') ?? '' },
          ],
          gameCorner: tvConst('POKENEWS_GAME_CORNER'),
          gameClearFlag: 'FLAG_SYS_GAME_CLEAR',
        },
      },
      // Bicis: objetos (secondaryId MACH_BIKE/ACRO_BIKE) y el reto del Camino Bici (field_specials.c).
      bikes: {
        items: { mach: 'mach_bike', acro: 'acro_bike' },
        cyclingRoad: {
          stateVar: 'VAR_CYCLING_CHALLENGE_STATE',
          recordTimeLow: 'VAR_CYCLING_ROAD_RECORD_TIME_L',
          recordTimeHigh: 'VAR_CYCLING_ROAD_RECORD_TIME_H',
          recordCollisions: 'VAR_CYCLING_ROAD_RECORD_COLLISIONS',
          northEntrance: 'Route110_SeasideCyclingRoadNorthEntrance',
          texts: {
            times: cText(fieldSpecials, 'sText_SpaceTimes'),
            timesMax: cText(fieldSpecials, 'sText_99TimesPlus'),
            seconds: cText(fieldSpecials, 'sText_SpaceSeconds'),
            minuteMax: cText(fieldSpecials, 'sText_1MinutePlus'),
          },
        },
      },
      rotatingNpc: mauvilleOldMan(source),
      // Intercambios con personajes (src/data/trade.h).
      inGameTrades: inGameTrades(source),
      // MAX_COINS (include/constants/coins.h).
      maxCoins: Number(/#define\s+MAX_COINS\s+(\d+)/.exec(source.read('include/constants/coins.h'))?.[1] ?? 9999),
      fishing: fishingRules(source, warnings),
      gameCorner: gameCornerRules(source, warnings),
      // ClearDailyFlags (event_data.c): las flags FLAG_DAILY_* se borran cada día.
      dailyFlagPrefix: 'FLAG_DAILY_',
      // IsEasyChatGroupUnlocked (easy_chat.c) y la frase de moda de Dewford (dewford_trend.c).
      easyChat: {
        groupFlags: { trendy_saying: 'FLAG_UNLOCKED_TRENDY_SAYINGS', events: 'FLAG_SYS_GAME_CLEAR', move_1: 'FLAG_SYS_GAME_CLEAR', move_2: 'FLAG_SYS_GAME_CLEAR' },
        seenGroups: ['pokemon', 'pokemon_national'],
        nationalGroup: 'pokemon_national',
        trendyGroup: 'trendy_saying',
        profileFlag: 'FLAG_SYS_CHAT_USED',
        // EASY_CHAT_TYPE_* (include/constants/easy_chat.h): las pantallas que guardan algo del jugador.
        types: (() => {
          const ec = source.read('include/constants/easy_chat.h');
          const t = (name: string): number => Number(new RegExp(String.raw`#define\s+EASY_CHAT_TYPE_${name}\s+(\d+)`).exec(ec)?.[1] ?? -1);
          return { profile: t('PROFILE'), trendyPhrase: t('TRENDY_PHRASE'), questionnaire: t('QUESTIONNAIRE'), apprentice: t('APPRENTICE') };
        })(),
        trendyPhrase: {
          // Qué hace cada special de los scripts de Esmeralda con la frase de moda.
          specials: {
            BufferTrendyPhraseString: 'buffer_phrase',
            IsTrendyPhraseBoring: 'is_boring',
            GetDewfordHallPaintingNameIndex: 'phrase_variant',
            BufferDeepLinkPhrase: 'random_word',
          },
          firstChangeFlag: 'FLAG_SYS_CHANGED_DEWFORD_TREND',
          mixRecordFlag: 'FLAG_SYS_MIX_RECORD',
          firstGroup: 'conditions',
          secondGroups: ['lifestyle', 'hobbies'],
          randomWordGroups: ['hobbies', 'lifestyle'],
        },
      },
      region: 'REGION_HOENN',
      timesOfDay: timesOfDay(),
      field: {
        // GetInteractedWaterScript y TrySetDiveWarp (field_control_avatar.c).
        scripts: {
          surf: 'EventScript_UseSurf',
          waterfall: 'EventScript_UseWaterfall',
          waterfallBlocked: 'EventScript_CannotUseWaterfall',
          rockClimb: 'EventScript_UseRockClimb',
          defog: 'EventScript_UseDefog',
          dive: 'EventScript_UseDive',
          // UpdateRepelCounter (wild_encounter.c): al llegar a 0 pasos.
          repelWoreOff: 'EventScript_SprayWoreOff',
          emerge: 'EventScript_UseDiveUnderwater',
          // Desde el menú del equipo (CreateFieldMoveTask y FieldCallback_* de pokeemerald).
          cutTree: 'EventScript_UseCut',
          cutGrass: 'EventScript_UseCutGrass',
          rockSmash: 'EventScript_UseRockSmash',
          strength: 'EventScript_UseStrength',
          flash: 'EventScript_UseFlash',
          sweetScentFail: 'EventScript_FailSweetScent',
          townMap: 'EventScript_RegionMap',
          boxLink: 'EventScript_AccessPokemonBoxLink',
        },
        // CheckObjectGraphicsInFrontOfPlayer de SetUpFieldMove_Cut/RockSmash/Strength.
        fieldMoveTargets: { FIELD_MOVE_CUT: 'cuttable_tree', FIELD_MOVE_ROCK_SMASH: 'breakable_rock', FIELD_MOVE_STRENGTH: 'pushable_boulder' },
        flashSound: 'se_m_reflect',
        strengthFlag: 'FLAG_SYS_USE_STRENGTH',
        flashFlag: 'FLAG_SYS_USE_FLASH',
        fluteFlags: { up: 'FLAG_SYS_ENC_UP_ITEM', down: 'FLAG_SYS_ENC_DOWN_ITEM' },
        // ClearTempFieldEventData (event_data.c): flags temporales y de sistema que no sobreviven a un cambio de mapa.
        clearOnMapChange: {
          flags: ['FLAG_SYS_USE_STRENGTH', 'FLAG_SYS_ENC_UP_ITEM', 'FLAG_SYS_ENC_DOWN_ITEM', 'FLAG_SYS_CTRL_OBJ_DELETE', 'FLAG_NURSE_UNION_ROOM_REMINDER'],
          prefixes: ['FLAG_TEMP_'],
        },
        pushableGraphics: ['pushable_boulder'],
        ...(source.version === 'firered' ? { behaviorScripts: behaviorScripts(source) } : {}),
        ...(kanto?.field ?? {}),
        cyclingRoadFlag: 'FLAG_SYS_CYCLING_ROAD',
        // Escaleras mecánicas (fldeff_escalator.c): sEscalatorMetatiles_* o, en Kanto, sEscalatorMetatilesFrlg_*.
        escalator: (() => {
          const src = source.read('src/fldeff_escalator.c');
          const strips = [...src.matchAll(/s16 (sEscalatorMetatiles\w*)\[ESCALATOR_STAGES\]\s*=\s*\{([^}]*)\}/g)]
            .filter((m) => /Frlg/.test(m[1] ?? '') === (source.version === 'firered'))
            .map((m) => ({ metatiles: [...(m[2] ?? '').matchAll(/METATILE_\w+/g)].map((t) => metatile(t[0])), impassable: new RegExp(`${m[1]}[^;]*MAPGRID_IMPASSABLE`).test(src.slice(src.indexOf('static void Task_DrawEscalator(u8 taskId)\n{'))) }));
          return { strips, sound: 'se_escalator' };
        })(),
        warpSounds: { stairs: 'se_exit', spin: 'se_warp_in', spinTile: 'se_m_razor_wind2', fall: 'se_fall' },
        pushSound: 'se_m_strength',
        surfMusic: 'mus_surf',
        // GetCurrLocationDefaultMusic: la Ruta 118 suena como la 110 al oeste de x = 24 y como la 119 al este.
        splitMusic: { mus_route118: { x: 24, west: 'mus_route110', east: 'mus_route119' } },
        // GetLocationMusic: el Instituto Meteorológico tomado por el Team Aqua (VAR_WEATHER_INSTITUTE_STATE = 0).
        locationMusic: [{ maps: ['Route119_WeatherInstitute_1F', 'Route119_WeatherInstitute_2F'], zeroVar: 'VAR_WEATHER_INSTITUTE_STATE', music: 'mus_mt_chimney' }],
        // gMaxFlashLevel (field_screen_effect.c).
        darkFlashLevel: 8,
        flyDestinations,
        // Overworld_MapTypeAllowsTeleportAndFly (overworld.c).
        flyMapTypes: ['town', 'city', 'route', 'ocean_route'],
        // Suelo agrietado (SetCrackedFloorHoleMetatile de field_tasks.c) y música de la bici.
        crackedFloor: {
          variable: 'VAR_ICE_STEP_COUNT',
          holes: { [String(metatile('METATILE_Cave_CrackedFloor'))]: metatile('METATILE_Cave_CrackedFloor_Hole') },
          defaultHole: metatile('METATILE_Pacifidlog_SkyPillar_CrackedFloor_Hole'),
        },
        bikeMusic: 'mus_cycling',
        // DoWhiteOut (overworld.c) y la escena de la Gen 4+ (field_screen_effect.c, OW_WHITEOUT_CUTSCENE).
        whiteout: {
          beforeScript: 'EventScript_WhiteOut',
          ...(source.number('OW_WHITEOUT_CUTSCENE') >= source.number('GEN_4')
            ? {
                cutscene: {
                  centerText: 'field_screen_effect.sText_PlayerScurriedToCenter',
                  homeText: 'field_screen_effect.sText_PlayerScurriedBackHome',
                  centerForfeitText: 'field_screen_effect.sText_PlayerRegroupCenter',
                  homeForfeitText: 'field_screen_effect.sText_PlayerRegroupHome',
                  centerScript: 'EventScript_AfterWhiteOutHeal',
                  homeScript: 'EventScript_AfterWhiteOutMomHeal',
                },
              }
            : {}),
        },
        // OW_ENABLE_DNS: gTimeOfDayBlend (tintes: el byte bajo es el rojo) y MapHasNaturalLight de overworld.c.
        ...(source.number('OW_ENABLE_DNS') !== 0 ? { dayNight: dayNightConfig(source.read('src/overworld.c')) } : {}),
        // Puzles de braille (braille_puzzles.c): ShouldDoBraille*Effect (el mapa y las casillas) y DoBraille*Effect (los
        // metatiles, MAPGRID_IMPASSABLE y la flag); con qué movimiento se abre cada uno (fldeff_dig.c, fldeff_rocksmash.c,
        // fldeff_flash.c). Y la vuelta de Regice (sRegicePathCoords, VAR_REGICE_STEPS_* y su script de apertura).
        fieldMovePuzzles: (() => {
          const src = source.read('src/braille_puzzles.c');
          const body = (fn: string): string => new RegExp(String.raw`\b${fn}\(void\)\s*\{([\s\S]*?)\r?\n\}`).exec(src)?.[1] ?? '';
          return ([['Dig', 'FIELD_MOVE_DIG'], ['Regirock', 'FIELD_MOVE_ROCK_SMASH'], ['Registeel', 'FIELD_MOVE_FLASH']] as const).map(([name, move]) => {
            const should = body(`ShouldDoBraille${name}Effect`);
            const effect = body(`DoBraille${name}Effect`);
            const mapConst = /MAP_GROUP\((MAP_\w+)\)/.exec(should)?.[1] ?? '';
            return {
              move,
              mapId: mapFolders.get(mapConst) ?? mapConst,
              positions: [...should.matchAll(/pos\.x == (\d+) && gSaveBlock1Ptr->pos\.y == (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const),
              flag: /FlagSet\((FLAG_\w+)\)/.exec(effect)?.[1] ?? '',
              metatiles: [...effect.matchAll(/MapGridSetMetatileIdAt\(\s*(\d+) \+ MAP_OFFSET,\s*(\d+) \+ MAP_OFFSET,\s*(METATILE_\w+)(\s*\|\s*MAPGRID_IMPASSABLE)?\)/g)].map((m) => ({
                x: Number(m[1]), y: Number(m[2]), metatile: metatile(m[3] ?? ''), impassable: !!m[4],
              })),
              sound: 'se_bang',
            };
          });
        })(),
        lapPuzzles: (() => {
          const src = source.read('src/braille_puzzles.c');
          const path = [...(/sRegicePathCoords\[\]\[2\]\s*=\s*\{([\s\S]*?)\};/.exec(src)?.[1] ?? '').matchAll(/\{\s*(\d+),\s*(\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
          const finish = /pos\.x == (\d+) && gSaveBlock1Ptr->pos\.y == (\d+)\)\s*return TRUE;\s*else\s*return FALSE;/.exec(src);
          return [{
            mapId: mapFolders.get('MAP_ISLAND_CAVE') ?? 'IslandCave',
            doneFlag: 'FLAG_SYS_BRAILLE_REGICE_COMPLETED',
            startedFlag: 'FLAG_TEMP_REGICE_PUZZLE_STARTED',
            failedFlag: 'FLAG_TEMP_REGICE_PUZZLE_FAILED',
            vars: ['VAR_REGICE_STEPS_1', 'VAR_REGICE_STEPS_2', 'VAR_REGICE_STEPS_3'],
            path,
            finish: [Number(finish?.[1] ?? 8), Number(finish?.[2] ?? 21)] as const,
            script: 'IslandCave_EventScript_OpenRegiEntrance',
          }];
        })(),
        ...eventIslandsField(source),
        hideMapNameFlag: 'FLAG_HIDE_MAP_NAME_POPUP',
        quietSections: ['MAPSEC_BATTLE_FRONTIER'],
        dontTransitionMusicFlag: 'FLAG_DONT_TRANSITION_MUSIC',
        // FldEff_PokecenterHeal y FldEff_HallOfFameRecord (field_effect.c): tFirstBallX/Y, los monitores y sPlayHealSe.
        ballMachines: {
          FLDEFF_POKECENTER_HEAL: {
            firstBall: [93, 36], fanfare: true, countEggs: source.number('OW_IGNORE_EGGS_ON_HEAL') <= source.number('GEN_3'), ballSound: 'se_ball',
            monitors: [{ image: 'field_effects/pokecenter_monitor.png', frameWidth: 24, frameHeight: 16, x: 124, y: 24, mode: 'flicker' }],
          },
          FLDEFF_HALL_OF_FAME_RECORD: {
            firstBall: [117, 52], fanfare: false, countEggs: true, ballSound: 'se_ball',
            monitors: [
              { image: 'field_effects/hof_monitor_big.png', frameWidth: 64, frameHeight: 16, x: 120, y: 24, mode: 'blink' },
              ...[40, 72, 168, 200].map((x) => ({ image: 'field_effects/hof_monitor_small.png', frameWidth: 32, frameHeight: 16, x, y: 8, mode: 'blink' as const })),
            ],
          },
        },
        // UpdateAmbientCry / ChooseAmbientCrySpecies (OW_AMBIENT_CRIES = OW_AMBIENT_CRIES_VANILLA).
        ...(source.number('OW_AMBIENT_CRIES') === source.number('OW_AMBIENT_CRIES_VANILLA')
          ? { ambientCries: { halveAbility: 'swarm', waterOnly: [{ map: 'Route130', unlessMirage: true }] } }
          : {}),
        // sprays.c (GetLastUsedSprayType siempre da ITEM_REPEL: el motor no tiene Cebos).
        sprays: ['repel', 'super_repel', 'max_repel'],
        lures: ['lure', 'super_lure', 'max_lure'],
        // HealPlayerBoxes (script_pokemon_util.c): con OW_PC_HEAL >= GEN_8 la curación llega a las cajas.
        healBoxes: source.number('OW_PC_HEAL') >= source.number('GEN_8'),
        // SootopolisGymIcePerStepCallback y sSootopolisGymIceRowVars (field_tasks.c).
        thinIce: (() => {
          const tasks = source.read('src/field_tasks.c');
          const def = (n: string): number => Number(new RegExp(`#define\\s+${n}\\s+(\\d+)`).exec(tasks)?.[1] ?? 0);
          const rows = /sSootopolisGymIceRowVars\[\]\s*=\s*\{([\s\S]*?)\};/.exec(tasks)?.[1] ?? '';
          return {
            stepVar: 'VAR_ICE_STEP_COUNT',
            crackedMetatile: metatile('METATILE_SootopolisGym_Ice_Cracked'),
            brokenMetatile: metatile('METATILE_SootopolisGym_Ice_Broken'),
            crackSound: 'se_ice_crack',
            breakSound: 'se_ice_break',
            delayFrames: 4,
            left: def('ICE_PUZZLE_L'),
            right: def('ICE_PUZZLE_R'),
            top: def('ICE_PUZZLE_T'),
            bottom: def('ICE_PUZZLE_B'),
            rowVars: [...rows.replace(/\/\/[^\n]*/g, '').matchAll(/\b(VAR_\w+|0)\b/g)].map((m) => (m[1] === '0' ? '' : m[1] ?? '')),
          };
        })(),
        // Troncos de Pacifidlog (sFloatingBridgeMetatileOffsets…) y puentes de Fortree (TryLowerFortreeBridge).
        logBridge: (() => {
          const set = (s: string) => ({
            top: metatile(`METATILE_Pacifidlog_${s}Logs_VerticalTop`),
            bottom: metatile(`METATILE_Pacifidlog_${s}Logs_VerticalBottom`),
            left: metatile(`METATILE_Pacifidlog_${s}Logs_HorizontalLeft`),
            right: metatile(`METATILE_Pacifidlog_${s}Logs_HorizontalRight`),
          });
          return { floating: set('Floating'), half: set('HalfSubmerged'), submerged: set('Submerged'), sound: 'se_puddle', delayFrames: 8 };
        })(),
        swayingBridge: {
          pairs: [
            [metatile('METATILE_Fortree_BridgeOverGrass_Raised'), metatile('METATILE_Fortree_BridgeOverGrass_Lowered')],
            [metatile('METATILE_Fortree_BridgeOverTrees_Raised'), metatile('METATILE_Fortree_BridgeOverTrees_Lowered')],
          ],
          sound: 'se_bridge_walk',
        },
        // DoMossdeepGymWarp / FieldCB_MossdeepGymWarpExit.
        teleportWarp: { enterSound: 'se_warp_in', exitSound: 'se_warp_out' },
        // rotating_tile_puzzle.c: flechas de colores del gimnasio de Mossdeep y de la Casa Trampa (METATILE_ROW_WIDTH 8).
        rotatingTilePuzzle: {
          tileStart: metatile('METATILE_MossdeepGym_YellowArrow_Right'),
          trickHouseTileStart: metatile('METATILE_TrickHousePuzzle_Arrow_YellowOnWhite_Right'),
          rowWidth: 8,
        },
        // Ceniza (AshGrassPerStepCallback): la de Fallarbor pasa a su hierba; las demás, a la de Lavaridge.
        ashGrass: {
          cleared: { [String(metatile('METATILE_Fallarbor_AshGrass'))]: metatile('METATILE_Fallarbor_NormalGrass') },
          defaultCleared: metatile('METATILE_Lavaridge_NormalGrass'),
          item: 'soot_sack',
          variable: 'VAR_ASH_GATHER_COUNT',
          max: 9999,
          // StartAshFieldEffect(x, y, hierba, 4): la nube de ceniza sale a los 4 fotogramas y entonces cambia la casilla.
          fieldEffect: { name: 'ash', delayFrames: 4 },
        },
      },
      // REGIONAL_DEX_COUNT - 1 sin los singulares (Jirachi y Deoxys): GetPokedexRatingText.
      regionalDexSize: dex?.ratingMax ?? 0,
      // EnableNationalPokedex (pokedex.c) activa FLAG_SYS_NATIONAL_DEX.
      pokedex: { regionalName: source.version === 'firered' ? 'KANTO' : 'HOENN', regionalSize: dex?.regionalSize ?? 0, nationalSize: dex?.nationalSize ?? 0, nationalFlag: 'FLAG_SYS_NATIONAL_DEX' },
      // Club de fans de Lilycove (field_specials.c): VAR_FANCLUB_FAN_COUNTER guarda un bit por miembro (desde
      // FANCLUB_MEMBER1); de quién hablan los que no son fans (BufferFanClubTrainerName, sin registros de cable).
      ...(kanto ? { sideServices: kanto.sideServices, ghosts: kanto.ghosts, coach: kanto.coach, trainerTower: kanto.trainerTower } : {}),
      fanClub: kanto ? kanto.fanClub : {
        counterVar: 'VAR_FANCLUB_FAN_COUNTER',
        timerVar: 'VAR_FANCLUB_LOSE_FAN_TIMER',
        firstMemberBit: 8,
        members: 8,
        trainerNames: ['sText_Wallace', 'sText_Wallace', 'sText_Winona', 'sText_Steven', 'sText_Wallace', 'sText_Phoebe', 'sText_Glacia', 'sText_Wallace'].map((s) => `field_specials.${s}`),
        // PlayerLoseRandomTrainerFan: el orden en que se pierden los fans.
        loseOrder: [0, 5, 6, 3, 2, 4, 7, 1],
        // UpdateTrainerFanClubGameClear: FANCLUB_GOT_FIRST_FANS (bit 7), SetInitialFansOfPlayer (miembros 6, 1 y 3), los
        // FlagClear de la función y VAR_LILYCOVE_FAN_CLUB_STATE = 1.
        gameClear: {
          gotFirstFansBit: 7,
          initialFans: [5, 0, 2],
          clearFlags: [...(/void UpdateTrainerFanClubGameClear\(void\)\s*\{([\s\S]*?)\n\}/.exec(fieldSpecials)?.[1] ?? '').matchAll(/FlagClear\((FLAG_\w+)\)/g)].map((m) => m[1] ?? ''),
          stateVar: 'VAR_LILYCOVE_FAN_CLUB_STATE',
          state: 1,
        },
        // TryGainNewFanFromCounter: FANCLUB_COUNTER (0x7F), sCounterIncrements (Drake, base, concurso, Torre), el club en
        // el estado 2, hasta 3 fans, y a partir de 20.
        counter: { mask: 0x7f, increments: [2, 1, 2, 1], stateVar: 'VAR_LILYCOVE_FAN_CLUB_STATE', state: 2, maxFans: 3, threshold: 20 },
      },
      battleTransitions: battleTransitionsConfig(source),
      // La Colina Entrenador (trainer_hill.c, include/constants/trainer_hill.h): los pisos en orden, la entrada y la
      // azotea, TRAINER_HILL_FUNC_* (en camelCase), los TRAINER_HILL_PLAYER_STATUS_*, HILL_MODE_EXPERT, la IA de los
      // combates de instalación (AI_FLAG_CHECK_BAD_MOVE | CHECK_VIABILITY | TRY_TO_FAINT), su música (GetBattleBGM:
      // como un TRAINER_CLASS_EXPERT) y los textos del tablón (PrintOnTrainerHillRecordsWindow).
      trainerHill: (() => {
        const c = source.read('include/constants/trainer_hill.h');
        const n = (name: string, fallback: number): number => Number(new RegExp(String.raw`#define\s+${name}\s+(\d+)\b`).exec(c)?.[1] ?? fallback);
        const camel = (s: string): string => s.toLowerCase().replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
        const functions = Object.fromEntries([...c.matchAll(/#define\s+TRAINER_HILL_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])) as NonNullable<GameConfig['trainerHill']>['functions'];
        return {
          activeVar: 'VAR_TRAINER_HILL_IS_ACTIVE',
          floorMaps: ['1F', '2F', '3F', '4F'].map((f) => mapFolders.get(`MAP_TRAINER_HILL_${f}`) ?? ''),
          entranceMap: mapFolders.get('MAP_TRAINER_HILL_ENTRANCE') ?? '',
          roofMap: mapFolders.get('MAP_TRAINER_HILL_ROOF') ?? '',
          battleScript: 'TrainerHill_EventScript_TrainerBattle',
          gameClearFlag: 'FLAG_SYS_GAME_CLEAR',
          aiFlags: ['check_bad_move', 'check_viability', 'try_to_faint'],
          battleMusic: 'mus_vs_trainer',
          expertMode: n('HILL_MODE_EXPERT', 3),
          statusLost: n('TRAINER_HILL_PLAYER_STATUS_LOST', 0),
          statusNormal: n('TRAINER_HILL_PLAYER_STATUS_NORMAL', 2),
          functions,
          records: {
            title: 'gText_TimeBoard',
            cleared: 'gText_TimeCleared',
            time: 'gText_XMinYDotZSec',
            modes: ['gText_NormalTagMatch', 'gText_VarietyTagMatch', 'gText_UniqueTagMatch', 'gText_ExpertTagMatch'],
          },
        };
      })(),
      // frontier_get: FRONTIER_DATA_BATTLE_OUTCOME (include/constants/frontier_util.h).
      frontier: {
        battleOutcomeData: Number(/#define\s+FRONTIER_DATA_BATTLE_OUTCOME\s+(\d+)/.exec(source.read('include/constants/frontier_util.h'))?.[1] ?? 5),
        functions: Object.fromEntries([...source.read('include/constants/frontier_util.h').matchAll(/#define\s+FRONTIER_UTIL_FUNC_(\w+)\s+(\d+)/g)]
          .map((m) => [(m[1] ?? '').toLowerCase().replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase()), Number(m[2])])),
        ...frontierConfig(),
      },
      // El tiempo anormal (field_specials.c): sAbnormalWeatherMapNumbers (ruta de cada ABNORMAL_WEATHER_* desde 1),
      // TERRA/MARINE_CAVE_LOCATIONS(_START) de weather.h, más de 999 pasos y dónde se espera a salir (las cuevas Terra y
      // Marina y el fondo marino de sus rutas, AbnormalWeatherHasExpired).
      abnormalWeather: (() => {
        const fs = source.read('src/field_specials.c');
        const body = /bool32 GetAbnormalWeatherMapNameAndType\(void\)\s*\{([\s\S]*?)\n\}/.exec(fs)?.[1] ?? '';
        const maps = [...body.matchAll(/MAP_NUM\((MAP_\w+)\)/g)].map((m) => mapFolders.get(m[1] ?? '') ?? '');
        const w = source.read('include/constants/weather.h');
        const num = (name: string, fallback: number): number => Number(new RegExp(String.raw`#define ${name}\s+(\d+)\b`).exec(w)?.[1] ?? fallback);
        const expired = /bool8 AbnormalWeatherHasExpired\(void\)\s*\{([\s\S]*?)\n\}/.exec(fs)?.[1] ?? '';
        const keepMaps = [...expired.matchAll(/case MAP_NUM\((MAP_\w+)\):/g)].map((m) => mapFolders.get(m[1] ?? '') ?? '').filter(Boolean);
        return {
          maps,
          marineStart: num('MARINE_CAVE_LOCATIONS_START', 9),
          terraCount: num('TERRA_CAVE_LOCATIONS', 8),
          marineCount: num('MARINE_CAVE_LOCATIONS', 8),
          locationVar: 'VAR_ABNORMAL_WEATHER_LOCATION',
          stepVar: 'VAR_ABNORMAL_WEATHER_STEP_COUNTER',
          shouldEndVar: 'VAR_SHOULD_END_ABNORMAL_WEATHER',
          defeatedKyogreFlag: 'FLAG_DEFEATED_KYOGRE',
          defeatedGroudonFlag: 'FLAG_DEFEATED_GROUDON',
          maxSteps: 999,
          keepMaps,
          endScript: 'AbnormalWeather_EventScript_EndEventAndCleanup_1',
        };
      })(),
      // Los errantes (roamer.c): InitRoamer (Latias si VAR_0x8004 = 0, Latios si no, nivel 40), sRoamerLocations (los
      // juegos de rutas; MAP_UNDEFINED son huecos), 1/4 de salir en un encuentro, 1/16 de saltar a otro juego y ROAMER_COUNT.
      roamers: (() => {
        const src = source.read('src/roamer.c');
        const body = /sRoamerLocations\[\]\[6\]\s*=\s*\{([\s\S]*?)\n\};/.exec(src)?.[1] ?? '';
        const locationSets = [...body.matchAll(/\{([^{}]*)\}/g)]
          .map((m) => [...(m[1] ?? '').matchAll(/MAP_NUM\((MAP_\w+)\)/g)].map((x) => mapFolders.get(x[1] ?? '') ?? '').filter(Boolean))
          .filter((set) => set.length > 0);
        const init = /void InitRoamer\(void\)\s*\{([\s\S]*?)\n\}/.exec(src)?.[1] ?? '';
        const adds = [...init.matchAll(/TryAddRoamer\(SPECIES_(\w+),\s*(\d+)\)/g)];
        return {
          species: adds.map((m) => (m[1] ?? '').toLowerCase()),
          level: Number(adds[0]?.[2] ?? 40),
          locationSets,
          encounterOdds: 4,
          otherSetOdds: 16,
          max: Number(/#define ROAMER_COUNT (\d+)/.exec(source.read('include/constants/global.h'))?.[1] ?? 1),
        };
      })(),
      // El S.S. Tidal (field_specials.c, field_special_scene.c): FLAG_SYS_CRUISE_MODE, VAR_CRUISE_STEP_COUNT hasta
      // SS_TIDAL_MAX_STEPS y SSTidalCorridor_EventScript_ReachedStepCount; el ojo de buey con los tramos de
      // GetSSTidalLocation (y = 20) y el barco en (112, 80) mirando al este al salir de Slateport.
      cruise: (() => {
        const fs = source.read('include/constants/field_specials.h');
        const state = new Map(source.enumValues(fs, 'SS_TIDAL_BOARD_SLATEPORT'));
        const v = (name: string): number => Number(state.get(name) ?? 0);
        return {
          flag: 'FLAG_SYS_CRUISE_MODE',
          stepVar: 'VAR_CRUISE_STEP_COUNT',
          maxSteps: Number(/#define SS_TIDAL_MAX_STEPS (\d+)/.exec(fs)?.[1] ?? 205),
          reachedScript: 'SSTidalCorridor_EventScript_ReachedStepCount',
          stateVar: 'VAR_SS_TIDAL_STATE',
          porthole: {
            flags: ['FLAG_DONT_TRANSITION_MUSIC', 'FLAG_HIDE_MAP_NAME_POPUP'],
            y: 20,
            ship: 'ss_tidal',
            screen: [112, 80] as const,
            routes: {
              [String(v('SS_TIDAL_DEPART_SLATEPORT'))]: {
                facing: 'right' as const, exitState: v('SS_TIDAL_EXIT_CURRENTS_RIGHT'),
                segments: [{ until: 60, mapId: 'Route134', base: 19, sign: 1 as const }, { until: 140, mapId: 'Route133', base: -60, sign: 1 as const }, { until: 9999, mapId: 'Route132', base: -140, sign: 1 as const }],
              },
              [String(v('SS_TIDAL_HALFWAY_SLATEPORT'))]: {
                facing: 'left' as const, exitState: v('SS_TIDAL_EXIT_CURRENTS_LEFT'),
                segments: [{ until: 66, mapId: 'Route132', base: 65, sign: -1 as const }, { until: 146, mapId: 'Route133', base: 145, sign: -1 as const }, { until: 9999, mapId: 'Route134', base: 224, sign: -1 as const }],
              },
            },
          },
        };
      })(),
      // GameClear (post_battle_event_funcs.c): FLAG_SYS_GAME_CLEAR, SetContinueGameWarpToHealLocation (el cuarto del
      // jugador), la cinta de campeón, GAME_STAT_RECEIVED_RIBBONS / ENTERED_HOF / FIRST_HOF_PLAY_TIME y
      // HALL_OF_FAME_MAX_TEAMS (hall_of_fame.c); la música de CB2_DoHallOfFameScreen.
      gameClear: {
        flag: 'FLAG_SYS_GAME_CLEAR',
        continueAt: { male: 'HEAL_LOCATION_LITTLEROOT_TOWN_BRENDANS_HOUSE_2F', female: 'HEAL_LOCATION_LITTLEROOT_TOWN_MAYS_HOUSE_2F' },
        ribbon: 'champion',
        ribbonFlag: 'FLAG_SYS_RIBBON_GET',
        ribbonStat: 'received_ribbons',
        enteredStat: 'entered_hof',
        firstTimeStat: 'first_hof_play_time',
        maxTeams: Number(/#define HALL_OF_FAME_MAX_TEAMS (\d+)/.exec(source.read('src/hall_of_fame.c'))?.[1] ?? 30),
        music: 'mus_hall_of_fame',
      },
      // Zona Safari (safari_zone.c, start_menu.c): 30 Safari Balls y 500 pasos al entrar; los scripts que lanza el motor
      // (se acabó el tiempo, retirarse desde el menú START, sin bolas) y la ventana de bolas del menú.
      contest: {
        gameClearFlag: 'FLAG_SYS_GAME_CLEAR',
        playerGfx: ((ids: string[]) => ({ male: ids.indexOf('OBJ_EVENT_GFX_LINK_BRENDAN'), female: ids.indexOf('OBJ_EVENT_GFX_LINK_MAY') }))(objectEventGfxIds(source.read('include/constants/event_objects.h'))),
        rankVar: 'VAR_CONTEST_RANK',
        categoryVar: 'VAR_CONTEST_CATEGORY',
      },
      blender: {
        masterHideFlag: 'FLAG_HIDE_LILYCOVE_CONTEST_HALL_BLEND_MASTER',
        dailyVar: 'VAR_DAILY_BLENDER',
        names: {
          master: 'berry_blender.BLENDER_MASTER',
          mister: 'berry_blender.BLENDER_MISTER',
          groups: { '2': ['berry_blender.BLENDER_DUDE', 'berry_blender.BLENDER_LASSIE'], '3': ['berry_blender.BLENDER_MISS', 'berry_blender.BLENDER_LADDIE', 'berry_blender.BLENDER_LASSIE'] },
        },
      },
      // El objeto que pide cada mecánica al jugador (HasPlayerUnlockedGimmick).
      gimmicks: (() => {
        // HasPlayerUnlockedGimmick: varios `case` seguidos comparten el objeto del primer return que venga detrás.
        const unlocked = /bool32 HasPlayerUnlockedGimmick\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/battle_gimmick.c'))?.[1] ?? '';
        const itemOf = (gimmick: string): string => {
          const at = unlocked.indexOf(`case ${gimmick}:`);
          const item = at < 0 ? undefined : /CheckBagHasItem\(ITEM_(\w+)/.exec(unlocked.slice(at))?.[1];
          if (!item) throw new Error(`Sin objeto clave para ${gimmick} en HasPlayerUnlockedGimmick`);
          return item.toLowerCase();
        };
        return {
          mega: { item: itemOf('GIMMICK_MEGA') },
          ultra_burst: { item: itemOf('GIMMICK_ULTRA_BURST') },
          z_move: { item: itemOf('GIMMICK_Z_MOVE') },
          dynamax: { item: itemOf('GIMMICK_DYNAMAX') },
          tera: { item: itemOf('GIMMICK_TERA') },
        };
      })(),
      // Fusiones (struct Fusion y las tablas de cambio de movimientos de Kyurem) y los objetos que preguntan la forma
      // (Catálogo Rotom y Cubo Zygarde: ventana, opciones y movimientos de party_menu.h).
      formItems: (() => {
        const low = (c: string): string => c.replace(/^(SPECIES|ITEM|MOVE)_/, '').toLowerCase();
        const pointers = source.read('src/data/pokemon/form_change_table_pointers.h');
        const swapOf = (table: string): [string, string][] =>
          [...(new RegExp(`${table}\\[\\]\\[2\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(pointers)?.[1] ?? '').matchAll(/\{(MOVE_\w+),\s*(MOVE_\w+)\}/g)].map((m) => [low(m[1] ?? ''), low(m[2] ?? '')]);
        const swaps: Record<string, [string, string][]> = { SWAP_EXTRA_MOVES_KYUREM_WHITE: swapOf('gKyuremWhiteSwapMoveTable'), SWAP_EXTRA_MOVES_KYUREM_BLACK: swapOf('gKyuremBlackSwapMoveTable') };
        const fusions = [...source.read('src/data/pokemon/form_change_tables.h').matchAll(/\{(\d+),\s*(ITEM_\w+),\s*(SPECIES_\w+),\s*(SPECIES_\w+),\s*(SPECIES_\w+),\s*(MOVE_\w+),\s*(\w+)\}/g)].map((m) => {
          const swap = swaps[m[7] ?? ''];
          return { storage: Number(m[1]), item: low(m[2] ?? ''), first: low(m[3] ?? ''), second: low(m[4] ?? ''), into: low(m[5] ?? ''), ...(m[6] !== 'MOVE_NONE' ? { move: low(m[6] ?? '') } : {}), ...(swap ? { swap } : {}) };
        });
        const menuH = source.read('src/data/party_menu.h');
        const rotomMoves = new Map([...menuH.matchAll(/#define\s+(ROTOM_\w+_MOVE)\s+(MOVE_\w+)/g)].map((m) => [m[1] ?? '', low(m[2] ?? '')]));
        const windowOf = (name: string) => {
          const body = new RegExp(`${name}\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(menuH)?.[1] ?? '';
          const n = (f: string): number => Number(new RegExp(`\\.${f}\\s*=\\s*(\\d+)`).exec(body)?.[1] ?? 0);
          return { left: n('tilemapLeft'), top: n('tilemapTop'), width: n('width') };
        };
        const optionsOf = (name: string): string[] =>
          (new RegExp(`${name}\\[\\]\\s*=\\s*\\{([^}]*)\\}`).exec(menuH)?.[1] ?? '').split(',').map((v) => v.trim()).filter((v) => v && v !== 'MENU_CANCEL1');
        const catalogMoves = ['ROTOM_BASE_MOVE', 'ROTOM_HEAT_MOVE', 'ROTOM_WASH_MOVE', 'ROTOM_FROST_MOVE', 'ROTOM_FAN_MOVE', 'ROTOM_MOW_MOVE'].map((k) => rotomMoves.get(k) ?? '');
        if (fusions.length === 0 || catalogMoves.some((m) => !m)) throw new Error('Sin las tablas de fusiones o del Catálogo Rotom');
        const label = (id: string): string => `party_menu.${id}`;
        return {
          fusions,
          menus: {
            rotom_catalog: { prompt: 'gText_WhichAppliance', window: windowOf('sCatalogSelectWindowTemplate'), options: optionsOf('sPartyMenuAction_RotomCatalog').map((id, i) => ({ label: label(id), move: catalogMoves[i] ?? '' })), forget: catalogMoves.slice(1) },
            zygarde_cube: { window: windowOf('sZygardeCubeSelectWindowTemplate'), options: optionsOf('sPartyMenuAction_ZygardeCube').map((id) => ({ label: label(id) })) },
          },
          emptyMove: 'confusion',
        };
      })(),
      // Cmd_pickup (battle_script_commands.c): sPickupTable, con `_` como 0.
      pickup: (() => {
        const table = /sPickupTable\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(source.read('src/battle_script_commands.c'))?.[1] ?? '';
        const items = [...table.matchAll(/\{\s*ITEM_(\w+),\s*\{([^}]*)\}\s*\}/g)].map((m) => ({ item: (m[1] ?? '').toLowerCase(), percent: (m[2] ?? '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => (x === '_' ? 0 : Number(x))) }));
        if (items.length === 0) throw new Error('sPickupTable vacía');
        return { items, honey: 'honey' };
      })(),
      safari: {
        flag: 'FLAG_SYS_SAFARI_MODE',
        ...(() => {
          // sSafariZones[SAFARI_EVENT_HOENN] (src/data/safaris.h).
          const zone = (source.version === 'firered' ? /\[SAFARI_EVENT_KANTO\]\s*=\s*\{([\s\S]*?)\n    \}/ : /\[SAFARI_EVENT_HOENN\]\s*=\s*\{([\s\S]*?)\n    \}/).exec(source.read('src/data/safaris.h'))?.[1] ?? '';
          const n = (field: string): number => Number(new RegExp(`\\.${field}\\s*=\\s*(\\d+)`).exec(zone)?.[1]);
          return { balls: n('startingBalls'), steps: n('startingSteps'), catchMultiplier: n('catchMultiplier'), ...(zone.includes('SAFARI_ACTIONS_FRLG') ? { baitAndRocks: true } : {}) };
        })(),
        ball: 'safari_ball',
        scripts: {
          timesUp: 'SafariZone_EventScript_TimesUp',
          retire: 'SafariZone_EventScript_RetirePrompt',
          outOfBalls: 'SafariZone_EventScript_OutOfBalls',
          outOfBallsMidBattle: 'SafariZone_EventScript_OutOfBallsMidBattle',
        },
      },
      // La dama de Lilycove (lady.c y src/data/lilycove_lady.h): su tipo sale del ID del jugador (% 6 >> 1), sus
      // gráficos, los favores (lo que pide, lo que le gusta y el premio) y las preguntas (palabras, respuesta y premio).
      lady: (() => {
        const data = source.read('src/data/lilycove_lady.h').replace(/\r/g, '');
        const ec = source.read('include/constants/easy_chat.h');
        const groupsEc = new Map([...ec.matchAll(/#define\s+(EC_GROUP_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
        const maskBits = Number(/#define\s+EC_MASK_BITS\s+(\d+)/.exec(ec)?.[1] ?? 9);
        const words = new Map([...ec.matchAll(/#define\s+(EC_WORD_\w+)\s+\(\((EC_GROUP_\w+)\s*<<\s*EC_MASK_BITS\)\s*\|\s*(\d+)\)/g)].map((m) => [m[1] ?? '', ((groupsEc.get(m[2] ?? '') ?? 0) << maskBits) | Number(m[3])]));
        const word = (name: string): number => (name === 'EC_EMPTY_WORD' ? 0xffff : words.get(name) ?? 0xffff);
        const item = (name: string): string => name.replace(/^ITEM_/, '').toLowerCase();
        const gfxIds = objectEventGfxIds(source.read('include/constants/event_objects.h'));
        const gfx = [...(/sLilycoveLadyGfxId\[\]\s*=\s*\{([\s\S]*?)\};/.exec(data)?.[1] ?? '').matchAll(/OBJ_EVENT_GFX_\w+/g)].map((m) => gfxIds.indexOf(m[0]));
        const questionWords = (name: string): number[] => [...(new RegExp(`${name}\\[QUIZ_QUESTION_LEN\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(data)?.[1] ?? '').matchAll(/EC_\w+/g)].map((m) => word(m[0]));
        const quiz = [...(/sQuizLadyQuestions\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '').matchAll(/\.question\s*=\s*(\w+),\s*\.answer\s*=\s*(EC_\w+),\s*\.prize\s*=\s*(ITEM_\w+)/g)].map((m) => ({
          question: questionWords(m[1] ?? ''), answer: word(m[2] ?? ''), prize: item(m[3] ?? ''),
        }));
        const accepted = (name: string): string[] => [...(new RegExp(`${name}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(data)?.[1] ?? '').matchAll(/ITEM_\w+/g)].map((m) => m[0]).filter((i) => i !== 'ITEM_NONE').map(item);
        const favors = [...(/sFavorLady\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '').matchAll(/\.acceptedItems\s*=\s*(\w+),\s*\.prize\s*=\s*(ITEM_\w+)/g)].map((m, i) => ({
          request: `lady.favor_${i}`, items: accepted(m[1] ?? ''), prize: item(m[2] ?? ''),
        }));
        // sContestLadyValues (por categoría): el gráfico y la especie de su Pokémon, su mote y el nombre de la categoría
        // (lady.contest_mon_<i>, lady.contest_category_<i>) y el del concurso.
        const contest = [...(/sContestLadyValues\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '').matchAll(/\.monGfxId\s*=\s*(OBJ_EVENT_GFX_\w+),\s*\.monSpecies\s*=\s*SPECIES_(\w+),[\s\S]*?\.contestName\s*=\s*(\w+)/g)].map((m, i) => ({
          monGfx: gfxIds.indexOf(m[1] ?? ''), species: (m[2] ?? '').toLowerCase(), monName: `lady.contest_mon_${i}`, categoryName: `lady.contest_category_${i}`, contestName: m[3] ?? '',
        }));
        return { gfx, threshold: source.number('LILYCOVE_LADY_GIFT_THRESHOLD') || 5, favors, quiz, contest };
      })(),
      // Ascensor (field_specials.c): la ventana "Now on:" (sWindowTemplate_ElevatorFloor), el viaje (sElevatorTripLength
      // vaivenes de la cámara cada 3 fotogramas) y las luces de la ventanilla (sElevatorLightCycles pasos cada 6).
      elevator: (() => {
        const src = source.read('src/field_specials.c');
        const nums = (name: string): number[] => [...(new RegExp(`${name}\\[MAX_ELEVATOR_TRIP\\]\\s*=\\s*\\{([^}]*)\\}`).exec(src)?.[1] ?? '').matchAll(/\d+/g)].map((m) => Number(m[0]));
        const tiles = (name: string): number[][] =>
          [...(new RegExp(`${name}\\[ELEVATOR_WINDOW_HEIGHT\\]\\[ELEVATOR_LIGHT_STAGES\\]\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(src.replace(/\r/g, ''))?.[1] ?? '').matchAll(/\{([^{}]*)\}/g)].map((m) =>
            [...(m[1] ?? '').matchAll(/METATILE_\w+/g)].map((t) => metatile(t[0])),
          );
        const floorNum = (f: string): number => Number(source.enumValues(source.read('include/constants/field_specials.h'), 'DEPT_STORE_FLOORNUM_B4F').get(`DEPT_STORE_FLOORNUM_${f}`) ?? 0);
        const floors = ['B4F', 'B3F', 'B2F', 'B1F', '1F', '2F', '3F', '4F', '5F', '6F', '7F', '8F', '9F', '10F', '11F', 'ROOFTOP'];
        return {
          tripLength: nums('sElevatorTripLength'),
          lightCycles: nums('sElevatorLightCycles'),
          lightsAt: { x: 1, y: 0 },
          ascending: tiles('sElevatorWindowTiles_Ascending'),
          descending: tiles('sElevatorWindowTiles_Descending'),
          startSound: 'se_elevator',
          arriveSound: 'se_ding_dong',
          floorWindow: { left: 21, top: 1, width: 8, height: 4 },
          nowOn: 'gText_ElevatorNowOn',
          floorNames: Object.fromEntries(floors.map((f) => [String(floorNum(f)), f === 'ROOFTOP' ? 'gText_Rooftop' : `gText_${f}`])),
          ...(kanto?.elevator ?? {}),
        };
      })(),
      // El ordenador de la lotería (LotteryCornerComputerEffect): parpadea cada 6 fotogramas, 5 veces.
      lotteryComputer: {
        tiles: [
          { x: 11, y: 1, normal: metatile('METATILE_Shop_Laptop1_Normal'), flash: metatile('METATILE_Shop_Laptop1_Flash') },
          { x: 11, y: 2, normal: metatile('METATILE_Shop_Laptop2_Normal'), flash: metatile('METATILE_Shop_Laptop2_Flash') },
        ],
        period: 6,
        flickers: 5,
      },
      // Lotería (lottery_corner.c): GetLotteryNumber = VAR_LOTTERY_RND_H << 16 | VAR_LOTTERY_RND_L; sLotteryPrizes por
      // dígitos acertados (2 a 5).
      lottery: {
        lowVar: 'VAR_LOTTERY_RND_L',
        highVar: 'VAR_LOTTERY_RND_H',
        prizes: [...(/sLotteryPrizes\[\]\s*=\s*\{([^}]*)\}/.exec(source.read('src/lottery_corner.c'))?.[1] ?? '').matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase()),
      },
      // Puertas giratorias (rotating_gate.c): los puzles de cada mapa y las tablas de brazos y giros.
      rotatingGates: (() => {
        const src = source.read('src/rotating_gate.c');
        const enumNames = (re: RegExp): string[] => [...(re.exec(src)?.[0] ?? '').matchAll(/\b(GATE_SHAPE_\w+|GATE_ORIENTATION_\w+)\b/g)].map((m) => m[1] ?? '');
        const shapes = enumNames(/enum\s*\{[^}]*GATE_SHAPE_L1[\s\S]*?\};/);
        const ids = indexMapIds(source.root);
        const puzzles: Record<string, { x: number; y: number; shape: number; orientation: number }[]> = {};
        for (const [table, mapConst] of [['sRotatingGate_FortreePuzzleConfig', 'MAP_FORTREE_CITY_GYM'], ['sRotatingGate_TrickHousePuzzleConfig', 'MAP_ROUTE110_TRICK_HOUSE_PUZZLE6']] as const) {
          const body = new RegExp(`${table}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\r?\\n\\};`).exec(src)?.[1] ?? '';
          puzzles[ids.get(mapConst) ?? mapConst] = [...body.matchAll(/\{\s*(\d+),\s*(\d+),\s*(GATE_SHAPE_\w+),\s*GATE_ORIENTATION_(\d+)\s*\}/g)].map((m) => ({
            x: Number(m[1]), y: Number(m[2]), shape: shapes.indexOf(m[3] ?? ''), orientation: Number(m[4]) / 90,
          }));
        }
        const ARMS = ['NORTH', 'EAST', 'SOUTH', 'WEST'];
        const rotTable = (name: string): number[] =>
          [...(new RegExp(`${name}\\[4 \\* 4\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(src)?.[1] ?? '').matchAll(/GATE_ROT_NONE|GATE_ROT_(A?CW)\(GATE_ARM_(\w+),\s*(\d)\)/g)].map((m) =>
            m[1] ? ((m[1] === 'CW' ? 2 : 1) << 4) | (ARMS.indexOf(m[2] ?? '') << 1) | Number(m[3]) : 255,
          );
        const coords = (name: string): [number, number][] =>
          [...(new RegExp(`${name}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(src)?.[1] ?? '').matchAll(/\{\s*(-?\d+),\s*(-?\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])]);
        const layoutBody = /sRotatingGate_ArmLayout\[\]\[4 \* 2\]\s*=\s*\{([\s\S]*?)\r?\n\};/.exec(src)?.[1] ?? '';
        const armLayout = [...layoutBody.replace(/\/\/[^\n]*/g, '').matchAll(/\{([^{}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/\d+/g)].map((n) => Number(n[0])));
        return {
          puzzles,
          armLayout,
          rotationInfo: { up: rotTable('sRotatingGate_RotationInfoNorth'), down: rotTable('sRotatingGate_RotationInfoSouth'), left: rotTable('sRotatingGate_RotationInfoWest'), right: rotTable('sRotatingGate_RotationInfoEast') },
          armPositions: { clockwise: coords('sRotatingGate_ArmPositionsClockwiseRotation'), anticlockwise: coords('sRotatingGate_ArmPositionsAntiClockwiseRotation') },
          // Las L1 y T1 son de 32×32 (sSpriteTemplate_RotatingGateRegular); el resto, de 64×64.
          sprites: ['l1', 'l2', 'l3', 'l4', 't1', 't2', 't3', 't4'].map((n) => ({ sheet: `rotating_gates/${n}.png`, size: n === 'l1' || n === 't1' ? 32 : 64 })),
          sound: 'se_rotating_gate',
        };
      })(),
      // sWeatherCycleRoute119 / 123 (field_weather_effect.c): el tiempo de cada etapa del ciclo diario.
      weatherCycles: Object.fromEntries(
        [...source.read('src/field_weather_effect.c').matchAll(/sWeatherCycle(\w+)\[WEATHER_CYCLE_LENGTH\]\s*=\s*\{([^}]*)\}/g)].map((m) => [
          `${(m[1] ?? '').toLowerCase()}_cycle`,
          [...(m[2] ?? '').matchAll(/WEATHER_(\w+)/g)].map((w) => (w[1] ?? '').toLowerCase()),
        ]),
      ),
      specials: {
        actions: source.version === 'firered' ? { ...EMERALD_SPECIAL_ACTIONS, ...FIRERED_SPECIAL_ACTIONS } : EMERALD_SPECIAL_ACTIONS,
        ignored: [
          ...(source.version === 'firered' ? FIRERED_IGNORED : []),
          // Las ventanas del icono del servicio de canje y la del tutor del Frente: las abre y cierra el propio menú
          // de la lista (scrollablePreviews).
          'ShowFrontierExchangeCornerItemIconWindow', 'CloseFrontierExchangeCornerItemIconWindow', 'CloseBattleFrontierTutorWindow',
          // GetLilycoveSSTidalSelection: el menú del S.S. Tidal ya devuelve el SSTIDAL_SELECTION_* de cada opción.
          'GetLilycoveSSTidalSelection',
          // El sprite del anciano de Mauville (todos usan el del bardo; los personajes se dibujan en el motor).
          'SetMauvilleOldManObjEventGfx',
          // "Investigadores de tesoros": solo se emite en las partidas ajenas, por mezcla de registros (FASE MULTIJUGADOR).
          'TryPutTreasureInvestigatorsOnAir',
          // Concursos por cable / inalámbricos (FASE MULTIJUGADOR).
          'LinkContestTryShowWirelessIndicator', 'LinkContestTryHideWirelessIndicator', 'LinkContestWaitForConnection', 'LoadLinkContestPlayerPalettes',
          // Sala de conexión (cable / inalámbrico): sin juego en red.
          'InitUnionRoom',
          'BufferUnionRoomPlayerName',
          'PlayerFaceTrainerAfterBattle', 'SetUnlockedPokedexFlags', 'InitBirchState', 'DrawWholeMapView',
          // WaitWeather: el motor ya espera a que termine el cambio de tiempo en doweather.
          'WaitWeather',
          'ResetTVShowState', 'IncrementDailyPickedBerries', 'IncrementDailyPlantedBerries',
          // Tutorial de Wally: su equipo se presta y se devuelve (lo hace DemoBattleUseCase). LoadPlayerParty no se ignora:
          // en el Frente devuelve el equipo de antes del reto (la Fábrica alquila uno entero).
          'LoadWallyZigzagoon',
          // Base secreta: el aspecto del dueño (solo bases de otros, que llegan por mezcla de registros) y los
          // contadores del programa de TV de bases de amigos (InitSecretBaseVars).
          'SetSecretBaseOwnerGfxId', 'InitSecretBaseVars',
          // Lo que se toca en la base de un amigo para su programa de TV (en la propia no hace nada; las bases de
          // otros llegan con la FASE MULTIJUGADOR).
          'CheckInteractedWithFriendsDollDecor', 'CheckInteractedWithFriendsCushionDecor', 'CheckInteractedWithFriendsPosterDecor',
          'CheckInteractedWithFriendsSandOrnament', 'CheckInteractedWithFriendsFurnitureBottom', 'CheckInteractedWithFriendsFurnitureMiddle',
          'CheckInteractedWithFriendsFurnitureTop',
        ],
        genderedStrings: {
          GetRivalSonDaughterString: { strVar: 0, male: 'daughter', female: 'son' },
          GetPlayerBigGuyGirlString: { strVar: 0, male: 'big guy', female: 'big girl' },
        },
        menus: {
          // CreatePCMultichoice (script_menu.c).
          ScriptMenu_CreatePCMultichoice: {
            initial: 0,
            options: [
              { text: "SOMEONE'S PC", unlessFlag: 'FLAG_SYS_PC_LANETTE' },
              { text: "LANETTE'S PC", flag: 'FLAG_SYS_PC_LANETTE' },
              { text: "{PLAYER}'s PC" },
              { text: 'HALL OF FAME', flag: 'FLAG_SYS_GAME_CLEAR' },
              { text: 'LOG OFF' },
            ],
          },
          // CreateLilycoveSSTidalMultichoice (script_menu.c): con VAR_0x8004 = 0, Slateport, el Frente Batalla (tras ver a
          // Scott en el barco) y cada isla de evento con su billete; con 1 (al enseñar varios billetes a la vez), solo los
          // que no se han enseñado aún (y se marcan). Al final SALIR, con el cursor en ella; cada una devuelve su
          // SSTIDAL_SELECTION_*.
          ScriptMenu_CreateLilycoveSSTidalMultichoice: {
            initial: -1,
            options: [
              { text: 'gText_SlateportCity', whenVar: { name: 'VAR_0x8004', value: 0 }, value: 0 },
              { text: 'gText_BattleFrontier', whenVar: { name: 'VAR_0x8004', value: 0 }, flag: 'FLAG_MET_SCOTT_ON_SS_TIDAL', value: 1 },
              ...([['gText_SouthernIsland', 'eon_ticket', 'FLAG_ENABLE_SHIP_SOUTHERN_ISLAND', 'FLAG_SHOWN_EON_TICKET', 2],
                ['gText_NavelRock', 'mystic_ticket', 'FLAG_ENABLE_SHIP_NAVEL_ROCK', 'FLAG_SHOWN_MYSTIC_TICKET', 3],
                ['gText_BirthIsland', 'aurora_ticket', 'FLAG_ENABLE_SHIP_BIRTH_ISLAND', 'FLAG_SHOWN_AURORA_TICKET', 4],
                ['gText_FarawayIsland', 'old_sea_map', 'FLAG_ENABLE_SHIP_FARAWAY_ISLAND', 'FLAG_SHOWN_OLD_SEA_MAP', 5]] as const).flatMap(([text, item, flag, shown, value]) => [
                { text, item, flag, whenVar: { name: 'VAR_0x8004', value: 0 }, value },
                { text, item, flag, whenVar: { name: 'VAR_0x8004', value: 1 }, unlessFlag: shown, setFlag: shown, value },
              ]),
              { text: 'gText_Exit', value: 6 },
            ],
          },
          // Tutorial del MATCH CALL: el menú de inicio con el cursor en POKéNAV.
          ScriptMenu_CreateStartMenuForPokenavTutorial: {
            initial: 3,
            options: ['POKéDEX', 'POKéMON', 'MOCHILA', 'POKéNAV', '{PLAYER}', 'GUARDAR', 'OPCIONES', 'SALIR'].map((text) => ({ text })),
          },
        },
        // Torre Espejismo (mirage_tower.c): aparece 1 de cada 2 veces (siempre con FLAG_FORCE_MIRAGE_TOWER_VISIBLE)
        // hasta que se coge el fósil.
        // SetRoute119Weather / SetRoute123Weather (field_specials.c): el tiempo del ciclo de cada ruta.
        weatherCycles: { SetRoute119Weather: 'route119_cycle', SetRoute123Weather: 'route123_cycle' },
        // IsGrassTypeInParty: ¿hay un Pokémon (no huevo) de ese tipo en el equipo?
        partyHasType: { IsGrassTypeInParty: 'grass' },
        // SetDeptStoreFloor / GetDeptStoreDefaultFloorChoice: la planta (enum DeptStoreFloorNumber) y la opción del menú
        // del ascensor según el destino del warp dinámico.
        dynamicWarpVars: {
          SetDeptStoreFloor: { variable: 'VAR_DEPT_STORE_FLOOR', values: { LilycoveCity_DepartmentStore_1F: 4, LilycoveCity_DepartmentStore_2F: 5, LilycoveCity_DepartmentStore_3F: 6, LilycoveCity_DepartmentStore_4F: 7, LilycoveCity_DepartmentStore_5F: 8, LilycoveCity_DepartmentStoreRooftop: 15 } },
          GetDeptStoreDefaultFloorChoice: { variable: 'VAR_RESULT', values: { LilycoveCity_DepartmentStore_5F: 0, LilycoveCity_DepartmentStore_4F: 1, LilycoveCity_DepartmentStore_3F: 2, LilycoveCity_DepartmentStore_2F: 3, LilycoveCity_DepartmentStore_1F: 4 } },
        },
        randomFlags: {
          SetMirageTowerVisibility: { flag: 'FLAG_MIRAGE_TOWER_VISIBLE', chance: 2, forceFlag: 'FLAG_FORCE_MIRAGE_TOWER_VISIBLE', unlessVar: 'VAR_MIRAGE_TOWER_STATE' },
        },
        // Temblores: InitMirageTowerShake y el techo que se desmorona (StartScreenShake(2, 1, 16, 3)).
        cameraShakes: {
          StartMirageTowerShake: { vertical: 2, horizontal: 2, shakes: 24, delay: 2 },
          DoMirageTowerCeilingCrumble: { vertical: 1, horizontal: 2, shakes: 16, delay: 3 },
          // Task_SealedChamberShakingEffect (braille_puzzles.c): solo en vertical, sin sonido (lo pone el script).
          DoSealedChamberShakingEffect_Long: { vertical: 2, horizontal: 0, shakes: 50, delay: 5, sound: null },
          DoSealedChamberShakingEffect_Short: { vertical: 3, horizontal: 0, shakes: 2, delay: 5, sound: null },
        },
        // CheckRelicanthWailord: Emerald pide Wailord el primero y Relicanth el último.
        partyOrder: { CheckRelicanthWailord: { first: 'wailord', last: 'relicanth' } },
        // StartRegiBattle (battle_setup.c): como el de legendario, con MUS_VS_REGI.
        battleMusic: { StartRegiBattle: 'mus_vs_regi' },
        // PlayerDescendMirageTower: la copia del jugador baja 4 píxeles por fotograma hasta donde está el jugador.
        objectDescents: {
          StartPlayerDescendMirageTower: { localId: 'LOCALID_ROUTE111_PLAYER_FALLING', pixelsPerFrame: 4 },
        },
        // Task_FossilFallAndSink: el fósil (16×16) sale en x = 128 por encima de la pantalla, baja 1 píxel por
        // fotograma hasta y = 96 y se deshace 2 píxeles por fotograma (FOSSIL_DISINTEGRATE_LENGTH = 0x100).
        fallingSprites: {
          StartMirageTowerFossilFallAndSink: { graphic: 'fossil', x: 128, fromY: -16, toY: 96, pixelsPerFrame: 1, disintegratePixels: 256, disintegratePerFrame: 2 },
        },
        metatileTables: {
          // La torre se deshace (SetInvisibleMirageTowerMetatiles, con VAR_MIRAGE_TOWER_STATE = 1).
          StartMirageTowerDisintegration: { variable: 'VAR_MIRAGE_TOWER_STATE', tables: { '1': mirageTowerTiles(source, metatile) }, sound: null },
          PetalburgGymUnlockRoomDoors: { variable: 'VAR_0x8004', tables: doorTables, sound: null },
          PetalburgGymSlideOpenRoomDoors: { variable: 'VAR_0x8004', tables: doorTables, sound: 'se_unlock' },
        },
        // Barreras e interruptores del gimnasio de Mauville (field_specials.c).
        metatileRemaps: Object.fromEntries(['MauvilleGymSetDefaultBarriers', 'MauvilleGymPressSwitch', 'MauvilleGymDeactivatePuzzle'].map((n) => [n, parseMetatileRemap(fieldSpecials, n, metatile) ?? {}])),
        frontMetatile: {
          DoPCTurnOnEffect: { variable: 'VAR_0x8004', metatiles: pcScreen('On') },
          DoPCTurnOffEffect: { variable: 'VAR_0x8004', metatiles: pcScreen('Off') },
        },
        mapLocalIds: { GetMartEmployeeObjectEventId: martClerks },
        // Sin cable, adaptador inalámbrico ni lector de tarjetas: siempre 0.
        constantResults: {
          // Solo existe la base del jugador (las de otros llegan por mezcla de registros).
          IsCurSecretBaseOwnedByAnotherPlayer: 0,
          // Los combates contra dos entrenadores a la vez ya lanzan los dos scripts: nunca hace falta el segundo.
          ShouldTryGetTrainerScript: 0,
          IsWirelessAdapterConnected: 0,
          IsEnigmaBerryValid: 0,
          ShouldDistributeEonTicket: 0,
          IsBadEggInParty: 0,
          DoesPartyHaveEnigmaBerry: 0,
        },
        soundLoops: { LoopWingFlapSE: 'se_m_wing_attack' },
        notAtMap: { PlayerNotAtTrainerHillEntrance: 'TrainerHill_Entrance' },
        // pokemon_size_record.c: los concursos de tamaño (Seedot y Lotad de Arrecípolis; Heracross y Magikarp de FRLG).
        sizeRecords: Object.fromEntries(
          ['Seedot', 'Lotad', 'Heracross', 'Magikarp'].flatMap((n) => [
            [`Compare${n}Size`, { species: `SPECIES_${n.toUpperCase()}`, variable: `VAR_${n.toUpperCase()}_SIZE_RECORD`, action: 'compare' as const }],
            [`Get${n}SizeRecordInfo`, { species: `SPECIES_${n.toUpperCase()}`, variable: `VAR_${n.toUpperCase()}_SIZE_RECORD`, action: 'info' as const }],
          ]),
        ),
        sizeRecordHolder: 'gText_Marco',
        // Los carteles de récords del Casino de Mossdeep (pokemon_jump.c y dodrio_berry_picking.c: sWindowTemplate_Records,
        // el ancho del texto + 38 / + 50 y las filas en y = 25 + 16·i; la última de Dodrio, con su número en y = 73).
        recordBoards: {
          ShowPokemonJumpRecords: {
            title: 'gText_PkmnJumpRecords', top: 1, height: 9, numberPad: 38,
            rows: [['gText_JumpsInARow', 'pokemonJump.jumpsInRow'], ['gText_BestScore2', 'pokemonJump.bestScore'], ['gText_ExcellentsInARow', 'pokemonJump.excellentsInRow']].map(([text, record], i) => ({ text: text ?? '', record: record ?? '', textY: 25 + i * 16, numberY: 25 + i * 16 })),
          },
          ShowDodrioBerryPickingRecords: {
            title: 'gText_BerryPickingRecords', top: 1, height: 11, numberPad: 50,
            rows: [
              { text: 'gText_BerriesPicked', record: 'dodrioBerryPicking.berriesPicked', textY: 25, numberY: 25 },
              { text: 'gText_BestScore', record: 'dodrioBerryPicking.bestScore', textY: 41, numberY: 41 },
              { text: 'gText_BerriesInRowFivePlayers', record: 'dodrioBerryPicking.berriesPickedInRow', textY: 57, numberY: 73 },
            ],
          },
        },
        // time_events.c / clock.c (DoDailyEvents) y el regalo semanal de Pacifidlog (field_specials.c).
        mirage: { highVar: 'VAR_MIRAGE_RND_H', lowVar: 'VAR_MIRAGE_RND_L' },
        dailySetFlags: ['FLAG_SYS_SHOAL_ITEM'],
        weeklyGiftDayVar: 'VAR_PACIFIDLOG_TM_RECEIVED_DAY',
        // UpdateShoalTideFlag (time_events.c): la marea alta de la Cueva Cardumen, por horas.
        hourFlags: {
          UpdateShoalTideFlag: {
            flag: 'FLAG_SYS_SHOAL_TIDE',
            hours: [...(/void UpdateShoalTideFlag\(void\)[\s\S]*?tide\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/time_events.c'))?.[1] ?? '').replace(/\/\/[^\n]*/g, '').matchAll(/\d+/g)].map((m) => Number(m[0])),
            fromOutdoors: true,
          },
        },
        scrollableMultichoices: scrollableMultichoices(source, fieldSpecials),
        // Dónde va cada lista (ShowScrollableMultichoice: tLeft, tTop, tWidth, tHeight y las filas que se ven).
        scrollableLayouts: scrollableLayouts(source, fieldSpecials),
        // Lo que se ve junto a la lista mientras se elige: la descripción y el icono del servicio de canje
        // (FillFrontierExchangeCornerWindowAndItemIcon) y la ventana del tutor (ShowBattleFrontierTutorWindow).
        scrollablePreviews: scrollablePreviews(source, fieldSpecials),
        // ReshowPCMenuAfterHallOfFamePC (hof_pc.c): tras el Salón de la Fama del PC, "¿A qué PC quieres acceder?" y su
        // menú otra vez, que es lo que hace EventScript_PCMainMenu.
        continueAt: { AccessHallOfFamePC: 'EventScript_PCMainMenu' },
        // Funciones de field_specials.c que solo ponen, quitan o miran una flag fija.
        flagSpecials: Object.fromEntries(
          [...fieldSpecials.matchAll(/\n(?:void|bool8) (\w+)\(void\)\s*\{\s*u16 \*specVar = &gSpecialVar_0x8004;\s*u16 flag = (FLAG_\w+);\s*\*specVar = flag;\s*(FlagSet\(flag\);|FlagClear\(flag\);|if \(!FlagGet\(flag\)\)\s*return FALSE;\s*return TRUE;)\s*\}/g)].map((m) => [
            m[1] ?? '',
            { flag: m[2] ?? '', action: (m[3] ?? '').startsWith('FlagSet') ? 'set' : (m[3] ?? '').startsWith('FlagClear') ? 'clear' : 'check' } as const,
          ]),
        ),
        // ResetHealLocationFromDewford: tras volver en barco, se reaparece en Petalburg y no en Dewford.
        respawnResets: { ResetHealLocationFromDewford: { from: 'HEAL_LOCATION_DEWFORD_TOWN', to: 'HEAL_LOCATION_PETALBURG_CITY' } },
        conditionals: {
          // FoundBlackGlasses: ¿se recogió el objeto oculto de la Ruta 116?
          FoundBlackGlasses: { cases: [{ flag: 'FLAG_HIDDEN_ITEM_ROUTE_116_BLACK_GLASSES' }] },
          // TryUpdateRusturfTunnelState (field_specials.c): al romper una roca del túnel avanza su estado.
          TryUpdateRusturfTunnelState: {
            mapId: 'RusturfTunnel',
            unlessFlag: 'FLAG_RUSTURF_TUNNEL_OPENED',
            cases: [
              { flag: 'FLAG_HIDE_RUSTURF_TUNNEL_ROCK_1', setVar: { name: 'VAR_RUSTURF_TUNNEL_STATE', value: 4 } },
              { flag: 'FLAG_HIDE_RUSTURF_TUNNEL_ROCK_2', setVar: { name: 'VAR_RUSTURF_TUNNEL_STATE', value: 5 } },
            ],
          },
        },
        ...(source.version === 'emerald' ? { storyScene: 'rayquaza' } : {}),
        demoBattles: {
          StartWallyTutorialBattle: wallyTutorial(source),
          ...(kanto ? { StartOldManTutorialBattle: kanto.oldMan } : {}),
        },
      },
    };
    const out = join(ctx.dataDir, 'game_config.json');
    if (config.gameCorner) exportGameCornerAssets(source, ctx.assetsDir, config.gameCorner, warnings);
    writeJson(out, kanto ? { ...config, ...fireRedStart(config) } : config);
    return { name: 'gameConfig', outputs: [out], count: 1, warnings };
  },
};

/**
 * Pesca (include/config/fishing.h y src/fishing.c): probabilidad de que piquen según
 * I_FISHING_BITE_ODDS, efecto de Ventosas/Viscosidad según I_FISHING_STICKY_BOOST,
 * tiempos de reelTimeouts y los textos del minijuego.
 */
const fishingRules = (source: ExtractContext['source'], warnings: string[]): GameConfig['fishing'] => {
  const gen = (name: string): number => source.number(name);
  const odds = gen('I_FISHING_BITE_ODDS');
  const biteOdds = odds >= gen('GEN_4') ? { old: 25, good: 50, super: 75 } : odds >= gen('GEN_3') ? { old: 50, good: 50, super: 50 } : { old: 100, good: 33, super: 50 };
  const c = source.read('src/fishing.c');
  const text = (label: string): string => {
    const m = new RegExp(`${label}\\[\\]\\s*=\\s*_\\("([^"]*)"\\)`).exec(c);
    if (!m) warnings.push(`Falta ${label} en fishing.c`);
    return (m?.[1] ?? '').replace(/\{[A-Z_]+\}/g, '');
  };
  const timeouts = /reelTimeouts\[3\]\s*=\s*\{[^}]*OLD_ROD\]\s*=\s*(\d+)[^}]*GOOD_ROD\]\s*=\s*(\d+)[^}]*SUPER_ROD\]\s*=\s*(\d+)/.exec(c);
  if (!timeouts) warnings.push('No se encontraron los reelTimeouts de fishing.c');
  return {
    biteOdds,
    stickyAbilities: ['suction_cups', 'sticky_hold'],
    stickyMode: gen('I_FISHING_STICKY_BOOST') >= gen('GEN_4') ? 'double' : 'gen3',
    reelFrames: { old: Number(timeouts?.[1] ?? 36), good: Number(timeouts?.[2] ?? 33), super: Number(timeouts?.[3] ?? 30) },
    texts: { bite: text('sText_OhABite'), hooked: text('sText_PokemonOnHook'), noNibble: text('sText_NotEvenANibble'), gotAway: text('sText_ItGotAway') },
  };
};

/** Texto de un static const u8 sText_X[] = _("…"); de un .c. */
const cText = (c: string, label: string): string => new RegExp(`${label}\\[\\]\\s*=\\s*_\\("([^"]*)"\\)`).exec(c)?.[1] ?? '';

/** sIngameTrades (src/data/trade.h), en el orden de INGAME_TRADE_*. */
const inGameTrades = (source: ExtractContext['source']): GameConfig['inGameTrades'] => {
  const text = source.read('src/data/trade.h');
  const block = /sIngameTrades\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(text)?.[1] ?? '';
  const id = (c: string, prefix: string) => c.replace(prefix, '').toLowerCase();
  return [...block.matchAll(/\[INGAME_TRADE_\w+\]\s*=\s*\{([\s\S]*?)\n\s*\},?/g)].map((m) => {
    const body = m[1] ?? '';
    const field = (name: string) => new RegExp(`\\.${name}\\s*=\\s*([^,\\n]+(?:\\{[^}]*\\})?)`).exec(body)?.[1]?.trim() ?? '';
    const str = (name: string) => /_\("([^"]*)"\)/.exec(field(name))?.[1] ?? '';
    const nums = (name: string) => (new RegExp(`\\.${name}\\s*=\\s*\\{([^}]*)\\}`).exec(body)?.[1] ?? '').split(',').map((x) => Number(x.trim())).filter((x) => !Number.isNaN(x));
    const ivs = nums('ivs');
    const held = field('heldItem');
    return {
      nickname: str('nickname'),
      species: id(field('species'), 'SPECIES_'),
      ivs: { hp: ivs[0] ?? 0, attack: ivs[1] ?? 0, defense: ivs[2] ?? 0, speed: ivs[3] ?? 0, spAttack: ivs[4] ?? 0, spDefense: ivs[5] ?? 0 },
      abilityNum: Number(field('abilityNum')) || 0,
      otId: Number(field('otId')) || 0,
      otName: str('otName'),
      personality: Number(field('personality')) || 0,
      heldItem: held && held !== 'ITEM_NONE' ? id(held, 'ITEM_') : null,
      conditions: nums('conditions'),
      sheen: Number(field('sheen')) || 0,
      requestedSpecies: id(field('requestedSpecies'), 'SPECIES_'),
    };
  });
};

/** El anciano de Mauville (mauville_old_man.c, trader.c y constants/global.h). */
/** Qué hace cada special de mauville_old_man.c y trader.c con el personaje que cambia de papel. */
const MAUVILLE_OLD_MAN_SPECIALS: GameConfig['rotatingNpc']['specials'] = {
  Script_GetCurrentMauvilleMan: 'current_role',
  HasBardSongBeenChanged: 'bard_song_changed',
  PlayBardSong: 'bard_play_song',
  SaveBardSongLyrics: 'bard_save_lyrics',
  HasHipsterTaughtWord: 'hipster_taught_word',
  HipsterTryTeachWord: 'hipster_teach_word',
  SetHipsterTaughtWord: 'hipster_set_taught',
  GetTraderTradedFlag: 'trader_traded',
  TraderMenuGetDecoration: 'trader_pick_offer',
  DoesPlayerHaveNoDecorations: 'trader_player_has_none',
  TraderShowDecorationMenu: 'trader_pick_own',
  IsDecorationCategoryFull: 'trader_category_full',
  TraderDoDecorationTrade: 'trader_trade',
  StorytellerGetFreeStorySlot: 'storyteller_free_slot',
  HasStorytellerAlreadyRecorded: 'storyteller_recorded',
  StorytellerStoryListMenu: 'storyteller_pick_story',
  Script_StorytellerDisplayStory: 'storyteller_tell',
  StorytellerUpdateStat: 'storyteller_update',
  Script_StorytellerInitializeRandomStat: 'storyteller_record_random',
  GiddyShouldTellAnotherTale: 'giddy_another_tale',
  GenerateGiddyLine: 'giddy_line',
};

/** El anciano de Mauville (mauville_old_man.c, trader.c) como personaje que cambia de papel. */
const mauvilleOldMan = (source: ExtractContext['source']): GameConfig['rotatingNpc'] => {
  const c = source.read('src/mauville_old_man.c');
  const trader = source.read('src/trader.c');
  const { defines } = source.readWithDefines('include/constants/easy_chat.h');
  const ec = (w: string) => evalExpr(w, defines);
  const globals = source.readWithDefines('include/constants/global.h').defines;
  const global = (name: string) => evalExpr(name, globals);
  const list = (name: string, text = c) => (new RegExp(`${name}\\[[^\\]]*\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(text)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const stories = [...(/sStorytellerStories\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(c)?.[1] ?? '').matchAll(/\{\s*(\w+),\s*(\d+),\s*(\w+),\s*(\w+),\s*(\w+)\s*\}/g)].map((m) => ({
    // 50 = GAME_STAT_SAVED_GAME (StorytellerGetGameStat).
    stat: m[1] === '50' ? 'saved_game' : (m[1] ?? '').replace(/^GAME_STAT_/, '').toLowerCase(),
    minVal: Number(m[2]),
    title: m[3] ?? '',
    action: m[4] ?? '',
    story: m[5] ?? '',
  }));
  const traderNames = list('sDefaultTraderNames', trader).map((x) => /"([^"]*)"/.exec(x)?.[1] ?? '');
  const traderDecor = list('sDefaultTraderDecorations', trader).map((x) => x.replace(/^DECOR_/, '').toLowerCase());
  return {
    specials: MAUVILLE_OLD_MAN_SPECIALS,
    bardSongType: ec('EASY_CHAT_TYPE_BARD_SONG'),
    bardLyrics: list('sDefaultBardSongLyrics').map(ec),
    traderItems: traderNames.map((name, i) => ({ name, decoration: traderDecor[i] ?? '' })),
    stories,
    storytellerTales: global('NUM_STORYTELLER_TALES'),
    giddy: {
      maxTales: global('GIDDY_MAX_TALES'),
      adjectives: list('sGiddyAdjectives'),
      questions: list('sGiddyQuestions'),
      is: 'GiddyText_Is',
      dontYouAgree: 'GiddyText_DontYouAgree',
      groups: ['pokemon', 'lifestyle', 'hobbies', 'move_1', 'move_2', 'pokemon_national'],
    },
    exitText: /gText_Exit\[\]\s*=\s*_\("([^"]*)"\)/.exec(source.read('src/strings.c'))?.[1] ?? 'EXIT',
  };
};

/**
 * Fondos de las cajas (menú de pokemon_storage_system.c: grupos SCENERY 1… y sus fondos) y
 * la frase de Walda (walda_phrase.c: letras válidas, longitud y frase por defecto).
 */
const wallpaperRules = (source: ExtractContext['source']): GameConfig['wallpapers'] => {
  const pss = source.read('src/pokemon_storage_system.c');
  const texts = new Map([...pss.matchAll(/\[(MENU_\w+)\]\s*=\s*COMPOUND_STRING\("([^"]*)"\)/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
  const menu = /static void AddWallpapersMenu\(u8 wallpaperSet\)\s*\{([\s\S]*?)\n\}/.exec(pss)?.[1] ?? '';
  const sets = [...menu.matchAll(/case (MENU_\w+) - MENU_WALLPAPER_SETS_START:([\s\S]*?)break;/g)].map((m) => ({
    name: texts.get(m[1] ?? '') ?? '',
    wallpapers: [...(m[2] ?? '').matchAll(/SetMenuText\((MENU_\w+)\)/g)].map((w) => texts.get(w[1] ?? '') ?? ''),
  }));
  const walda = source.read('src/walda_phrase.c');
  const table = /sWaldaLettersTable\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(walda)?.[1] ?? '';
  return {
    sets,
    friendsName: texts.get('MENU_FRIENDS') ?? 'FRIENDS',
    walda: {
      letters: [...table.matchAll(/CHAR_(\w)\b/g)].map((m) => m[1]).join(''),
      length: Number(/#define\s+WALDA_PHRASE_LENGTH\s+(\d+)/.exec(source.read('include/walda_phrase.h'))?.[1] ?? 15),
      defaultPhrase: /gText_Peekaboo\[\]\s*=\s*_\("([^"]*)"\)/.exec(source.read('src/strings.c'))?.[1] ?? '',
    },
  };
};

/** La ventana de cada lista de ShowScrollableMultichoice (el switch de field_specials.c). */
const scrollableLayouts = (source: ExtractContext['source'], fieldSpecials: string): Record<string, { readonly left: number; readonly top: number; readonly width: number; readonly height: number; readonly visible: number }> => {
  const ids = source.enumValues(source.read('include/constants/field_specials.h'), 'SCROLL_MULTI_NONE');
  const maxOnScreen = Number(/#define\s+MAX_SCROLL_MULTI_ON_SCREEN\s+(\d+)/.exec(source.read('include/constants/field_specials.h'))?.[1] ?? 6);
  const body = /void ShowScrollableMultichoice\(void\)\s*\{([\s\S]*?)\n\}/.exec(fieldSpecials)?.[1] ?? '';
  const out: Record<string, { left: number; top: number; width: number; height: number; visible: number }> = {};
  for (const m of body.matchAll(/case (SCROLL_MULTI_\w+):([\s\S]*?)break;/g)) {
    const id = ids.get(m[1] ?? '');
    if (id === undefined) continue;
    const b = m[2] ?? '';
    const num = (field: string): number => {
      const v = new RegExp(String.raw`task->${field}\s*=\s*([^;]+);`).exec(b)?.[1]?.trim() ?? '0';
      return Number(v.replace(/MAX_SCROLL_MULTI_ON_SCREEN/g, String(maxOnScreen)).split('-').map((x) => Number(x.trim())).reduce((a, c) => a - c));
    };
    out[String(id)] = { left: num('tLeft'), top: num('tTop'), width: num('tWidth'), height: num('tHeight'), visible: num('tMaxItemsOnScreen') };
  }
  return out;
};

/**
 * Lo que acompaña a ciertas listas: en el servicio de canje, la descripción (en el cuadro de texto) y el icono del
 * objeto o adorno en su ventana de 4×4 en (2, 9); con los tutores, la descripción del movimiento en la ventana de 12×6
 * en (1, 7). Las descripciones son etiquetas de texto de los scripts.
 */
const scrollablePreviews = (source: ExtractContext['source'], fieldSpecials: string): Record<string, { readonly descriptions: readonly string[]; readonly icons?: readonly ({ readonly item?: string; readonly decor?: string } | null)[]; readonly window?: { readonly left: number; readonly top: number; readonly width: number; readonly height: number } }> => {
  const ids = source.enumValues(source.read('include/constants/field_specials.h'), 'SCROLL_MULTI_NONE');
  const exchange = source.read('src/data/battle_frontier/battle_frontier_exchange_corner.h');
  const arr = (text: string, name: string): string[] => [...(new RegExp(String.raw`${name}\[\]\s*=\s*\{([\s\S]*?)\};`).exec(text)?.[1] ?? '').matchAll(/\b([A-Za-z_]\w*)\b/g)].map((m) => m[1] ?? '');
  const window = (name: string): { left: number; top: number; width: number; height: number } => {
    const b = new RegExp(String.raw`${name}\s*=\s*\{([\s\S]*?)\};`).exec(fieldSpecials)?.[1] ?? '';
    const f = (k: string): number => Number(new RegExp(String.raw`\.${k}\s*=\s*(\d+)`).exec(b)?.[1] ?? 0);
    return { left: f('tilemapLeft'), top: f('tilemapTop'), width: f('width'), height: f('height') };
  };
  const out: Record<string, { descriptions: string[]; icons?: ({ item?: string; decor?: string } | null)[]; window?: { left: number; top: number; width: number; height: number } }> = {};
  const exchangeMenus: [string, string][] = [
    ['SCROLL_MULTI_BF_EXCHANGE_CORNER_DECOR_VENDOR_1', 'sFrontierExchangeCorner_Decor1'],
    ['SCROLL_MULTI_BF_EXCHANGE_CORNER_DECOR_VENDOR_2', 'sFrontierExchangeCorner_Decor2'],
    ['SCROLL_MULTI_BF_EXCHANGE_CORNER_VITAMIN_VENDOR', 'sFrontierExchangeCorner_Vitamins'],
    ['SCROLL_MULTI_BF_EXCHANGE_CORNER_HOLD_ITEM_VENDOR', 'sFrontierExchangeCorner_HoldItems'],
  ];
  for (const [menu, list] of exchangeMenus) {
    const id = ids.get(menu);
    if (id === undefined) continue;
    const things = arr(exchange, list).filter((t) => /^(ITEM|DECOR)_/.test(t));
    out[String(id)] = {
      descriptions: arr(exchange, `${list}Descriptions`),
      icons: things.map((t) => (t === 'ITEM_LIST_END' ? null : t.startsWith('DECOR_') ? { decor: t.replace(/^DECOR_/, '').toLowerCase() } : { item: t.replace(/^ITEM_/, '').toLowerCase() })),
    };
  }
  const tutorWindow = window('sBattleFrontierTutor_WindowTemplate');
  for (const [menu, list] of [['SCROLL_MULTI_BF_MOVE_TUTOR_1', 'sBattleFrontier_TutorMoveDescriptions1'], ['SCROLL_MULTI_BF_MOVE_TUTOR_2', 'sBattleFrontier_TutorMoveDescriptions2']] as const) {
    const id = ids.get(menu);
    if (id !== undefined) out[String(id)] = { descriptions: arr(fieldSpecials, list), window: tutorWindow };
  }
  return out;
};

/** Listas de ShowScrollableMultichoice (sScrollableMultichoiceOptions de field_specials.c). */
const scrollableMultichoices = (source: ExtractContext['source'], fieldSpecials: string): Record<string, string[]> => {
  const ids = source.enumValues(source.read('include/constants/field_specials.h'), 'SCROLL_MULTI_NONE');
  const body = /sScrollableMultichoiceOptions\[\]\[[^\]]*\]\s*=\s*\{([\s\S]*?)\n\};/.exec(fieldSpecials)?.[1] ?? '';
  const exit = /gText_Exit\[\]\s*=\s*_\("([^"]*)"\)/.exec(source.read('src/strings.c'))?.[1] ?? 'EXIT';
  const strings = source.read('src/strings.c');
  const out: Record<string, string[]> = {};
  for (const m of body.matchAll(/\[(SCROLL_MULTI_\w+)\]\s*=\s*\{([\s\S]*?)\}\s*,?\s*(?=\[|$)/g)) {
    const id = ids.get(m[1] ?? '');
    if (id === undefined) continue;
    out[String(id)] = [...(m[2] ?? '').matchAll(/COMPOUND_STRING\("([^"]*)"\)|(gText_\w+)/g)].map((o) => {
      if (o[1] !== undefined) return o[1].replace(/\{CLEAR_TO \d+\}/g, '  ').replace(/\{[^}]*\}/g, '').trim();
      if (o[2] === 'gText_Exit') return exit;
      return new RegExp(`${o[2]}\\[\\]\\s*=\\s*_\\("([^"]*)"\\)`).exec(strings)?.[1] ?? o[2] ?? '';
    });
  }
  return out;
};

/**
 * Revanchas (battle_setup.c: gRematchTable en el orden de REMATCH_*, include/constants/rematches.h): los equipos de
 * cada entrenador y su mapa (carpeta), REMATCH_SPECIAL_TRAINER_START, OW_REMATCH_BADGE_COUNT, STEP_COUNTER_MAX y el
 * 31 % de UpdateRandomTrainerRematches ((Random() % 100) <= 30).
 */
const rematchConfig = (source: ExtractContext['source']): NonNullable<GameConfig['rematch']> => {
  const order = [...(/enum\s*\{([\s\S]*?)\}/.exec(source.read('include/constants/rematches.h'))?.[1] ?? '').matchAll(/\b(REMATCH_\w+)\b/g)]
    .map((m) => m[1] ?? '')
    .filter((n) => n !== 'REMATCH_TABLE_ENTRIES');
  const table = source.read('src/battle_setup.c');
  const rows = new Map<string, { trainers: string[]; map: string }>();
  for (const m of table.matchAll(/\[(REMATCH_\w+)\]\s*=\s*REMATCH\(([^)]*)\)/g)) {
    const args = (m[2] ?? '').split(',').map((a) => a.trim());
    const map = args.pop() ?? '';
    rows.set(m[1] ?? '', { trainers: args.filter((a) => a.startsWith('TRAINER_')), map });
  }
  // MAP_* -> carpeta del mapa y su zona.
  const folders = new Map<string, { folder: string; sec: string | null }>();
  const mapsDir = join(source.root, 'data/maps');
  for (const dir of readdirSync(mapsDir)) {
    const file = join(mapsDir, dir, 'map.json');
    if (!existsSync(file)) continue;
    const json = JSON.parse(readFileSync(file, 'utf8')) as { id: string; region_map_section?: string };
    folders.set(json.id, { folder: dir, sec: json.region_map_section ?? null });
  }
  const entries = order.map((name) => {
    const row = rows.get(name);
    const where = row ? folders.get(row.map) : undefined;
    return { trainers: row?.trainers ?? [], mapId: where?.folder ?? '', mapSec: where?.sec ?? null };
  });
  return {
    entries,
    specialStart: Math.max(0, order.indexOf('REMATCH_WALLY_VR')),
    badgeCount: source.number('OW_REMATCH_BADGE_COUNT'),
    stepMax: 255,
    chancePercent: 31,
    matchCallFlag: 'FLAG_HAS_MATCH_CALL',
    // MapAllowsMatchCall (match_call.c): la Zona Safari, Sootopolis con Rayquaza y el Monte Cenizo con el Team Magma.
    callBlocked: [
      { mapSec: 'MAPSEC_SAFARI_ZONE' },
      { mapSec: 'MAPSEC_SOOTOPOLIS_CITY', flag: 'FLAG_HIDE_SOOTOPOLIS_CITY_RAYQUAZA', unlessFlag: 'FLAG_NEVER_SET_0x0DC' },
      { mapSec: 'MAPSEC_MT_CHIMNEY', flag: 'FLAG_MET_ARCHIE_METEOR_FALLS', unlessFlag: 'FLAG_DEFEATED_EVIL_TEAM_MT_CHIMNEY' },
    ],
    callChanceAbility: 'lightning_rod',
    // gym_leader_rematch.c: las dos listas (con Erico tras la Nueva Malvalona: FLAG_WATTSON_REMATCH_AVAILABLE) y sus
    // máximos (5 y 1); Random() % 100 <= 30; TryUpdateGymLeaderRematchFromWild (60) / FromTrainer (20).
    gymLeaders: (() => {
      const gym = source.read('src/gym_leader_rematch.c');
      const first = (name: string): string => rows.get(name)?.trainers[0] ?? '';
      const list = (array: string): string[] =>
        [...(new RegExp(String.raw`${array}\[\]\s*=\s*\{([\s\S]*?)\};`).exec(gym)?.[1] ?? '').matchAll(/(REMATCH_\w+)/g)].map((m) => first(m[1] ?? '')).filter(Boolean);
      return {
        gameClearFlag: 'FLAG_SYS_GAME_CLEAR',
        chance: 30,
        afterFlag: 'FLAG_WATTSON_REMATCH_AVAILABLE',
        after: list('GymLeaderRematches_AfterNewMauville'),
        afterMax: 5,
        before: list('GymLeaderRematches_BeforeNewMauville'),
        beforeMax: 1,
        wildEvery: Number(/GAME_STAT_WILD_BATTLES\)\s*%\s*(\d+)/.exec(table)?.[1] ?? 60),
        trainerEvery: Number(/GAME_STAT_TRAINER_BATTLES\)\s*%\s*(\d+)/.exec(table)?.[1] ?? 20),
      };
    })(),
  };
};

/** sInvisibleMirageTowerMetatiles (mirage_tower.c): las casillas que deja la torre al desaparecer. */
const mirageTowerTiles = (source: ExtractContext['source'], metatile: (name: string) => number): MetatileChange[] => {
  const block = /sInvisibleMirageTowerMetatiles\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/mirage_tower.c'))?.[1] ?? '';
  return [...block.matchAll(/\{\s*(\d+),\s*(\d+),\s*(METATILE_\w+)\s*\}/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), metatile: metatile(m[3] ?? ''), impassable: false }));
};

/**
 * gTimeOfDayBlend y MapHasNaturalLight (overworld.c): el tinte de cada parte del día como multiplicadores de 0 a 256
 * (los de `isTint = TRUE`; los demás no tiñen) y los tipos de mapa que se tiñen.
 */
/** Las transiciones de entrada al combate (battle_setup.c: sus tablas, los equipos malvados y los legendarios). */
/** Las transiciones con el emblema de un equipo malvado: el motor las llama por su capa. */
const TEAM_EMBLEMS: Readonly<Record<string, string>> = { AQUA: 'team_aqua', MAGMA: 'team_magma' };

/** Qué transición lleva cada combate: por el sitio, la clase del entrenador o la especie (battle_setup.c). */
const battleTransitionsConfig = (source: ExtractContext['source']): NonNullable<GameConfig['battleTransitions']> => {
  const c = source.read('src/battle_setup.c');
  const ids = (text: string): string[] => [...text.matchAll(/B_TRANSITION_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
  const table = (name: string): string => new RegExp(String.raw`sBattleTransitionTable_${name}\[\](?:\[2\])?\s*=\s*\{([\s\S]*?)\n\};`).exec(c)?.[1] ?? '';
  const byPlace = (name: string): NonNullable<GameConfig['battleTransitions']>['wild'] =>
    Object.fromEntries([...table(name).matchAll(/\[TRANSITION_TYPE_(\w+)\]\s*=\s*\{([^}]*)\}/g)].map((m) => [(m[1] ?? '').toLowerCase(), ids(m[2] ?? '')])) as never;
  // GetTrainerBattleTransition: las clases de cada equipo, por su nombre visible.
  const classNames = new Map([...source.read('src/battle_main.c').matchAll(/\[(TRAINER_CLASS_\w+)\]\s*=\s*\{\s*_\("([^"]*)"\)/g)].map((m) => [m[1] ?? '', (m[2] ?? '').replace('{PKMN}', 'POKéMON')]));
  const classes: Record<string, string> = {};
  for (const m of c.matchAll(/if \(trainerClass == (TRAINER_CLASS_\w+)([\s\S]*?)\)\s*return B_TRANSITION_(\w+);/g))
    for (const id of [m[1] ?? '', ...((m[2] ?? '').match(/TRAINER_CLASS_\w+/g) ?? [])]) classes[classNames.get(id) ?? id] = TEAM_EMBLEMS[m[3] ?? ''] ?? (m[3] ?? '').toLowerCase();
  // BattleSetup_StartLegendaryBattle y StartRegiBattle.
  const species: Record<string, string> = {};
  for (const m of c.matchAll(/((?:case SPECIES_\w+:\s*|default:\s*)+)(?:CreateBattleStartTask\(|transitionId = )B_TRANSITION_(\w+)/g))
    for (const s of (m[1] ?? '').match(/SPECIES_\w+/g) ?? []) species[s.replace(/^SPECIES_/, '').replace(/^DEOXYS_NORMAL$/, 'DEOXYS').toLowerCase()] = (m[2] ?? '').toLowerCase();
  const special = /GROUP_E_READER:\s*return (\w+);[\s\S]*?GROUP_E_READER:\s*return (\w+);/.exec(c);
  const wildPyramid = /PYRAMID_LOCATION_NONE\)\s*return B_TRANSITION_(\w+);[\s\S]*?PYRAMID_LOCATION_NONE\)\s*return B_TRANSITION_(\w+);/.exec(c.slice(c.indexOf('GetWildBattleTransition(void)\n')));
  const pair = (a: string | undefined, b: string | undefined, first: string, second: string): readonly [string, string] => [(a ?? first).replace('B_TRANSITION_', '').toLowerCase(), (b ?? second).replace('B_TRANSITION_', '').toLowerCase()];
  return {
    wild: byPlace('Wild'), trainer: byPlace('Trainer'), classes, species,
    groups: {
      frontier: { random: ids(table('BattleFrontier')) },
      pyramid: { random: ids(table('BattlePyramid')) },
      dome: { random: ids(table('BattleDome')) },
      hill: { pair: pair(special?.[1], special?.[2], 'pokeballs_trail', 'big_pokeball') },
      pyramid_wild: { pair: pair(wildPyramid?.[1], wildPyramid?.[2], 'blur', 'grid_squares') },
    },
  };
};

/** StartWallyTutorialBattle: LoadWallyZigzagoon (field_specials.c), su mochila (item_menu.c) y el RALTS (battle_setup.c). */
const wallyTutorial = (source: ExtractContext['source']): GameConfig['specials']['demoBattles'][string] => {
  const id = (c: string | undefined, prefix: string): string => (c ?? '').replace(prefix, '').toLowerCase();
  const own = /void LoadWallyZigzagoon\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/field_specials.c'))?.[1] ?? '';
  const mine = /(SPECIES_\w+),\s*(\d+)/.exec(own);
  const setup = /void StartWallyTutorialBattle\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/battle_setup.c'))?.[1] ?? '';
  const foe = /(SPECIES_\w+),\s*(\d+)/.exec(setup);
  const bag = [...(/void DoWallyTutorialBagMenu\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/item_menu.c'))?.[1] ?? '').matchAll(/AddBagItem\((ITEM_\w+)/g)].map((m) => id(m[1], 'ITEM_'));
  return {
    name: 'WALLY', gender: 'male', back: 'wally', prompt: 'gText_WhatWillWallyDo', caught: 'STRINGID_GOTCHAPKMNCAUGHTWALLY',
    ally: { species: id(mine?.[1], 'SPECIES_'), level: Number(mine?.[2] ?? 7), moves: [...own.matchAll(/monData = (MOVE_(?!NONE)\w+)/g)].map((m) => id(m[1], 'MOVE_')) },
    foe: { species: id(foe?.[1], 'SPECIES_'), level: Number(foe?.[2] ?? 5), gender: 'male' },
    items: bag.filter((i) => !i.endsWith('_ball')), ball: bag.find((i) => i.endsWith('_ball')) ?? 'poke_ball',
    attacks: 2, transition: id(/B_TRANSITION_\w+/.exec(setup)?.[0], 'B_TRANSITION_'),
  };
};

/** El tinte de cada hora y las clases de mapa que lo llevan. */
const dayNightConfig = (c: string): { tints: Record<string, [number, number, number]>; mapTypes: string[] } => {
  const defines = new Map<string, string>();
  for (const m of c.matchAll(/^#define (TINT_\w+) (.+)$/gm)) defines.set(m[1] ?? '', m[2] ?? '');
  const q88 = (v: string): number => Math.trunc(Number(v) * 256);
  const tints: Record<string, [number, number, number]> = {};
  for (const m of c.matchAll(/\[TIME_(\w+)\]\s*=\s*\{\s*\.coeff = \d+,\s*\.blendColor = (\w+),\s*\.isTint = (TRUE|FALSE)\}/g)) {
    if (m[3] !== 'TRUE') continue;
    const value = m[2] ?? '0';
    const define = defines.get(value);
    let rgb: [number, number, number];
    if (define) {
      const parts = [...define.matchAll(/Q_8_8\(([\d.]+)\)/g)].map((q) => q88(q[1] ?? '0'));
      rgb = [parts[0] ?? 256, parts[1] ?? 256, parts[2] ?? 256];
    } else {
      const n = Number(value);
      rgb = [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff];
    }
    tints[(m[1] ?? '').toLowerCase()] = rgb;
  }
  const natural = /bool32 MapHasNaturalLight\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(c)?.[1] ?? '';
  const mapTypes = [...natural.matchAll(/MAP_TYPE_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
  return { tints, mapTypes };
};

/** gBattleEnvironmentInfo con las reglas de cada generación: lo que vale en cada sitio, desde la generación que lo cambió. */
const battleEnvironments = (source: ExtractContext['source']): NonNullable<GameConfig['battleEnvironments']> => {
  const file = 'src/data/battle_environment.h';
  const out: Record<string, { secretPower: Record<string, string>; secretPowerAnimation: Record<string, string>; naturePower: Record<string, string>; camouflage: Record<string, string> }> = {};
  const EFFECTS: Readonly<Record<string, string>> = { SPD_MINUS_1: 'speed_down', ATK_MINUS_1: 'attack_down', DEF_MINUS_1: 'defense_down', SP_ATK_MINUS_1: 'sp_attack_down', ACC_MINUS_1: 'accuracy_down', FREEZE_OR_FROSTBITE: 'freeze' };
  for (let n = 3; n <= 9; n++) {
    const generation = `GEN_${n}`;
    const extra = { B_NATURE_POWER_MOVES: generation, B_SECRET_POWER_EFFECT: generation, B_CAMOUFLAGE_TYPES: generation, B_SECRET_POWER_ANIMATION: generation };
    const { text, defines } = source.readWithDefines(file, extra);
    const all = new Map([...defines, ...[...text.matchAll(/^#define\s+(\w+)\s+(.+)$/gm)].map((m) => [m[1] ?? '', (m[2] ?? '').trim()] as const)]);
    for (const m of text.matchAll(/\[BATTLE_ENVIRONMENT_(?!COUNT)(\w+)\]\s*=\s*\{([\s\S]*?)\n    \}/g)) {
      const env = (out[(m[1] ?? '').toLowerCase()] ??= { secretPower: {}, secretPowerAnimation: {}, naturePower: {}, camouflage: {} });
      const read = (field: string): string => {
        const raw = new RegExp(`\\.${field}\\s*=\\s*([^\\n]+?),?\\s*\\n`).exec(m[2] ?? '')?.[1];
        return raw ? source.resolve(raw, all) : '';
      };
      const effect = read('secretPowerEffect').replace(/^MOVE_EFFECT_|^SECRET_POWER_/, '');
      const played = read('secretPowerAnimation').replace(/^gBattleAnimMove_/, '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
      const values = { secretPowerAnimation: played, secretPower: EFFECTS[effect] ?? effect.toLowerCase(), naturePower: read('naturePower').replace(/^MOVE_/, '').toLowerCase(), camouflage: read('camouflageType').replace(/^TYPE_/, '').toLowerCase() };
      for (const key of ['secretPower', 'secretPowerAnimation', 'naturePower', 'camouflage'] as const) if (values[key] && Object.values(env[key]).at(-1) !== values[key]) env[key][n] = values[key];
    }
  }
  return out;
};
