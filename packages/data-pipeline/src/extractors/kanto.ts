import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { GameConfig } from '@pokejs/core';
import { INITIAL_SCOPE } from '../config';
import { tutorialCatch } from '../lib/demoBattles';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { PaletteRam, composeTilemap, crop, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { writeBinary } from '../lib/io';
import { encodeRgba } from '../lib/png';

type Source = ExtractContext['source'];

/** Los special de Rojo Fuego y Verde Hoja que no tiene Esmeralda. */
export const FIRERED_SPECIAL_ACTIONS: GameConfig['specials']['actions'] = {
  // ---- mapa
  SetVermilionTrashCans: 'trash_cans.set',
  AnimateTeleporterHousing: 'teleporter.housing',
  AnimateTeleporterCable: 'teleporter.cable',
  SetIcefallCaveCrackedIceMetatiles: 'thin_ice.restore',
  ForcePlayerOntoBike: 'player.mount_bike',
  // ---- la ayuda
  SetUsedPkmnCenterQuestLogEvent: 'recap.rest',
  Script_SetHelpContext: 'help.set', BackupHelpContext: 'help.backup', RestoreHelpContext: 'help.restore', SetHelpContextForMap: 'help.from_map',
  // ---- el Memorín
  SetFlavorTextFlagFromSpecialVars: 'dossier.unlock_note',
  UpdatePickStateFromSpecialVar8005: 'dossier.set_look',
  ForcePlayerToStartSurfing: 'player.start_surfing',
  SeafoamIslandsB4F_CurrentDumpsPlayerOnLand: 'player.stop_surfing',
  ShakeScreen: 'camera.shake',
  DoFallWarp: 'player.fall',
  // ---- ascensores
  DrawElevatorCurrentFloorWindow: 'elevator.show_floor',
  CloseElevatorCurrentFloorWindow: 'elevator.close_window',
  AnimateElevator: 'elevator.move',
  GetElevatorFloor: 'elevator.current_floor',
  InitElevatorFloorSelectMenuPos: 'elevator.menu_position',
  // ---- combates
  StartMarowakBattle: 'battle.ghost',
  // ---- fin del juego y ficha
  EnterHallOfFame: 'game.clear', CB2_StartCreditsSequence: 'game.credits', UpdateTrainerCardPhotoIcons: 'trainer_card.photo',
  // ---- servicios
  GetFrlgPokedexCount: 'pokedex.count', HasAllKantoMons: 'pokedex.regional_complete', SetSeenMon: 'pokedex.mark_seen', IsNationalPokedexEnabled: 'pokedex.is_national',
  DoesPlayerPartyContainSpecies: 'party.has_species', PlayerPartyContainsSpeciesWithPlayerID: 'party.has_own_species', GetLeadMonFriendship: 'lead_mon.friendship',
  ChooseMonForMoveTutor: 'party.choose_for_tutor', ChooseSendDaycareMon: 'party.choose_for_daycare',
  IsThereMonInRoute5Daycare: 'daycare.single_has', PutMonInRoute5Daycare: 'daycare.single_store', GetNumLevelsGainedForRoute5DaycareMon: 'daycare.single_levels',
  GetCostToWithdrawRoute5DaycareMon: 'daycare.single_cost', TakePokemonFromRoute5Daycare: 'daycare.single_take',
  CapeBrinkGetMoveToTeachLeadPokemon: 'starter_move.offer', HasLearnedAllMovesFromCapeBrinkTutor: 'starter_move.learned',
  DaisyMassageServices: 'mon.massage', SampleResortGorgeousMonAndReward: 'request.sample', UpdateLoreleiDollCollection: 'trophies.update',
  GetRandomSlotMachineId: 'slots.random_machine', GetStarterPokemon: 'starter.species', StickerManGetBragFlags: 'trainer_card.brags',
  Script_TryGainNewFanFromCounterFrlg: 'fan_club.gain_from_counter', Script_TryLoseFansFromPlayTime: 'fan_club.lose_from_play_time', Script_IsFanClubMemberFanOfPlayer: 'fan_club.is_fan',
  Script_BufferFanClubTrainerName: 'fan_club.buffer_trainer_name', Script_GetNumFansOfPlayerInTrainerFanClub: 'fan_club.count', Script_UpdateTrainerFanClubGameClear: 'fan_club.game_clear',
  // ---- Torre Entrenador
  CallTrainerTowerFunc: 'trainer_tower.call', IsPlayerNotInTrainerTowerLobby: 'trainer_tower.outside_lobby',
  // ---- la valoración del profesor, a quién enseñar un movimiento olvidado y los carteles en braille
  GetProfOaksRatingMessage: 'pokedex.rate_count', HasAllMons: 'pokedex.national_complete', ChooseMonForMoveRelearner: 'party.choose_for_relearner', BrailleCursorToggle: 'braille.cursor',
  // ---- barcos
  DrawSeagallopDestinationMenu: 'travel.menu', GetSelectedSeagallopDestination: 'travel.selected',
  GetSeagallopNumber: 'ferry.number',
  DoSeagallopFerryScene: 'ferry.sail',
  IsPlayerLeftOfVermilionSailor: 'ferry.left_of_sailor',
  DoSSAnneDepartureCutscene: 'cruise_ship.depart',
  // ---- museo
  OpenMuseumFossilPic: 'exhibit.open', CloseMuseumFossilPic: 'exhibit.close',
};
/** En expansion no hacen nada: los tiempos los lleva el propio cartel. */
export const FIRERED_IGNORED = [
  'DisableMsgBoxWalkaway', 'SetWalkingIntoSignVars',
  // Marcas para Pokémon Colosseum y XD.
  'SetPostgameFlags',
  // Cosas de Hoenn que los scripts comunes piden en los dos juegos: sus programas de televisión y el Túnel Fervergal.
  'TryPutTreasureInvestigatorsOnAir', 'TryUpdateRusturfTunnelState',
] as const;

/** Los objetos que dan y los movimientos que enseñan los servicios (SideServices). */
export const KANTO_CONSTANTS = [
  'ITEM_LUXURY_BALL', 'ITEM_BIG_PEARL', 'ITEM_PEARL', 'ITEM_STARDUST', 'ITEM_STAR_PIECE', 'ITEM_NUGGET', 'ITEM_RARE_CANDY', 'MOVE_FRENZY_PLANT', 'MOVE_BLAST_BURN', 'MOVE_HYDRO_CANNON',
] as const;

/** Una constante sin su prefijo y en minúsculas. */
const lower = (constant: string, prefix: string): string => constant.replace(new RegExp(`^${prefix}`), '').toLowerCase();

type Services = Required<Pick<GameConfig, 'ghosts' | 'coach' | 'sideServices' | 'fanClub' | 'trainerTower'>> & { readonly oldMan: GameConfig['specials']['demoBattles'][string] };

/** Servicios de los personajes de Kanto y las Islas Sete (field_specials.c, trainer_fan_club.c), sus combates especiales y la Torre Entrenador. */
const services = (source: Source, folders: ReadonlyMap<string, string>, text: string): Services => {
  const setup = source.read('src/battle_setup.c').replace(/\r/g, '');
  const oldMan = /(SPECIES_\w+),\s*(\d+)/.exec(/void StartOldManTutorialBattle\(void\)\s*\{([\s\S]*?)\n\}/.exec(setup)?.[1] ?? '');
  const tower = /static bool8 CheckSilphScopeInPokemonTower\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(setup)?.[1] ?? '';
  const marowak = /void StartMarowakBattle\(void\)\s*\{([\s\S]*?)\n\}/.exec(setup)?.[1] ?? '';
  const dolls = /void UpdateLoreleiDollCollection\(void\)\s*\{([\s\S]*?)\n\}/.exec(text)?.[1] ?? '';
  const tutor = [...(/enum Move GetFirstPartnerMove\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(text)?.[1] ?? '').matchAll(/case (SPECIES_\w+):\s*return (MOVE_\w+);/g)];
  const club = source.read('src/trainer_fan_club.c').replace(/\r/g, '');
  const order = (fn: string): number[] => [...(new RegExp(`static u8 ${fn}\\([^)]*\\)\\s*\\{[\\s\\S]*?sFanClubMemberIds\\[\\]\\s*=\\s*\\{([^}]*)\\}`).exec(club)?.[1] ?? '').matchAll(/FANCLUB_MEMBER(\d)/g)].map((m) => Number(m[1]) - 1);
  const towerH = source.read('include/constants/trainer_tower.h');
  const camel = (s: string): string => s.toLowerCase().replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  const define = (name: string, otherwise: number): number => Number(new RegExp(`#define\\s+${name}\\s+(\\d+)`).exec(towerH)?.[1] ?? otherwise);
  const floors = [...(/sFloorLayouts\[[^=]*=\s*\{([\s\S]*?)\n\};/.exec(source.read('src/trainer_tower.c'))?.[1] ?? '').matchAll(/\{([^{}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/LAYOUT_\w+/g)].map((l) => l[0]));
  const coach = (name: string): string => `battle_controller_oak_old_man.${name}`;
  const clubVar = 'VAR_MAP_SCENE_SAFFRON_CITY_POKEMON_TRAINER_FAN_CLUB';
  return {
    oldMan: {
      name: 'The old man', gender: 'male', back: 'old_man', foe: { species: lower(oldMan?.[1] ?? '', 'SPECIES_'), level: Number(oldMan?.[2] ?? 5), gender: 'male' },
      party: [], ...tutorialCatch(['potion', 'poke_ball']), transition: 'slice', prompt: coach('gText_WhatWillOldManDo'),
    },
    ghosts: {
      maps: [...tower.matchAll(/MAP_NUM\((MAP_\w+)\)/g)].map((m) => folders.get(m[1] ?? '') ?? '').filter((m, i, all) => m !== '' && all.indexOf(m) === i),
      item: lower(/CheckBagHasItem\((ITEM_\w+)/.exec(tower)?.[1] ?? '', 'ITEM_'), name: 'gText_Ghost',
      fixed: { gender: marowak.includes('MON_FEMALE') ? 'female' : 'male', nature: lower(/NATURE_\w+/.exec(marowak)?.[0] ?? 'NATURE_SERIOUS', 'NATURE_'), ivs: Number(/SPECIES_\w+,\s*\d+,\s*(\d+),/.exec(marowak)?.[1] ?? 31) },
    },
    coach: {
      start: [coach('sText_ForPetesSake'), coach('sText_TheTrainerThat'), coach('sText_TryBattling')], damage: coach('sText_InflictingDamageIsKey'), stats: coach('sText_LoweringStats'), hp: coach('sText_KeepAnEyeOnHP'),
      party: ['gText_OakImportantToGetToKnowPokemonThroughly', 'gText_OakThisIsListOfPokemon'], noRunning: coach('sText_OakNoRunningFromATrainer'), win: coach('sText_WinEarnsPrizeMoney'), lose: coach('sText_HowDissapointing'), potion: 'potion',
    },
    sideServices: {
      massageVar: 'VAR_MASSAGE_COOLDOWN_STEP_COUNTER',
      // En Rojo Fuego se cansa de esperar a los 250 pasos (en expansion el contador no avanza).
      request: {
        speciesVar: 'VAR_RESORT_GORGEOUS_REQUESTED_MON', rewardVar: 'VAR_RESORT_GORGEOUS_REWARD', stepVar: 'VAR_RESORT_GOREGEOUS_STEP_COUNTER', reward: 'luxury_ball', steps: 250,
        deluxeRewards: [...(/sResortGorgeousDeluxeRewards\[\]\s*=\s*\{([\s\S]*?)\};/.exec(text)?.[1] ?? '').matchAll(/ITEM_\w+/g)].map((m) => lower(m[0], 'ITEM_')),
      },
      trophies: [...dolls.matchAll(/>= (\d+)\)[\s{]*FlagClear\((FLAG_\w+)\)/g)].map((m) => ({ wins: Number(m[1]), flag: m[2] ?? '' })),
      starterMoves: tutor.map((m) => ({ species: lower(m[1] ?? '', 'SPECIES_'), move: lower(m[2] ?? '', 'MOVE_'), flag: (m[2] ?? '').replace('MOVE_', 'FLAG_TUTOR_') })),
      slotMachines: [...(/sSlotMachineIndices\[\]\s*=\s*\{([^}]*)\}/.exec(text)?.[1] ?? '').matchAll(/\d+/g)].map((m) => Number(m[0])),
    },
    fanClub: {
      counterVar: 'VAR_FANCLUB_FAN_COUNTER', timerVar: 'VAR_FANCLUB_LOSE_FAN_TIMER', firstMemberBit: 8, members: 8, fromZero: true,
      // BufferFanClubTrainerName: el rival, Lt. Surge o Koga, según quién lo diga.
      trainerNames: ['rival', 'rival', 'rival', 'rival', 'trainer_fan_club.sText_LtSurge', 'rival', 'trainer_fan_club.sText_Koga', 'rival'],
      gainOrder: order('PlayerGainRandomTrainerFan'), loseOrder: order('PlayerLoseRandomTrainerFan'),
      gameClear: {
        gotFirstFansBit: 7, initialFans: [0, 1, 2], stateVar: clubVar, state: 1,
        clearFlags: [...(/static void UpdateTrainerFanClubGameClear\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(club)?.[1] ?? '').matchAll(/FlagClear\((FLAG_\w+)\)/g)].map((m) => m[1] ?? ''),
      },
      counter: { mask: 0x7f, increments: [...(/sCounterIncrements\[\]\s*=\s*\{([^}]*)\}/.exec(club)?.[1] ?? '').matchAll(/\d+/g)].map((m) => Number(m[0])), stateVar: clubVar, state: 2, maxFans: 3, threshold: 20 },
    },
    trainerTower: {
      lobbyMap: folders.get('MAP_TRAINER_TOWER_LOBBY') ?? '', floorMaps: floors.map((_, i) => folders.get(`MAP_TRAINER_TOWER_${i + 1}F`) ?? ''), layouts: floors,
      functions: Object.fromEntries([...towerH.matchAll(/#define\s+TRAINER_TOWER_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
      texts: { intro: define('TRAINER_TOWER_TEXT_INTRO', 2), playerLost: define('TRAINER_TOWER_TEXT_PLAYER_LOST', 3), playerWon: define('TRAINER_TOWER_TEXT_PLAYER_WON', 4), after: define('TRAINER_TOWER_TEXT_AFTER', 5) },
      statusLost: define('TT_CHALLENGE_STATUS_LOST', 0), statusNormal: define('TT_CHALLENGE_STATUS_NORMAL', 2),
      aiFlags: ['check_bad_move', 'check_viability', 'try_to_faint'], battleMusic: 'mus_rg_vs_trainer',
      records: { title: 'gText_TimeBoard', cleared: '', time: 'trainer_tower.gText_XMinYZSec', modes: ['gText_Single', 'gText_Double', 'gText_Knockout', 'gText_Mixed'] },
    },
  };
};

/** MAP_* -> carpeta del mapa. */
export const mapFolders = (root: string): Map<string, string> => {
  const dir = join(root, 'data/maps');
  const out = new Map<string, string>();
  for (const name of readdirSync(dir)) {
    const file = join(dir, name, 'map.json');
    if (existsSync(file)) out.set((JSON.parse(readFileSync(file, 'utf8')) as { id: string }).id, name);
  }
  return out;
};

/** Lo de Kanto que va en la configuración del juego. */
export const kantoConfig = (source: Source, metatile: (name: string) => number): Services & Required<Pick<GameConfig, 'ferry' | 'departingShip'>> & { readonly field: Partial<GameConfig['field']>; readonly elevator: Partial<NonNullable<GameConfig['elevator']>> } => {
  const folders = mapFolders(source.root);
  const specials = source.read('src/field_specials.c').replace(/\r/g, '');
  const tasks = source.read('src/field_tasks.c').replace(/\r/g, '');
  const table = (name: string): string => new RegExp(`${name}\\[\\](?:\\[\\d*\\])?\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(specials)?.[1] ?? '';
  const nums = (name: string): number[] => [...table(name).matchAll(/\d+/g)].map((m) => Number(m[0]));
  const rows = (name: string): number[][] => [...table(name).matchAll(/\{([^{}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/METATILE_\w+/g)].map((t) => metatile(t[0])));
  // GetElevatorFloor e InitElevatorFloorSelectMenuPos: un switch por mapa.
  const body = (name: string): string => new RegExp(`\\n\\w+ ${name}\\(void\\)\\n\\{([\\s\\S]*?)\\n\\}`).exec(specials)?.[1] ?? '';
  const floorOfMap: Record<string, number> = {};
  let waiting: string[] = [];
  for (const m of body('GetElevatorFloor').matchAll(/case MAP_NUM\((MAP_\w+)\)|floor = (\d+);/g)) {
    if (m[1]) waiting.push(folders.get(m[1]) ?? m[1]);
    else {
      for (const map of waiting) floorOfMap[map] = Number(m[2]);
      waiting = [];
    }
  }
  const menuPositionOfMap: Record<string, { scroll: number; cursor: number }> = {};
  waiting = [];
  let scroll = 0;
  for (const m of body('InitElevatorFloorSelectMenuPos').matchAll(/case MAP_NUM\((MAP_\w+)\)|sElevatorScroll = (\d+);|sElevatorCursorPos = (\d+);/g)) {
    if (m[1]) waiting.push(folders.get(m[1]) ?? m[1]);
    else if (m[2]) scroll = Number(m[2]);
    else {
      for (const map of waiting) menuPositionOfMap[map] = { scroll, cursor: Number(m[3]) };
      waiting = [];
    }
  }
  const ice = [...(/sIcefallCaveIceCoords\[\]\[2\]\s*=\s*\{([\s\S]*?)\n\};/.exec(tasks)?.[1] ?? '').matchAll(/\{\s*(\d+),\s*(\d+)\s*\}/g)].map((m, i) => ({ x: Number(m[1]), y: Number(m[2]), flag: `FLAG_TEMP_${(i + 1).toString(16).toUpperCase()}` }));

  // Los barcos rápidos (seagallop.c).
  const gallop = source.read('src/seagallop.c').replace(/\r/g, '');
  const ports: { mapId: string; x: number; y: number }[] = [];
  const order: string[] = [];
  for (const m of gallop.matchAll(/\[(SEAGALLOP_\w+)\]\s*=\s*\{MAP_GROUP\((MAP_\w+)\),\s*MAP_NUM\(\w+\),\s*(0x\w+|\d+),\s*(0x\w+|\d+)\}/g)) {
    order.push(m[1] ?? '');
    ports.push({ mapId: folders.get(m[2] ?? '') ?? m[2] ?? '', x: Number(m[3]), y: Number(m[4]) });
  }
  const eastbound = [...gallop.matchAll(/\[SEAGALLOP_\w+\]\s*=\s*(0x[0-9a-f]+)/g)].map((m) => ports.map((_, to) => to).filter((to) => (Number(m[1]) >> to) & 1));
  const port = (name: string): number => order.indexOf(name);
  const numberBody = /u8 GetSeagallopNumber\(void\)\n\{([\s\S]*?)\n\}/.exec(gallop)?.[1] ?? '';
  const numbers = [...numberBody.matchAll(/if \(([\s\S]*?)\)\n\s*return (\d+);/g)].map((m) => {
    const names = [...new Set([...(m[1] ?? '').matchAll(/SEAGALLOP_\w+/g)].map((x) => port(x[0])))];
    return (m[1] ?? '').includes('&&') ? { both: names, number: Number(m[2]) } : { either: names, both: [], number: Number(m[2]) };
  });
  return {
    ...services(source, folders, specials),
    field: {
      trashCans: { count: 15, columns: 5 },
      teleporter: {
        lights: [metatile('METATILE_SeaCottage_Teleporter_Light_Yellow'), metatile('METATILE_SeaCottage_Teleporter_Light_Red')],
        glow: [metatile('METATILE_SeaCottage_Teleporter_Door_HalfGlowing'), metatile('METATILE_SeaCottage_Teleporter_Door_FullGlowing')],
        idleLight: metatile('METATILE_SeaCottage_Teleporter_Light_Green'), door: metatile('METATILE_SeaCottage_Teleporter_Door'),
        ball: [metatile('METATILE_SeaCottage_Teleporter_CableBall_Top'), metatile('METATILE_SeaCottage_Teleporter_CableBall_Bottom')],
        cable: [metatile('METATILE_SeaCottage_Teleporter_Cable_Top'), metatile('METATILE_SeaCottage_Teleporter_Cable_Bottom')],
      },
      // IcefallCaveIcePerStepCallback: cada casilla de hielo fino lleva su flag y, al romperse, VAR_TEMP_1 hace caer.
      flaggedIce: {
        tiles: ice, fallVar: 'VAR_TEMP_1', crackedMetatile: metatile('METATILE_SeafoamIslands_CrackedIce'), brokenMetatile: metatile('METATILE_SeafoamIslands_IceHole'),
        crackSound: 'se_ice_crack', breakSound: 'se_ice_break', delayFrames: 4,
      },
      hidePopupFlag: 'FLAG_HIDE_MAP_NAME_POPUP',
      // Solo hay una bici (MovePlayerOnStandardBike).
      singleBike: true,
    },
    elevator: {
      tripLength: nums('sElevatorAnimationDuration'), lightCycles: nums('sElevatorWindowAnimDuration'),
      ascending: rows('sElevatorWindowMetatilesGoingUp'), descending: rows('sElevatorWindowMetatilesGoingDown'),
      floorWindow: { left: 21, top: 0, width: 9, height: 6 }, nowOn: 'gText_ElevatorNowOn', floorVar: 'VAR_ELEVATOR_FLOOR', defaultFloor: 4, floorOfMap, menuPositionOfMap,
    },
    ferry: { ports, eastbound, numbers, otherNumber: 6, sound: 'se_ship', sailor: { mapId: folders.get('MAP_VERMILION_CITY') ?? '', x: 24 } },
    departingShip: { localId: 1, horn: 'se_rg_ss_anne_horn' },
  };
};

/** La foto de cada sitio (map_preview_screen.c). */
const previewImages = (source: Source): Map<string, string> => {
  const text = source.read('src/map_preview_screen.c');
  return new Map([...text.matchAll(/(s\w+MapPreview)Tiles\[\]\s*=\s*INC\w+\("graphics\/map_preview\/(\w+)\/tiles\.png"/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
};

/** Los fotogramas de un fundido con ese `delay` (BeginNormalPaletteFade): dos por paso, de dos en dos; si es negativo, con pasos mayores. */
export const fadeFrames = (delay: number): number => (delay < 0 ? 2 * Math.ceil(16 / (2 - delay)) : 16 * (delay + 1));

/** Lo que tardan en entrar y en irse las vistas previas que no se funden con el mapa (Task_RunMapPreviewScreenNonFade), por su estilo. */
const previewFades = (source: Source, text: string): Readonly<Partial<Record<'cave' | 'basic', { in: number; out: number }>>> => {
  // La velocidad de las básicas al irse es un ajuste de expansion.
  const speed = /define MPS_BASIC_FADE_SPEED\s+(-?\d+)/.exec(source.read('include/config/map_preview_screen.h'))?.[1] ?? '0';
  const delays = (color: string, way: string): number | undefined => {
    const found = new RegExp(`BeginNormalPaletteFade\\(PALETTES_ALL, (-?\\w+), ${way}, RGB_${color}\\)`).exec(text)?.[1];
    return found === undefined ? undefined : fadeFrames(Number(found === 'MPS_BASIC_FADE_SPEED' ? speed : found));
  };
  const style = (color: string): { in: number; out: number } | undefined => {
    const [enter, leave] = [delays(color, '16, 0'), delays(color, '0, 16')];
    return enter === undefined || leave === undefined ? undefined : { in: enter, out: leave };
  };
  // Las cuevas van por blanco y las básicas por negro; de lo que no se encuentre no se dice nada, y el motor usa lo suyo.
  const [cave, basic] = [style('WHITE'), style('BLACK')];
  return { ...(cave ? { cave } : {}), ...(basic ? { basic } : {}) };
};

/** sMapPreviewScreenData, solo de los sitios que se exportan. */
export const mapPreviews = (source: Source): Pick<GameConfig, 'mapPreviews'> => {
  const text = source.read('src/map_preview_screen.c').replace(/\r/g, '');
  const images = previewImages(source);
  const fades = previewFades(source, text);
  const used = new Set(INITIAL_SCOPE.maps.map((m) => (JSON.parse(source.read(`data/maps/${m}/map.json`)) as { region_map_section?: string }).region_map_section));
  const list = [...text.matchAll(/\[MPS_\w+\]\s*=\s*\{([\s\S]*?)\n\s*\}/g)].flatMap((m) => {
    const body = m[1] ?? '';
    const field = (name: string): string => new RegExp(`\\.${name}\\s*=\\s*(\\w+)`).exec(body)?.[1] ?? '';
    const image = images.get(field('tilesptr').replace(/Tiles$/, ''));
    const section = field('mapsec');
    if (!image || !used.has(section)) return [];
    const style = field('type') === 'MPS_TYPE_CAVE' ? ('cave' as const) : field('type') === 'MPS_TYPE_FADE_IN' ? ('fade_in' as const) : ('basic' as const);
    const flag = field('flagId');
    const fade = style === 'fade_in' ? undefined : fades[style];
    return [{ section, style, flag: !flag || flag === 'MPS_FLAG_NULL' ? null : flag, named: field('nameDisabled') !== 'TRUE', image: `map_preview/${image}.png`, ...(fade ? { fade } : {}) }];
  });
  return list.length > 0 ? { mapPreviews: list } : {};
};

/** Los gráficos de las vistas previas, el barco rápido y el S.S. Anne. */
export const kantoExtractor: Extractor = {
  name: 'kanto',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const outputs: string[] = [];
    const save = (path: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, path);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const text = source.read('src/map_preview_screen.c').replace(/\r/g, '');
    for (const { image } of mapPreviews(source).mapPreviews ?? []) {
      const name = image.replace(/^map_preview\/|\.png$/g, '');
      const dir = join(source.root, 'graphics/map_preview', name);
      // Con usesAllPalettes, las 16; si no, tres a partir de la 13.
      const symbol = [...previewImages(source)].find(([, folder]) => folder === name)?.[0] ?? '';
      const entry = new RegExp(`\\{[^{}]*${symbol}Tiles[^{}]*\\}`).exec(text)?.[0] ?? '';
      const colors = loadPalette(join(dir, 'tiles.png'));
      const palette = /usesAllPalettes\s*=\s*TRUE/.test(entry) ? new PaletteRam().load(colors, 0) : new PaletteRam().load(colors.slice(0, 48), 13 * 16);
      save(image, composeTilemap({ tiles: join(dir, 'tiles.png'), map: join(dir, 'tilemap.bin'), palette, widthTiles: 30, heightTiles: 20 }));
    }
    if (source.version !== 'firered') return { name: 'kanto', outputs, count: outputs.length, warnings: [] };
    const ghost = join(source.root, 'graphics/pokemon/ghost/front.png');
    save('battle/ghost.png', spriteRgba(ghost, loadPalette(ghost)));
    // sAnim_SafariRock: el fotograma que empieza en el tile 64.
    const rocks = join(source.root, 'graphics/battle_anims/sprites/rocks.png');
    save('battle/safari_rock.png', crop(spriteRgba(rocks, loadPalette(rocks)), 0, 128, 32, 32));
    const boat = (name: string): string => join(source.root, 'graphics/seagallop', name);
    const water = new PaletteRam().load(loadPalette(boat('water.png')), 4 * 16);
    for (const side of ['wb', 'eb']) save(`ferry/water_${side}.png`, composeTilemap({ tiles: boat('water.png'), map: boat(`${side}_tilemap.bin`), palette: water, widthTiles: 32, heightTiles: 32 }));
    for (const name of ['ferry_sprite', 'wake']) save(`ferry/${name}.png`, spriteRgba(boat(`${name}.png`), loadPalette(boat('ferry_and_wake.pal'))));
    const ship = (name: string): string => join(source.root, 'graphics/ss_anne', name);
    for (const name of ['wake', 'smoke']) save(`ferry/ship_${name}.png`, spriteRgba(ship(`${name}.png`), loadPalette(ship('wake.png'))));
    return { name: 'kanto', outputs, count: outputs.length, warnings: [] };
  },
};
