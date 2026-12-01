import { describe, expect, it } from 'vitest';
import { baseDefines, collectDefines, evalExpr, resolveConditionals } from '../src/lib/c/preprocessor';
import { braceList, designatedEntries, macroArgs, parseFields, splitTernary, stringLiterals } from '../src/lib/c/structs';

const defines = collectDefines(['#define GEN_5 4\n#define GEN_9 8\n#define GEN_LATEST GEN_9\n#define P_UPDATED_STATS GEN_LATEST'], baseDefines());

describe('Preprocesador de C', () => {
  it('evalúa expresiones con macros, ternarios y defined()', () => {
    expect(evalExpr('P_UPDATED_STATS >= GEN_5', defines)).toBe(1);
    expect(evalExpr('P_UPDATED_STATS >= GEN_5 ? 142 : 141', defines)).toBe(142);
    expect(evalExpr('defined(GEN_9) && !defined(NOPE)', defines)).toBe(1);
    expect(evalExpr('(2 * 50 / 5) + 2', defines)).toBe(22);
    expect(evalExpr('UNDEFINED_THING', defines)).toBe(0);
  });

  it('elimina las ramas inactivas y respeta #elif/#else anidados', () => {
    const text = [
      '#if P_UPDATED_STATS >= GEN_9',
      'A',
      '#if FALSE',
      'B',
      '#else',
      'C',
      '#endif',
      '#elif TRUE',
      'D',
      '#else',
      'E',
      '#endif',
    ].join('\n');
    expect(resolveConditionals(text, new Map(defines)).split('\n').filter(Boolean)).toEqual(['A', 'C']);
  });

  it('registra las #define de las ramas activas', () => {
    const local = new Map(defines);
    resolveConditionals('#if TRUE\n#define LOCAL_X { 1, 2 }\n#endif\n#if FALSE\n#define LOCAL_Y 3\n#endif', local);
    expect(local.get('LOCAL_X')).toBe('{ 1, 2 }');
    expect(local.has('LOCAL_Y')).toBe(false);
  });
});

describe('Lectura de structs', () => {
  const source = `
    [SPECIES_TEST] =
    {
        .baseHP = 45,
        .types = MON_TYPES(TYPE_GRASS, TYPE_POISON),
        .speciesName = _("Test"),
        .description = COMPOUND_STRING("Line one\\n" "line two."),
        SHADOW(1, -1, SHADOW_SIZE_S)
        .evolutions = EVOLUTION({EVO_LEVEL, 16, SPECIES_NEXT}),
    },
  `;

  it('encuentra entradas designadas y sus campos', () => {
    const [entry] = designatedEntries(source, 'SPECIES_[A-Z_]+');
    expect(entry?.key).toBe('SPECIES_TEST');
    const fields = parseFields(entry?.body ?? '');
    expect(fields.get('baseHP')).toBe('45');
    expect(macroArgs(fields.get('types') ?? '', 'MON_TYPES')).toEqual(['TYPE_GRASS', 'TYPE_POISON']);
    expect(stringLiterals(fields.get('speciesName') ?? '')).toBe('Test');
    expect(stringLiterals(fields.get('description') ?? '')).toBe('Line one\nline two.');
    // La macro SHADOW(...) sin coma no debe tragarse el campo siguiente.
    expect(braceList(macroArgs(fields.get('evolutions') ?? '', 'EVOLUTION')?.[0] ?? '')).toEqual(['EVO_LEVEL', '16', 'SPECIES_NEXT']);
  });

  it('separa ternarios de nivel superior respetando paréntesis', () => {
    expect(splitTernary('A ? (B ? 1 : 2) : 3')).toEqual(['A', '(B ? 1 : 2)', '3']);
    expect(splitTernary('MON_COORDS_SIZE(32, 40)')).toBeNull();
  });
});
