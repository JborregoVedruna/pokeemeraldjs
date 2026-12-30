import { EMPTY_GAME_CONFIG, type GameConfig } from '@pokejs/core';
import { originalBagCases } from '../../lib/bagCases';
import { dossierConfig } from '../../lib/dossier';
import { helpConfig, startMenuNotes } from '../../lib/help';
import { recapConfig } from '../../lib/recap';
import { itemAliases } from '../../lib/names';
import { lessonsConfig } from '../../lib/lessons';
import type { OriginalSource } from '../../lib/OriginalSource';
import { EMERALD_SPECIAL_ACTIONS } from '../emeraldSpecials';
import { specialEvents } from '../specialEvents';
import { eventIslandsField, eventTickets } from '../eventIslands';
import { FIRERED_IGNORED, FIRERED_SPECIAL_ACTIONS, kantoConfig } from '../kanto';
import { lineSlotsRules } from '../../lib/lineSlots';
import { objectEventGfxIds } from '../../lib/objectEvents';
import { speechColorsConfig } from '../../lib/speechColors';
import { PRIZE_LIST, sharedPrizeMenu } from '../../lib/sharedPrizes';
import { BIG_GUY_GIRL, COMMON_FLAGS, COMMON_IGNORED, ambientCries, commonConfig, commonField, commonSpecials, gameClearConfig, healMachine, pcOff, pcOn, whiteoutConfig } from './common';
import { kantoBehaviorScripts } from './kantoBehaviors';
import { dexRatings, travelMenu } from './kantoMenus';
import { OAK_PC } from '../../lib/originalScripts';
import { rockSmashConfig } from './rockSmash';
import type { ConfigTools } from './tools';

/** Una constante sin su prefijo y en minúsculas. */
const lower = (constant: string): string => constant.replace(/^(SPECIES|ITEM|MOVE|MUS)_/, '').toLowerCase();

/**
 * Las revanchas del Buscapelea (vs_seeker.c del original): quién quiere otro combate y con qué equipo según lo que se ha avanzado. En expansion
 * todo el juego usa la tabla de Hoenn. Aquí nadie llama por teléfono ni pide revancha por su cuenta: ni medallas que alcancen ni probabilidad.
 */
const kantoRematch = (original: OriginalSource, folder: (constant: string) => string): NonNullable<GameConfig['rematch']> => {
  const text = original.read('src/vs_seeker.c');
  const table = /static const struct RematchData sRematches\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(text)?.[1] ?? '';
  const entries = [...table.matchAll(/\{\s*\{([^}]*)\},\s*MAP\((MAP_\w+)\)\s*\}/g)].map((m) => ({
    trainers: (m[1] ?? '').split(',').map((t) => t.trim()).filter(Boolean).map((t) => (t === 'SKIP' ? '' : t)), mapId: folder(m[2] ?? ''), mapSec: null,
  }));
  if (entries.length === 0) throw new Error('vs_seeker.c: sin la tabla de revanchas');
  // TryGetRematchTrainerIdGivenGameState: la flag que abre cada equipo a partir del segundo.
  const tiers = /static void TryGetRematchTrainerIdGivenGameState\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(text)?.[1] ?? '';
  const tierFlags = [...tiers.matchAll(/FlagGet\((FLAG_\w+)\)/g)].map((m) => m[1] ?? '');
  // FieldUseFunc_VsSeeker (item_use.c): al aire libre, menos en estos sitios.
  const where = /void \w+_VsSeeker\(u8 taskId\)\s*\{([\s\S]*?)\n\}/.exec(original.read('src/item_use.c'))?.[1] ?? '';
  return {
    entries, specialStart: entries.length, badgeCount: COMMON_FLAGS.badges.length + 1, stepMax: 255, chancePercent: 0, matchCallFlag: '',
    seeker: {
      tierFlags,
      willing: 70,
      blockedMaps: [...where.matchAll(/MAP_NUM\((MAP_\w+)\)/g)].map((m) => folder(m[1] ?? '')),
    },
  };
};

/**
 * El errante (roamer.c del original): Entei, Raikou o Suicune según el inicial (GetRoamerSpecies), a nivel 50, por las rutas de Kanto. En
 * expansion salen Latias y Latios por las de Hoenn.
 */
const kantoRoamers = (original: OriginalSource, starters: readonly string[], folder: (constant: string) => string): NonNullable<GameConfig['roamers']> => {
  const text = original.read('src/roamer.c');
  const table = /sRoamerLocations\[\]\[\d+\]\s*=\s*\{([\s\S]*?)\n\};/.exec(text)?.[1] ?? '';
  const locationSets = [...table.matchAll(/\{([^{}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/MAP_NUM\((MAP_\w+)\)/g)].map((x) => folder(x[1] ?? ''))).filter((set) => set.length > 0);
  const choose = /#define GetRoamerSpecies\(\)([\s\S]*?)\n\}\)/.exec(text)?.[1] ?? '';
  const byStarter = new Map([...choose.matchAll(/case (SPECIES_\w+):\\\n\s*a = (SPECIES_\w+);/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
  const otherwise = /default:\\\n\s*a = (SPECIES_\w+);/.exec(choose)?.[1] ?? '';
  if (locationSets.length === 0 || !otherwise) throw new Error('roamer.c: sin las rutas del errante');
  const level = Number(/CreateMon\(mon, species, (\d+)/.exec(text)?.[1] ?? 50);
  return {
    candidates: starters.map((s, i) => ({ species: lower(byStarter.get(s) ?? otherwise), level, when: { variable: 'VAR_STARTER_MON', is: i } })),
    locationSets, encounterOdds: Number(/Random\(\) % (\d+)\) == 0\)?\s*\{?\s*CreateRoamerMonInstance/.exec(text)?.[1] ?? 4), otherSetOdds: 16, max: 1,
  };
};

/**
 * Rojo Fuego (data/game_config.json de su paquete): lo común del código compartido, los servicios de Kanto y las Islas Sete y, de pokefirered,
 * lo que expansion no conserva. Nada de lo de Hoenn (televisión, bases secretas, concursos, Frente Batalla, POKéNAV…).
 */
export const fireRedConfig = (tools: ConfigTools): GameConfig => {
  const { source, original, metatile, mapFolders, dex } = tools;
  if (!original) throw new Error('Falta el decompilado de Rojo Fuego (POKEFIRERED_PATH)');
  // De los mapas de Kanto, unos pocos llevan _FRLG en su constante.
  const folder = (constant: string): string => mapFolders.get(`${constant}_FRLG`) ?? mapFolders.get(constant) ?? constant;
  const kanto = kantoConfig(source, metatile);
  const common = commonConfig(tools);
  // Los iniciales, por lo que dejan en VAR_STARTER_MON (PLAYER_STARTER_NUM) los guiones del laboratorio.
  const starters = [...source.read('data/maps/PalletTown_ProfessorOaksLab_Frlg/scripts.inc').matchAll(/setvar PLAYER_STARTER_NUM, (\d+)\s+setvar PLAYER_STARTER_SPECIES, (SPECIES_\w+)/g)]
    .sort((a, b) => Number(a[1]) - Number(b[1])).map((m) => m[2] ?? '');
  const easyChatType = (name: string): number => Number(new RegExp(String.raw`#define\s+EASY_CHAT_TYPE_${name}\s+(\d+)`).exec(source.read('include/constants/easy_chat.h'))?.[1] ?? -1);
  // La pantalla del PC (PCTurnOnEffect_SetMetatile), según VAR_0x8004: la de cualquier sitio y la del cuarto del jugador.
  const pcScreen = (state: 'On' | 'Off'): Record<string, number> => ({ 0: metatile(`METATILE_BuildingFrlg_PC${state}`), 3: metatile(`METATILE_GenericBuilding1_PlayersPC${state}`) });
  const [on, off] = [pcScreen('On'), pcScreen('Off')];
  const bedroomPcOff = 'EventScript_PalletTown_PlayersHouse_2F_ShutDownPC';
  const shared = commonSpecials(tools, bedroomPcOff);
  const home = { male: 'HEAL_LOCATION_PALLET_TOWN', female: 'HEAL_LOCATION_PALLET_TOWN' };
  const standing = { male: 'red_normal', female: 'green_normal' };
  return {
    ...EMPTY_GAME_CONFIG,
    ...common,
    ghosts: kanto.ghosts, coach: kanto.coach, sideServices: kanto.sideServices, fanClub: kanto.fanClub, trainerTower: kanto.trainerTower, ferry: kanto.ferry, departingShip: kanto.departingShip,
    elevator: { ...common.elevator, ...kanto.elevator },
    dossier: dossierConfig(original),
    lessons: lessonsConfig(original, source),
    help: helpConfig(original),
    recap: recapConfig(original, folder, itemAliases(source.read('include/constants/items.h'))),
    gameCorner: common.gameCorner && { ...common.gameCorner, lineSlots: lineSlotsRules(original) },
    startMenuNotes: startMenuNotes(original),
    speechColors: speechColorsConfig(original, objectEventGfxIds(source.read('include/constants/event_objects.h'))),
    bagCases: originalBagCases(original),
    starters,
    vars: { starterMon: 'VAR_STARTER_MON', pcBoxToSendMon: 'VAR_PC_BOX_TO_SEND_MON', transferredSpecies: 'VAR_TEMP_1' },
    rematch: kantoRematch(original, folder),
    roamers: kantoRoamers(original, starters, folder),
    rockSmash: { ...rockSmashConfig(source), cliffMaps: [] },
    eventTickets: eventTickets(source),
    specialEvents: specialEvents(source, original),
    // GetBattleBGM, BattleSetup_StartLegendaryBattle y las victorias (battle_script_commands.c), con sus músicas de Kanto.
    audio: {
      wildBattle: 'mus_rg_vs_wild',
      legendaryBattle: {
        bySpecies: { mewtwo: 'mus_rg_vs_mewtwo', deoxys: 'mus_rg_vs_deoxys', deoxys_attack: 'mus_rg_vs_deoxys', deoxys_defense: 'mus_rg_vs_deoxys', deoxys_speed: 'mus_rg_vs_deoxys' },
        default: 'mus_rg_vs_legend',
      },
      wildVictory: 'mus_rg_victory_wild', trainerVictory: 'mus_rg_victory_trainer', caught: 'mus_rg_caught', caughtIntro: 'mus_rg_caught_intro',
      obtainItem: 'mus_obtain_item', heal: 'mus_rg_heal', shop: 'se_shop',
      evolutionIntro: 'mus_evolution_intro', evolution: 'mus_evolution', evolved: 'mus_evolved', levelUp: 'mus_level_up',
    },
    // ExpandPlaceholder_RivalName, si no se le ha puesto nombre.
    rivalName: { male: 'GREEN', female: 'RED' },
    playerHome: home,
    storageName: { default: "SOMEONE'S PC", alternatives: [{ flag: 'FLAG_SYS_PC_LANETTE', name: "BILL'S PC" }] },
    playerPics: { male: 'trainers/red.png', female: 'trainers/leaf.png' },
    playerGraphics: { standing, decorating: standing },
    trainerCard: {
      starFlags: ['FLAG_SYS_GAME_CLEAR'],
      // CountPlayerTrainerStars: la nacional completa y los dos minijuegos (200 bayas recogidas y 200 saltos).
      nationalStar: true,
      recordStar: { 'berryPicking.berriesPicked': 200, 'pokemonJump.jumpsInRow': 200 },
      photos: { vars: [1, 2, 3, 4, 5, 6].map((n) => `VAR_TRAINER_CARD_MON_ICON_${n}`), tintVar: 'VAR_TRAINER_CARD_MON_ICON_TINT_IDX' },
      stickers: ['VAR_HOF_BRAG_STATE', 'VAR_EGG_BRAG_STATE', 'VAR_LINK_WIN_BRAG_STATE'],
    },
    // sMapBattleSceneMapping y GetBattleTerrainOverride (battle_bg.c del original): expansion los deja todos en el de un edificio.
    battleScenes: {
      scenes: Object.fromEntries(['gym', 'indoor_1', 'indoor_2', 'lorelei', 'bruno', 'agatha', 'lance', 'link'].map((s) => [s, s])),
      legendaries: [],
      maps: Object.fromEntries(kanto.trainerTower.floorMaps.map((map) => [map, 'link'])),
    },
    // IsEasyChatGroupUnlocked (easy_chat.c); la frase de moda es cosa de Hoenn.
    easyChat: {
      ...EMPTY_GAME_CONFIG.easyChat,
      groupFlags: { events: 'FLAG_SYS_GAME_CLEAR', move_1: 'FLAG_SYS_GAME_CLEAR', move_2: 'FLAG_SYS_GAME_CLEAR' },
      seenGroups: ['pokemon', 'pokemon_national'], nationalGroup: 'pokemon_national', trendyGroup: 'trendy_saying',
      types: { profile: easyChatType('PROFILE'), trendyPhrase: -1, questionnaire: easyChatType('QUESTIONNAIRE') },
    },
    region: 'REGION_KANTO',
    pokedex: { regionalName: 'KANTO', regionalSize: dex?.regionalSize ?? 0, nationalSize: dex?.nationalSize ?? 0, nationalFlag: 'FLAG_SYS_NATIONAL_DEX', ratings: dexRatings(source, dex?.regionalSize ?? 0) },
    gameClear: {
      ...gameClearConfig(tools),
      continueAt: home,
      music: 'mus_rg_hall_of_fame',
      // SetWarpsToRollCredits (hall_of_fame_frlg.c).
      then: { map: 'IndigoPlateau_Exterior_Frlg', x: 11, y: 6, vars: { VAR_MAP_SCENE_INDIGO_PLATEAU_EXTERIOR: 1 }, flags: ['FLAG_HIDE_MAP_NAME_POPUP'] },
    },
    flags: { ...COMMON_FLAGS, pokenav: '' },
    field: {
      ...EMPTY_GAME_CONFIG.field,
      ...commonField(tools),
      ...kanto.field,
      behaviorScripts: kantoBehaviorScripts(source),
      fieldMoveTargets: {
        FIELD_MOVE_CUT: ['cuttable_tree', 'cuttable_tree_frlg'], FIELD_MOVE_ROCK_SMASH: ['breakable_rock', 'breakable_rock_frlg'], FIELD_MOVE_STRENGTH: ['pushable_boulder', 'pushable_boulder_frlg'],
      },
      pushableGraphics: ['pushable_boulder', 'pushable_boulder_frlg'],
      surfMusic: 'mus_rg_surf',
      bikeMusic: 'mus_rg_cycling',
      // Overworld_MusicCanOverrideMapMusic (overworld.c del original).
      ownMusicSections: [...(/bool32 Overworld_MusicCanOverrideMapMusic\(u16 music\)\s*\{([\s\S]*?)\n\}/.exec(original.read('src/overworld.c'))?.[1] ?? '').matchAll(/MAPSEC_\w+/g)].map((m) => m[0]),
      flyMapTypes: ['town', 'city', 'route', 'ocean_route'],
      whiteout: whiteoutConfig(tools, { before: 'EventScript_ResetEliteFourEnd', center: 'EventScript_AfterWhiteOutHeal_Frlg', professor: 'PROF. OAK' }),
      // CutMoveRuinValleyCheck y CutMoveOpenDottedHoleDoor (field_specials.c): Corte abre la puerta de los Agujeros Punteados.
      fieldMovePuzzles: [{
        move: 'FIELD_MOVE_CUT', mapId: folder('MAP_SIX_ISLAND_RUIN_VALLEY'), positions: [[24, 25]], facing: 'up', flag: 'FLAG_USED_CUT_ON_RUIN_VALLEY_BRAILLE',
        metatiles: [{ x: 24, y: 24, metatile: metatile('METATILE_SeviiIslands67_DottedHoleDoor_Open'), impassable: false }], sound: 'se_bang',
      }],
      ...eventIslandsField(source),
      brailleInDialog: true,
      ballMachines: {
        FLDEFF_POKECENTER_HEAL: healMachine(tools, { image: 'field_effects/pokecenter_monitor_frlg.png', frameWidth: 32, frameHeight: 16, x: 128, y: 24, mode: 'flicker', glows: true }),
        // El monitor del Salón (sAnim_HofMonitorFrlg) sale cuando ya están todas las bolas.
        FLDEFF_HALL_OF_FAME_RECORD_FRLG: {
          firstBall: [117, 60], fanfare: false, countEggs: true, ballSound: 'se_ball',
          monitors: [{ image: 'field_effects/hof_monitor_frlg.png', frameWidth: 16, frameHeight: 16, x: 120, y: 25, mode: 'sequence', hold: 8, frames: [...[1, 2, 3].flatMap(() => [3, 2, 1, 0, 1, 2]), 1, 0] }],
        },
      },
      ...ambientCries(tools, []),
    },
    specials: {
      ...EMPTY_GAME_CONFIG.specials,
      ...shared,
      actions: { ...EMERALD_SPECIAL_ACTIONS, ...FIRERED_SPECIAL_ACTIONS },
      ignored: [...FIRERED_IGNORED, ...COMMON_IGNORED],
      genderedStrings: { GetPlayerBigGuyGirlString: BIG_GUY_GIRL },
      menus: {
        // CreatePCMultichoice (script_menu.c) y, con la Pokédex, el PC del PROF. OAK, que valora cómo va (CreatePCMenu del original).
        ScriptMenu_CreatePCMultichoice: {
          initial: 0,
          options: [
            { text: 'gText_SomeonesPC', unlessFlag: 'FLAG_SYS_PC_LANETTE', value: 0 },
            { text: 'gText_BillsPc', flag: 'FLAG_SYS_PC_LANETTE', value: 0 },
            { text: 'gText_PlayersPC', value: 1 },
            { text: 'gText_ProfOakSPc', flag: 'FLAG_SYS_POKEDEX_GET', value: OAK_PC },
            { text: 'gText_HallOfFame', flag: 'FLAG_SYS_GAME_CLEAR', value: 2 },
            { text: 'gText_LogOff', value: 3 },
          ],
        },
      },
      frontMetatile: { DoPCTurnOnEffect: pcOn(on, off), DoPCTurnOffEffect: pcOff(on, off) },
      demoBattles: { StartOldManTutorialBattle: kanto.oldMan },
      travelMenu: travelMenu(source),
      // Los premios del Casino, con el que solo tiene Verde Hoja.
      scrollableMultichoices: { ...shared.scrollableMultichoices, [PRIZE_LIST]: sharedPrizeMenu(source.read('src/data/script_menu.h'), source.read('src/strings.c'), source.defines) },
      scrollableLayouts: { ...shared.scrollableLayouts, [PRIZE_LIST]: { left: 12, top: 1, width: 17, height: 12, visible: 6 } },
      // DoPokemonLeagueLightingEffect (field_specials.c): las luces de las salas de la Liga.
      tileCycles: {
        DoPokemonLeagueLightingEffect: { cycle: 'elite_four', maps: { [folder('MAP_POKEMON_LEAGUE_CHAMPIONS_ROOM')]: 'champion' }, run: 'FLAG_TEMP_2', pause: 'FLAG_TEMP_5', stop: 'FLAG_TEMP_3', settle: 'FLAG_TEMP_4' },
      },
      // Sin Regalo Misterioso no hay noticias que premiar.
      constantResults: { ...shared.constantResults, WonderNews_GetRewardInfo: 0 },
    },
  };
};
