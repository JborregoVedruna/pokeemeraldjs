import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HealLocation, MoveId, Nature, SpeciesId, Trainer, TrainerAiFlag, TrainerId, TrainerPokemonTemplate } from '@pokejs/core';
import { INITIAL_SCOPE, SOURCE_PATHS } from '../config';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { readChunks, repalette } from '../lib/png';

/** "Check Bad Move" -> AI_FLAG_CHECK_BAD_MOVE simplificado. "Basic Trainer" agrupa los tres básicos. */
const AI_FLAGS: Readonly<Record<string, readonly TrainerAiFlag[]>> = {
  'check bad move': ['check_bad_move'],
  'try to faint': ['try_to_faint'],
  'check viability': ['check_viability'],
  'basic trainer': ['check_bad_move', 'try_to_faint', 'check_viability'],
  'smart switching': ['smart_switching'],
};

/** Música de combate según la clase (GetBattleBGM en pokemon.c). */
const BATTLE_MUSIC: Readonly<Record<string, string>> = {
  TRAINER_CLASS_RIVAL: 'mus_vs_rival',
  TRAINER_CLASS_LEADER: 'mus_vs_gym_leader',
  TRAINER_CLASS_CHAMPION: 'mus_vs_champion',
  TRAINER_CLASS_ELITE_FOUR: 'mus_vs_elite_four',
  TRAINER_CLASS_TEAM_AQUA: 'mus_vs_aqua_magma',
  TRAINER_CLASS_TEAM_MAGMA: 'mus_vs_aqua_magma',
  TRAINER_CLASS_AQUA_ADMIN: 'mus_vs_aqua_magma',
  TRAINER_CLASS_MAGMA_ADMIN: 'mus_vs_aqua_magma',
  TRAINER_CLASS_AQUA_LEADER: 'mus_vs_aqua_magma_leader',
  TRAINER_CLASS_MAGMA_LEADER: 'mus_vs_aqua_magma_leader',
};

/** Música de victoria propia (líderes y Liga); el resto usa la general de game_config.json. */
const VICTORY_MUSIC: Readonly<Record<string, string>> = {
  TRAINER_CLASS_LEADER: 'mus_victory_gym_leader',
  TRAINER_CLASS_ELITE_FOUR: 'mus_victory_league',
  TRAINER_CLASS_CHAMPION: 'mus_victory_league',
};

const constant = (prefix: string, text: string): string =>
  `${prefix}${text.trim().toUpperCase().replace(/[♂]/g, '_M').replace(/[♀]/g, '_F').replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;

/**
 * Entrenadores que aparecen en los scripts de los mapas incluidos
 * (src/data/trainers.party) -> trainers.json, con su sprite frontal.
 * También exporta heal_locations.json (dónde se reaparece tras perder).
 * Va antes que species/moves: declara las especies y movimientos de los equipos.
 */
export const trainersExtractor: Extractor = {
  name: 'trainers',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const warnings: string[] = [];
    const root = ctx.source.root;

    // 1) Qué entrenadores se usan: los trainerbattle* de los scripts de los mapas incluidos.
    const wanted = new Set<string>();
    for (const map of INITIAL_SCOPE.maps) {
      const file = join(root, SOURCE_PATHS.mapsDir, map, 'scripts.inc');
      if (!existsSync(file)) continue;
      // trainerbattle_lavaridge lleva delante el local id del entrenador.
      for (const m of readFileSync(file, 'utf8').matchAll(/(?:trainerbattle\w*|multi_2_vs_\d)\s+(?:LOCALID_\w+\s*,\s*)?(TRAINER_\w+)(?:\s*,[^\n]*?(TRAINER_\w+))?/g)) {
        if (m[1]) wanted.add(m[1]);
        if (m[2] && m[2] !== 'TRAINER_NONE') wanted.add(m[2]);
      }
    }

    // Los equipos de revancha de los que están (gRematchTable): trainerbattle_rematch lucha contra ellos.
    for (const m of ctx.source.read('src/battle_setup.c').matchAll(/\[REMATCH_\w+\]\s*=\s*REMATCH\(([^)]*)\)/g)) {
      const ids = (m[1] ?? '').split(',').map((a) => a.trim()).filter((a) => a.startsWith('TRAINER_'));
      if (ids[0] && wanted.has(ids[0])) for (const id of ids) wanted.add(id);
    }

    // 2) Clases: nombre visible y dinero base (gTrainerClasses en battle_main.c).
    const classes = new Map<string, { name: string; money: number }>();
    for (const m of ctx.source.read('src/battle_main.c').matchAll(/\[(TRAINER_CLASS_\w+)\]\s*=\s*\{\s*_\("([^"]*)"\)(?:\s*,\s*(\d+))?/g)) {
      if (m[1]) classes.set(m[1], { name: (m[2] ?? '').replace('{PKMN}', 'POKéMON'), money: Number(m[3] ?? 0) || 5 });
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

    // 3) trainers.party
    const blocks = parseParty(ctx.source.read(SOURCE_PATHS.trainersParty));
    const trainers: Trainer[] = [];
    // Los compañeros (src/data/battle_partners.party, PARTNER_*): mismo formato, con su sprite de espaldas.
    const partnersFile = join(root, 'src/data/battle_partners.party');
    const partnerBlocks = existsSync(partnersFile) ? parseParty(readFileSync(partnersFile, 'utf8')) : new Map<string, PartyBlock>();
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
      const music = field('Music');
      const party = block.mons.map((lines) => parseMon(lines, ctx, warnings, id));
      for (const mon of party) ctx.state.requiredSpecies.add(constant('SPECIES_', mon.speciesId));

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
      if (partner && back && png && existsSync(join(root, back)) && existsSync(join(root, png))) {
        const plte = readChunks(readFileSync(join(root, png))).find((c) => c.type === 'PLTE');
        const colors = plte ? Array.from({ length: plte.data.length / 3 }, (_, i) => [plte.data[i * 3] ?? 0, plte.data[i * 3 + 1] ?? 0, plte.data[i * 3 + 2] ?? 0] as const) : [];
        backSprite = `trainers/back/${pic.replace(/^TRAINER_PIC_/, '').toLowerCase()}.png`;
        const bytes = readFileSync(join(root, back));
        writeBinary(join(ctx.assetsDir, backSprite), colors.length > 0 ? repalette(bytes, colors) : bytes);
      }

      list.push({
        id: id as TrainerId,
        trainerClass: classes.get(trainerClass)?.name ?? trainerClass,
        name: field('Name') ?? '',
        gender: (field('Gender') ?? 'male').toLowerCase() === 'female' ? 'female' : 'male',
        party,
        items: (field('Items') ?? '').split('/').map((x) => x.trim()).filter(Boolean).map((x) => constant('', x).toLowerCase() as never),
        aiFlags: [...new Set((field('AI') ?? '').split('/').flatMap((a) => AI_FLAGS[a.trim().toLowerCase()] ?? []))],
        doubleBattle: (field('Double Battle') ?? 'No').toLowerCase() === 'yes',
        baseReward: classes.get(trainerClass)?.money ?? 5,
        sprite,
        introText: null,
        defeatText: null,
        encounterMusic: music ? `mus_encounter_${music.trim().toLowerCase().replace(/\s+/g, '_')}` : null,
        battleMusic: BATTLE_MUSIC[trainerClass] ?? 'mus_vs_trainer',
        ...(VICTORY_MUSIC[trainerClass] ? { victoryMusic: VICTORY_MUSIC[trainerClass] } : {}),
        ...((field('Multi Party') ?? '').toLowerCase() === 'half' ? { multiHalfParty: true } : {}),
        ...(backSprite ? { backSprite } : {}),
      });
    }
    const out = join(ctx.dataDir, 'trainers.json');
    writeJson(out, trainers);
    const partnersOut = join(ctx.dataDir, 'battle_partners.json');
    writeJson(partnersOut, partners);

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
    for (const h of heal.heal_locations) {
      const flyFolder = folderOf.get(h.map);
      const fly = flyFolder ? { fly: { mapId: flyFolder, x: h.x, y: h.y } } : {};
      const respawnFolder = h.respawn_map ? folderOf.get(h.respawn_map) : undefined;
      if (respawnFolder && h.respawn_x !== undefined && h.respawn_y !== undefined) {
        // IsLastHealLocationPlayerHouse: la casa del jugador (en Esmeralda, las dos de Littleroot).
        const home = /_HOUSE/.test(h.id) ? { home: true as const } : {};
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
    return { name: 'trainers', outputs: [out, partnersOut, healOut], count: trainers.length, warnings };
  },
};

// ------------------------------------------------------------ trainers.party

interface PartyBlock {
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
      out.set(header[1], current);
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
  } = { speciesId: constant('', speciesName).toLowerCase() as SpeciesId, level: 5 };
  if (nick?.[1]) template.nickname = nick[1].trim();
  if (itemPart) template.heldItemId = constant('', itemPart).toLowerCase() as never;
  const moves: MoveId[] = [];
  for (const line of rest) {
    if (line.startsWith('-')) {
      const move = constant('MOVE_', line.slice(1));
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
    else if (key && !['shiny', 'ball', 'happiness', 'tera type', 'dynamax level', 'gigantamax'].includes(key)) {
      warnings.push(`${trainer}: campo desconocido "${line}"`);
    }
  }
  if (moves.length > 0) template.moves = moves;
  return template as TrainerPokemonTemplate;
};
