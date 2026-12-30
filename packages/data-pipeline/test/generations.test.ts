import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BATTLE_RULES, CHAMPIONS, FIELD_RULES, type GenerationData, type Move } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { SOURCE_ROOT } from '../src/config';
import { ruleDefine } from '../src/extractors/features';
import { changesByGeneration, differences, rulesIn } from '../src/extractors/generations';
import { readMoves } from '../src/extractors/moves';
import { SourceContext } from '../src/lib/SourceContext';
import { layeredFile } from '../../pokeengine/files/layers.mjs';

const EMERALD = fileURLToPath(new URL('../../pokeemerald/public', import.meta.url));

const read = <T>(file: string): T => JSON.parse(readFileSync(layeredFile(EMERALD, `data/${file}`)!, 'utf8')) as T;
const there = existsSync(join(SOURCE_ROOT, 'include/config/battle.h'));

describe('datos de otras generaciones', () => {
  it('en qué se diferencian dos entradas', () => {
    expect(differences({ a: 1, b: [1] }, { a: 1, b: [1] })).toBeNull();
    expect(differences<object>({ a: 1, b: 2 }, { a: 3 })).toEqual({ a: 3, b: null });
    expect(differences({ a: 1, description: 'x' }, { a: 2, description: 'y' }, ['description'])).toEqual({ description: 'y' });
  });

  it('las generaciones seguidas que cambian lo mismo van juntas', () => {
    expect(changesByGeneration('updatedMoveData', (g) => (g < 4 ? 'a' : g === 6 ? 'b' : g === CHAMPIONS ? 'a' : null))).toEqual([
      { rule: 'updatedMoveData', from: 1, to: 3, changes: 'a' }, { rule: 'updatedMoveData', from: 6, to: 6, changes: 'b' }, { rule: 'updatedMoveData', from: CHAMPIONS, to: CHAMPIONS, changes: 'a' },
    ]);
  });

  it.runIf(there)('los movimientos salen igual que en moves.json, y los que quitan la protección dicen con qué texto', () => {
    const published = read<Move[]>('moves.json');
    const broke = (list: readonly Move[]): [string, unknown][] => list.flatMap((m) => m.secondaryEffects.filter((e) => e.kind === 'feint').map((e): [string, unknown] => [String(m.id), e.params?.['argument.brokeProtect']]));
    const now = broke(readMoves(new SourceContext(SOURCE_ROOT), new Set()));
    expect(broke(published)).toEqual(now);
    expect(now.filter(([, text]) => text === 'B_MSG_FEINT').map(([id]) => id)).toEqual(['feint']);
    expect(now.filter(([, text]) => text === 'B_MSG_BROKE_THROUGH_PROTECT')).toHaveLength(4);
  });

  it('battle_generations.json: reglas y movimientos que existen, sin pisarse', () => {
    const data = read<GenerationData>('battle_generations.json');
    const ids = new Set(read<Move[]>('moves.json').map((m) => String(m.id)));
    const known: ReadonlySet<string> = new Set([...BATTLE_RULES, ...Object.keys(FIELD_RULES)]);
    for (const list of [data.moves, data.abilities, data.typeChart]) {
      expect(list.length).toBeGreaterThan(0);
      for (const c of list) expect([c.rule, known.has(c.rule), c.from >= 1 && c.from <= c.to && c.to <= CHAMPIONS]).toEqual([c.rule, true, true]);
      for (const a of list) expect(list.filter((b) => b !== a && b.rule === a.rule && b.from <= a.to && a.from <= b.to)).toEqual([]);
    }
    for (const c of data.moves) for (const id of Object.keys(c.changes)) expect([id, ids.has(id)]).toEqual([id, true]);
  });

  it.skipIf(!there)('cada regla de generación de expansion está en el motor', () => {
    const config = readFileSync(join(SOURCE_ROOT, 'include/config/battle.h'), 'utf8');
    const defines = [...config.matchAll(/^#define (B_\w+)\s+GEN_\w+/gm)].map((m) => m[1] ?? '');
    const ours = new Set(BATTLE_RULES.map(ruleDefine));
    expect(defines.length).toBeGreaterThan(200);
    expect([...new Set(defines)].filter((d) => !ours.has(d))).toEqual([]);
  });

  it.skipIf(!there)('leer con otro #define no cambia el original', () => {
    const source = new SourceContext(SOURCE_ROOT);
    const old = source.with({ B_UPDATED_MOVE_DATA: 'GEN_3' });
    expect([old.number('B_UPDATED_MOVE_DATA'), source.number('B_UPDATED_MOVE_DATA')]).toEqual([2, 8]);
    expect(rulesIn(source, 'src/data/types_info.h')).toEqual(['updatedTypeMatchups']);
  });
});
