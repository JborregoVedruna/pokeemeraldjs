/**
 * Los datos del Pokéathlon: las tablas de cada prueba (a/1/7/0), sus campos, cómo rinde cada especie, los rivales, los zumos y las tiendas de puntos.
 * Van a `data/athletics.json`; las reglas que los usan son del motor.
 */
import type { AthleticRival, AthleticsData, AthleticWare, JuiceFruit, Performance } from '@pokejs/core';
import { APRICORNS } from './apricorns';
import { tableBytes } from './challengeData';
import { graphicsOf } from './events';
import { itemId, speciesId } from './ids';
import { ATHLETICS_FILES, STATUES } from './athleticsScripts';
import { flagName } from './translate';
import type { HeartGoldSource } from './source';

/** Las tablas de las pruebas, los campos de banderines, las vallas, las pistas de relevos, los equipos rivales y el rendimiento de las especies. */
const FILES = { ...ATHLETICS_FILES, fields: 'a/2/2/5', hurdles: 'a/2/2/6', tracks: 'a/2/2/7', teams: 'a/2/5/8' } as const;
/** Qué fichero lleva la tabla de cada prueba, y cuál los tamaños para chocar: la pelota usa los del círculo. */
const TABLES = [0, 4, 1, 5, 7, 6, 2, 9, 3, 8] as const;
const SIZES = [10, 14, 11, 15, 17, 16, 12, 19, 13, 11] as const;
const LEVELS = 5;
/** Las vallas: tres calles de 512 marcas, una cada ocho puntos. */
const [LANES, MARKS, CELL] = [3, 512, 8] as const;
/** Un campo de banderines: cuántos sitios hay de cada cosa, en ese orden. */
const FIELD = { items: 10, blocks: 20, spots: 20 } as const;
/** Los rivales: cinco por copa, y los de la Copa Suprema cincuenta puestos más allá. */
const [COURSES, PER_COURSE, SUPREME] = [5, 5, 50] as const;
/** Las formas que tienen su propio rendimiento, en el orden del original y con el nombre del motor. */
const FORMS: Readonly<Record<string, readonly string[]>> = {
  deoxys: ['attack', 'defense', 'speed'], wormadam: ['sandy', 'trash'], giratina: ['origin'], shaymin: ['sky'], rotom: ['heat', 'wash', 'frost', 'fan', 'mow'],
};
/** Los sabores que puede perder el zumo al rebosar: con el blanco, ninguno; con el negro, cualquiera; con los demás, los que no suben. */
const SPILLS: Readonly<Record<string, JuiceFruit['spill']>> = { white_apricorn: 'none', black_apricorn: 'any' };
/** La música de la presentación, de las pruebas, de la última y del final (pokeathlon_course_flow.c). */
const MUSIC = { opening: 'seq_gs_pt_open', event: 'seq_gs_pt_game', last: 'seq_gs_pt_gamef', closing: 'seq_gs_pt_end' } as const;
/** Los sonidos de las pruebas, por lo que pasa en ellas. */
const SOUNDS = Object.fromEntries(Object.entries({
  dig: 'dp_dansa', goal: 'gs_finish', jump: 'dp_box03', trip: 'gs_bowa2', full: 'gs_point3', hit: 'gs_tacklehit', pick: 'gs_point1', point: 'gs_point3', bump: 'gs_w146', fall: 'gs_push02', whistle: 'gs_wh01', spent: 'gs_bowa2',
  switch: 'gs_change1', lap: 'gs_thlon06', land: 'dp_dansa', out: 'gs_push02', knead: 'gs_tama', throw: 'gs_tama3', hurt: 'gs_tacklehit', kick: 'gs_shot', post: 'gs_w146', count: 'gs_startcount', start: 'gs_endcount', finish: 'gs_wh02', results: 'gs_kekka',
}).map(([name, song]) => [name, `seq_se_${song}`]));
/** Los que venden zumo, por su número en el banco de los zumos. */
const FIRST_SELLER = 14;

/** Lo que hace falta para sacarlos. */
export interface AthleticsOptions {
  readonly source: HeartGoldSource;
  readonly machines: ReadonlyMap<string, string>;
  /** ¿Existe ese objeto en el juego? */
  readonly hasItem: (id: string) => boolean;
  readonly texts: (bank: string) => readonly string[];
  /** Pasa un texto a renglones de GBA. */
  readonly fit: (raw: string) => string;
}

/** Una lista, en grupos del mismo tamaño. */
const groups = <T>(list: readonly T[], size: number): T[][] => Array.from({ length: Math.floor(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
/** Los números de un fichero, de cuatro en cuatro bytes. */
const longs = (file: Buffer | undefined): number[] => Array.from({ length: Math.floor((file?.length ?? 0) / 4) }, (_, i) => file?.readInt32LE(i * 4) ?? 0);
/** Lo que hay entre las llaves de una tabla escrita en C. */
const bodyOf = (text: string, name: string): string => new RegExp(String.raw`\b${name}\[[^=]*=\s*\{([\s\S]*?)\n\};`).exec(text)?.[1] ?? '';
/** Las filas `{ 1, 2, … }` de una tabla de números. */
const rowsOf = (body: string): number[][] => [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/-?\d+/g)].map((n) => Number(n[0])));

/** Cómo rinde una especie: lo que tiene de cada característica, entre qué se mueve y lo grande que es. */
const performanceOf = (file: Buffer): Performance => ({
  base: [...file.subarray(0, LEVELS)],
  // Detrás del tamaño van los límites de cada una, el de abajo y el de arriba.
  least: Array.from({ length: LEVELS }, (_, i) => file[9 + i * 2] ?? 0), most: Array.from({ length: LEVELS }, (_, i) => file[10 + i * 2] ?? 4),
  size: (file[6] ?? 1) - 1, large: (file[8] ?? 1) > 1,
});

/** El rendimiento de cada especie y de las formas que tienen el suyo. */
const readPerformance = (source: HeartGoldSource): Record<string, Performance> => {
  const files = source.narc(FILES.performance);
  const where = [...bodyOf(source.text('src/pokemon.c'), 'sPokeathlonPerformanceArcIdxs').matchAll(/\d+/g)].map((m) => Number(m[0]));
  const out: Record<string, Performance> = {};
  for (const [constant, number] of source.constants('include/constants/species.h')) {
    const at = where[number];
    // Los huevos y las formas sueltas del final no tienen fila.
    if (!constant.startsWith('SPECIES_') || !number || at === undefined) continue;
    const id = speciesId(constant);
    [id, ...(FORMS[id] ?? []).map((form) => `${id}_${form}`)].forEach((name, form) => {
      const file = files[at + form];
      if (file) out[name] ??= performanceOf(file);
    });
  }
  return out;
};

/** Los datos de las pruebas. */
const readTables = (source: HeartGoldSource): AthleticsData['tables'] => {
  const files = source.narc(FILES.tables);
  return {
    tables: TABLES.map((n) => groups(longs(files[n]), LEVELS)),
    // De cada tamaño van dos números: lo que baja el centro y el radio.
    radii: SIZES.map((n) => groups(longs(files[n]), 2).map(([, radius = 0]) => radius)),
    hurdles: source.narc(FILES.hurdles).map((file) => Array.from({ length: LANES }, (_, lane) => Array.from({ length: MARKS }, (_n, i) => i).filter((i) => (file[lane * MARKS + i] ?? 0) !== 0).map((i) => i * CELL))),
    fields: source.narc(FILES.fields).map((file) => {
      const points = groups([...file], 2).map(([x = 0, y = 0]) => ({ x: x * CELL, y: y * CELL }));
      /** Los sitios de un tramo de la lista; el 0, 0 es que no hay nada. */
      const from = (at: number, count: number): { x: number; y: number }[] => points.slice(at, at + count).filter(({ x, y }) => x !== 0 || y !== 0);
      return { items: from(0, FIELD.items), blocks: from(FIELD.items, FIELD.blocks), spots: from(FIELD.items + FIELD.blocks, FIELD.spots) };
    }),
    tracks: source.narc(FILES.tracks).map((file) => longs(file).filter((word) => (word & 0xff) !== 0).map((word) => ({ kind: word & 0xff, x: word >>> 16, y: (word >> 8) & 0xff }))),
  };
};

/** Los equipos rivales: su entrenador, su dibujo del mapa, lo que dice y sus tres especies. */
const readRivals = ({ source, texts, fit }: AthleticsOptions): AthleticsData['rivals'] => {
  /** Los nombres de unas constantes, por su número. */
  const byNumber = (path: string, prefix: string): ReadonlyMap<number, string> => new Map([...source.constants(path)].filter(([name]) => name.startsWith(prefix)).reverse().map(([name, n]) => [n, name]));
  const [species, sprites] = [byNumber('include/constants/species.h', 'SPECIES_'), byNumber('include/constants/sprites.h', 'SPRITE_')];
  const looks = tableBytes(source.text('asm/pokeathlon_course_data.s'), 'gPokeathlonNpcTeamSpriteIds');
  const [names, lines] = [texts('0310'), texts('0311')];
  const teams = source.narc(FILES.teams).map((file, i): AthleticRival => ({
    name: (names[file[6] ?? 0] ?? '').toUpperCase(), picture: graphicsOf(sprites.get(looks[i] ?? 0) ?? ''), line: fit(lines[file[7] ?? 0] ?? ''),
    team: [0, 2, 4].map((at) => speciesId(species.get(file.readUInt16LE(at)) ?? 'SPECIES_NONE')),
  }));
  /** Los de cada copa, desde ese puesto. */
  const from = (first: number): AthleticRival[][] => Array.from({ length: COURSES }, (_, course) => teams.slice(first + course * PER_COURSE, first + (course + 1) * PER_COURSE));
  return { courses: from(0), supreme: from(SUPREME) };
};

/** Lo que se vende por puntos de atleta: lo de cada día y las tarjetas. */
const readShop = ({ source, machines, hasItem }: AthleticsOptions): AthleticsData['shop'] => {
  const text = source.text('src/scrcmd_mart.c');
  const lists = new Map([...text.matchAll(/^const struct MartItem (_\w+)\[\] = \{([\s\S]*?)\n\};/gm)].map((m) => [m[1] ?? '', [...(m[2] ?? '').matchAll(/(ITEM_\w+),\s*(\d+)/g)].flatMap((row): AthleticWare[] => {
    const item = itemId(row[1] ?? '', machines);
    return hasItem(item) ? [{ item, price: Number(row[2]) }] : [];
  })] as const));
  /** Las listas de una tabla de listas. */
  const order = (name: string): AthleticWare[][] => [...(new RegExp(String.raw`\*${name}\[\] = \{([^}]*)\}`).exec(text)?.[1] ?? '').matchAll(/_\w+/g)].map((m) => [...(lists.get(m[0]) ?? [])]);
  const days = order('_0210FA04');
  // Los siete primeros son los de antes de la Pokédex Nacional.
  return { days: days.slice(0, 7), nationalDays: days.slice(7), cards: order('_0210F9D4').flat() };
};

/** Todo lo del Pokéathlon. */
export const extractAthletics = (options: AthleticsOptions): AthleticsData => {
  const { source, texts } = options;
  const juices = source.text('src/apricorn_box.c');
  const sellers = texts('0021');
  return {
    tables: readTables(source), performance: readPerformance(source), rivals: readRivals(options), shop: readShop(options),
    rooms: { trust: flagName('FLAG_UNK_0EF'), potential: flagName('FLAG_UNK_0F0'), friendship: flagName('FLAG_UNK_0F1') }, music: MUSIC, sounds: SOUNDS, statues: STATUES.map(({ look, hide }) => ({ look: `VAR_OBJ_GFX_ID_${look.toUpperCase()}`, hide })),
    natures: rowsOf(bodyOf(source.text('src/pokemon.c'), 'sPokeathlonPerformanceNatureMods')),
    fruits: rowsOf(bodyOf(juices, 'sApricornFlavorDeltas')).map((flavors, i) => ({ item: APRICORNS[i] ?? '', flavors, spill: SPILLS[APRICORNS[i] ?? ''] ?? 'others' })),
    // De cada zumo: lo conocido que es, lo suave y sus sabores.
    offers: [...bodyOf(juices, 'sApricornJuicePresets').matchAll(/\{\s*(\d+),\s*(\d+),\s*\{([^}]*)\}/g)].map((m, i) => ({
      seller: (sellers[FIRST_SELLER + i] ?? '').toUpperCase(), fans: Number(m[1]), juice: { mildness: Number(m[2]), flavors: (m[3] ?? '').split(',').map(Number) },
    })),
  };
};

/** Cuántos textos seguidos hay de cada cosa en el banco de la competición, y desde cuál. */
const TEXTS: Readonly<Record<string, readonly [from: number, count: number]>> = {
  cheer: [32, 116], place: [187, 10], rules: [198, 10], first: [257, 3], second: [276, 3], final: [261, 5], results: [266, 5],
};
/** Los que van sueltos: la presentación y la ceremonia. */
const LINES: Readonly<Record<string, number>> = {
  welcome: 0, team: 1, go: 2, closing: 3, challenge: 4, challengePoints: 5, individual: 6, noMiss: 7, noMissTeam: 8, noMissNone: 9, leader: 11, leaderTeam: 12, effort: 14,
  'effort.jumps': 15, 'effort.tackles': 16, 'effort.failures': 17, 'effort.dashes': 18, effortTeam: 20, sum: 22, tie: 24, winner: 25, winnerTeam: 26, medal: 27, record: 29, end: 31, eventWinner: 253, eventTie: 254,
};
/** Las explicaciones de cada prueba: una de cada tres. */
const [FIRST_ABOUT, ABOUT_STEP, EVENTS] = [210, 3, 10] as const;
/** Las veces que se ha ganado cada prueba, en el banco de los registros. */
const FIRST_WINS = 14;
/** Los de otros bancos: las características, los nombres de los zumos, los de copas, medallas y pruebas, y los resultados. */
const OTHERS: Readonly<Record<string, readonly [bank: string, from: number, count: number]>> = { stat: ['0278', 4, 5], juice: ['0021', 19, 6], course: ['0313', 0, 5], medal: ['0313', 15, 5], event: ['0313', 20, 10], score: ['0314', 86, 10] };
/** Lo que se cuenta en los registros (banco 0277), por el nombre de cada cuenta en el motor. */
const STATS: Readonly<Record<string, number>> = { joined: 4, won: 5, last: 6, bonuses: 7, eventWins: 8, eventLast: 9, instructions: 24, dashes: 25, jumps: 26, tackles: 27, switches: 28, selfHits: 29, points: 30, failures: 31, falls: 32 };
/** Los rótulos de las pantallas de récords (banco 0314). */
const LABELS: Readonly<Record<string, number>> = { courseRecord: 2, trophies: 11, collectiveTrophy: 12, trustTrophy: 13, potentialTrophy: 14, eventRecord: 64, medalists: 128 };

/** Los textos del Pokéathlon (`athletics.*`), con los renglones de GBA. */
export const athleticsTexts = (texts: (bank: string) => readonly string[], fit: (raw: string) => string): Record<string, string> => {
  const bank = texts('0309');
  const out: Record<string, string> = {};
  /** Unos cuantos seguidos, numerados desde cero. */
  const add = (name: string, list: readonly string[]): void => list.forEach((raw, i) => { out[`athletics.${name}.${i}`] = fit(raw); });
  for (const [name, [from, count]] of Object.entries(TEXTS)) add(name, bank.slice(from, from + count));
  for (const [name, [other, from, count]] of Object.entries(OTHERS)) add(name, texts(other).slice(from, from + count));
  for (const [name, n] of Object.entries(LINES)) if (bank[n] !== undefined) out[`athletics.${name}`] = fit(bank[n]);
  add('eventWins', texts('0277').slice(FIRST_WINS, FIRST_WINS + EVENTS));
  for (const [bankName, names] of [['0277', STATS], ['0314', LABELS]] as const) for (const [name, n] of Object.entries(names)) out[`athletics.${name}`] = fit(texts(bankName)[n] ?? '');
  // Cada explicación acaba, tras un renglón en blanco, con lo que pide a cada característica.
  const about = Array.from({ length: EVENTS }, (_, i) => (bank[FIRST_ABOUT + i * ABOUT_STEP] ?? '').split('\\n\\n'));
  add('about', about.map(([text = '']) => text));
  about.forEach(([, needs = ''], i) => { out[`athletics.needs.${i}`] = needs; });
  return out;
};
