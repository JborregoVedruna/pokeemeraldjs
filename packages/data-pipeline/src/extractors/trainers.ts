import { startingStatusesOf } from '../lib/startingStatuses';
import { trainerSlides } from '../lib/trainerSlides';
import type { TowerFloorData, TowerFloorKind, TrainerTowerData } from '@pokejs/core';
import { readApprentice } from '../lib/apprentice';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HealLocation, MoveId, Nature, PoolTag, SpeciesId, Trainer, TrainerPool, TrainerAiFlag, TrainerId, TrainerPokemonTemplate } from '@pokejs/core';
import { hillTrainerId, readFacilityClasses, readTowerChallenges, readTowerFloors, readTrainerHill } from '../lib/trainerHill';
import { readFrontierRosters } from '../lib/frontier';
import { approachMusic, trainerMusic, type ClassMusic } from '../lib/trainerMusic';
import { objectEventGfxIds } from '../lib/objectEvents';
import { moveAliases } from '../lib/names';
import { INITIAL_SCOPE, SOURCE_PATHS } from '../config';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { encodeRgba, readChunks, repalette } from '../lib/png';
import { pngPalette } from '../lib/gbaGraphics';
import { composeBg, readTiles } from '../lib/introMovie';

/** Los nombres de ahora de los movimientos, una vez por decompilado. */
const moveNames = new WeakMap<ExtractContext['source'], ReadonlyMap<string, string>>();

/** El nombre de ahora de un movimiento: los entrenadores de Kanto usan a veces el antiguo (`MOVE_FAINT_ATTACK`). */
const currentMove = (source: ExtractContext['source'], move: string): string => {
  const names = moveNames.get(source) ?? moveAliases(source.read('include/constants/moves.h'));
  moveNames.set(source, names);
  return names.get(move) ?? move;
};

/** "Check Bad Move" -> AI_FLAG_CHECK_BAD_MOVE simplificado. "Basic Trainer" agrupa los tres básicos. */
const AI_FLAGS: Readonly<Record<string, readonly TrainerAiFlag[]>> = {
  'check bad move': ['check_bad_move'],
  'try to faint': ['try_to_faint'],
  'check viability': ['check_viability'],
  'basic trainer': ['check_bad_move', 'try_to_faint', 'check_viability'],
  'force setup first turn': ['force_setup_first_turn'],
  risky: ['risky'],
  'smart switching': ['smart_switching'],
  'try to 2hko': ['try_to_2hko'],
  'prefer baton pass': ['prefer_baton_pass'],
  'hp aware': ['hp_aware'],
  'powerful status': ['powerful_status'],
  'negate unaware': ['negate_unaware'],
  'will suicide': ['will_suicide'],
  'prefer status moves': ['prefer_status_moves'],
  stall: ['stall'],
  'ace pokemon': ['ace_pokemon'],
  'double ace pokemon': ['double_ace_pokemon'],
  'sequence switching': ['sequence_switching'],
  conservative: ['conservative'],
  'prefer highest damage move': ['prefer_highest_damage_move'],
  'randomize party indices': ['randomize_party_indices'],
  omniscient: ['omniscient'],
  'ability omniscience': ['ability_omniscience'],
  'item omniscience': ['item_omniscience'],
  'move omniscience': ['move_omniscience'],
  'weigh ability prediction': ['weigh_ability_prediction'],
  'assume stab': ['assume_stab'],
  'assume status moves': ['assume_status_moves'],
  'predict switch': ['predict_switch'],
  'predict incoming mon': ['predict_incoming_mon'],
  'predict move': ['predict_move'],
  'smart mon choices': ['smart_mon_choices'],
  'randomize switchin': ['randomize_switchin'],
  'pp stall prevention': ['pp_stall_prevention'],
  'smart tera': ['smart_tera'],
  'attacks partner': ['attacks_partner'],
  'know opponent party': ['know_opponent_party'],
  'deep partner thinking': ['deep_partner_thinking'],
  'smart trainer': ['check_bad_move', 'try_to_faint', 'check_viability', 'omniscient', 'smart_switching', 'smart_mon_choices', 'pp_stall_prevention', 'smart_tera', 'randomize_switchin'],
  prediction: ['predict_switch', 'predict_incoming_mon', 'predict_move'],
  assumptions: ['assume_stab', 'assume_status_moves', 'weigh_ability_prediction'],
};

/** La constante que sale de un nombre de trainers.party. */
const constant = (prefix: string, text: string): string =>
  `${prefix}${text.trim().toUpperCase().replace(/[♂]/g, '_M').replace(/[♀]/g, '_F').replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;

/**
 * Entrenadores que aparecen en los scripts de los mapas incluidos
 * (src/data/trainers.party) -> trainers.json, con su sprite frontal.
 * También exporta heal_locations.json (dónde se reaparece tras perder).
 * Va antes que species/moves: declara las especies y movimientos de los equipos.
 */
const stripCComments = (text: string): string => text.replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

/** El fichero con los scripts de entrenadores que no están en el de su mapa. */
export const SHARED_TRAINER_SCRIPTS = { emerald: 'data/scripts/gabby_and_ty.inc', firered: 'data/scripts/trainers_frlg.inc' } as const;

export const trainersExtractor: Extractor = {
  name: 'trainers',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const warnings: string[] = [];
    const root = ctx.source.root;

    // 1) Qué entrenadores se usan: los trainerbattle* de los scripts de los mapas incluidos.
    const wanted = new Set<string>();
    // También los de los scripts comunes: Gabby y Ty o, en Kanto, casi todos los entrenadores de las rutas.
    const files = [...INITIAL_SCOPE.maps.map((map) => join(root, SOURCE_PATHS.mapsDir, map, 'scripts.inc')), join(root, SHARED_TRAINER_SCRIPTS[ctx.source.version])];
    for (const file of files) {
      if (!existsSync(file)) continue;
      // trainerbattle_lavaridge lleva delante el local id del entrenador.
      for (const m of readFileSync(file, 'utf8').matchAll(/(?:trainerbattle\w*|multi_2_vs_\d)\s+(?:LOCALID_\w+\s*,\s*)?(TRAINER_\w+)(?:\s*,[^\n]*?(TRAINER_\w+))?/g)) {
        if (m[1]) wanted.add(m[1]);
        if (m[2] && m[2] !== 'TRAINER_NONE') wanted.add(m[2]);
      }
    }

    // Los equipos de revancha de los que están: gRematchTable (trainerbattle_rematch lucha contra ellos) o, en Kanto, los del Buscapelea
    // (sRematches de vs_seeker.c, que expansion no conserva).
    const kanto = ctx.source.version === 'firered';
    const rematches = ctx.original
      ? [...ctx.original.read('src/vs_seeker.c').matchAll(/\{\s*\{([^}]*)\},\s*MAP\(MAP_\w+\)\s*\}/g)]
      : [...ctx.source.read('src/battle_setup.c').matchAll(/\[REMATCH_\w+\]\s*=\s*REMATCH\(([^)]*)\)/g)];
    for (const m of rematches) {
      const ids = (m[1] ?? '').split(',').map((a) => a.trim()).filter((a) => a.startsWith('TRAINER_'));
      if (ids[0] && wanted.has(ids[0])) for (const id of ids) wanted.add(id);
    }

    // Los Ases del Frente (gFrontierBrainInfo): su ficha (nombre, clase, retrato, música); su equipo va en frontier.json.
    if (!kanto) for (const m of ctx.source.read('src/frontier_util.c').matchAll(/\.trainerId\s*=\s*(TRAINER_\w+)/g)) if (m[1]) wanted.add(m[1]);

    // 2) Clases: nombre visible y dinero base (gTrainerClasses en battle_main.c).
    const classes = new Map<string, { name: string; money: number; ball: string }>();
    for (const m of ctx.source.read('src/battle_main.c').matchAll(/\[(TRAINER_CLASS_\w+)\]\s*=\s*\{\s*_\("([^"]*)"\)(?:\s*,\s*(\d+))?([^}]*)\}/g)) {
      // B_TRAINER_CLASS_POKE_BALLS (8.ª generación en adelante: la primera opción).
      if (m[1]) classes.set(m[1], { name: (m[2] ?? '').replace('{PKMN}', 'POKéMON'), money: Number(m[3] ?? 0) || 5, ball: (/BALL_([A-Z]+)/.exec((m[4] ?? '').replace(/B_TRAINER_CLASS_POKE_BALLS/g, ''))?.[1] ?? 'POKE').toLowerCase() });
    }
    // Sprites: TRAINER_PIC_X -> gTrainerFrontPic_Y -> png.
    const picsSource = ctx.source.read('src/data/graphics/trainers.h');
    const picFiles = new Map<string, string>();
    for (const m of picsSource.matchAll(/(gTrainerFrontPic_\w+)\[\]\s*=\s*INCGFX_U32\("([^"]+\.png)"/g)) if (m[1] && m[2]) picFiles.set(m[1], m[2]);
    const picOf = new Map<string, string>();
    // Sprites de espaldas (TRAINER_BACK_PIC): los de los compañeros de los combates con pareja.
    const backFiles = new Map<string, string>();
    for (const m of picsSource.matchAll(/(gTrainerBackPic_\w+)\[\]\s*=\s*INCGFX_U8\("([^"]+\.png)"/g)) if (m[1] && m[2]) backFiles.set(m[1], m[2]);
    const backOf = new Map<string, string>();
    for (const m of picsSource.matchAll(/\[(TRAINER_PIC_\w+)\]\s*=\s*\{[^}]*?\.backPic\s*=\s*TRAINER_BACK_PIC\(\s*\d+\s*,\s*(gTrainerBackPic_\w+)/g)) {
      const file = m[2] ? backFiles.get(m[2]) : undefined;
      if (m[1] && file) backOf.set(m[1], file);
    }
    for (const m of picsSource.matchAll(/\[(TRAINER_PIC_\w+)\]\s*=\s*\{\s*\.frontPic\s*=\s*TRAINER_FRONT_PIC\((gTrainerFrontPic_\w+)/g)) {
      const file = m[2] ? picFiles.get(m[2]) : undefined;
      if (m[1] && file) picOf.set(m[1], file);
    }

    // mugshotCoords y mugshotRotation (los tres últimos de TRAINER_FRONT_PIC).
    const mugshotOf = new Map<string, { x: number; y: number; scale: number }>();
    for (const m of picsSource.matchAll(/\[(TRAINER_PIC_\w+)\]\s*=\s*\{\s*\.frontPic\s*=\s*TRAINER_FRONT_PIC\(\w+,\s*\w+,\s*(-?\d+)(?:,\s*(-?\d+))?(?:,\s*(0x[0-9A-Fa-f]+|\d+))?/g))
      mugshotOf.set(m[1] ?? '', { x: Number(m[2]), y: Number(m[3] ?? 0), scale: Number(m[4] ?? 0x200) });

    // 3) trainers.party
    const blocks = parseParty(ctx.source.read(kanto ? 'src/data/trainers_frlg.party' : SOURCE_PATHS.trainersParty));
    const music = trainerMusic(ctx);
    const approach = approachMusic(ctx.source);
    // GetBattleBGM: WALLY es de la clase del rival, pero lleva la de cualquier entrenador.
    const wally = /gText_BattleWallyName\[\]\s*=\s*_\("([^"]*)"\)/.exec(ctx.source.read('src/battle_message.c'))?.[1];
    const trainers: Trainer[] = [];
    // Los compañeros (src/data/battle_partners.party, PARTNER_*): mismo formato, con su sprite de espaldas.
    const partnersFile = join(root, 'src/data/battle_partners.party');
    const partnerBlocks = !kanto && existsSync(partnersFile) ? parseParty(readFileSync(partnersFile, 'utf8')) : new Map<string, PartyBlock>();
    const partners: Trainer[] = [];
    const jobs: { id: string; block: PartyBlock | undefined; list: Trainer[]; partner: boolean }[] = [
      ...[...wanted].sort().map((id) => ({ id, block: blocks.get(id), list: trainers, partner: false })),
      ...[...partnerBlocks.keys()].filter((id) => id !== 'PARTNER_NONE').sort().map((id) => ({ id, block: partnerBlocks.get(id), list: partners, partner: true })),
    ];
    for (const { id, block, list, partner } of jobs) {
      if (!block) {
        warnings.push(`${id}: no está en trainers.party`);
        continue;
      }
      const field = (name: string): string | undefined => block.fields.get(name.toLowerCase());
      const trainerClass = constant('TRAINER_CLASS_', field('Class') ?? 'Pkmn Trainer 1');
      const pic = constant('TRAINER_PIC_', field('Pic') ?? '');
      const style = field('Music')?.trim().toLowerCase().replace(/\s+/g, '_');
      const name = field('Name') ?? '';
      const partyOf = (b: PartyBlock): TrainerPokemonTemplate[] => {
        const list = b.mons.map((lines) => parseMon(lines, ctx, warnings, id));
        for (const mon of list) ctx.state.requiredSpecies.add(constant('SPECIES_', mon.speciesId));
        return list;
      };
      const itemsOf = (b: PartyBlock): never[] => (b.fields.get('items') ?? '').split('/').map((x) => x.trim()).filter(Boolean).map((x) => constant('', x).toLowerCase() as never);
      const aiOf = (b: PartyBlock): TrainerAiFlag[] => [...new Set((b.fields.get('ai') ?? '').split('/').flatMap((a) => AI_FLAGS[a.trim().toLowerCase()] ?? []))];
      const poolOf = (b: PartyBlock): { pool?: TrainerPool } => {
        const size = Number(b.fields.get('party size') ?? 0);
        const name = (key: string): string => (b.fields.get(key) ?? '').trim().toLowerCase().replace(/\s+/g, '_');
        if (!size) return {};
        return {
          pool: {
            size,
            ...(name('pool rules') ? { rules: name('pool rules') as NonNullable<TrainerPool['rules']> } : {}),
            ...(name('pool pick functions') === 'lowest' ? { pick: 'lowest' as const } : {}),
            ...(name('pool prune') === 'random_tag' ? { prune: 'random_tag' as const } : {}),
          },
        };
      };
      const isDouble = (b: PartyBlock): boolean => (b.fields.get('double battle') ?? 'no').toLowerCase() === 'yes' || /^doubles?$/i.test(b.fields.get('battle type') ?? '');
      const party = partyOf(block);
      const others = Object.fromEntries((block.others ?? []).map((b) => [(b.fields.get('difficulty') ?? 'normal').toLowerCase(), { party: partyOf(b), items: itemsOf(b), aiFlags: aiOf(b), doubleBattle: isDouble(b), ...startingStatusesOf(b.fields.get('starting status')), ...poolOf(b) }]));

      let sprite = '';
      const png = picOf.get(pic);
      if (png && existsSync(join(root, png))) {
        const bytes = readFileSync(join(root, png));
        const plte = readChunks(bytes).find((c) => c.type === 'PLTE');
        const colors = plte ? Array.from({ length: plte.data.length / 3 }, (_, i) => [plte.data[i * 3] ?? 0, plte.data[i * 3 + 1] ?? 0, plte.data[i * 3 + 2] ?? 0] as const) : [];
        sprite = `trainers/${pic.replace(/^TRAINER_PIC_/, '').toLowerCase()}.png`;
        writeBinary(join(ctx.assetsDir, sprite), colors.length > 0 ? repalette(bytes, colors) : bytes);
      } else warnings.push(`${id}: sprite ${pic} no encontrado`);
      // Espaldas de los compañeros: con la paleta de su sprite frontal (gTrainerPalette_*), 64×64 por fotograma.
      let backSprite = '';
      const back = backOf.get(pic);
      if (partner && back && png && existsSync(join(root, back)) && existsSync(join(root, png))) backSprite = saveBack(ctx, pic, back, png);

      list.push({
        id: id as TrainerId,
        trainerClass: classes.get(trainerClass)?.name ?? trainerClass,
        // El rival de Rojo Fuego se llama como diga el jugador (BattleStringExpandPlaceholders, B_TXT_TRAINER1_NAME).
        name: /^TRAINER_CLASS_(RIVAL_\w+|CHAMPION)_FRLG$/.test(trainerClass) ? '{RIVAL}' : name,
        gender: (field('Gender') ?? 'male').toLowerCase() === 'female' ? 'female' : 'male',
        party,
        items: itemsOf(block),
        aiFlags: aiOf(block),
        doubleBattle: isDouble(block),
        ...startingStatusesOf(field('Starting Status')),
        ...poolOf(block),
        ...(Object.keys(others).length > 0 ? { difficulties: others } : {}),
        baseReward: classes.get(trainerClass)?.money ?? 5,
        ...((classes.get(trainerClass)?.ball ?? 'poke') !== 'poke' ? { ball: `${classes.get(trainerClass)?.ball}_ball` } : {}),
        sprite,
        introText: null,
        defeatText: null,
        encounterMusic: style ? approach.get(style) ?? null : null,
        battleMusic: (name === wally ? undefined : music.battle.byClass.get(trainerClass)) ?? music.battle.usual,
        // Al ganar, si no es la general de game_config.json.
        ...(music.victory.byClass.has(trainerClass) && music.victory.byClass.get(trainerClass) !== music.victory.usual ? { victoryMusic: music.victory.byClass.get(trainerClass) ?? '' } : {}),
        ...((field('Multi Party') ?? '').toLowerCase() === 'half' ? { multiHalfParty: true } : {}),
        ...(backSprite ? { backSprite } : {}),
        ...(field('Mugshot') ? { mugshot: { color: (field('Mugshot') ?? '').trim().toLowerCase(), ...(mugshotOf.get(pic) ?? { x: 0, y: 0, scale: 0x200 }) } } : {}),
      });
    }
    const out = join(ctx.dataDir, 'trainers.json');
    writeJson(out, trainers);
    const partnersOut = join(ctx.dataDir, 'battle_partners.json');
    writeJson(partnersOut, partners);
    // Lo que dicen en mitad del combate: en expansion no hay ninguna puesta, pero así salen las que se escriban.
    const slidesOut = join(ctx.dataDir, 'trainer_slides-en.json');
    writeJson(slidesOut, trainerSlides(ctx.source.read('src/trainer_slide.c')));
    // Las instalaciones de cada juego: la Torre Entrenador, o la Colina y el Frente.
    const facilities: readonly (readonly [string, () => unknown])[] = kanto
      ? [['trainer_tower.json', () => trainerTowerData(ctx, classes, picOf)]]
      : [['trainer_hill.json', () => trainerHillData(ctx, classes, picOf)], ['frontier.json', () => frontierData(ctx, classes, picOf, music.battle)]];
    const facilitiesOut = facilities.map(([file, data]) => {
      const path = join(ctx.dataDir, file);
      writeJson(path, data());
      return path;
    });

    // 4) heal_locations.json: dónde se reaparece (respawn_map + respawn_x/y, o delante de la enfermera).
    const heal = JSON.parse(ctx.source.read('src/data/heal_locations.json')) as {
      heal_locations: { id: string; map: string; x: number; y: number; respawn_map?: string; respawn_npc?: string; respawn_x?: number; respawn_y?: number }[];
    };
    const folderOf = new Map<string, string>();
    const npcAt = new Map<string, { x: number; y: number }>();
    for (const folder of INITIAL_SCOPE.maps) {
      const raw = JSON.parse(readFileSync(join(root, SOURCE_PATHS.mapsDir, folder, 'map.json'), 'utf8')) as {
        id: string;
        object_events?: { local_id?: string; x: number; y: number }[];
      };
      folderOf.set(raw.id, folder);
      for (const o of raw.object_events ?? []) if (o.local_id) npcAt.set(`${folder}:${o.local_id}`, { x: o.x, y: o.y });
    }
    const healLocations: HealLocation[] = [];
    // IsLastHealLocationPlayerHouse (heal_location.c): las de la casa del jugador.
    const homes = new Set(/bool32 IsLastHealLocationPlayerHouse\(\)\s*\{([\s\S]*?)\n\}/.exec(ctx.source.read('src/heal_location.c').replace(/\r/g, ''))?.[1]?.match(/HEAL_LOCATION_\w+/g) ?? []);
    for (const h of heal.heal_locations) {
      const flyFolder = folderOf.get(h.map);
      const fly = flyFolder ? { fly: { mapId: flyFolder, x: h.x, y: h.y } } : {};
      const respawnFolder = h.respawn_map ? folderOf.get(h.respawn_map) : undefined;
      if (respawnFolder && h.respawn_x !== undefined && h.respawn_y !== undefined) {
        const home = homes.has(h.id) ? { home: true as const } : {};
        healLocations.push({ id: h.id, mapId: respawnFolder, x: h.respawn_x, y: h.respawn_y, ...home, ...(h.respawn_npc ? { healer: h.respawn_npc } : {}), ...fly });
        continue;
      }
      // Centros Pokémon: delante del mostrador (dos casillas por debajo de la enfermera, mirando hacia ella).
      const nurse = respawnFolder && h.respawn_npc ? npcAt.get(`${respawnFolder}:${h.respawn_npc}`) : undefined;
      if (respawnFolder && nurse) {
        healLocations.push({ id: h.id, mapId: respawnFolder, x: nurse.x, y: nurse.y + 2, ...(h.respawn_npc ? { healer: h.respawn_npc } : {}), ...fly });
        continue;
      }
      const folder = folderOf.get(h.map);
      if (folder) healLocations.push({ id: h.id, mapId: folder, x: h.x, y: h.y, ...fly });
    }
    const healOut = join(ctx.dataDir, 'heal_locations.json');
    writeJson(healOut, healLocations);
    // Y las fotos y espaldas de todos los demás que trae expansion, los use o no un juego.
    const { sprite } = facilityKit(ctx, picOf);
    for (const [pic, png] of picOf) {
      if (!sprite(pic)) warnings.push(`Sin foto: ${pic}`);
      const back = backOf.get(pic);
      if (back && existsSync(join(root, back)) && existsSync(join(root, png))) saveBack(ctx, pic, back, png);
    }
    return { name: 'trainers', outputs: [out, partnersOut, ...facilitiesOut, healOut], count: trainers.length, warnings };
  },
};

// ------------------------------------------------------------ Colina Entrenador

/**
 * trainer_hill.json: los modos de la Colina (trainer_hill.h) con sus pisos y entrenadores ya como fichas de entrenador
 * (clase de gFacilityClassToTrainerClass, retrato de gFacilityClassToPicIndex, música de sTrainerClassesAndMusic), sus
 * frases en palabras de Easy Chat y sus seis Pokémon de Torre Batalla; y las listas de premios (sPrizeListSets).
 */
/**
 * Lo común de los entrenadores de instalación (la Colina, el Frente, las Carpas): las clases de instalación, las
 * palabras de Easy Chat, la música de sTrainerClassesAndMusic (trainer_hill.c) y los retratos.
 */
const facilityKit = (
  ctx: ExtractContext,
  picOf: ReadonlyMap<string, string>,
): {
  readonly facility: ReturnType<typeof readFacilityClasses>;
  readonly word: (w: string) => number;
  readonly music: ReadonlyMap<string, string>;
  readonly sprite: (pic: string) => string;
} => {
  const { source } = ctx;
  const root = source.root;
  const code = source.read('src/trainer_hill.c');
  const facility = readFacilityClasses(source);
  // Palabras de Easy Chat: EC_WORD_* por su valor; EC_MOVE(X)/EC_MOVE2(X) por la posición del movimiento en su grupo
  // (easy_chat.json numera las listas de especies y movimientos por orden).
  const ec = source.read('include/constants/easy_chat.h');
  const groups = new Map([...ec.matchAll(/#define\s+(EC_GROUP_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const maskBits = Number(/#define\s+EC_MASK_BITS\s+(\d+)/.exec(ec)?.[1] ?? 9);
  const words = new Map([...ec.matchAll(/#define\s+(EC_WORD_\w+)\s+\(\((EC_GROUP_\w+)\s*<<\s*EC_MASK_BITS\)\s*\|\s*(\d+)\)/g)].map((m) => [m[1] ?? '', ((groups.get(m[2] ?? '') ?? 0) << maskBits) | Number(m[3])]));
  const moveList = (file: string): string[] => [...source.read(`src/data/easy_chat/${file}`).matchAll(/MOVE_\w+/g)].map((m) => m[0]);
  const move1 = moveList('easy_chat_group_move_1.h');
  const move2 = moveList('easy_chat_group_move_2.h');
  const word = (w: string): number => {
    const m = /^EC_MOVE(2?)\((\w+)\)$/.exec(w);
    if (m) {
      const list = m[1] ? move2 : move1;
      const group = groups.get(m[1] ? 'EC_GROUP_MOVE_2' : 'EC_GROUP_MOVE_1') ?? 0;
      const index = list.indexOf(`MOVE_${m[2]}`);
      return index < 0 ? 0xffff : (group << maskBits) | index;
    }
    return w === 'EC_EMPTY_WORD' ? 0xffff : words.get(w) ?? 0xffff;
  };
  const musicTable = /sTrainerClassesAndMusic\[\]\s*=\s*\{([\s\S]*?)\};/.exec(code)?.[1] ?? '';
  const music = new Map([...musicTable.matchAll(/\{\s*(TRAINER_CLASS_\w+)\s*,\s*TRAINER_ENCOUNTER_MUSIC_(\w+)\s*\}/g)].map((m) => [m[1] ?? '', `mus_encounter_${(m[2] ?? '').toLowerCase()}`]));
  const sprite = (pic: string): string => {
    const png = picOf.get(pic);
    if (!png || !existsSync(join(root, png))) return '';
    const bytes = readFileSync(join(root, png));
    const plte = readChunks(bytes).find((c) => c.type === 'PLTE');
    const colors = plte ? Array.from({ length: plte.data.length / 3 }, (_, i) => [plte.data[i * 3] ?? 0, plte.data[i * 3 + 1] ?? 0, plte.data[i * 3 + 2] ?? 0] as const) : [];
    const path = `trainers/${pic.replace(/^TRAINER_PIC_/, '').toLowerCase()}.png`;
    writeBinary(join(ctx.assetsDir, path), colors.length > 0 ? repalette(bytes, colors) : bytes);
    return path;
  };
  return { facility, word, music, sprite };
};

/** Guarda a un entrenador de espaldas, con los colores de su foto. Devuelve su ruta. */
const saveBack = (ctx: ExtractContext, pic: string, back: string, png: string): string => {
  const { root } = ctx.source;
  const plte = readChunks(readFileSync(join(root, png))).find((c) => c.type === 'PLTE');
  const colors = plte ? Array.from({ length: plte.data.length / 3 }, (_, i) => [plte.data[i * 3] ?? 0, plte.data[i * 3 + 1] ?? 0, plte.data[i * 3 + 2] ?? 0] as const) : [];
  const path = `trainers/back/${pic.replace(/^TRAINER_PIC_/, '').toLowerCase()}.png`;
  const bytes = readFileSync(join(root, back));
  writeBinary(join(ctx.assetsDir, path), colors.length > 0 ? repalette(bytes, colors) : bytes);
  return path;
};

/** Los datos de la Colina Entrenador. */
const trainerHillData = (
  ctx: ExtractContext,
  classes: ReadonlyMap<string, { name: string; money: number }>,
  picOf: ReadonlyMap<string, string>,
): unknown => {
  const { source } = ctx;
  const root = source.root;
  const modes = readTrainerHill(source);
  const code = source.read('src/trainer_hill.c');
  const { facility, word, music, sprite } = facilityKit(ctx, picOf);
  const lower = (c: string, prefix: string): string => c.replace(new RegExp(`^${prefix}`), '').toLowerCase();
  const out = modes.map((mode) => ({
    mode: mode.mode,
    numTrainers: mode.numTrainers,
    numFloors: mode.numFloors,
    floors: mode.floors.map((floor, f) => ({
      trainerNum1: floor.trainerNum1,
      trainerNum2: floor.trainerNum2,
      trainers: floor.trainers.map((t, i) => {
        const info = facility.get(t.facilityClass);
        const trainerClass = info?.trainerClass ?? 'TRAINER_CLASS_PKMN_TRAINER_1';
        // sTrainerPartySlots: el primero lleva los huecos 0-2 y el segundo los 3-5.
        const mons = t.mons.slice(i * 3, i * 3 + 3).filter((m): m is NonNullable<typeof m> => m !== null);
        for (const m of mons) {
          ctx.state.requiredSpecies.add(m.species);
          for (const mv of m.moves) if (mv !== 'MOVE_NONE') ctx.state.requiredMoves.add(currentMove(ctx.source, mv));
        }
        return {
          id: hillTrainerId(mode.mode, f, i),
          trainerClass: classes.get(trainerClass)?.name ?? trainerClass,
          name: t.name,
          gender: info?.female ? 'female' : 'male',
          sprite: info ? sprite(info.pic) : '',
          encounterMusic: music.get(trainerClass) ?? null,
          speech: {
            before: t.speechBefore.map(word),
            win: t.speechWin.map(word),
            lose: t.speechLose.map(word),
            after: t.speechAfter.map(word),
          },
          mons: mons.map((m) => ({
            speciesId: lower(m.species, 'SPECIES_'),
            ...(m.heldItem !== 'ITEM_NONE' ? { heldItemId: lower(m.heldItem, 'ITEM_') } : {}),
            moves: m.moves.filter((mv) => mv !== 'MOVE_NONE').map((mv) => lower(currentMove(ctx.source, mv), 'MOVE_')),
            evs: m.evs,
            ivs: m.ivs,
            abilityNum: m.abilityNum,
            personality: m.personality,
            nickname: m.nickname,
          })),
        };
      }),
    })),
  }));
  const list = (name: string): string[] => [...(new RegExp(String.raw`\b${name}\[\]\s*=\s*\{([^}]*)\}`).exec(code)?.[1] ?? '').matchAll(/ITEM_\w+/g)].map((m) => lower(m[0], 'ITEM_'));
  const listsOf = (name: string): string[][] => [...(new RegExp(String.raw`\b${name}\[[^\]]*\]\s*=\s*\{([^}]*)\}`).exec(code)?.[1] ?? '').matchAll(/sPrizeList\w+/g)].map((m) => list(m[0]));
  const sets = [...(/sPrizeListSets\[\]\s*=\s*\{([^}]*)\}/.exec(code)?.[1] ?? '').matchAll(/sPrizeLists\d/g)].map((m) => listsOf(m[0]));
  // El tablón de tiempos (CB2_ShowTrainerHillRecords): el marco de records_window en BG3 (30×20 casillas).
  const tiles = join(root, 'graphics/trainer_hill/records_window.png');
  const map = join(root, 'graphics/trainer_hill/records_window.bin');
  let recordsWindow: string | null = null;
  if (existsSync(tiles) && existsSync(map)) {
    const img = composeBg({ tiles: readTiles(tiles, 4), map: readFileSync(map), palette: pngPalette(tiles), widthTiles: 30, heightTiles: 20, transparent: false });
    recordsWindow = 'trainer_hill/records_window.png';
    writeBinary(join(ctx.assetsDir, recordsWindow), encodeRgba(img.width, img.height, img.rgba));
  }
  return {
    modes: out,
    recordsWindow,
    prizeListSets: sets,
    // HILL_MAX_TIME (trainer_hill.c): 60 minutos menos un fotograma.
    maxTime: Number(/#define\s+HILL_MAX_TIME\s+(\d+)/.exec(code)?.[1] ?? 215999),
  };
};

/** trainer_tower.json: los pisos de la Torre Entrenador (trainer_tower_sets.c), sus entrenadores y lo que saca cada uno. */
const trainerTowerData = (ctx: ExtractContext, classes: ReadonlyMap<string, { name: string; money: number }>, picOf: ReadonlyMap<string, string>): TrainerTowerData => {
  const { source } = ctx;
  const code = source.read('src/trainer_tower.c').replace(/\r/g, '');
  const { facility, word, sprite } = facilityKit(ctx, picOf);
  const lower = (c: string, prefix: string): string => c.replace(new RegExp(`^${prefix}`), '').toLowerCase();
  const gfxIds = objectEventGfxIds(source.read('include/constants/event_objects.h'));
  const table = (name: string): string => new RegExp(`${name}\\[[^=]*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(code)?.[1] ?? '';
  type Look = { readonly gfx: number; readonly gfx2?: number; readonly female: boolean };
  const looks = new Map<string, Look>([...table('sSingleBattleTrainerInfo').matchAll(/\{(OBJ_EVENT_GFX_\w+),\s*(FACILITY_CLASS_\w+),\s*(\w+)\}/g)].map((m) => [m[2] ?? '', { gfx: gfxIds.indexOf(m[1] ?? ''), female: m[3] === 'FEMALE' }]));
  for (const m of table('sDoubleBattleTrainerInfo').matchAll(/\{(OBJ_EVENT_GFX_\w+),\s*(OBJ_EVENT_GFX_\w+),\s*(FACILITY_CLASS_\w+),\s*(\w+)/g)) {
    looks.set(m[3] ?? '', { gfx: gfxIds.indexOf(m[1] ?? ''), gfx2: gfxIds.indexOf(m[2] ?? ''), female: m[4] === 'FEMALE' });
  }
  const songs = new Map([...table('sTrainerTowerEncounterMusic').matchAll(/\[(TRAINER_ENCOUNTER_MUSIC_\w+)\]\s*=\s*(MUS_\w+)/g)].map((m) => [m[1] ?? '', (m[2] ?? '').toLowerCase()]));
  // sTrainerEncounterMusicLUT compara la clase de entrenador con números de clase de instalación: aquí, por la de instalación.
  const music = new Map([...table('sTrainerEncounterMusicLUT').matchAll(/\{(FACILITY_CLASS_\w+),\s*(TRAINER_ENCOUNTER_MUSIC_\w+)\}/g)].map((m) => [m[1] ?? '', songs.get(m[2] ?? '') ?? '']));
  const usual = songs.get('TRAINER_ENCOUNTER_MUSIC_MALE') ?? null;
  const prizes = [...table('sPrizeList').matchAll(/ITEM_\w+/g)].map((m) => lower(m[0], 'ITEM_'));
  const order = [...source.read('include/constants/trainer_tower.h').matchAll(/#define\s+(TTPRIZE_\w+)\s+(\d+)/g)].sort((a, b) => Number(a[2]) - Number(b[2])).map((m) => m[1] ?? '');
  const floors = new Map(readTowerFloors(source).map((f): [string, TowerFloorData] => [f.name, {
    kind: lower(f.challengeType, 'CHALLENGE_TYPE_') as TowerFloorKind,
    prize: prizes[order.indexOf(f.prize)] ?? prizes[0] ?? '',
    trainers: f.trainers.filter((t) => t.name).map((t) => {
      const info = facility.get(t.facilityClass);
      const look = looks.get(t.facilityClass) ?? { gfx: gfxIds.indexOf('OBJ_EVENT_GFX_YOUNGSTER_FRLG'), female: false };
      const mons = t.mons.filter((m): m is NonNullable<typeof m> => m !== null);
      for (const m of mons) {
        ctx.state.requiredSpecies.add(m.species);
        for (const mv of m.moves) if (mv !== 'MOVE_NONE') ctx.state.requiredMoves.add(currentMove(ctx.source, mv));
      }
      return {
        trainerClass: classes.get(info?.trainerClass ?? '')?.name ?? info?.trainerClass ?? '', name: t.name, gender: look.female ? 'female' as const : 'male' as const, sprite: info ? sprite(info.pic) : '',
        encounterMusic: music.get(t.facilityClass) || usual, gfx: look.gfx, ...(look.gfx2 !== undefined ? { gfx2: look.gfx2 } : {}),
        speech: { before: t.speechBefore.map(word), win: t.speechWin.map(word), lose: t.speechLose.map(word), after: t.speechAfter.map(word) },
        mons: mons.map((m) => ({
          speciesId: lower(m.species, 'SPECIES_'), ...(m.heldItem !== 'ITEM_NONE' ? { heldItemId: lower(m.heldItem, 'ITEM_') } : {}), moves: m.moves.filter((mv) => mv !== 'MOVE_NONE').map((mv) => lower(currentMove(ctx.source, mv), 'MOVE_')),
          evs: m.evs, ivs: m.ivs, abilityNum: m.abilityNum, personality: m.personality, nickname: m.nickname,
        })),
      };
    }),
  }]));
  const picks = (name: string): number[][] => [...table(name).matchAll(/\{([\d,\s]+)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/\d+/g)].map((d) => Number(d[0])));
  return {
    challenges: readTowerChallenges(source).map((list) => list.flatMap((name) => { const f = floors.get(name); return f ? [f] : []; })),
    picks: { single: picks('sSingleBattleChallengeMonIdxs'), double: picks('sDoubleBattleChallengeMonIdxs'), knockout: picks('sKnockoutChallengeMonIdxs') },
    maxTime: Number(/#define\s+TRAINER_TOWER_MAX_TIME\s+(\d+)/.exec(source.read('include/constants/trainer_tower.h'))?.[1] ?? 215999),
  };
};

// ------------------------------------------------------------ Frente Batalla y Carpas

/**
 * frontier.json: los entrenadores del Frente Batalla y de las tres Carpas (fichas con su clase, retrato, gráfico del
 * mapa, música de combate y frases) y sus Pokémon (struct TrainerMon: movimientos, objeto, EV, naturaleza y Ball),
 * por claves (FRONTIER_MON_*, *_TENT_MON_*).
 */
const frontierData = (
  ctx: ExtractContext,
  classes: ReadonlyMap<string, { name: string; money: number }>,
  picOf: ReadonlyMap<string, string>,
  battleMusic: ClassMusic,
): unknown => {
  const { facility, word, sprite } = facilityKit(ctx, picOf);
  const rosters = readFrontierRosters(ctx.source);
  // OBJ_EVENT_GFX_* por valor (SetBattleFacilityTrainerGfxId pone el número en VAR_OBJ_GFX_ID_n).
  const gfxIds = objectEventGfxIds(ctx.source.read('include/constants/event_objects.h'));
  const lower = (c: string, prefix: string): string => c.replace(new RegExp(`^${prefix}`), '').toLowerCase();
  const out: Record<string, unknown> = {};
  for (const [name, roster] of Object.entries(rosters)) {
    const mons = Object.fromEntries(Object.entries(roster.mons).map(([key, m], index) => {
      ctx.state.requiredSpecies.add(m.species);
      for (const mv of m.moves) ctx.state.requiredMoves.add(mv);
      return [key, {
        // El orden en la tabla (FRONTIER_MONS_HIGH_TIER: los de más allá solo en el modo abierto).
        index,
        speciesId: lower(m.species, 'SPECIES_'),
        ...(m.heldItem !== 'ITEM_NONE' ? { heldItemId: lower(m.heldItem, 'ITEM_') } : {}),
        moves: m.moves.map((mv) => lower(mv, 'MOVE_')),
        evs: m.evs,
        nature: lower(m.nature, 'NATURE_'),
        ball: lower(m.ball, 'BALL_'),
      }];
    }));
    const trainers = roster.trainers.map((t, index) => {
      const info = facility.get(t.facilityClass);
      const trainerClass = info?.trainerClass ?? 'TRAINER_CLASS_PKMN_TRAINER_1';
      return {
        id: t.key,
        index,
        // FACILITY_CLASS_*: la de los textos de compañero de la Torre (sPartnerTrainerTextTables).
        facilityClass: t.facilityClass,
        trainerClass: classes.get(trainerClass)?.name ?? trainerClass,
        name: t.name,
        gender: info?.female ? 'female' : 'male',
        sprite: info ? sprite(info.pic) : '',
        graphicsId: info?.gfx ?? 'boy_1',
        graphicsNum: Math.max(0, gfxIds.indexOf(`OBJ_EVENT_GFX_${(info?.gfx ?? 'boy_1').toUpperCase()}`)),
        battleMusic: battleMusic.byClass.get(trainerClass) ?? battleMusic.usual,
        speech: { before: t.speechBefore.map(word), win: t.speechWin.map(word), lose: t.speechLose.map(word) },
        monSet: t.monSet,
      };
    });
    out[name] = { trainers, mons };
  }
  // Los 16 aprendices (gApprentices de apprentice.h): su ficha como rival de la Torre (BATTLE_TOWER del aprendiz
  // guardado): clase, retrato, gráfico y su frase al perder; el equipo lo pone el aprendiz guardado.
  const apprentice = readApprentice(ctx.source, (s) => s, word);
  out['apprentices'] = {
    trainers: apprentice.apprentices.map((a, index) => {
      const info = facility.get(a.facilityClass);
      const trainerClass = info?.trainerClass ?? 'TRAINER_CLASS_PKMN_TRAINER_1';
      for (const s of a.species) ctx.state.requiredSpecies.add(`SPECIES_${s.toUpperCase()}`);
      return {
        id: `APPRENTICE_${index}`,
        index,
        facilityClass: a.facilityClass,
        trainerClass: classes.get(trainerClass)?.name ?? trainerClass,
        name: a.name,
        gender: info?.female ? 'female' : 'male',
        sprite: info ? sprite(info.pic) : '',
        graphicsId: info?.gfx ?? 'boy_1',
        graphicsNum: Math.max(0, gfxIds.indexOf(`OBJ_EVENT_GFX_${(info?.gfx ?? 'boy_1').toUpperCase()}`)),
        battleMusic: battleMusic.byClass.get(trainerClass) ?? battleMusic.usual,
        speech: { before: [], win: [], lose: a.speechLost },
        monSet: [],
        otId: a.otId,
      };
    }),
    mons: {},
  };
  // sFrontierBrainsMons (frontier_util.c): por instalación, los tres Pokémon del Ás con el símbolo de plata y con el de
  // oro, con sus IV fijos, EV (PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp.), naturaleza, objeto y movimientos.
  const code = stripCComments(ctx.source.read('src/frontier_util.c'));
  const body = /sFrontierBrainsMons\[\]\[2\]\[FRONTIER_PARTY_SIZE\]\s*=\s*\{([\s\S]*?)\n\};/.exec(code)?.[1] ?? '';
  const brainMons = [...body.matchAll(/\[FRONTIER_FACILITY_\w+\]\s*=\s*\{([\s\S]*?)\n    \}/g)].map((f) => {
    const mons = [...(f[1] ?? '').matchAll(/\.species\s*=\s*(SPECIES_\w+)[\s\S]*?\.heldItem\s*=\s*(ITEM_\w+)[\s\S]*?\.fixedIV\s*=\s*(\w+)[\s\S]*?\.nature\s*=\s*(NATURE_\w+)[\s\S]*?\.evs\s*=\s*\{([^}]*)\}[\s\S]*?\.moves\s*=\s*\{([^}]*)\}/g)].map((m) => {
      const [hp = 0, attack = 0, defense = 0, speed = 0, spAttack = 0, spDefense = 0] = (m[5] ?? '').split(',').map((x) => Number(x.trim()));
      const iv = m[3] === 'MAX_PER_STAT_IVS' ? 31 : Number(m[3]);
      return {
        speciesId: lower(m[1] ?? '', 'SPECIES_'),
        ...(m[2] !== 'ITEM_NONE' ? { heldItemId: lower(m[2] ?? '', 'ITEM_') } : {}),
        fixedIv: iv,
        nature: lower(m[4] ?? '', 'NATURE_'),
        evs: { hp, attack, defense, speed, spAttack, spDefense },
        moves: [...(m[6] ?? '').matchAll(/MOVE_\w+/g)].map((x) => lower(x[0], 'MOVE_')).filter((x) => x !== 'none'),
      };
    });
    return [mons.slice(0, 3), mons.slice(3, 6)];
  });
  return { rosters: out, brainMons };
};

// ------------------------------------------------------------ trainers.party

interface PartyBlock {
  /** Los demás bloques con su nombre (otras dificultades). */
  others?: PartyBlock[];
  readonly fields: Map<string, string>;
  readonly mons: string[][];
}

/** "=== TRAINER_X ===" + "Campo: valor" + bloques de Pokémon (formato Showdown) separados por líneas vacías. */
const parseParty = (text: string): Map<string, PartyBlock> => {
  const out = new Map<string, PartyBlock>();
  let current: PartyBlock | null = null;
  let mon: string[] | null = null;
  let inHeader = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\/\*.*?\*\//g, '').trim();
    const header = /^===\s*((?:TRAINER|PARTNER)_\w+)\s*===$/.exec(line);
    if (header?.[1]) {
      current = { fields: new Map(), mons: [] };
      // El mismo entrenador, con otra dificultad: aparte.
      const first = out.get(header[1]);
      if (first) first.others = [...(first.others ?? []), current];
      else out.set(header[1], current);
      inHeader = true;
      mon = null;
      continue;
    }
    if (!current) continue;
    if (!line) {
      inHeader = false;
      mon = null;
      continue;
    }
    if (inHeader) {
      const f = /^([^:]+):\s*(.*)$/.exec(line);
      if (f?.[1]) current.fields.set(f[1].trim().toLowerCase(), (f[2] ?? '').trim());
      continue;
    }
    if (!mon) {
      mon = [];
      current.mons.push(mon);
    }
    mon.push(line);
  }
  return out;
};

const STATS = { hp: 'hp', atk: 'attack', def: 'defense', spa: 'spAttack', spd: 'spDefense', spe: 'speed' } as const;

/** Lee una línea de IV o EV (`252 Atk / 4 HP`). */
const parseStats = (text: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const part of text.split('/')) {
    const m = /(\d+)\s*(HP|Atk|Def|SpA|SpD|Spe)/i.exec(part);
    const key = m?.[2] ? STATS[m[2].toLowerCase() as keyof typeof STATS] : undefined;
    if (m && key) out[key] = Number(m[1]);
  }
  return out;
};

/** Primera línea: "[Mote (]Especie[)] [(M|F)] [@ Objeto]"; luego "Level:", "IVs:", "- Movimiento"… */
const parseMon = (lines: readonly string[], ctx: ExtractContext, warnings: string[], trainer: string): TrainerPokemonTemplate => {
  const [first = '', ...rest] = lines;
  const [namePart = '', itemPart] = first.split('@').map((x) => x.trim());
  const cleaned = namePart.replace(/\((M|F)\)\s*$/, '').trim();
  const nick = /^(.*)\(([^)]+)\)$/.exec(cleaned);
  const speciesName = (nick ? nick[2] : cleaned) ?? '';
  const template: {
    speciesId: SpeciesId; level: number; nickname?: string; heldItemId?: never; nature?: Nature;
    ivs?: Record<string, number>; evs?: Record<string, number>; moves?: MoveId[]; abilityId?: string;
    dynamaxLevel?: number; gigantamaxFactor?: boolean; teraType?: string; tags?: PoolTag[];
  } = { speciesId: constant('', speciesName).toLowerCase() as SpeciesId, level: 5 };
  if (nick?.[1]) template.nickname = nick[1].trim();
  if (itemPart) template.heldItemId = constant('', itemPart).toLowerCase() as never;
  const moves: MoveId[] = [];
  for (const line of rest) {
    if (line.startsWith('-')) {
      const move = currentMove(ctx.source, constant('MOVE_', line.slice(1)));
      ctx.state.requiredMoves.add(move);
      moves.push(move.replace(/^MOVE_/, '').toLowerCase() as MoveId);
      continue;
    }
    const f = /^([^:]+):\s*(.*)$/.exec(line);
    const key = f?.[1]?.trim().toLowerCase();
    const value = (f?.[2] ?? '').trim();
    if (key === 'level') template.level = Number(value) || 5;
    else if (key === 'ivs') template.ivs = parseStats(value);
    else if (key === 'evs') template.evs = parseStats(value);
    else if (key === 'ability') template.abilityId = constant('', value).toLowerCase();
    else if (/nature$/i.test(line)) template.nature = line.replace(/\s*nature$/i, '').trim().toLowerCase() as Nature;
    else if (key === 'tera type') template.teraType = value.toLowerCase();
    else if (key === 'dynamax level') template.dynamaxLevel = Number(value) || 0;
    else if (key === 'tags') template.tags = value.split('/').map((t) => t.trim().toLowerCase().replace(/\s+/g, '_') as PoolTag);
    else if (key === 'gigantamax') template.gigantamaxFactor = /^yes$/i.test(value);
    else if (key && !['shiny', 'ball', 'happiness'].includes(key)) {
      warnings.push(`${trainer}: campo desconocido "${line}"`);
    }
  }
  if (moves.length > 0) template.moves = moves;
  return template as TrainerPokemonTemplate;
};
