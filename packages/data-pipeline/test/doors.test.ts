import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { WorldMapData } from '@pokejs/core';
import { twinDoor } from '../src/lib/doors';

/** Las puertas que se abren (field_door.c): las que salen en cada mapa y sus dibujos. */
const root = join(import.meta.dirname, '../../');
const read = (game: string, map: string): WorldMapData => JSON.parse(readFileSync(join(root, game, 'public/data/maps', `${map}.json`), 'utf8')) as WorldMapData;

describe('puertas que se abren', () => {
  it('las de un mapa, con lo que ocupan y cómo suenan', () => {
    const doors = Object.values(read('pokeemerald', 'LittlerootTown').doors ?? {});
    expect(doors.map((d) => [d.image, d.sound, d.width, d.height]).sort()).toEqual([
      ['doors/birchs_lab-petalburg.png', 'se_door', 1, 2], ['doors/littleroot-petalburg.png', 'se_door', 1, 2],
    ]);
    // Las de cristal suenan de otra forma, y las dobles del pasillo de la Torre son dos hojas.
    expect(Object.values(read('pokeemerald', 'OldaleTown').doors ?? {}).some((d) => d.sound === 'se_sliding_door')).toBe(true);
    expect(Object.values(read('pokeemerald', 'BattleFrontier_BattleTowerMultiCorridor').doors ?? {}).filter((d) => d.width === 2).map((d) => d.right === true).sort()).toEqual([false, true]);
  });

  it.each(['pokeemerald', 'pokefirered'])('todas las de %s tienen su dibujo, y no sobra ninguno', (game) => {
    const used = new Set<string>();
    for (const file of readdirSync(join(root, game, 'public/data/maps'))) for (const d of Object.values(read(game, file.replace('.json', '')).doors ?? {})) used.add(d.image.replace('doors/', ''));
    const drawn = readdirSync(join(root, game, 'public/assets/doors'));
    expect(drawn.sort()).toEqual([...used].sort());
    expect(drawn.length).toBeGreaterThan(20);
    // Lee cientos de mapas: con el equipo cargado tarda.
  }, 60_000);
});

describe('la puerta doble', () => {
  const body = 'static bool8 ShouldUseMultiCorridorDoor(void)\n{\n  if (FlagGet(FLAG_A) && x == MAP_NUM(MAP_B))\n    return TRUE;\n}';
  it('dice dónde y con qué flag; sin ese mapa, nada', () => {
    expect(twinDoor({ read: () => body }, new Map([['MAP_B', 'B']]))).toEqual({ map: 'B', flag: 'FLAG_A' });
    expect(twinDoor({ read: () => body }, new Map())).toBeNull();
    expect(twinDoor({ read: () => '' }, new Map())).toBeNull();
  });
});
