import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MatchCallContactKind, MatchCallData, MatchCallPage, MatchCallSpecialContact, MatchCallTopicText, MatchCallTrainer, RegionMapData, RegionMapSection } from '@pokejs/core';
import { SOURCE_PATHS } from '../config';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { decodeIndexed, encodeRgba, readChunks, repalette, type Rgb } from '../lib/png';
import { readTexts } from './scripts';

const REGION_MAP_DIR = 'graphics/pokenav/region_map';
/** MAPCURSOR_X_MIN / MAPCURSOR_Y_MIN de region_map.c: la rejilla empieza en la casilla (1,2). */
const ORIGIN = { x: 1, y: 2 } as const;
const SCREEN = { width: 240, height: 160 } as const;

/** STRS_* de match_call.c -> variables de texto. */
const STR_FUNCS: Readonly<Record<string, MatchCallTopicText['vars'][number]>> = {
  STR_TRAINER_NAME: 'trainer',
  STR_MAP_NAME: 'map',
  STR_SPECIES_IN_ROUTE: 'route_species',
  STR_SPECIES_IN_PARTY: 'party_species',
  STR_FACILITY_NAME: 'facility',
  STR_FRONTIER_STREAK: 'streak',
  STR_NONE: null,
};
const STR_MACROS: Readonly<Record<string, readonly string[]>> = {
  STRS_NORMAL_MSG: ['STR_TRAINER_NAME', 'STR_NONE', 'STR_NONE'],
  STRS_WILD_BATTLE: ['STR_TRAINER_NAME', 'STR_SPECIES_IN_ROUTE', 'STR_NONE'],
  STRS_BATTLE_NEGATIVE: ['STR_TRAINER_NAME', 'STR_NONE', 'STR_NONE'],
  STRS_BATTLE_POSITIVE: ['STR_TRAINER_NAME', 'STR_SPECIES_IN_PARTY', 'STR_NONE'],
  STRS_BATTLE_REQUEST: ['STR_TRAINER_NAME', 'STR_MAP_NAME', 'STR_NONE'],
  STRS_FRONTIER: ['STR_TRAINER_NAME', 'STR_FACILITY_NAME', 'STR_FRONTIER_STREAK'],
};
/** Tablas de temas (sMatchCallBattleTopics / sMatchCallGeneralTopics). */
const TOPIC_TABLES: Readonly<Record<string, string>> = {
  B_TOPIC_WILD: 'sMatchCallWildBattleTexts',
  B_TOPIC_NEGATIVE: 'sMatchCallNegativeBattleTexts',
  B_TOPIC_POSITIVE: 'sMatchCallPositiveBattleTexts',
  GEN_TOPIC_PERSONAL: 'sMatchCallPersonalizedTexts',
  // Peticiones de revancha (sMatchCallBattleRequestTopics): en la misma ruta o desde otra.
  REQ_TOPIC_SAME_ROUTE: 'sMatchCallSameRouteBattleRequestTexts',
  REQ_TOPIC_DIFF_ROUTE: 'sMatchCallDifferentRouteBattleRequestTexts',
};
const CONTACT_KIND: Readonly<Record<string, MatchCallContactKind>> = {
  MC_TYPE_NPC: 'npc',
  '0': 'npc',
  MC_TYPE_LEADER: 'leader',
  MC_TYPE_TRAINER: 'leader',
  MC_TYPE_RIVAL: 'rival',
  MC_TYPE_WALLY: 'npc',
  MC_TYPE_BIRCH: 'professor',
};

/** Una flag, o `null` si no pide ninguna. */
const flagOrNull = (token: string): string | null => (token === 'ALWAYS_AVAILABLE' || token === 'NO_FLAG_TO_SET' || token === '0xFFFF' ? null : token);
/** Un sitio del mapa, o `null` si no tiene. */
const mapSecOrNull = (token: string | undefined): string | null => (!token || token === '0' || token === 'MAPSEC_NONE' ? null : token);
/** El nombre de una especie por su constante. */
const speciesName = (constant: string): string => constant.replace(/^SPECIES_/, '').replace(/_/g, ' ');

/**
 * POKéNAV y mapa de Hoenn:
 *  - assets/ui/region_map.png (fondo 240×160 compuesto con map.png + map.bin) e iconos del jugador;
 *  - data/region_map.json (zonas, alias y origen de la rejilla);
 *  - data/match_call.json (contactos, textos y temas de conversación del MATCH CALL).
 */
/** sKantoSubregionMapsecs (regions.c): las zonas de cada mapa de las Islas Sete. */
const seviiAreas = (source: ExtractContext['source']): NonNullable<RegionMapData['areas']> => {
  const text = source.read('src/regions.c');
  return ['123', '45', '67'].map((n) => ({
    image: `ui/region_map_sevii_${n}.png`, title: 'gText_SeviiIslands',
    sections: [...(new RegExp(`\\[KANTO_SUBREGION_SEVII${n}\\]\\s*=\\s*\\{([^}]*)\\}`).exec(text)?.[1] ?? '').matchAll(/MAPSEC_\w+/g)].map((m) => m[0]).filter((id) => id !== 'MAPSEC_NONE'),
  }));
};

export const pokenavExtractor: Extractor = {
  name: 'pokenav',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    const outputs: string[] = [];

    // ---- Mapa de Hoenn -------------------------------------------------------
    const firered = source.version === 'firered';
    // Los píxeles usan los índices de la paleta del propio PNG (map.pal se carga desplazada en la GBA).
    const ownPalette = (png: Buffer): Rgb[] => {
      const plte = readChunks(png).find((c) => c.type === 'PLTE');
      const colors: Rgb[] = [];
      for (let i = 0; plte && i + 2 < plte.data.length; i += 3) colors.push([plte.data[i] ?? 0, plte.data[i + 1] ?? 0, plte.data[i + 2] ?? 0]);
      return colors;
    };
    const drawMap = (name: string, output: string): void => {
    const tiles = decodeIndexed(readFileSync(join(source.root, REGION_MAP_DIR, `${name}.png`)));
    const palette = ownPalette(readFileSync(join(source.root, REGION_MAP_DIR, `${name}.png`)));
    const tilemap = readFileSync(join(source.root, REGION_MAP_DIR, `${name}.bin`));
    const tilesPerRow = tiles.header.width / 8;
    const rgba = new Uint8Array(SCREEN.width * SCREEN.height * 4);
    for (let ty = 0; ty < SCREEN.height / 8; ty++) {
      for (let tx = 0; tx < SCREEN.width / 8; tx++) {
        // Fondo afín (permite el zoom): 64×64 casillas de un byte, 8 bpp y sin volteos.
        const tile = tilemap[ty * 64 + tx] ?? 0;
        const hflip = 0;
        const vflip = 0;
        for (let py = 0; py < 8; py++) {
          for (let px = 0; px < 8; px++) {
            const sx = (tile % tilesPerRow) * 8 + (hflip ? 7 - px : px);
            const sy = Math.floor(tile / tilesPerRow) * 8 + (vflip ? 7 - py : py);
            const index = tiles.pixels[sy * tiles.header.width + sx] ?? 0;
            const [r, g, b] = palette[index] ?? [0, 0, 0];
            const o = ((ty * 8 + py) * SCREEN.width + tx * 8 + px) * 4;
            rgba.set([r, g, b, 255], o);
          }
        }
      }
    }
    writeBinary(join(ctx.assetsDir, output), encodeRgba(SCREEN.width, SCREEN.height, rgba));
    outputs.push(join(ctx.assetsDir, output));
    };
    drawMap(firered ? 'map_kanto' : 'map', 'ui/region_map.png');
    if (firered) for (const n of ['123', '45', '67']) drawMap(`map_sevii_${n}`, `ui/region_map_sevii_${n}.png`);
    for (const [gender, file] of (firered ? [['male', 'red_icon.png'], ['female', 'leaf_icon.png']] : [['male', 'brendan_icon.png'], ['female', 'may_icon.png']]) as readonly (readonly [string, string])[]) {
      const png = readFileSync(join(source.root, REGION_MAP_DIR, file));
      const colors = ownPalette(png);
      writeBinary(join(ctx.assetsDir, `ui/region_map_${gender}.png`), repalette(png, colors));
    outputs.push(join(ctx.assetsDir, `ui/region_map_${gender}.png`));
    }

    const rawSections = (JSON.parse(source.read('src/data/region_map/region_map_sections.json')) as { map_sections: (RegionMapSection & { x?: number })[] }).map_sections;
    const sections: Record<string, RegionMapSection> = {};
    // GetRegionForSectionId: las de Kanto van de PUEBLO PALETA hasta MAPSEC_SPECIAL_AREA; cada juego, solo las de su región.
    const kantoFrom = rawSections.findIndex((x) => x.id === 'MAPSEC_PALLET_TOWN');
    const kantoTo = rawSections.findIndex((x) => x.id === 'MAPSEC_SPECIAL_AREA');
    for (const [i, s] of rawSections.entries()) {
      if (s.x === undefined || (i >= kantoFrom && i < kantoTo) !== firered) continue;
      sections[s.id] = { id: s.id, name: s.name, x: s.x, y: s.y, width: s.width, height: s.height };
    }
    const sectionNames = new Map(rawSections.map((s) => [s.id, s.name]));
    const regionMapC = source.read('src/region_map.c');
    const specialBlock = /sRegionMap_SpecialPlaceLocations\[\]\[2\]\s*=\s*\{([\s\S]*?)\n\};/.exec(regionMapC)?.[1] ?? '';
    const aliases: Record<string, string> = {};
    // Sin BUGFIX: la entrada UNDERWATER_125 apunta a la Ruta 129 (fallo conocido del original); se toma la corregida.
    for (const m of specialBlock.replace(/#ifdef BUGFIX\s*([\s\S]*?)#else[\s\S]*?#endif/, '$1').matchAll(/\{\s*(MAPSEC_\w+),\s*(MAPSEC_\w+)\s*\}/g)) {
      if (m[1] && m[2] && m[1] !== 'MAPSEC_NONE') aliases[m[1]] = m[2];
    }
    const regionMap: RegionMapData = {
      image: 'ui/region_map.png',
      origin: ORIGIN,
      cellSize: 8,
      sections,
      aliases,
      // InitMapBasedOnPlayerLocation (region_map.c): ajustes de Esmeralda para las rutas 114 y 121.
      irregular: {
        MAPSEC_ROUTE_114: { xZeroBelowFirstRow: true },
        MAPSEC_ROUTE_121: { xBreaks: [14, 28, 54] },
      },
      playerIcons: { male: 'ui/region_map_male.png', female: 'ui/region_map_female.png' },
      title: firered ? 'gText_Kanto' : 'gText_Hoenn',
      ...(firered ? { areas: seviiAreas(source) } : {}),
    };
    writeJson(join(ctx.dataDir, 'region_map.json'), regionMap);
    outputs.push(join(ctx.dataDir, 'region_map.json'));

    // ---- MATCH CALL --------------------------------------------------------
    const texts = readTexts(
      (f) => source.read(f),
      readdirSync(join(source.root, 'data/text')).filter((f) => f.endsWith('.inc')).map((f) => `data/text/${f}`),
    );
    const usedTexts = new Set<string>();
    const text = (label: string): string => {
      if (!texts.has(label)) warnings.push(`Texto de MATCH CALL no encontrado: ${label}`);
      usedTexts.add(label);
      return label;
    };

    // Nombres y clases de los entrenadores (trainers.party) y su mapa (gRematchTable).
    const party = source.read(SOURCE_PATHS.trainersParty);
    const trainerInfo = new Map<string, { name: string; trainerClass: string; species: string[] }>();
    for (const block of party.split(/^=== /m).slice(1)) {
      const id = /^(TRAINER_\w+) ===/.exec(block)?.[1];
      if (!id) continue;
      const name = /^Name:\s*(.*)$/m.exec(block)?.[1]?.trim() ?? '';
      const trainerClass = /^Class:\s*(.*)$/m.exec(block)?.[1]?.trim().toUpperCase() ?? '';
      // Cada Pokémon empieza con "Especie @ objeto" o "Especie (Lv)…": primera línea no clave: valor tras una vacía.
      const species = [...block.matchAll(/\n\n([A-Z][\w .'-]*?)(?: \(([MF])\))?(?: @ [^\n]*)?\n/g)].map((m) => (m[1] ?? '').trim().toUpperCase());
      trainerInfo.set(id, { name, trainerClass, species });
    }
    const battleSetup = source.read('src/battle_setup.c');
    const rematches = new Map<string, { trainer: string; map: string }>();
    for (const m of battleSetup.matchAll(/\[(REMATCH_\w+)\]\s*=\s*REMATCH\((\w+),[^)]*?(MAP_\w+)\)/g)) {
      if (m[1] && m[2] && m[3]) rematches.set(m[1], { trainer: m[2], map: m[3] });
    }
    // MAP_* -> carpeta y su zona (region_map_section) / encuentros.
    const mapFolders = new Map<string, string>();
    for (const dir of readdirSync(join(source.root, SOURCE_PATHS.mapsDir))) {
      const file = join(source.root, SOURCE_PATHS.mapsDir, dir, 'map.json');
      if (!existsSync(file)) continue;
      const json = JSON.parse(readFileSync(file, 'utf8')) as { id: string; region_map_section?: string };
      mapFolders.set(json.id, dir);
      if (json.region_map_section) mapFolders.set(`${json.id}#sec`, json.region_map_section);
    }
    const encounters = JSON.parse(source.read(SOURCE_PATHS.wildEncounters)) as {
      wild_encounter_groups: { encounters: { map: string; land_mons?: { mons: { species: string }[] }; water_mons?: { mons: { species: string }[] } }[] }[];
    };
    const routeSpecies = new Map<string, string[]>();
    for (const group of encounters.wild_encounter_groups) {
      for (const e of group.encounters) {
        const list = [...(e.land_mons?.mons ?? []), ...(e.water_mons?.mons ?? [])].map((m) => speciesName(m.species));
        routeSpecies.set(e.map, [...new Set([...(routeSpecies.get(e.map) ?? []), ...list])]);
      }
    }

    // Contactos especiales (pokenav_match_call_data.c).
    const data = source.read('src/pokenav_match_call_data.c');
    const literal = (name: string): string | null => {
      const m = new RegExp(`${name}\\[\\]\\s*=\\s*_\\("([^"]*)"\\)`).exec(data);
      return m?.[1] ?? null;
    };
    const stringOf = (token: string | undefined): string | null => {
      if (!token || token === 'NULL') return null;
      const compound = /COMPOUND_STRING\("([^"]*)"\)/.exec(token);
      if (compound) return (compound[1] ?? '').replace('{PKMN}', 'POKéMON');
      if (token === 'gText_ExpandedPlaceholder_May') return 'MAY';
      if (token === 'gText_ExpandedPlaceholder_Brendan') return 'BRENDAN';
      return literal(token);
    };
    // La página de datos de cada entrenador (gMatchCallFlavorTexts) y las de Máximo, Brendan y Aura (sCheckPageOverrides).
    const flavor = new Map([...source.read('src/data/text/match_call_messages.h').matchAll(/\[(REMATCH_\w+)\]\s*=\s*MCFLAVOR\((\w+)\)/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const flavorTexts = (name: string): string[] => ['Strategy', 'Pokemon', 'Intro1', 'Intro2'].map((t) => `match_call.${name}_${t}`);
    const pageOf = (row: string | undefined): MatchCallPage | null => {
      const trainer = row ? rematches.get(row)?.trainer : undefined;
      const name = row ? flavor.get(row) : undefined;
      return trainer && name ? { trainer, texts: flavorTexts(name) } : null;
    };
    const overrides = new Map<string, MatchCallPage[]>();
    for (const block of (/sCheckPageOverrides\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '').split(/\n {4}\{\r?\n/).slice(1)) {
      const header = /\.idx = (MC_HEADER_\w+)/.exec(block)?.[1] ?? '';
      const facility = /\.facilityClass = FACILITY_CLASS_(\w+)/.exec(block)?.[1]?.toLowerCase() ?? '';
      const flag = /\.flag = (\w+)/.exec(block)?.[1];
      const macro = /MCFLAVOR\((\w+)\)/.exec(block)?.[1];
      const list = overrides.get(header) ?? [];
      const own = `match_call.${facility}_${list.length}`;
      list.push({ sprite: `trainers/${facility}.png`, ...(flag && flag !== '0xFFFF' ? { flag } : {}), texts: macro ? flavorTexts(macro) : ['Strategy', 'Pokemon', 'Intro1', 'Intro2'].map((t) => `${own}_${t}`) });
      overrides.set(header, list);
    }
    const headerIds = new Map([...(/sMatchCallHeaders\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '').matchAll(/\[(MC_HEADER_\w+)\]\s*=\s*\{\s*\.\w+\s*=\s*&(s\w+)/g)].map((m) => [m[2] ?? '', m[1] ?? '']));
    // ShouldDoNearbyMessage: el único contacto especial al que se le habla en persona.
    const nearby = /headerId == (MC_HEADER_\w+)\)[\s\S]*?FlagGet\((FLAG_\w+)\) == TRUE[\s\S]*?!FlagGet\((FLAG_\w+)\)/.exec(source.read('src/pokenav_match_call_list.c').split('static bool32 ShouldDoNearbyMessage(void)').at(-1) ?? '');
    const headers = new Map<string, MatchCallSpecialContact>();
    for (const m of data.matchAll(/static const struct MatchCall\w+ (s\w+MatchCallHeader)\s*=\s*\{([\s\S]*?)\n\};/g)) {
      const [, id = '', body = ''] = m;
      const field = (name: string): string | undefined => new RegExp(`\\.${name}\\s*=\\s*([^,\\n]+(?:\\([^)]*\\))?)`).exec(body)?.[1]?.trim();
      const textBlock = /\.textData\s*=\s*\([^)]*\)\s*\{([\s\S]*?)\n\s*\}/.exec(body)?.[1] ?? '';
      const rows = [...textBlock.matchAll(/\{\s*(\w+),\s*(\w+),\s*(\w+)\s*\}/g)].filter((r) => r[1] !== 'NULL');
      const locationBlock = /\.locationData\s*=\s*\([^)]*\)\s*\{([\s\S]*?)\n\s*\}/.exec(body)?.[1] ?? '';
      const rematch = field('rematchTableIdx');
      const rematchTrainer = rematch ? rematches.get(rematch)?.trainer : undefined;
      const kind = CONTACT_KIND[field('type') ?? '0'] ?? 'npc';
      const gender = field('playerGender');
      headers.set(id, {
        id: id.replace(/^s/, '').replace(/MatchCallHeader$/, '').toLowerCase(),
        kind,
        name: stringOf(field('name')) ?? (rematchTrainer ? (trainerInfo.get(rematchTrainer)?.name ?? null) : null) ?? (field('type') === 'MC_TYPE_WALLY' ? 'WALLY' : '???'),
        desc: stringOf(field('desc')) ?? '',
        mapSec: mapSecOrNull(field('mapSec')),
        flag: flagOrNull(field('flag') ?? 'ALWAYS_AVAILABLE'),
        ...(rematchTrainer ? { rematch: rematchTrainer } : {}),
        ...((): Partial<MatchCallSpecialContact> => {
          const page = pageOf(rematch);
          const pages = page ? [page] : overrides.get(headerIds.get(id) ?? '');
          return { ...(pages ? { pages } : {}), ...(nearby && nearby[1] === headerIds.get(id) ? { nearby: { has: nearby[2] ?? '', lacks: nearby[3] ?? '' } } : {}) };
        })(),
        ...(gender ? { playerGender: gender === 'MALE' ? 'male' as const : 'female' as const } : {}),
        texts: rows.map((r) => ({
          text: text(r[1] ?? ''),
          requires: r[2] === 'REMATCH_CALL_START' ? null : flagOrNull(r[2] ?? ''),
          rematchStart: r[2] === 'REMATCH_CALL_START',
          sets: flagOrNull(r[3] ?? ''),
        })),
        ...(locationBlock
          ? { locationOverrides: [...locationBlock.matchAll(/\{\s*(\w+),\s*(\w+)\s*\}/g)].map((r) => ({ flag: flagOrNull(r[1] ?? ''), mapSec: mapSecOrNull(r[2]) })) }
          : {}),
      });
    }
    const order = /sMatchCallHeaders\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(data)?.[1] ?? '';
    const special = [...order.matchAll(/=\s*\{\s*\.\w+\s*=\s*&(s\w+)\s*\}/g)].map((m) => headers.get(m[1] ?? '')).filter((c): c is MatchCallSpecialContact => !!c);

    // Entrenadores normales (match_call.c: sMatchCallTrainers) y sus temas de conversación.
    const matchCallC = source.read('src/match_call.c');
    const topics: Record<string, MatchCallTopicText[]> = {};
    for (const [topic, table] of Object.entries(TOPIC_TABLES)) {
      const block = new RegExp(`${table}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(matchCallC)?.[1] ?? '';
      topics[topic] = [...block.matchAll(/\.text\s*=\s*(\w+),\s*\.stringVarFuncIds\s*=\s*(\{[^}]*\}|\w+)/g)].map((r) => {
        const raw = r[2] ?? 'STRS_NORMAL_MSG';
        const funcs = raw.startsWith('{') ? raw.replace(/[{}\s]/g, '').split(',') : (STR_MACROS[raw] ?? STR_MACROS['STRS_NORMAL_MSG'] ?? []);
        return { text: text(r[1] ?? ''), vars: funcs.map((f) => STR_FUNCS[f] ?? null) };
      });
    }
    const trainersBlock = /sMatchCallTrainers\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(matchCallC)?.[1] ?? '';
    const rowOfTrainer = new Map([...rematches].map(([row, r]) => [r.trainer, row]));
    const rematchByTrainer = new Map([...rematches.values()].map((r) => [r.trainer, r.map]));
    const textId = (s: string): [string, number] | null => {
      const m = /TEXT_ID\((\w+),\s*(\d+)\)/.exec(s);
      return m ? [m[1] ?? '', Number(m[2]) - 1] : null;
    };
    const trainers: MatchCallTrainer[] = [];
    for (const entry of trainersBlock.split(/\n\s*\},?\s*\n\s*\{/)) {
      const trainerId = /\.trainerId\s*=\s*(TRAINER_\w+)/.exec(entry)?.[1];
      if (!trainerId) continue;
      const battle = /\.battleTopicTextIds\s*=\s*(BATTLE_TEXT_IDS\((\d+)\)|\{([^}]*)\})/.exec(entry);
      const battleIds: [string, number][] = battle?.[2]
        ? (['B_TOPIC_WILD', 'B_TOPIC_NEGATIVE', 'B_TOPIC_POSITIVE'] as const).map((t) => [t, Number(battle[2]) - 1])
        : (battle?.[3] ?? '').split(/,\s*(?=TEXT_ID)/).map(textId).filter((t): t is [string, number] => t !== null);
      const general = textId(/\.generalTextId\s*=\s*(TEXT_ID\([^)]*\))/.exec(entry)?.[1] ?? '');
      const same = textId(/\.sameRouteMatchCallTextId\s*=\s*(TEXT_ID\([^)]*\))/.exec(entry)?.[1] ?? '');
      const different = textId(/\.differentRouteMatchCallTextId\s*=\s*(TEXT_ID\([^)]*\))/.exec(entry)?.[1] ?? '');
      const info = trainerInfo.get(trainerId);
      const map = rematchByTrainer.get(trainerId);
      const mapSec = map ? (mapFolders.get(`${map}#sec`) ?? null) : null;
      trainers.push({
        trainerId,
        name: info?.name ?? trainerId,
        trainerClass: info?.trainerClass ?? '',
        mapSec,
        mapName: mapSec ? (sectionNames.get(mapSec) ?? '') : '',
        battleTexts: battleIds.map(([topic, index]) => ({ topic, index })),
        generalText: general ? { topic: general[0], index: general[1] } : null,
        ...(same && different ? { requestTexts: { same: { topic: same[0], index: same[1] }, different: { topic: different[0], index: different[1] } } } : {}),
        routeSpecies: map ? (routeSpecies.get(map) ?? []) : [],
        partySpecies: info?.species ?? [],
        ...((page): { page?: MatchCallPage } => (page ? { page } : {}))(pageOf(rowOfTrainer.get(trainerId))),
      });
    }
    // La lista va en el orden de gRematchTable.
    const rowOrder = [...rematches.values()].map((r) => r.trainer);
    trainers.sort((a, b) => rowOrder.indexOf(a.trainerId) - rowOrder.indexOf(b.trainerId));

    // Valoración de la POKéDEX del PROF. BIRCH (birch_pc.c).
    const birchC = source.read('src/birch_pc.c');
    const ratings = [...(/sBirchDexRatingTexts\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(birchC)?.[1] ?? '').matchAll(/(gBirchDexRatingText_\w+)/g)].map((m) => text(m[1] ?? ''));
    const professor = {
      intro: text('gBirchDexRatingText_AreYouCurious'),
      seenCaught: text('gBirchDexRatingText_SoYouveSeenAndCaught'),
      ratings,
    };

    const matchCall: MatchCallData = {
      special,
      trainers,
      topics,
      professor,
      texts: Object.fromEntries([...usedTexts].map((l) => [l, texts.get(l) ?? ''])),
    };
    writeJson(join(ctx.dataDir, 'match_call.json'), matchCall);
    outputs.push(join(ctx.dataDir, 'match_call.json'));
    // La ventana de las llamadas en el mapa (match_call.c): el marco (8 casillas) y el icono que gira (8 dibujos de 32×32).
    for (const [file, name, clear] of [['window.png', 'match_call_window.png', true], ['nav_icon.png', 'match_call_icon.png', false]] as const) {
      const png = readFileSync(join(source.root, 'graphics/pokenav/match_call', file));
      const colors = ownPalette(png);
      const image = decodeIndexed(png);
      const rgba = new Uint8Array(image.header.width * image.header.height * 4);
      image.pixels.forEach((px, i) => {
        const c = colors[px & 0xf];
        if (c && !(clear && (px & 0xf) === 0)) rgba.set([c[0], c[1], c[2], (px & 0xf) === 0 ? 0 : 255], i * 4);
      });
      const out = join(ctx.assetsDir, 'pokenav', name);
      writeBinary(out, encodeRgba(image.header.width, image.header.height, rgba));
      outputs.push(out);
    }
    return { name: 'pokenav', outputs, count: special.length + trainers.length, warnings };
  },
};
