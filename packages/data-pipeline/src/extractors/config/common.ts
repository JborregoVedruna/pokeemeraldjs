import { fruitTrees } from '../../lib/fruitTrees';
import type { BallMachine, BallMachineMonitor, FrontMetatile, GameConfig, GenderedText } from '@pokejs/core';
import type { ExtractContext } from '../../lib/Extractor';
import { gameCornerRules } from '../../lib/gameCorner';
import { randomPools } from '../../lib/randomPools';
import { safariZones } from '../../lib/safaris';
import { tutorMoves } from '../../lib/tutors';
import { battleInfoConfig } from '../battleInfo';
import { bringPickConfig } from '../bringPick';
import { dexNavConfig } from '../dexnav';
import { extractFeatures } from '../features';
import { followersConfig, speciesIdOf } from '../followers';
import { mapPreviews } from '../kanto';
import { indexMapIds } from '../scripts';
import { twinDoor } from '../../lib/doors';
import { visibleWildConfig } from '../visibleWild';
import type { ConfigTools } from './tools';

/** La puerta doble del pasillo por parejas, si el juego tiene ese mapa. */
const twinDoorConfig = (source: ConfigTools['source']): Pick<GameConfig['field'], 'twinDoor'> => {
  const twin = twinDoor(source, indexMapIds(source.root));
  return twin ? { twinDoor: twin } : {};
};

/** Lo que vale igual para los dos juegos, leído del código que comparten. */
export const commonConfig = ({ source, warnings, metatile, dex, starters, newGamePcItems, fieldMoves, unforgettableMoves, timesOfDay, breeding, mining }: ConfigTools) => ({
  features: extractFeatures(source),
  bringPick: bringPickConfig(source),
  ...(mining ? { mining } : {}),
  ...mapPreviews(source),
  dexNav: dexNavConfig(source),
  visibleWild: visibleWildConfig(source),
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
  newGamePcItems,
  // I_PREMIER_BALL_BONUS: una Premier Ball por cada 10 Balls.
  martBonusItem: 'premier_ball',
  wallpapers: wallpaperRules(source),
  secretCodes: secretCodes(source),
  ...randomPools(source),
  // Los árboles de Bonguris: en expansion, ninguno.
  fruitTrees: fruitTrees(source.read('src/data/apricorns.h'), source.read('include/constants/apricorn_tree.h')),
  // Intercambios con personajes (src/data/trade.h).
  inGameTrades: inGameTrades(source),
  // MAX_COINS (include/constants/coins.h).
  maxCoins: Number(/#define\s+MAX_COINS\s+(\d+)/.exec(source.read('include/constants/coins.h'))?.[1] ?? 9999),
  fishing: fishingRules(source, warnings),
  gameCorner: gameCornerRules(source, warnings),
  // ClearDailyFlags (event_data.c): las flags FLAG_DAILY_* se borran cada día.
  dailyFlagPrefix: 'FLAG_DAILY_',
  timesOfDay: timesOfDay(),
  // REGIONAL_DEX_COUNT - 1 sin los singulares (Jirachi y Deoxys): GetPokedexRatingText.
  regionalDexSize: dex?.ratingMax ?? 0,
  battleTransitions: battleTransitionsConfig(source),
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
    };
  })(),
  // Zona Safari (safari_zone.c, start_menu.c): 30 Safari Balls y 500 pasos al entrar; los scripts que lanza el motor
  // (se acabó el tiempo, retirarse desde el menú START, sin bolas) y la ventana de bolas del menú.
  safari: {
    flag: 'FLAG_SYS_SAFARI_MODE',
    ...(() => {
      // sSafariZones (src/data/safaris.h): todas, y la de este juego como la de siempre.
      const zones = safariZones(source.read('src/data/safaris.h'), source.enumValues(source.read('include/constants/safaris.h'), 'SAFARI_EVENT_NONE'), indexMapIds(source.root));
      const own = zones.find((zone) => (zone.baitAndRocks === true) === (source.version === 'firered'));
      if (!own) throw new Error('Zona Safari: sin zona de este juego en src/data/safaris.h');
      // SAFARI_WARP_WHITEOUT: si caen todos dentro.
      const value = Number(/SAFARI_WARP_WHITEOUT\s+(\d+)/.exec(source.read('include/constants/safaris.h'))?.[1]);
      return { ...own, zones, whiteout: { variable: 'VAR_SAFARI_WARP_STATE', value, text: 'field_screen_effect.sText_PlayerScurriedFromSafari' } };
    })(),
    ball: 'safari_ball',
    scripts: {
      timesUp: 'SafariZone_EventScript_TimesUp',
      retire: 'SafariZone_EventScript_RetirePrompt',
      outOfBalls: 'SafariZone_EventScript_OutOfBalls',
      outOfBallsMidBattle: 'SafariZone_EventScript_OutOfBallsMidBattle',
    },
  },
}) satisfies Partial<GameConfig>;

/** Lo común de lo que pasa en el mapa. */
export const commonField = ({ source, metatile, flyDestinations }: ConfigTools) => ({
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
    fieldPoison: 'EventScript_FieldPoison',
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
  flashSound: 'se_m_reflect',
  strengthFlag: 'FLAG_SYS_USE_STRENGTH',
  flashFlag: 'FLAG_SYS_USE_FLASH',
  fluteFlags: { up: 'FLAG_SYS_ENC_UP_ITEM', down: 'FLAG_SYS_ENC_DOWN_ITEM' },
  // ClearTempFieldEventData (event_data.c): flags temporales y de sistema que no sobreviven a un cambio de mapa.
  clearOnMapChange: {
    flags: ['FLAG_SYS_USE_STRENGTH', 'FLAG_SYS_ENC_UP_ITEM', 'FLAG_SYS_ENC_DOWN_ITEM', 'FLAG_SYS_CTRL_OBJ_DELETE', 'FLAG_NURSE_UNION_ROOM_REMINDER'],
    prefixes: ['FLAG_TEMP_'],
  },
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
  // gMaxFlashLevel (field_screen_effect.c).
  darkFlashLevel: 8,
  flyDestinations,
  // OW_ENABLE_DNS: gTimeOfDayBlend (tintes: el byte bajo es el rojo) y MapHasNaturalLight de overworld.c.
  ...(source.number('OW_ENABLE_DNS') !== 0 ? { dayNight: dayNightConfig(source.read('src/overworld.c')) } : {}),
  hideMapNameFlag: 'FLAG_HIDE_MAP_NAME_POPUP',
  dontTransitionMusicFlag: 'FLAG_DONT_TRANSITION_MUSIC',
  // sprays.c (GetLastUsedSprayType siempre da ITEM_REPEL: el motor no tiene Cebos).
  sprays: ['repel', 'super_repel', 'max_repel'],
  lures: ['lure', 'super_lure', 'max_lure'],
  // HealPlayerBoxes (script_pokemon_util.c): con OW_PC_HEAL >= GEN_8 la curación llega a las cajas.
  healBoxes: source.number('OW_PC_HEAL') >= source.number('GEN_8'),
  // DoMossdeepGymWarp / FieldCB_MossdeepGymWarpExit.
  teleportWarp: { enterSound: 'se_warp_in', exitSound: 'se_warp_out' },
  ...twinDoorConfig(source),
}) satisfies Partial<GameConfig['field']>;

/** Las flags del sistema que se llaman igual en los dos juegos. */
export const COMMON_FLAGS = {
  pokedex: 'FLAG_SYS_POKEDEX_GET',
  gameClear: 'FLAG_SYS_GAME_CLEAR',
  badges: Array.from({ length: 8 }, (_, i) => `FLAG_BADGE0${i + 1}_GET`),
  ribbonGet: 'FLAG_SYS_RIBBON_GET',
  boxFullShown: 'FLAG_SHOWN_BOX_WAS_FULL_MESSAGE',
} satisfies Partial<GameConfig['flags']>;

/**
 * Lo que pasa al perder (DoWhiteOut de overworld.c) y la escena de la Gen 4 en adelante (field_screen_effect.c, OW_WHITEOUT_CUTSCENE).
 * @param scripts El script de antes, el de la enfermera y el nombre del profesor que dice la madre.
 */
export const whiteoutConfig = ({ source }: ConfigTools, scripts: { readonly before: string; readonly center: string; readonly professor: string }): NonNullable<GameConfig['field']['whiteout']> => ({
  beforeScript: scripts.before,
  ...(source.number('OW_WHITEOUT_CUTSCENE') >= source.number('GEN_4')
    ? {
        cutscene: {
          centerText: 'field_screen_effect.sText_PlayerScurriedToCenter',
          homeText: 'field_screen_effect.sText_PlayerScurriedBackHome',
          centerForfeitText: 'field_screen_effect.sText_PlayerRegroupCenter',
          homeForfeitText: 'field_screen_effect.sText_PlayerRegroupHome',
          centerScript: scripts.center,
          homeScript: 'EventScript_AfterWhiteOutMomHeal',
          professor: scripts.professor,
        },
      }
    : {}),
});

/** FldEff_PokecenterHeal (field_effect.c): tFirstBallX/Y, sPlayHealSe y el monitor de cada juego. */
export const healMachine = ({ source }: ConfigTools, monitor: BallMachineMonitor): BallMachine => ({
  firstBall: [93, 36], fanfare: true, countEggs: source.number('OW_IGNORE_EGGS_ON_HEAL') <= source.number('GEN_3'), ballSound: 'se_ball', monitors: [monitor],
});

/** UpdateAmbientCry / ChooseAmbientCrySpecies (OW_AMBIENT_CRIES = OW_AMBIENT_CRIES_VANILLA): los mapas en los que solo suenan los de agua. */
export const ambientCries = ({ source }: ConfigTools, waterOnly: NonNullable<GameConfig['field']['ambientCries']>['waterOnly']): Pick<GameConfig['field'], 'ambientCries'> =>
  (source.number('OW_AMBIENT_CRIES') === source.number('OW_AMBIENT_CRIES_VANILLA') ? { ambientCries: { halveAbility: 'swarm', waterOnly } } : {});

/**
 * GameClear (post_battle_event_funcs.c): FLAG_SYS_GAME_CLEAR, la cinta de campeón, GAME_STAT_RECEIVED_RIBBONS / ENTERED_HOF /
 * FIRST_HOF_PLAY_TIME y HALL_OF_FAME_MAX_TEAMS (hall_of_fame.c).
 */
export const gameClearConfig = ({ source }: ConfigTools) => ({
  flag: 'FLAG_SYS_GAME_CLEAR',
  ribbon: 'champion',
  ribbonFlag: 'FLAG_SYS_RIBBON_GET',
  ribbonStat: 'received_ribbons',
  enteredStat: 'entered_hof',
  firstTimeStat: 'first_hof_play_time',
  maxTeams: Number(/#define HALL_OF_FAME_MAX_TEAMS (\d+)/.exec(source.read('src/hall_of_fame.c'))?.[1] ?? 30),
}) satisfies Partial<GameConfig['gameClear']>;

/** Task_PCTurnOnEffect (field_specials.c): la pantalla cambia cinco veces, una cada seis fotogramas, y acaba encendida. */
export const pcOn = (on: FrontMetatile['metatiles'], off: FrontMetatile['metatiles']): FrontMetatile => ({ variable: 'VAR_0x8004', metatiles: on, other: off, flicker: { times: 5, frames: 6 } });
/** PCTurnOffEffect: se apaga de golpe. */
export const pcOff = (on: FrontMetatile['metatiles'], off: FrontMetatile['metatiles']): FrontMetatile => ({ variable: 'VAR_0x8004', metatiles: off, other: on });

/** GetPlayerBigGuyGirlString (field_specials.c). */
export const BIG_GUY_GIRL = { strVar: 0, male: 'big guy', female: 'big girl' } as const;

/** Los `special` que en el motor no hacen falta en ninguno de los dos juegos. */
export const COMMON_IGNORED = [
  // Sala de conexión (cable / inalámbrico): sin juego en red.
  'InitUnionRoom', 'BufferUnionRoomPlayerName',
  'PlayerFaceTrainerAfterBattle', 'SetUnlockedPokedexFlags', 'DrawWholeMapView',
  // WaitWeather: el motor ya espera a que termine el cambio de tiempo en doweather.
  'WaitWeather',
  'ResetTVShowState', 'IncrementDailyPickedBerries', 'IncrementDailyPlantedBerries',
] as const;

/**
 * Lo común de los `special`: lo que solo existe con cable o con otros jugadores, los concursos de tamaño y los récords.
 * @param bedroomPcOff El script que apaga el PC de la habitación al salir de él.
 */
export const commonSpecials = ({ source, fieldSpecials, martClerks }: ConfigTools, bedroomPcOff: string | GenderedText) => ({
  mapLocalIds: { GetMartEmployeeObjectEventId: martClerks },
  scrollableMultichoices: scrollableMultichoices(source, fieldSpecials),
  // Dónde va cada lista (ShowScrollableMultichoice: tLeft, tTop, tWidth, tHeight y las filas que se ven).
  scrollableLayouts: scrollableLayouts(source, fieldSpecials),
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
  // ReshowPCMenuAfterHallOfFamePC (hof_pc.c): tras el Salón de la Fama del PC, "¿A qué PC quieres acceder?" y su
  // menú otra vez, que es lo que hace EventScript_PCMainMenu. Y al salir del PC de la habitación, se apaga (PlayerPC_TurnOff).
  continueAt: { AccessHallOfFamePC: 'EventScript_PCMainMenu', BedroomPC: bedroomPcOff },
  // Funciones de field_specials.c que solo ponen, quitan o miran una flag fija.
  flagSpecials: Object.fromEntries(
    [...fieldSpecials.matchAll(/\n(?:void|bool8) (\w+)\(void\)\s*\{\s*u16 \*specVar = &gSpecialVar_0x8004;\s*u16 flag = (FLAG_\w+);\s*\*specVar = flag;\s*(FlagSet\(flag\);|FlagClear\(flag\);|if \(!FlagGet\(flag\)\)\s*return FALSE;\s*return TRUE;)\s*\}/g)].map((m) => [
      m[1] ?? '',
      { flag: m[2] ?? '', action: (m[3] ?? '').startsWith('FlagSet') ? 'set' : (m[3] ?? '').startsWith('FlagClear') ? 'clear' : 'check' } as const,
    ]),
  ),
}) satisfies Partial<GameConfig['specials']>;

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
export const cText = (c: string, label: string): string => new RegExp(`${label}\\[\\]\\s*=\\s*_\\("([^"]*)"\\)`).exec(c)?.[1] ?? '';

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

/** Los códigos que se escriben (GetCodeFeedback): el texto de cada uno y el número que deja; el de muestra es el único que trae expansion. */
const secretCodes = (source: ExtractContext['source']): NonNullable<GameConfig['secretCodes']> => {
  const body = /void GetCodeFeedback\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read('src/field_specials.c'))?.[1] ?? '';
  const texts = new Map([...body.matchAll(/u8 (\w+)\[\]\s*=\s*_\("([^"]*)"\)/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
  return {
    length: Number(/#define\s+CODE_NAME_LENGTH\s+(\d+)/.exec(source.read('include/constants/global.h'))?.[1] ?? 11),
    codes: Object.fromEntries([...body.matchAll(/StringCompare\(gStringVar2, (\w+)\)\)\s*gSpecialVar_Result = (\d+)/g)].map((m) => [texts.get(m[1] ?? '') ?? '', Number(m[2])])),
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
