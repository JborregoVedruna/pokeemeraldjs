/**
 * Los datos del Frente Batalla: sus entrenadores (a/2/0/2), los equipos que llevan (a/2/0/3 y, en la Mansión, a/2/0/4) y las tablas
 * con las que cada instalación decide qué sale. Van a `data/challenges.json`; las reglas que los usan son del motor.
 */
import type { ChallengeData, ChallengeRange, ChallengeSet, ChallengeTrainer } from '@pokejs/core';
import { itemId, moveId, speciesId } from './ids';
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';
import { backOf, frontOf, painted } from './trainers';

const TRAINERS = 'a/2/0/2';
const SETS = 'a/2/0/3';
const HALL_SETS = 'a/2/0/4';
/** Donde están escritas las tablas, en bytes sueltos. */
const TABLES = 'asm/frontier_script_commands_data.s';
const CASTLE_TABLES = 'asm/battle_castle_data.s';
const BOARD_TABLES = 'asm/battle_arcade_game_board_data.s';
/** Las naturalezas, en su orden de siempre. */
const NATURES = 'hardy lonely brave adamant naughty bold docile relaxed impish lax timid hasty serious jolly naive modest mild quiet bashful rash calm gentle sassy careful quirky'.split(' ');
/** Las características de la máscara de esfuerzo, por su bit. */
const EFFORT = ['hp', 'attack', 'defense', 'speed', 'spAttack', 'spDefense'] as const;
/** Lo que se reparte de esfuerzo entre las que lleva, y lo más que cabe en una. */
const EFFORT_TOTAL = 510;
const EFFORT_MOST = 255;
/** Los que retan con sus propias reglas van detrás de estos. */
const REGULAR_TRAINERS = 300;
/** El dibujo de quien no tiene el suyo en la tabla (FrontierTrainer_GetClassSprite). */
const DEFAULT_SPRITE = 3;

/** Lo que suena contra los rivales corrientes y contra los jefes (la última fila de battle_intro_config.c). */
const MUSIC = 'seq_gs_vs_trainer';
const BRAIN_MUSIC = 'seq_gs_ba_brain';
/** Los aliados de la Torre, y dónde están sus dibujos de espaldas (TrainerClassToBackpicID). */
const FIRST_BACK = 4;
const ALLIES = ['cheryl', 'riley', 'buck', 'mira', 'marley'] as const;
const NARC_FRONT = 'a/0/5/8';
const NARC_BACK = 'a/0/0/6';
/** Los nombres de los tipos. */
const TYPE_NAMES = 735;

/** Lo que hace falta para sacarlos. */
export interface ChallengeOptions {
  readonly source: HeartGoldSource;
  readonly machines: ReadonlyMap<string, string>;
  /** ¿Existe ese objeto en el juego? */
  readonly hasItem: (id: string) => boolean;
  /** Los nombres de las clases, y los textos de un banco. */
  readonly classNames: readonly string[];
  readonly texts: (bank: number) => readonly string[];
  /** Pasa un texto a renglones de GBA. */
  readonly fit: (raw: string) => string;
  /** El número que tiene cada dibujo en el motor. */
  readonly spriteNumber: (name: string) => number;
}

/** Los bytes de una tabla escrita en ensamblador, desde su nombre hasta la línea en blanco. */
export const tableBytes = (text: string, name: string): readonly number[] => {
  const from = text.search(new RegExp(String.raw`^${name}:`, 'm'));
  if (from < 0) throw new Error(`No está la tabla ${name}`);
  // Hasta la siguiente etiqueta.
  const body = text.slice(from + name.length + 1);
  const end = body.search(/^\w+:/m);
  return [...(end < 0 ? body : body.slice(0, end)).matchAll(/0x([0-9A-F]+)/gi)].map((m) => parseInt(m[1] ?? '', 16));
};

/** Esos bytes, de dos en dos. */
const halves = (bytes: readonly number[]): number[] => bytes.flatMap((b, i) => (i % 2 === 0 ? [b + (bytes[i + 1] ?? 0) * 256] : []));

/** Una lista, en grupos del mismo tamaño (lo que sobre al final no cuenta). */
const groups = <T>(list: readonly T[], size: number): T[][] => Array.from({ length: Math.floor(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Uno de los equipos: especie, movimientos, esfuerzo, naturaleza, objeto y forma. */
const setOf = (file: Buffer, names: { readonly species: ReadonlyMap<number, string>; readonly moves: ReadonlyMap<number, string>; readonly items: ReadonlyMap<number, string> }, item: (constant: string) => string | null): ChallengeSet | null => {
  const species = names.species.get(file.readUInt16LE(0));
  // El primero de cada fichero está vacío: se cuentan desde 1.
  if (!species || species === 'SPECIES_NONE') return null;
  const mask = file[10] ?? 0;
  const trained = EFFORT.filter((_, bit) => (mask >> bit) & 1);
  const each = trained.length > 0 ? Math.min(EFFORT_MOST, Math.floor(EFFORT_TOTAL / trained.length)) : 0;
  const held = names.items.get(file.readUInt16LE(12));
  const heldId = held && held !== 'ITEM_NONE' ? item(held) : null;
  return {
    species: speciesId(species),
    moves: [2, 4, 6, 8].flatMap((at) => {
      const move = names.moves.get(file.readUInt16LE(at));
      return move && move !== 'MOVE_NONE' ? [moveId(move)] : [];
    }),
    evs: Object.fromEntries(trained.map((stat) => [stat, each])),
    nature: NATURES[file[11] ?? 0] ?? 'hardy',
    ...(heldId ? { item: heldId } : {}),
  };
};

/** De nombre a número, vuelto del revés; si dos se llaman igual vale el primero. */
const reversed = (table: ReadonlyMap<string, number>, prefix: string): ReadonlyMap<number, string> => {
  const out = new Map<number, string>();
  for (const [name, n] of table) if (name.startsWith(prefix) && !out.has(n)) out.set(n, name);
  return out;
};

/** Todo lo del Frente Batalla. */
export const extractChallenges = ({ source, machines, hasItem, classNames, texts, fit, spriteNumber }: ChallengeOptions): ChallengeData => {
  const tables = source.text(TABLES);
  const board = source.text(BOARD_TABLES);
  const castle = source.text(CASTLE_TABLES);
  const bytes = (name: string): readonly number[] => tableBytes(tables, name);
  const words = (name: string): number[] => halves(bytes(name));
  const constants = {
    species: reversed(source.constants('include/constants/species.h'), 'SPECIES_'),
    moves: reversed(source.constants('include/constants/moves.h'), 'MOVE_'),
    items: reversed(source.constants('include/constants/items.h'), 'ITEM_'),
  };
  const item = (constant: string): string | null => {
    const id = itemId(constant, machines);
    return hasItem(id) ? id : null;
  };
  const itemsOf = (numbers: readonly number[]): string[] => numbers.flatMap((n) => item(constants.items.get(n) ?? 'ITEM_NONE') ?? []);
  const setsOf = (narc: string): (ChallengeSet | null)[] => source.narc(narc).map((file) => setOf(file, constants, item));

  // Los entrenadores: su clase, su nombre, lo que dicen y con qué equipos cuentan.
  const classes = source.constants('include/constants/trainer_class.h');
  const classOf = reversed(classes, 'TRAINERCLASS_');
  const drawn = new Map([...source.text('src/frontier/frontier_trainers.c').matchAll(/\{\s*(TRAINERCLASS_\w+),\s*(SPRITE_\w+)\s*\}/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
  const byNumber = reversed(source.constants('include/constants/sprites.h'), 'SPRITE_');
  const women = new Set([...source.text('src/trainer_data.c').matchAll(/TRAINER_FEMALE,\s*\/\/ (TRAINERCLASS_\w+)/g)].map((m) => m[1] ?? ''));
  const names = texts(27);
  const lines = texts(724);
  const trainers = source.narc(TRAINERS).map((file, i): ChallengeTrainer => {
    const number = file.readUInt16LE(0);
    const kind = classOf.get(number) ?? '';
    const sprite = drawn.get(kind) ?? byNumber.get(DEFAULT_SPRITE) ?? '';
    return {
      trainerClass: (classNames[number] ?? '').toUpperCase(), classNumber: number, name: (names[i] ?? '').toUpperCase(), gender: women.has(kind) ? 'female' : 'male',
      sprite: `trainers/hg_${kind.replace('TRAINERCLASS_', '').toLowerCase()}.png`, object: spriteNumber(sprite),
      // Al llegar, al ganarle al jugador y al perder.
      lines: [0, 1, 2].map((k) => fit(lines[i * 3 + k] ?? '')),
      sets: Array.from({ length: file.readUInt16LE(2) }, (_, k) => file.readUInt16LE(4 + k * 2)),
    };
  });

  /** Lo que alquila el Castillo: con cada rango hay unos cuantos más, y siguen el orden de la lista. */
  const stock = (list: string, costs: string, counts: string): { item: string; price: number; rank: number }[] => {
    const [numbers, prices, most] = [list, costs, counts].map((name) => halves(tableBytes(castle, name))) as [number[], number[], number[]];
    return numbers.slice(0, most[2]).flatMap((n, i) => {
      const id = item(constants.items.get(n) ?? 'ITEM_NONE');
      return id ? [{ item: id, price: prices[i] ?? 0, rank: most.slice(0, 3).findIndex((top) => i < top) + 1 }] : [];
    });
  };

  const range = ([from = 0, to = 0]: readonly number[]): ChallengeRange => [from, to];
  // Hasta qué entrenador vale, de qué equipo a cuál, sus genes y si puede llevar alguno de la fila siguiente.
  const tiers = (name: string) => groups(bytes(name), 8).map(([t0 = 0, t1 = 0, a0 = 0, a1 = 0, b0 = 0, b1 = 0, iv = 0, better = 0]) => ({ trainers: t0 + t1 * 256, sets: [a0 + a1 * 256, b0 + b1 * 256] as const, iv, better: better === 1 }));
  const rounds = groups(words('gBattleFactoryRoundTrainerRanges'), 4).map(([a = 0, b = 0, c = 0, d = 0]) => ({ trainers: [a, b] as const, last: [c, d] as const }));
  const matron = [...groups(words('gBattleHallMatronSetRanges'), 2).slice(0, 4), words('gBattleHallGoldMatronSetRange').slice(0, 2)].map(range);
  const cells = /gBattleHallCellTypes\[\d+\][^{]*\{([^}]*)\}/.exec(source.text('src/frontier/frontier_link_lobby.c'))?.[1] ?? '';
  const boardBytes = (name: string): readonly number[] => tableBytes(board, name);
  return {
    music: MUSIC, brainMusic: BRAIN_MUSIC, allyBack: ALLIES.map((name) => `trainers/back/${name}.png`),
    typeNames: texts(TYPE_NAMES).slice(0, TYPES.length).map((name, i) => [TYPES[i] ?? '', name.toUpperCase()] as const),
    castleItems: stock('gBattleCastleRentalItems', 'gBattleCastleRentalItemCosts', 'gBattleCastlePartyAppItemCounts'),
    castleBerries: stock('gBattleCastleRentalBerries', 'gBattleCastleRentalBerryCosts', 'gBattleCastlePartyAppBerryCounts'),
    trainers, sets: setsOf(SETS), hallSets: setsOf(HALL_SETS), regular: REGULAR_TRAINERS, rounds,
    spareItems: itemsOf(words('gBattleTowerReplacementItems')),
    factory: {
      swaps: groups(bytes('gBattleFactoryTradeCountTiers'), 4).map(([n = 0]) => n),
      rentals50: tiers('gBattleFactoryLevel50SetRanges'), rentals100: tiers('gBattleFactoryOpenLevelRentalRanges'), rivals100: tiers('gBattleFactoryOpenLevelTrainerSetRanges'),
    },
    hall: {
      cells: [...cells.matchAll(/0x([0-9A-F]+)/gi)].map((m) => TYPES[parseInt(m[1] ?? '', 16)] ?? 'normal').slice(0, 17),
      ivs: groups(bytes('gBattleHallRankIVs'), 4).map(([n = 0]) => n),
      ranks: groups(words('gBattleHallRankSetRanges'), 2).map(range), matron,
      cellClasses: groups(words('gBattleHallCellTrainerClasses'), 4), rankClasses: groups(words('gBattleHallRankTrainerClasses'), 8),
      classes: words('gBattleHallTrainerClasses').slice(0, REGULAR_TRAINERS),
      prizes: [...(/battleHallWinStreakBP\[\] = \{([\s\S]*?)\n\};/.exec(source.text('src/scrcmd_battle_hall.c'))?.[1] ?? '').matchAll(/\{\s*(\d+),\s*(\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])] as const),
      types: groups(words('gBattleHallSetTypes'), 2).map((pair) => pair.map((n) => TYPES[n] ?? 'normal')),
    },
    arcade: {
      thresholds: boardBytes('gBattleArcadeEventColorThresholds').slice(0, 4), odds: groups(boardBytes('gBattleArcadeEventColorOdds'), 4),
      streaks: boardBytes('gBattleArcadeEventStreakFlags').slice(0, 7), rounds: boardBytes('gBattleArcadeEventRoundFlags').slice(0, 32),
      delays: groups(boardBytes('gBattleArcadeCursorDelays'), 2).map(([n = 0]) => n),
      berries: ['gBattleArcadeBerries_Rank0', 'gBattleArcadeBerries_Rank3', 'gBattleArcadeBerries_Rank6'].map((name) => itemsOf(words(name))),
      items: ['gBattleArcadeItems_Rank0', 'gBattleArcadeItems_Rank3', 'gBattleArcadeItems_Rank6'].map((name) => itemsOf(words(name))),
    },
  };
};

/** Los dibujos de los rivales, de frente, y los de los aliados, de espaldas. */
export const challengePictures = (source: HeartGoldSource, data: ChallengeData): Picture[] => {
  // Muchos comparten clase: cada dibujo sale una vez.
  const classes = new Map(data.trainers.map((t) => [t.sprite, t.classNumber]));
  const drawn = (path: string, narc: string, i: number, frame: (picture: Texture) => Texture): Picture[] => {
    const picture = painted(source, narc, i);
    if (!picture) return [];
    const { width, height, rgba } = frame(picture);
    return [{ path, png: encodeRgba(width, height, rgba) }];
  };
  return [
    ...[...classes].flatMap(([path, n]) => drawn(path, NARC_FRONT, n, (picture) => frontOf(picture))),
    ...data.allyBack.flatMap((path, i) => drawn(path, NARC_BACK, FIRST_BACK + i, backOf)),
  ];
};

/** Los tipos, por su número en la 4.ª generación (el 9 es el que no se conoce). */
const TYPES = 'normal fighting flying poison ground rock bug ghost steel mystery fire water grass electric psychic ice dragon dark'.split(' ');
