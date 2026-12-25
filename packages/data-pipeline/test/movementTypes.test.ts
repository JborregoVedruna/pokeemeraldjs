import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { initialFacingOf, npcMovementOf } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { SOURCE_ROOT } from '../src/config';

const source = join(SOURCE_ROOT, 'src/event_object_movement.c');
const DIRECTIONS: Readonly<Record<string, string>> = { DIR_SOUTH: 'down', DIR_NORTH: 'up', DIR_WEST: 'left', DIR_EAST: 'right' };

describe.skipIf(!existsSync(source))('los movimientos autónomos (MOVEMENT_TYPE_*)', () => {
  // El cuerpo de un `describe` se ejecuta aunque se salten sus tests: sin el decompilado (en GitHub Actions) no hay qué leer.
  const c = existsSync(source) ? readFileSync(source, 'utf8') : '';
  const table = /gInitialMovementTypeFacingDirections\[NUM_MOVEMENT_TYPES\] = \{([\s\S]*?)\n\};/.exec(c)?.[1] ?? '';
  const facings = [...table.matchAll(/\[(MOVEMENT_TYPE_\w+)\]\s*=\s*(DIR_\w+)/g)].map((m) => [m[1] ?? '', DIRECTIONS[m[2] ?? '']] as const);

  it('la orientación inicial es la de la tabla del original', () => {
    expect(facings.length).toBeGreaterThan(70);
    for (const [type, facing] of facings) expect(`${type} ${initialFacingOf(type)}`).toBe(`${type} ${facing}`);
  });

  it('todos los que usan los mapas se mueven, salvo los que de verdad están quietos', () => {
    const dir = join(SOURCE_ROOT, 'data/maps');
    const used = new Set(readdirSync(dir).flatMap((m) => (existsSync(join(dir, m, 'map.json')) ? readFileSync(join(dir, m, 'map.json'), 'utf8').match(/MOVEMENT_TYPE_\w+/g) ?? [] : [])));
    const still = [...used].filter((t) => npcMovementOf(t) === null).sort();
    expect(still).toEqual(['BERRY_TREE_GROWTH', 'BURIED', 'FACE_DOWN', 'FACE_LEFT', 'FACE_RIGHT', 'FACE_UP', 'INVISIBLE', 'MOUNTAIN_DISGUISE', 'TREE_DISGUISE'].map((t) => `MOVEMENT_TYPE_${t}`));
  }, 60_000);
});
