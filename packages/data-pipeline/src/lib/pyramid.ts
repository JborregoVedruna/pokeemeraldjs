import type { SourceContext } from './SourceContext';

/**
 * battle_pyramid.c y sus datos: lo que necesita el motor para la Pirámide Batalla (las funciones, los pisos, los objetos,
 * las pistas tras los combates, los salvajes de cada ronda, la música de encuentro y la mochila del principio).
 */
export const readPyramid = (source: SourceContext, camel: (s: string) => string) => {
  const pc = source.read('src/battle_pyramid.c');
  const h = source.read('include/constants/battle_pyramid.h');
  const def = (text: string, name: string, fallback = 0): number => Number(new RegExp(String.raw`#define\s+${name}\s+(\d+)`).exec(text)?.[1] ?? fallback);
  const block = (name: string): string => new RegExp(String.raw`${name}\[[^\]]*\](?:\[[^\]]*\])*\s*=\s*\{([\s\S]*?)\n\};`).exec(pc)?.[1] ?? '';
  const pairs = (name: string): number[][] => [...block(name).matchAll(/\{\s*(-?\d+)\s*,\s*(-?\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const flat = (name: string): number[] => (new RegExp(String.raw`${name}\[[^\]]*\]\s*=\s*\{([^}]*)\}`).exec(pc)?.[1] ?? '').split(',').map((v) => Number(v.trim())).filter((v) => !Number.isNaN(v));
  const items = (body: string): string[] => [...body.matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
  const positions = Object.fromEntries([...h.matchAll(/#define\s+OBJ_POSITIONS_(\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const floorTemplates = [...block('sPyramidFloorTemplates').matchAll(/\{\s*\.numItems\s*=\s*(\d+),\s*\.numTrainers\s*=\s*(\d+),\s*\.itemPositions\s*=\s*OBJ_POSITIONS_(\w+),\s*\.trainerPositions\s*=\s*OBJ_POSITIONS_(\w+),\s*\.runMultiplier\s*=\s*(\d+),\s*\.layoutOffsets\s*=\s*\{([^}]*)\}/g)]
    .map((m) => ({
      numItems: Number(m[1]), numTrainers: Number(m[2]), itemPositions: positions[m[3] ?? ''] ?? 0, trainerPositions: positions[m[4] ?? ''] ?? 0,
      runMultiplier: Number(m[5]), layoutOffsets: (m[6] ?? '').split(',').map((v) => Number(v.trim())),
    }));
  const rows = (name: string): string[][] => [...block(name).matchAll(/\{([^{}]*)\}/g)].map((m) => items(m[1] ?? ''));
  // sTrainerTextGroups: [clase de instalación, grupo de textos]; sPostBattleTexts[grupo][tipo][índice] -> etiqueta.
  const textGroups = [...block('sTrainerTextGroups').matchAll(/\{\s*FACILITY_CLASS_(\w+)\s*,\s*(\d+)\s*\}/g)].map((m) => [`FACILITY_CLASS_${m[1]}`, Number(m[2])] as const);
  const hintTables = (prefix: string, n: number): string[] => [...block(`${prefix}${n}`).matchAll(/(BattlePyramid_Text_\w+)/g)].map((m) => m[1] ?? '');
  const groups = [1, 2, 3, 4, 5, 6].map((n) => [hintTables('sExitDirectionHintTexts', n), hintTables('sRemainingItemsHintTexts', n), hintTables('sRemainingTrainersHintTexts', n)]);
  const hintNames = Object.fromEntries([...h.matchAll(/#define\s+HINT_(\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  const hintTypes = [...block('sHintTextTypes').matchAll(/HINT_(\w+)/g)].map((m) => hintNames[m[1] ?? ''] ?? 0);
  // sTrainerClassEncounterMusic: clase de entrenador -> música de encuentro (TRAINER_ENCOUNTER_MUSIC_*).
  const encounterMusic = Object.fromEntries([...block('sTrainerClassEncounterMusic').matchAll(/\{\s*TRAINER_CLASS_(\w+)\s*,\s*TRAINER_ENCOUNTER_MUSIC_(\w+)\s*\}/g)].map((m) => [m[1] ?? '', (m[2] ?? '').toLowerCase()]));
  const wild = (file: string, prefix: string) => {
    const text = source.read(file);
    const out: { species: string; lvl: number; abilityNum: number; moves: string[] }[][] = [];
    for (const m of text.matchAll(new RegExp(String.raw`static const struct PyramidWildMon ${prefix}_Round(\d+)\[\]\s*=\s*\{([\s\S]*?)\n\};`, 'g'))) {
      out[Number(m[1]) - 1] = [...(m[2] ?? '').matchAll(/\.species\s*=\s*SPECIES_(\w+),\s*\.lvl\s*=\s*(\d+),\s*\.abilityNum\s*=\s*(\w+),\s*\.moves\s*=\s*\{([^}]*)\}/g)].map((x) => ({
        species: (x[1] ?? '').toLowerCase(), lvl: Number(x[2]), abilityNum: x[3] === 'ABILITY_RANDOM' ? 2 : Number(x[3]),
        moves: [...(x[4] ?? '').matchAll(/MOVE_(\w+)/g)].map((y) => (y[1] ?? '').toLowerCase()).filter((y) => y !== 'none'),
      }));
    }
    return out;
  };
  const metatile = (name: string): number => {
    const labels = source.read('include/constants/metatile_labels.h');
    return Number(new RegExp(String.raw`#define\s+${name}\s+(0x[0-9A-Fa-f]+|\d+)`).exec(labels)?.[1] ?? 0);
  };
  const bag = [...(/static void InitPyramidBagItems\([^)]*\)\s*\{[\s\S]*?\n\}/.exec(pc)?.[0] ?? '').matchAll(/AddPyramidBagItem\(ITEM_(\w+),\s*(\d+)\)/g)].map((m) => [(m[1] ?? '').toLowerCase(), Number(m[2])] as const);
  // Los requisitos de cada ronda (battle_pyramid_wild_requirements.h, con BATTLE_PYRAMID_RANDOM_ENCOUNTERS).
  const reqText = source.read('src/data/battle_frontier/battle_pyramid_wild_requirements.h').replace(/\/\/[^\n]*/g, '');
  const listOf = (name: string | undefined, prefix: string): string[] =>
    name ? [...(new RegExp(String.raw`${name}\[\]\s*=\s*\{([\s\S]*?)\};`).exec(reqText)?.[1] ?? '').matchAll(new RegExp(`${prefix}_(\\w+)`, 'g'))].map((m) => (m[1] ?? '').toLowerCase()) : [];
  const wildRequirements = [...reqText.matchAll(/\n    \[(\d+)\] =[^{]*\{([\s\S]*?)\n    \},/g)].map((m) => {
    const type = /\.type = TYPE_(\w+)/.exec(m[2] ?? '')?.[1]?.toLowerCase();
    // Las habilidades solo cuentan si la ronda dice cuántas son (nAbilities).
    const abilities = /\.nAbilities/.test(m[2] ?? '') ? [...(m[2] ?? '').matchAll(/ABILITY_(\w+)/g)].map((a) => (a[1] ?? '').toLowerCase()) : [];
    const moves = listOf(/\.moves = (\w+)/.exec(m[2] ?? '')?.[1], 'MOVE');
    const evolutionItems = listOf(/\.evoItems = (\w+)/.exec(m[2] ?? '')?.[1], 'ITEM');
    return { ...(type && type !== 'mystery' ? { type } : {}), ...(moves.length ? { moves } : {}), ...(abilities.length ? { abilities } : {}), ...(evolutionItems.length ? { evolutionItems } : {}) };
  });
  return {
    wildRequirements,
    functions: Object.fromEntries([...h.matchAll(/#define\s+BATTLE_PYRAMID_FUNC_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
    data: Object.fromEntries([...h.matchAll(/#define\s+PYRAMID_DATA_(\w+)\s+(\d+)/g)].map((m) => [camel(m[1] ?? ''), Number(m[2])])),
    lightSet: def(h, 'PYRAMID_LIGHT_SET_RADIUS'), lightIncr: def(h, 'PYRAMID_LIGHT_INCR_RADIUS', 1),
    locations: { none: def(h, 'PYRAMID_LOCATION_NONE'), floor: def(h, 'PYRAMID_LOCATION_FLOOR', 1), top: def(h, 'PYRAMID_LOCATION_TOP', 2) },
    rounds: def(h, 'TOTAL_PYRAMID_ROUNDS', 20),
    maxTrainers: def(h, 'MAX_PYRAMID_TRAINERS', 8),
    floorTemplates,
    templateOptions: pairs('sPyramidFloorTemplateOptions'),
    templateOffsets: flat('sFloorTemplateOffsets'),
    borderedSquares: [...block('sBorderedSquareIds').matchAll(/\{([^{}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((v) => Number(v.trim()))),
    pickupSlots: pairs('sPickupItemSlots'),
    pickupOffsets: flat('sPickupItemOffsets'),
    pickupItems: { lvl50: rows('sPickupItemsLvl50'), open: rows('sPickupItemsLvlOpen') },
    textGroups,
    hintTexts: groups,
    hintTypes,
    encounterMusic,
    wildMons: { lvl50: wild('src/data/battle_frontier/battle_pyramid_level_50_wild_mons.h', 'sLevel50WildMons'), open: wild('src/data/battle_frontier/battle_pyramid_open_level_wild_mons.h', 'sOpenLevelWildMons') },
    exitMetatile: metatile('METATILE_BattlePyramid_Exit'),
    floorMetatile: metatile('METATILE_BattlePyramid_Floor'),
    earlyPrizes: items(/sShortStreakRewardItems\[\]\s*=\s*\{([^}]*)\}/.exec(pc)?.[1] ?? ''),
    latePrizes: items(/sLongStreakRewardItems\[\]\s*=\s*\{([^}]*)\}/.exec(pc)?.[1] ?? ''),
    latePrizeAfter: Number(/pyramidWinStreaks\[gSaveBlock2Ptr->frontier\.lvlMode\]\s*>\s*(\d+)\)/.exec(pc)?.[1] ?? 41),
    bagStart: bag,
    bagSize: def(source.read('include/constants/global.h'), 'PYRAMID_BAG_ITEMS_COUNT', 10),
    squares: Array.from({ length: 16 }, (_, i) => `BattlePyramidSquare${String(i + 1).padStart(2, '0')}`),
    // gBattlePyramidWildMonHeaders: por piso, la tasa y en cada hueco el índice de la lista de salvajes de la ronda
    // (GenerateBattlePyramidWildMon usa el número de especie del hueco − 1).
    floorEncounters: (() => {
      const wild = JSON.parse(source.read('src/data/wild_encounters.json')) as { wild_encounter_groups: { label: string; encounters: { base_label: string; land_mons?: { encounter_rate: number; mons: { species: string }[] } }[] }[] };
      const speciesH = source.read('include/constants/species.h');
      const num = (c: string): number => Number(new RegExp(String.raw`\b${c}\s*=\s*(\d+)`).exec(speciesH)?.[1] ?? 1);
      const group = wild.wild_encounter_groups.find((g) => g.label === 'gBattlePyramidWildMonHeaders');
      return (group?.encounters ?? []).map((e) => ({ rate: e.land_mons?.encounter_rate ?? 0, slots: (e.land_mons?.mons ?? []).map((m) => num(m.species) - 1) }));
    })(),
  };
};
