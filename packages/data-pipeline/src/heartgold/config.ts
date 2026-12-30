/** La configuración de HeartGold (`game_config.json`): la del juego de base, con lo suyo encima y sin lo que es solo de Kanto. */
import { PASSWORDS } from './passwords';
import { giftEvents } from './gifts';
import type { GameConfig, InGameTrade, LetterWildsConfig, RoamersConfig, ShakeTreesConfig, SwarmsConfig } from '@pokejs/core';
import { APRICORNS, APRICORN_SCRIPTS } from './apricorns';
import { visitedFlag } from './common';
import { readFilms } from './films';
import { readMapStage } from './mapStage';
import { readFlipCards } from './flipCards';
import { tutorialCatch } from '../lib/demoBattles';
import { readMoveTutors } from './moveTutors';
import { LOTTERY, TUTORIALS } from './translate';
import { CHAMBERS, PLAQUES, readTilePuzzles } from './tilePuzzle';
import { OUTFITS, speciesId } from './ids';
import { mapName } from './names';
import { healId, type Spawn } from './region';
import type { HeartGoldSource } from './source';
import { FIELD_SCRIPTS } from './fieldMoves';
import { ROAMER_VAR, CLOCK, badgeFlag, SHINY_FLAG } from './translate';

/** Las canciones de HeartGold, con el nombre que tienen en el juego. */
export const songId = (name: string): string => name.toLowerCase();

/** Con qué medalla se puede usar cada movimiento fuera de un combate (`sFieldMoveBadges`). Destello, sin ninguna. */
const FIELD_BADGES: Readonly<Record<string, string | null>> = {
  FIELD_MOVE_ROCK_SMASH: 'BADGE_ZEPHYR', FIELD_MOVE_CUT: 'BADGE_HIVE', FIELD_MOVE_STRENGTH: 'BADGE_PLAIN', FIELD_MOVE_SURF: 'BADGE_FOG', FIELD_MOVE_FLY: 'BADGE_STORM',
  FIELD_MOVE_WATERFALL: 'BADGE_RISING', FIELD_MOVE_ROCK_CLIMB: 'BADGE_EARTH', FIELD_MOVE_FLASH: null,
};

/** Los movimientos de fuera del combate que no tiene la base: Torbellino pide una medalla y Golpe Cabeza, ninguna. */
const OWN_MOVES: GameConfig['fieldMoves'] = {
  FIELD_MOVE_WHIRLPOOL: { move: 'whirlpool', unlockFlag: badgeFlag('BADGE_GLACIER') },
  FIELD_MOVE_HEADBUTT: { move: 'headbutt', unlockFlag: null },
  FIELD_MOVE_CHATTER: { move: 'chatter', unlockFlag: null },
};

/** Con el traje del Team Rocket no se puede volar, navegar, trepar ni escaparse (`FieldMove_Check*`). */
const OUTFIT_BLOCKS = ['FIELD_MOVE_FLY', 'FIELD_MOVE_SURF', 'FIELD_MOVE_ROCK_CLIMB', 'FIELD_MOVE_TELEPORT', 'FIELD_MOVE_DIG'];
/** Los dibujos de un traje, por postura. */
const outfitSheets = (id: string, handing: string): Readonly<Record<string, string>> => ({ normal: id, running: `${id}_running`, field_move: `${id}_field_move`, handing });

/** El tipo de cada gimnasio, por su ciudad (lo que comenta el Pokémon que acompaña). */
const GYMS: Readonly<Record<string, string>> = {
  MAPSEC_VIOLET_CITY: 'flying', MAPSEC_AZALEA_TOWN: 'bug', MAPSEC_GOLDENROD_CITY: 'normal', MAPSEC_ECRUTEAK_CITY: 'ghost', MAPSEC_CIANWOOD_CITY: 'fighting', MAPSEC_OLIVINE_CITY: 'steel',
  MAPSEC_MAHOGANY_TOWN: 'ice', MAPSEC_BLACKTHORN_CITY: 'dragon', MAPSEC_PEWTER_CITY: 'rock', MAPSEC_CERULEAN_CITY: 'water', MAPSEC_VERMILION_CITY: 'electric', MAPSEC_CELADON_CITY: 'grass',
  MAPSEC_FUCHSIA_CITY: 'poison', MAPSEC_SAFFRON_CITY: 'psychic', MAPSEC_SEAFOAM_ISLANDS: 'fire', MAPSEC_VIRIDIAN_CITY: 'normal',
};

/** Hasta qué nivel conviene llegar con cada medalla (para la función opcional que lo limita): el del Pokémon más fuerte del líder siguiente. */
const CAPS = [13, 17, 19, 25, 31, 35, 34, 41] as const;

/** Lo que solo tiene Rojo Fuego. Las explicaciones del menú START no caben con las ocho opciones de Johto. */
const KANTO_ONLY = ['coach', 'sideServices', 'dossier', 'lessons', 'help', 'recap', 'trainerTower', 'ferry', 'departingShip', 'fanClub', 'ghosts', 'bagCases', 'speechColors', 'startMenuNotes'] as const;

/** Los Pokémon que corren por el mapa y qué rutas tocan con cuáles (field_roamer.c). */
export const readRoamers = (source: HeartGoldSource): RoamersConfig => {
  const text = source.text('src/field_roamer.c');
  const block = (name: string): string => new RegExp(`${name}\\[ROAMER_LOC_COUNT\\] = \\{([\\s\\S]*?)\\n\\};`).exec(text)?.[1] ?? '';
  const maps = [...block('sRoamerLocations').matchAll(/MAP_\w+/g)].map((m) => mapName(m[0]));
  const byCode = new Map(maps.map((m) => [m.replace('Route', ''), m]));
  const near = [...block('sRoamerAdjacencyTable').matchAll(/\{\s*\d+,\s*\{([^}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/ROAMER_LOC_R(\d+)/g)].flatMap((r) => byCode.get(r[1] ?? '') ?? []));
  const mon = (species: string, level: number, is: number): RoamersConfig['candidates'][number] => ({ species, level, when: { variable: ROAMER_VAR, is } } as RoamersConfig['candidates'][number]);
  return { candidates: [mon('raikou', 40, 0), mon('entei', 40, 1), mon('latias', 35, 2), mon('latios', 35, 3)], locationSets: maps.map((map, i) => [map, ...(near[i] ?? [])]), encounterOdds: 4, otherSetOdds: 16, max: 4 };
};

/** El piso de cada mapa por el que se entra en un ascensor (`MapNumToFloorNo`). */
export const elevatorFloors = (source: HeartGoldSource): Readonly<Record<string, number>> => {
  const body = /int MapNumToFloorNo\(int mapId\) \{([\s\S]*?)\n\}/.exec(source.text('src/field/script_menu.c'))?.[1] ?? '';
  return Object.fromEntries([...body.matchAll(/case (MAP_\w+):\s*return (\d+);/g)].map((m) => [mapName(m[1] ?? ''), Number(m[2])]));
};

export interface ConfigParts {
  readonly source: HeartGoldSource;
  readonly spawns: readonly Spawn[];
  /** El nombre y la zona de cada mapa, por su constante. */
  readonly place: (constant: string) => { readonly name: string; readonly section: string };
  readonly sections: readonly string[];
  readonly trades: readonly InGameTrade[];
  readonly dexSize: number;
  /** Los árboles de Golpe Cabeza. */
  readonly shakeTrees: ShakeTreesConfig;
  /** Los mapas de Kanto, donde los combates suenan distinto. */
  readonly kantoMaps: readonly string[];
  /** Las apariciones masivas y las letras de los Unown salvajes. */
  readonly swarms: SwarmsConfig | undefined;
  readonly letterWilds: LetterWildsConfig;
  /** Las tarjetas de rascar, si el decompilado las trae. */
  readonly scratchCards: GameConfig['scratchCards'] | undefined;
  /** Cómo se llaman el chico y la chica cuando no son quien juega. */
  readonly friends: readonly string[];
}

/** Los tutoriales de captura (BattleSetup_New_Tutorial): los da el chico o la chica, quien no sea el jugador, con su Marill. */
export const readTutorial = (source: HeartGoldSource, friends: readonly string[]): GameConfig['specials']['demoBattles'] => {
  const setup = /BattleSetup_New_Tutorial\([^)]*\) \{([\s\S]*?)\n\}/.exec(source.exists('src/battle/battle_setup.c') ? source.text('src/battle/battle_setup.c') : '')?.[1] ?? '';
  const [own, foe] = [...setup.matchAll(/CreateMon\(\w+, (SPECIES_\w+), (\d+)/g)].map((m) => ({ species: speciesId(m[1] ?? ''), level: Number(m[2]), gender: 'male' as const }));
  if (!own || !foe) return {};
  // Primero golpea y luego lanza la bola, como en el de Hoenn.
  const catching = tutorialCatch(['poke_ball']);
  return Object.fromEntries(TUTORIALS.map((name, i) => {
    const girl = i === 0;
    return [name, {
      ...catching, name: (friends[girl ? 1 : 0] ?? '').toUpperCase(), gender: girl ? 'female' : 'male', back: girl ? 'lyra' : 'ethan', party: [own], foe,
      turns: [{ kind: 'fight', move: 0 }, ...catching.turns], transition: 'slice', prompt: `catchingTutorial.${girl ? 'girl' : 'boy'}`,
    }];
  }));
};

/** Una configuración de la que se sacan campos sueltos. */
type Loose = Record<string, unknown> & GameConfig;

/** La configuración entera. `base`: la del juego del que se parte. */
export const gameConfig = (base: GameConfig, { source, spawns, place, sections, trades, dexSize, shakeTrees, kantoMaps, swarms, letterWilds, friends, scratchCards }: ConfigParts): GameConfig => {
  const home = healId(spawns[0] ?? { outside: 'MAP_NEW_BARK' });
  const rest = Object.fromEntries(Object.entries(base).filter(([key]) => !(KANTO_ONLY as readonly string[]).includes(key))) as Loose;
  const { specials, field, followers, fieldMoves, rematch } = base as Loose;
  return {
    ...rest,
    starters: ['SPECIES_CHIKORITA', 'SPECIES_CYNDAQUIL', 'SPECIES_TOTODILE'],
    rivalName: { male: 'SILVER', female: 'SILVER' },
    playerHome: { male: home, female: home },
    newGamePcItems: [],
    // Los movimientos que enseña alguien son los suyos, no los del juego del que se parte.
    ...readMoveTutors(source),
    // En sus guiones la pregunta va aparte del texto.
    askAfterText: true,
    audio: {
      ...base.audio, wildBattle: 'seq_gs_vs_norapoke',
      legendaryBattle: {
        default: 'seq_gs_vs_norapoke',
        bySpecies: { raikou: 'seq_gs_vs_raikou', entei: 'seq_gs_vs_entei', suicune: 'seq_gs_vs_suicune', ho_oh: 'seq_gs_vs_houou', lugia: 'seq_gs_vs_lugia', groudon: 'seq_gs_vs_kodai', kyogre: 'seq_gs_vs_kodai', rayquaza: 'seq_gs_vs_kodai' },
      },
      // BattleSetup_GetWildBattleMusic: desde que se llega a Ciudad Carmín.
      regionalBattle: { flag: visitedFlag('HEAL_LOCATION_VERMILION'), maps: kantoMaps, themes: { seq_gs_vs_norapoke: 'seq_gs_vs_norapoke_kanto', seq_gs_vs_trainer: 'seq_gs_vs_trainer_kanto' } },
      wildVictory: 'seq_gs_win2', trainerVictory: 'seq_gs_win1', caught: 'seq_gs_win2', caughtIntro: 'seq_me_pokeget', obtainItem: 'seq_me_item', heal: 'seq_me_asa',
      evolutionIntro: 'seq_gs_shinka', evolution: 'seq_gs_shinka', evolved: 'seq_me_shinkaome', levelUp: 'seq_me_lvup',
    } as unknown as GameConfig['audio'],
    // Para obedecer cuentan las ocho de Johto.
    flags: { ...base.flags, badges: Array.from({ length: 8 }, (_, i) => badgeFlag(String(i))) },
    fieldMoves: { ...Object.fromEntries(Object.entries(fieldMoves).map(([id, move]) => [id, id in FIELD_BADGES ? { ...move, unlockFlag: FIELD_BADGES[id] ? badgeFlag(FIELD_BADGES[id]) : null } : { ...move, ...(id === 'FIELD_MOVE_DIVE' ? { unlockFlag: null } : {}) }])), ...OWN_MOVES } as GameConfig['fieldMoves'],
    shakeTrees, voiceCry: { species: 'chatot', script: FIELD_SCRIPTS.voice },
    // En la ficha salen también las ocho de Kanto.
    trainerCard: { starFlags: ['FLAG_SYS_GAME_CLEAR'], nationalStar: true, badges: Array.from({ length: 16 }, (_, i) => badgeFlag(String(i))) } as GameConfig['trainerCard'],
    ...(scratchCards ? { scratchCards } : {}), tilePuzzle: readTilePuzzles(source), plaques: PLAQUES, swarms, letterWilds,
    // Un número nuevo cada día; los premios los da el guion.
    lottery: { lowVar: LOTTERY, highVar: `${LOTTERY}_HIGH`, prizes: [] },
    // Las frases de moda, que en Hoenn enseña uno de los de Malvalona.
    rotatingNpc: { ...base.rotatingNpc, specials: { ...base.rotatingNpc.specials, HipsterTryTeachWord: 'hipster_teach_word' } },
    playerPics: { male: 'trainers/ethan.png', female: 'trainers/lyra.png' },
    inGameTrades: trades,
    // La tragaperras de Rojo Fuego es de su Casino; aquí se juega a levantar cartas, y en el monedero caben más fichas.
    gameCorner: base.gameCorner && (({ lineSlots: _own, ...shared }) => ({ ...shared, flipCards: readFlipCards(source) }))(base.gameCorner),
    maxCoins: 50000,
    region: 'REGION_JOHTO',
    // De 4 a 10, la mañana; hasta las 20, el día; después, la noche.
    timesOfDay: { morning: [4, 10], day: [10, 19], evening: [19, 20], night: [20, 4] } as GameConfig['timesOfDay'],
    field: {
      spotReactions: CHAMBERS,
      ...field, surfUnderBridges: true,
      // Lo que se pregunta ante un remolino o un árbol, y cómo suenan (SEQ_SE_DP_FW463 y SEQ_SE_GS_ZUTUKI).
      scripts: { ...field.scripts, whirlpool: FIELD_SCRIPTS.whirlpool, shakeTree: FIELD_SCRIPTS.headbutt, collection: APRICORN_SCRIPTS.box }, whirlpoolSound: 'seq_se_dp_fw463', shakeTreeSound: 'seq_se_gs_zutuki',
      behaviorScripts: Object.fromEntries(Object.entries(field.behaviorScripts ?? {}).filter(([, b]) => !b.script.startsWith('CableClub_'))),
      surfMusic: 'seq_gs_naminori', bikeMusic: 'seq_gs_bicycle',
      flyDestinations: spawns.filter((s) => s.fly).map((s) => ({ name: place(s.outside).name, section: place(s.outside).section, visitedFlag: visitedFlag(healId(s)), healLocation: healId(s) })),
      ownMusicSections: [], whiteout: { cutscene: field.whiteout?.cutscene }, fieldMovePuzzles: [], stepPuzzles: [], flaggedIce: undefined, trashCans: undefined, teleporter: undefined, escalator: undefined,
    } as unknown as GameConfig['field'],
    regionalDexSize: dexSize,
    pokedex: { ...base.pokedex, regionalName: 'JOHTO', regionalSize: dexSize },
    specials: {
      ...specials, actions: { ...specials.actions, [FIELD_SCRIPTS.fall]: 'wild.shake_tree', OpenTilePuzzle: 'tile_puzzle.open', PlayScratchCards: 'scratch_cards.play', ShowPlaque: 'plaque.show', [CLOCK.weekday]: 'clock.weekday', [CLOCK.hour]: 'clock.hour', CountRatedRegional: 'pokedex.rated_regional', CountRatedNational: 'pokedex.rated_national', TakePhoto: 'photos.take', PhotoAlbumIsFull: 'photos.full', CountSeals: 'seals.count', GiveSeals: 'seals.give', GiveRandomSeals: 'seals.give_random', BufferSealName: 'seals.name', LeaveSafariAreas: 'safari_areas.leave', CheckAreaObject: 'safari_areas.check', PlaceAreaObject: 'safari_areas.place', BufferAreaObjectName: 'safari_areas.name', GetAreaObjectInFront: 'safari_areas.front', RemoveAreaObject: 'safari_areas.remove', CustomizeSafariAreas: 'safari_areas.customize', CheckSafariTest: 'safari_areas.passed', WaitForSafariCall: 'safari_areas.wait', TakeSafariNews: 'safari_areas.news', RideMachine: 'machine.ride', MoveMachine: 'machine.move', PreparePhoneCall: 'phone.prepare', GetPhoneBoxSpace: 'phone.box_space', RadioMusicIsPlaying: 'radio.playing', SavingsBox: 'savings.box', BankTransaction: 'savings.move', PeekMomGift: 'savings.gift', PopMomGift: 'savings.collect', [APRICORN_SCRIPTS.look]: 'items.look', [APRICORN_SCRIPTS.choose]: 'items.choose', [APRICORN_SCRIPTS.total]: 'items.total', StartBugContest: 'catch_contest.start', EndBugContest: 'catch_contest.end', JudgeBugContest: 'catch_contest.judge', GetBugContestEntry: 'catch_contest.entry', IsBugContestantRegistered: 'catch_contest.entered', GetBugContestTimeLeft: 'catch_contest.time_left', BufferBugContestMon: 'catch_contest.mon_name', NameBugContestMon: 'catch_contest.rename', GetFirstAbleMon: 'party.first_able', GetPlayerLook: 'player.look_state', RefreshPlayerLook: 'player.refresh_look', PlayFilm: 'film.play', ShowMapEffect: 'map_effect.show', HideMapEffect: 'map_effect.hide', PanCameraTo: 'camera.pan_to', PlaceCameraObject: 'camera.place', DescendObject: 'object.descend' },
      collection: APRICORNS,
      // Encender el PC cambia una casilla del suelo, que aquí va dibujado en el mapa.
      ignored: [...specials.ignored ?? [], 'DoPCTurnOnEffect', 'DoPCTurnOffEffect'], frontMetatile: {}, mapLocalIds: {}, demoBattles: readTutorial(source, friends), tileCycles: {}, flagSpecials: {}, travelMenu: undefined,
      continueAt: { AccessHallOfFamePC: 'EventScript_PCMainMenu' },
    } as unknown as GameConfig['specials'],
    // El Pokémon que va el primero acompaña al jugador, como en HeartGold.
    features: { ...(base.features ?? {}), 'mapPreview.enabled': false, 'followers.enabled': true, 'fieldMoves.rockClimb': true, 'encounters.byTime': true, 'shiny.alwaysFlag': SHINY_FLAG } as GameConfig['features'],
    mapPreviews: [],
    followers: { ...followers, scenes: true, gymMusic: ['seq_gs_gym'], gymTypes: GYMS, mapSections: sections, conditional: (followers?.conditional ?? []).filter((c) => !JSON.stringify(c).includes('"map_section"')) } as GameConfig['followers'],
    caps: {
      level: [...CAPS.map((value, i) => ({ flag: badgeFlag(String(i)), value })), { flag: 'FLAG_IS_CHAMPION', value: 50 }], evs: base.caps?.evs ?? [],
    } as GameConfig['caps'],
    rematch: { ...rematch, entries: [], seeker: undefined } as unknown as GameConfig['rematch'],
    elevator: base.elevator ? { ...base.elevator, floorOfMap: elevatorFloors(source), menuPositionOfMap: {} } : undefined,
    roamers: readRoamers(source),
    eventTickets: [],
    specialEvents: giftEvents(),
    passwords: PASSWORDS,
    films: readFilms(source),
    mapStage: readMapStage(source),
    outfits: Object.entries(OUTFITS).map(([id, { flag, state, male, female, handing }]) => ({
      flag, state, sprites: { male: outfitSheets(male, handing.male), female: outfitSheets(female, handing.female) }, ...(id === 'ROCKET' ? { blocks: OUTFIT_BLOCKS } : {}),
    })),
    playerGraphics: { standing: { male: 'hero', female: 'heroine' }, decorating: { male: 'hero', female: 'heroine' } },
    battleScenes: { scenes: { ...base.battleScenes?.scenes, will: 'lorelei', koga: 'agatha', bruno: 'bruno', karen: 'agatha', lance: 'lance' }, legendaries: [], maps: {} } as GameConfig['battleScenes'],
    gameClear: {
      ...base.gameClear, continueAt: { male: home, female: home }, music: 'seq_gs_e_dendouiri',
      then: { map: mapName('MAP_NEW_BARK_PLAYER_HOUSE_2F'), x: 6, y: 6, vars: {}, flags: [] },
    } as unknown as GameConfig['gameClear'],
  } as GameConfig;
};
