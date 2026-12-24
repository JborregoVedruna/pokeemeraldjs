import { describe, expect, it } from 'vitest';
import gameConfig from '../../../packages/pokeemerald/public/data/game_config.json';
import { buildFloorLayout, entranceAndExit, floorLayoutOffsets, floorTemplateId, pickupItem, placeFloorObjects, type PyramidSquare } from '../src/domain/frontier/Pyramid';
import type { GameConfig } from '../src/domain/config/GameConfig';

// FASE 23, tanda 8: la Pirámide Batalla (battle_pyramid.c).

const pc = (gameConfig as unknown as GameConfig).frontier!.pyramid!;

/** Un cuadro de prueba: todo suelo con una salida en (3, 3), dos entrenadores y dos bolas. */
const square = (): PyramidSquare => ({
  tiles: Array.from({ length: 64 }, () => ({ collision: 0, elevation: 3, behavior: 'normal' })),
  metatileIds: Array.from({ length: 64 }, (_, i) => (i === 3 * 8 + 3 ? pc.exitMetatile : 1)),
  events: [
    { kind: 'trainer', localId: 1, at: { x: 1, y: 1 }, graphicsId: 'boy_1', facing: 'down', scriptId: null, sightRange: 3 },
    { kind: 'trainer', localId: 2, at: { x: 6, y: 6 }, graphicsId: 'boy_1', facing: 'up', scriptId: null, sightRange: 3 },
    { kind: 'item_ball', localId: 3, at: { x: 5, y: 1 }, graphicsId: 'item_ball', facing: 'down', scriptId: null },
    { kind: 'item_ball', localId: 4, at: { x: 1, y: 6 }, graphicsId: 'item_ball', facing: 'down', scriptId: null },
  ],
});
const squares = Array.from({ length: 16 }, square);

describe('Pirámide Batalla: el piso', () => {
  it('la entrada y la salida son cuadros distintos (y se separan si coinciden)', () => {
    expect(entranceAndExit([5, 0, 0, 5])).toEqual({ entrance: 6, exit: 4 });
    expect(entranceAndExit([1, 0, 0, 2])).toEqual({ entrance: 2, exit: 1 });
  });

  it('las plantillas y los cuadros salen de pyramidRandoms (lo mismo con la misma semilla)', () => {
    const r = [1234, 5678, 910, 1112];
    expect(floorTemplateId(pc, r, 0)).toBe(floorTemplateId(pc, r, 0));
    const offsets = floorLayoutOffsets(pc, r, 0);
    expect(offsets).toHaveLength(16);
    const allowed = new Set(pc.floorTemplates[floorTemplateId(pc, r, 0)]!.layoutOffsets);
    expect(offsets.every((o) => allowed.has(o))).toBe(true);
  });

  it('solo queda la salida de su cuadro; la de la entrada marca dónde aparece el jugador', () => {
    const r = [3, 0, 0, 9];
    const layout = buildFloorLayout(pc, r, 0, squares);
    const exits = layout.metatileIds.filter((m) => m === pc.exitMetatile).length;
    expect(exits).toBe(1);
    const { entrance } = entranceAndExit(r);
    expect(layout.start).toEqual({ x: (entrance % 4) * 8 + 3, y: Math.floor(entrance / 4) * 8 + 3 });
  });

  it('entrenadores y bolas según la plantilla, sin repetir sitio', () => {
    const r = [3, 0, 7, 9];
    const t = pc.floorTemplates[floorTemplateId(pc, r, 0)]!;
    const placed = placeFloorObjects(pc, r, 0, squares, (i) => ({ id: `T${i}`, gfx: 'youngster' }));
    expect(placed.filter((e) => e.kind === 'trainer')).toHaveLength(t.numTrainers);
    expect(placed.filter((e) => e.kind === 'item_ball')).toHaveLength(t.numItems);
    expect(new Set(placed.map((e) => `${e.at.x},${e.at.y}`)).size).toBe(placed.length);
    expect(placed.every((e, i) => e.localId === i + 1)).toBe(true);
  });

  it('el objeto de cada bola es fijo para el piso (LocalRandom con su semilla)', () => {
    const r = [111, 222, 333, 444];
    expect(pickupItem(pc, r, 0, 0, true, 0)).toBe(pickupItem(pc, r, 0, 0, true, 0));
    expect(pc.pickupItems.lvl50[0]).toContain(pickupItem(pc, r, 0, 0, true, 2));
  });
});
