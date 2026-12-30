import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { randomPools } from '../src/lib/randomPools';

const FILE = 'src/data/random_mon_generator.h';
const NAMES = 'include/constants/random_mon_generation.h';
/** Un decompilado con solo esos dos ficheros. */
const source = (text: string | null) => {
  const root = mkdtempSync(join(tmpdir(), 'azar-'));
  const files: Record<string, string> = {
    [NAMES]: 'enum { SPECIES_GENERATOR_NO_SUPERMONS, SPECIES_GENERATOR_LIMITED_POOL, SPECIES_GENERATOR_BST_RESTRICTED, RANDOM_SPECIES_OPTIONS_COUNT, };\nenum { ITEM_GENERATOR_STANDARD, ITEM_GENERATOR_LIMITED_POOL, RANDOM_ITEM_OPTIONS_COUNT, };',
    ...(text === null ? {} : { [FILE]: text }),
  };
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  return {
    root, read: (path: string) => readFileSync(join(root, path), 'utf8'),
    // Los nombres de un enum que empieza por ese, numerados.
    enumValues: (raw: string, first: string) => new Map((/\{([^}]*)\}/.exec(raw.slice(raw.lastIndexOf('enum', raw.indexOf(first))))?.[1] ?? '').split(',').map((n) => n.trim()).filter(Boolean).map((n, i) => [n, i] as const)),
  };
};

describe('las reglas del azar de cada juego', () => {
  it('sin el fichero, nada; con las tablas vacías, reglas sin poner', () => {
    expect(randomPools(source(null) as never)).toEqual({});
    expect(randomPools(source('static const struct X sRandomSpeciesGeneratorOptions[N] =\n{\n};') as never)).toEqual({ randomSpecies: [{}, {}, {}], randomItems: [{}, {}] });
  });

  it('las rellenas, con sus listas y sus interruptores', () => {
    const text = `
static const enum Species sPool[] = { SPECIES_ABRA, SPECIES_MEW };
static const enum Species sBanned[] = { SPECIES_DITTO };
static const enum HoldEffect sEffects[] = { HOLD_EFFECT_LEFTOVERS };
static const enum Item sItems[] = { ITEM_POTION };
static const struct RandomSpeciesGeneratorOptions sRandomSpeciesGeneratorOptions[RANDOM_SPECIES_OPTIONS_COUNT] =
{
    [SPECIES_GENERATOR_NO_SUPERMONS] =
    {
        .banLegendary = TRUE,
        .banParadox = TRUE, // también estas
        .banMythical = FALSE,
        .bannedSpecies = sBanned,
        .dexMode = RANDOM_MON_DEX_HOENN,
    },
    [SPECIES_GENERATOR_LIMITED_POOL] =
    {
        .speciesPool = sPool,
        .randomizeForms = TRUE,
    },
    [SPECIES_GENERATOR_BST_RESTRICTED] =
    {
        .filterFunc = &IsInBstRangeFilterFunc,
    },
};
static const struct RandomItemGeneratorOptions sRandomItemGeneratorOptions[RANDOM_ITEM_OPTIONS_COUNT] =
{
    [ITEM_GENERATOR_STANDARD] =
    {
        .bannedHoldEffects = sEffects,
        .filterFunc = IsHeldItemFilterFunc,
    },
    [ITEM_GENERATOR_LIMITED_POOL] =
    {
        .heldItemPool = sItems,
    },
};`;
    expect(randomPools(source(text) as never)).toEqual({
      randomSpecies: [{ banned: ['ditto'], noLegendary: true, noParadox: true, regional: true }, { pool: ['abra', 'mew'], forms: true }, { byStats: true }],
      randomItems: [{ bannedEffects: ['leftovers'], heldOnly: true }, { pool: ['potion'] }],
    });
  });
});
