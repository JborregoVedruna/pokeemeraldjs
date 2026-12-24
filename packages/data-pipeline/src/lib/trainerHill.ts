import { matchBracket, splitTopLevel, stringLiterals } from './c/structs';
import type { SourceContext } from './SourceContext';

/**
 * Lectura de la Colina Entrenador (src/data/battle_frontier/trainer_hill.h y src/trainer_hill.c): los modos de reto,
 * con sus cuatro pisos, sus dos entrenadores por piso (seis Pokémon de Torre Batalla, tres de cada uno) y el mapa de
 * 16×16 de cada piso (metatiles y colisiones en binario).
 */

/** Valor de un inicializador de C: texto, lista (posicional o [n] =) u objeto (.campo =). */
export type CInit = string | CInit[] | { [field: string]: CInit };

/** Lee un inicializador `{ … }` (o un valor suelto) en su estructura. */
export const parseInit = (expr: string): CInit => {
  const t = expr.trim();
  if (!t.startsWith('{')) return t;
  const parts = splitTopLevel(t.slice(1, matchBracket(t, 0)));
  if (parts.length > 0 && parts.every((p) => /^\.\s*\w+\s*=/.test(p))) {
    const out: { [field: string]: CInit } = {};
    for (const p of parts) {
      const m = /^\.\s*(\w+)\s*=\s*([\s\S]*)$/.exec(p);
      if (m?.[1]) out[m[1]] = parseInit(m[2] ?? '');
    }
    return out;
  }
  const list: CInit[] = [];
  let next = 0;
  for (const p of parts) {
    const m = /^\[\s*(\d+)\s*\]\s*=\s*([\s\S]*)$/.exec(p);
    if (m) {
      next = Number(m[1]);
      list[next] = parseInit(m[2] ?? '');
    } else list[next] = parseInit(p);
    next++;
  }
  return list;
};

/** El valor como `struct`; vacío si no lo es. */
const obj = (v: CInit | undefined): { [field: string]: CInit } => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
/** El valor como lista; vacía si no lo es. */
const arr = (v: CInit | undefined): CInit[] => (Array.isArray(v) ? v : []);
/** El valor como texto; vacío si no lo es. */
const str = (v: CInit | undefined): string => (typeof v === 'string' ? v : '');

export interface HillMon {
  readonly species: string;
  readonly heldItem: string;
  readonly moves: readonly string[];
  readonly evs: Readonly<Record<string, number>>;
  readonly ivs: Readonly<Record<string, number>>;
  readonly abilityNum: number;
  readonly personality: number;
  readonly nickname: string;
  readonly friendship: string;
}

export interface HillTrainer {
  readonly name: string;
  readonly facilityClass: string;
  /** Frases de Easy Chat (EC_WORD_*, EC_MOVE(X), EC_MOVE2(X), EC_EMPTY_WORD), seis palabras cada una. */
  readonly speechBefore: readonly string[];
  readonly speechWin: readonly string[];
  readonly speechLose: readonly string[];
  readonly speechAfter: readonly string[];
  /** Los seis huecos (null los DUMMY_HILL_MON): el primer entrenador usa 0-2 y el segundo 3-5. */
  readonly mons: readonly (HillMon | null)[];
}

export interface HillFloor {
  readonly trainerNum1: number;
  readonly trainerNum2: number;
  readonly trainers: readonly HillTrainer[];
  readonly metatileFile: string;
  readonly collisionFile: string;
  /** COORDS_XY(x, y): desde la fila HILL_FLOOR_HEIGHT_MARGIN. */
  readonly trainerCoords: readonly { readonly x: number; readonly y: number }[];
  /** TRAINER_DIRS(a, b): DIR_* de cada uno. */
  readonly trainerDirections: readonly string[];
  /** TRAINER_RANGE(a, b). */
  readonly trainerRanges: readonly number[];
}

export interface HillMode {
  /** HILL_MODE_* (NORMAL, VARIETY, UNIQUE, EXPERT), en el orden de sChallengeData. */
  readonly mode: string;
  readonly numTrainers: number;
  readonly numFloors: number;
  readonly floors: readonly HillFloor[];
}

/** Un número, escrito o por el nombre de su constante. */
const num = (v: string, defines: ReadonlyMap<string, number>): number => {
  const t = v.trim();
  if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t, 16);
  if (/^-?\d+$/.test(t)) return Number(t);
  return defines.get(t) ?? 0;
};

/** Los dos argumentos de una macro. */
const macroPair = (v: string, name: string): [string, string] => {
  const m = new RegExp(String.raw`${name}\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)`).exec(v);
  return [m?.[1] ?? '', m?.[2] ?? ''];
};

const STATS = ['hp', 'attack', 'defense', 'speed', 'spAttack', 'spDefense'] as const;

/** Lee un Pokémon de la Colina, o `null` si el hueco está vacío. */
const readMon = (v: CInit, defines: ReadonlyMap<string, number>): HillMon | null => {
  const o = obj(v);
  const species = str(o['species']);
  if (!species) return null;
  const stat = (suffix: string): Record<string, number> =>
    Object.fromEntries(STATS.map((s) => [s, num(str(o[`${s}${suffix}`]) || '0', defines)]));
  return {
    species,
    heldItem: str(o['heldItem']) || 'ITEM_NONE',
    moves: arr(o['moves']).map(str).filter(Boolean),
    evs: stat('EV'),
    ivs: stat('IV'),
    abilityNum: num(str(o['abilityNum']) || '0', defines),
    personality: num(str(o['personality']) || '0', defines),
    nickname: stringLiterals(str(o['nickname'])),
    friendship: str(o['friendship']),
  };
};

/** Lee un entrenador de la Colina. */
const readTrainer = (v: CInit, defines: ReadonlyMap<string, number>): HillTrainer => {
  const o = obj(v);
  const words = (f: string): string[] => arr(o[f]).map(str);
  return {
    name: stringLiterals(str(o['name'])).replace(/\$+\s*$/, '').trim(),
    facilityClass: str(o['facilityClass']),
    speechBefore: words('speechBefore'),
    speechWin: words('speechWin'),
    speechLose: words('speechLose'),
    speechAfter: words('speechAfter'),
    mons: arr(o['mons']).map((m) => readMon(m, defines)),
  };
};

/** Lee un piso de la Colina. */
const readFloor = (v: CInit, defines: ReadonlyMap<string, number>): HillFloor => {
  const o = obj(v);
  const map = obj(o['map']);
  const [d1, d2] = macroPair(str(map['trainerDirections']), 'TRAINER_DIRS');
  const [r1, r2] = macroPair(str(map['trainerRanges']), 'TRAINER_RANGE');
  return {
    trainerNum1: num(str(o['trainerNum1']), defines),
    trainerNum2: num(str(o['trainerNum2']), defines),
    trainers: arr(o['trainers']).map((t) => readTrainer(t, defines)),
    metatileFile: stringLiterals(str(map['metatileData'])),
    collisionFile: stringLiterals(str(map['collisionData'])),
    trainerCoords: arr(map['trainerCoords']).map((c) => {
      const [x, y] = macroPair(str(c), 'COORDS_XY');
      return { x: Number(x), y: Number(y) };
    }),
    trainerDirections: [d1, d2],
    trainerRanges: [Number(r1), Number(r2)],
  };
};

/** Los modos de la Colina en el orden de sChallengeData (HILL_MODE_*). */
export const readTrainerHill = (source: SourceContext): HillMode[] => {
  const text = source.read('src/data/battle_frontier/trainer_hill.h').replace(/\r/g, '').replace(/\/\/[^\n]*/g, '');
  const code = source.read('src/trainer_hill.c');
  const constants = source.read('include/constants/trainer_hill.h');
  const defines = new Map<string, number>(
    [...constants.matchAll(/#define\s+(\w+)\s+(\d+)\b/g)].map((m) => [m[1] ?? '', Number(m[2])]),
  );
  defines.set('MAX_FRIENDSHIP', 255);
  defines.set('NUM_TRAINER_HILL_TRAINERS', (defines.get('NUM_TRAINER_HILL_FLOORS') ?? 4) * (defines.get('HILL_TRAINERS_PER_FLOOR') ?? 2));
  const block = (name: string): string => {
    const m = new RegExp(String.raw`\b${name}(?:\[\])?\s*=\s*\{`).exec(text);
    if (!m) return '';
    const open = m.index + m[0].length - 1;
    return text.slice(open, matchBracket(text, open) + 1);
  };
  const challenges = /sChallengeData\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(code)?.[1] ?? '';
  const floorsOf = /sFloorData\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(code)?.[1] ?? '';
  const modes: HillMode[] = [];
  for (const m of challenges.matchAll(/\[(HILL_MODE_\w+)\]\s*=\s*&(\w+)/g)) {
    const mode = m[1] ?? '';
    const challenge = obj(parseInit(block(m[2] ?? '')));
    const floorsName = new RegExp(String.raw`\[${mode}\]\s*=\s*&(\w+)`).exec(floorsOf)?.[1] ?? '';
    const floors = arr(parseInit(block(floorsName))).map((f) => readFloor(f, defines));
    modes.push({
      mode: mode.replace(/^HILL_MODE_/, ''),
      numTrainers: num(str(challenge['numTrainers']), defines),
      numFloors: num(str(challenge['numFloors']), defines),
      floors,
    });
  }
  return modes;
};

/** Un piso de la Torre Entrenador (struct TrainerTowerFloor), con su nombre en trainer_tower_sets.c. */
export interface TowerFloor {
  readonly name: string;
  readonly challengeType: string;
  readonly prize: string;
  readonly trainers: readonly HillTrainer[];
}

/** sTrainerTowerFloor_*: todos los pisos. */
export const readTowerFloors = (source: SourceContext): TowerFloor[] => {
  const raw = source.read('src/trainer_tower_sets.c').replace(/\r/g, '').replace(/\/\/[^\n]*/g, '');
  const defines = new Map<string, number>([...raw.matchAll(/#define\s+(PERSONALITY_\w+)\s+(0x[0-9A-Fa-f]+|\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  defines.set('MAX_FRIENDSHIP', 255);
  // Los huecos sin entrenador (DUMMY_TOWER_TEAM) y sin Pokémon.
  const text = raw.replace(/^#define DUMMY[^\n]*$/gm, '').replace(/DUMMY_TOWER_(?:TEAM|MON)\(\w+\)/g, '{}').replace(/\b0xFFFF\b/g, 'EC_EMPTY_WORD');
  return [...text.matchAll(/TrainerTowerFloor (s\w+)\s*=\s*\{/g)].map((m) => {
    const open = (m.index ?? 0) + m[0].length - 1;
    const o = obj(parseInit(text.slice(open, matchBracket(text, open) + 1)));
    return { name: m[1] ?? '', challengeType: str(o['challengeType']), prize: str(o['prize']), trainers: arr(o['trainers']).map((t) => readTrainer(t, defines)) };
  });
};

/** gTrainerTowerFloors: los pisos de cada reto. */
export const readTowerChallenges = (source: SourceContext): string[][] => {
  const text = source.read('src/trainer_tower_sets.c').replace(/\r/g, '');
  const body = /gTrainerTowerFloors\[[^=]*=\s*\{([\s\S]*?)\n\};/.exec(text)?.[1] ?? '';
  return [...body.matchAll(/\[CHALLENGE_TYPE_\w+\]\s*=\s*\{([^}]*)\}/g)].map((m) => [...(m[1] ?? '').matchAll(/&(s\w+)/g)].map((f) => f[1] ?? ''));
};

/** Lo de cada FACILITY_CLASS_*: su gráfico en el mapa, si es chica, su clase de entrenador y su retrato. */
export interface FacilityClassInfo {
  readonly gfx: string;
  readonly female: boolean;
  readonly trainerClass: string;
  readonly pic: string;
}

/**
 * gTowerMaleFacilityClasses / gTowerFemaleFacilityClasses (battle_tower.c, FacilityClassToGraphicsId) y
 * gFacilityClassToTrainerClass / gFacilityClassToPicIndex (trainer_class_lookups.h).
 */
export const readFacilityClasses = (source: SourceContext): Map<string, FacilityClassInfo> => {
  const tower = source.read('src/battle_tower.c');
  const lookups = source.read('src/data/pokemon/trainer_class_lookups.h');
  const table = (name: string): Map<string, string> => {
    const body = new RegExp(String.raw`${name}\[\]\s*=\s*\{([\s\S]*?)\};`).exec(lookups)?.[1] ?? '';
    return new Map([...body.matchAll(/\[(FACILITY_CLASS_\w+)\]\s*=\s*(\w+)/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
  };
  const classes = table('gFacilityClassToTrainerClass');
  const pics = table('gFacilityClassToPicIndex');
  const gfx = new Map<string, { gfx: string; female: boolean }>();
  for (const [list, female] of [['gTowerMaleFacilityClasses', false], ['gTowerFemaleFacilityClasses', true]] as const) {
    const body = new RegExp(String.raw`${list}\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};`).exec(tower)?.[1] ?? '';
    for (const m of body.matchAll(/\{\s*(FACILITY_CLASS_\w+)\s*,\s*(OBJ_EVENT_GFX_\w+)\s*\}/g)) gfx.set(m[1] ?? '', { gfx: m[2] ?? '', female });
  }
  const out = new Map<string, FacilityClassInfo>();
  for (const [facility, trainerClass] of classes) {
    // FacilityClassToGraphicsId: las que no están en ninguna lista salen con OBJ_EVENT_GFX_BOY_1.
    const g = gfx.get(facility) ?? { gfx: 'OBJ_EVENT_GFX_BOY_1', female: false };
    out.set(facility, { gfx: g.gfx.replace(/^OBJ_EVENT_GFX_/, '').toLowerCase(), female: g.female, trainerClass, pic: pics.get(facility) ?? '' });
  }
  return out;
};

/** Id de un entrenador de la Colina (no existe en el original: allí es localId 1 o 2 del piso). */
export const hillTrainerId = (mode: string, floor: number, index: number): string => `TRAINER_HILL_${mode}_${floor + 1}F_${index + 1}`;
