import { describe, expect, it } from 'vitest';
import {
  areaCallDue, areaEncounters, areaGround, areaMachines, fillBlocks, newSafariAreas, objectAt, objectCells, objectCounts, objectLevels, objectSpot, ownedObjects, passDays, spotAt, swapAreas, withArea, withLots, withObject,
  withoutObject, type AreaObjectKind, type AreaWild, type Direction, type MapBlocks, type MapTile, type SafariAreasConfig, type SafariAreasState, type WorldMapData,
} from '../src';

const look = (image: string) => ({ image, width: 16, height: 20, x: 1, y: -2, drawings: 2, ticks: 8 });
const kind = (width: number, height: number, type: AreaObjectKind['type'], water = false): AreaObjectKind => ({ width, height, type, water, looks: [look(`${width}${height}${type}.png`)] });
const config: SafariAreasConfig = {
  map: 'Safari', kinds: 3, starts: [[0, 1], [2, 0]], most: 30, objects: [kind(1, 1, 1), kind(2, 2, 2), { ...kind(1, 1, 0), looks: [look('boy.png'), look('girl.png')] }, kind(2, 1, 4, true)],
  lots: [[2, 0], [1], [3], [9]], order: [[0, 1, 2, 3], [2, 1, 0, 3]], growth: [[1, 5, 10, 15, 20], [2, 6, 11, 16, 21], [3, 7, 12, 17, 22], [4, 8, 13, 18, 23]], waitMinutes: 180, section: 'S', tests: ['geodude'], story: 'VAR_STORY',
  calls: { test: 'T', first: 'F', more: 'M', last: 'L', all: 'A', news: 'N' }, changed: 'CHANGED', scripts: { place: 'P', remove: 'R' },
};
const tile = (collision: MapTile['collision']): MapTile => ({ collision, elevation: 3, behavior: 'normal' });
/** Dos huecos de 4 × 4, uno encima del otro. La zona 0, toda libre; la 1, con un escalón y agua. */
const blocks: MapBlocks = {
  size: 4, spots: [{ x: 1, y: 0, below: 1 }, { x: 1, y: 4, below: 'wall' }], tiles: [tile(0), tile(1)], covers: [11], seams: { '0/1': [90, 91, 92, 93], '1/wall': [80] },
  blocks: [{ metatileIds: Array<number>(16).fill(10), tiles: Array<number>(16).fill(0), ground: 'aaaa'.repeat(4) }, { metatileIds: Array<number>(16).fill(11), tiles: Array<number>(16).fill(1), ground: 'aabb.a..AA..AA..' }],
};
const state = (extra: Partial<SafariAreasState> = {}): SafariAreasState => ({ ...newSafariAreas(config, 0), ...extra });

describe('un mapa hecho de trozos', () => {
  const data = { width: 6, height: 8, tiles: Array.from({ length: 48 }, () => tile(1)), metatileIds: Array<number>(48).fill(10), metatiles: { 5: { above: true } } } as unknown as WorldMapData;

  it('por los lados asoma lo del trozo pegado; abajo manda lo que asoma del de debajo', () => {
    // Dos huecos, uno al lado del otro.
    const row: MapBlocks = { ...blocks, spots: [{ x: 0, y: 0, below: 'wall' }, { x: 4, y: 0, below: 'wall' }], seams: { '0/wall': [10, 10, 10, 77] }, sides: { left: { '1/0': [60, 61, 62, 63] }, right: { '0/1': [70, 71, 72, 73] } } };
    const wide = { ...data, width: 8, height: 4, tiles: data.tiles.slice(0, 32), metatileIds: Array<number>(32).fill(10) } as WorldMapData;
    const middle = (chosen: number[]): number[][] => [0, 1, 2, 3].map((y) => [...fillBlocks(wide, row, chosen).metatileIds!.slice(y * 8 + 3, y * 8 + 5)]);
    expect(middle([0, 1])).toEqual([[70, 60], [71, 61], [72, 62], [77, 63]]);
    // Con otra zona al lado, o sin esos datos, nada.
    expect(middle([0, 0])).toEqual([[10, 10], [10, 10], [10, 10], [77, 10]]);
  });

  it('pone cada trozo en su hueco, con la costura de lo que tiene debajo', () => {
    const filled = fillBlocks(data, blocks, [0, 1]);
    const row = (y: number): number[] => filled.metatileIds!.slice(y * 6, y * 6 + 6);
    expect([row(0), row(3), row(4), row(7)]).toEqual([[10, 10, 10, 10, 10, 10], [10, 90, 91, 92, 93, 10], [10, 11, 11, 11, 11, 10], [10, 11, 11, 11, 80, 10]]);
    // Lo de fuera de los huecos no cambia, y solo se vuelve a pintar lo distinto.
    expect([filled.tiles[0]!.collision, filled.tiles[1]!.collision]).toEqual([1, 0]);
    expect(filled.tileOverrides![0]).toEqual({ x: 1, y: 3, metatile: 90, impassable: false });
    expect(filled.tileOverrides).toHaveLength(4 + 16);
    expect(filled.metatiles).toEqual({ 5: { above: true }, 11: { above: true } });
  });

  it('un trozo que no existe deja el hueco como estaba; sin hoja, solo cambian las casillas', () => {
    expect(fillBlocks(data, blocks, [9, 9]).metatileIds).toEqual(data.metatileIds);
    const { metatileIds: _ids, ...bare } = data;
    expect(fillBlocks(bare, blocks, []).metatileIds![1]).toBe(10);
  });

  it('en qué hueco cae una casilla', () => {
    expect([spotAt(blocks, 4, 5), spotAt(blocks, 0, 5)]).toEqual([{ spot: 1, x: 3, y: 1 }, null]);
  });
});

describe('las zonas y sus objetos', () => {
  it('empieza con un conjunto, y las zonas se cambian y se ordenan con lo que tienen', () => {
    expect(newSafariAreas(config, 3)).toMatchObject({ areas: [{ area: 2, objects: [] }, { area: 0, objects: [] }], days: [0, 0, 0], lots: 0 });
    const placed = withObject(withObject(state(), 1, { id: 0, x: 1, y: 1 }), 1, { id: 2, x: 2, y: 2 });
    expect(swapAreas(placed, 0, 1).areas).toEqual([placed.areas[1], placed.areas[0]]);
    expect(swapAreas(placed, 0, 9).areas).toEqual(placed.areas);
    expect(withoutObject(placed, 1, 0).areas[1]!.objects).toEqual([{ id: 2, x: 2, y: 2 }]);
    expect(withArea(placed, 1, 2).areas).toEqual([{ area: 0, objects: [] }, { area: 2, objects: [] }]);
  });

  it('cada jugador recibe los lotes en un orden', () => {
    expect([ownedObjects(config, 10, 1), ownedObjects(config, 11, 1), ownedObjects(config, 11, 3), ownedObjects(config, 11, 0)]).toEqual([[0, 2], [3], [0, 1, 2, 3], []]);
  });

  it('un objeto ocupa desde su esquina de abajo a la izquierda', () => {
    expect(objectCells(config, { id: 1, x: 2, y: 3 })).toEqual([[2, 3], [3, 3], [2, 2], [3, 2]]);
    expect(objectCells(config, { id: 99, x: 0, y: 0 })).toEqual([[0, 0]]);
    expect([objectAt(config, [{ id: 0, x: 0, y: 0 }, { id: 1, x: 2, y: 3 }], 3, 2), objectAt(config, [{ id: 1, x: 2, y: 3 }], 1, 3)]).toEqual([1, -1]);
  });

  it('valen más cuantos más días lleva la zona, y los que no atraen a nadie no cuentan', () => {
    const one = [{ id: 0, x: 0, y: 0 }];
    // Los escalones de la primera clase: 1, 5, 10, 15 y 20 decenas; el último, a las 25.
    expect([0, 9, 10, 50, 100, 150, 200, 249, 250].map((days) => objectLevels(config, one, days)[0])).toEqual([1, 1, 2, 3, 4, 5, 6, 6, 7]);
    expect(objectLevels(config, [...one, { id: 1, x: 0, y: 0 }, { id: 2, x: 0, y: 0 }, { id: 99, x: 0, y: 0 }], 0)).toEqual([1, 1, 0, 0]);
    expect(objectLevels(config, Array(60).fill(one[0]), 255)[0]).toBe(255);
    expect(objectCounts(config, [...one, ...one, { id: 1, x: 0, y: 0 }, { id: 2, x: 0, y: 0 }, { id: 3, x: 0, y: 0 }])).toEqual([2, 1, 0, 1, 1]);
  });

  /** Dos de siempre a cada hora, y otro que viene con dos puntos de la primera clase. */
  const wild: AreaWild[] = [{
    method: 'land', rate: 20, usual: ['m', 'd', 'n'].map((h) => [[`${h}1`, 5], [`${h}2`, 6]] as const),
    bonus: [{ needs: [{ type: 1, level: 2 }, { type: 0, level: 0 }], mons: [['xm', 9], ['xd', 9], ['xn', 9]] }, { needs: [{ type: 3, level: 1 }], mons: [['nunca', 1]] }],
  }];

  it('con bastantes objetos salen otros Pokémon en los primeros puestos; por la tarde, los del día', () => {
    const names = (objects: SafariAreasState['areas'][number]['objects'], days: number): string[][] => areaEncounters(config, wild, objects, days).map(({ slots }) => slots.map((s) => String(s.speciesId)));
    expect(names([], 0)).toEqual([['m1', 'm2'], ['d1', 'd2'], ['d1', 'd2'], ['n1', 'n2']]);
    expect(names([{ id: 0, x: 0, y: 0 }], 10)).toEqual([['xm', 'm2'], ['xd', 'd2'], ['xd', 'd2'], ['xn', 'n2']]);
    expect(areaEncounters(config, wild, [], 0)[1]).toMatchObject({ method: 'land', rate: 20, time: 'day', slots: [{ minLevel: 5, maxLevel: 5, weight: 1 }, {}] });
    expect(areaEncounters(config, [{ ...wild[0]!, usual: [] }], [], 0)[0]!.slots).toEqual([]);
  });

  it('los días suben las zonas puestas y dicen cuáles tienen algo nuevo', () => {
    const start = withObject(state({ lots: 1, days: [9, 0, 254] }), 0, { id: 0, x: 0, y: 0 });
    expect(passDays(config, [wild, wild], start, 1)).toMatchObject({ days: [10, 1, 254], news: [0] });
    expect(passDays(config, [], start, 400)).toMatchObject({ days: [255, 255, 254], news: [] });
    const poor = state();
    expect([passDays(config, [wild], poor, 5), passDays(config, [wild], start, 0)]).toEqual([poor, start]);
  });

  it('el guarda llama cuando toca', () => {
    const call = (lots: number, story: number, minutes: number, national = true) => areaCallDue(config, state({ lots, since: 1000 }), story, minutes, national);
    expect([call(0, 2, 9999), call(0, 3, 1179), call(0, 3, 1180), call(0, 5, 1180), call(0, 6, 1180, false)]).toEqual([null, null, 'test', null, null]);
    expect([call(0, 6, 1180), call(1, 6, 1180), call(3, 6, 1180), call(4, 6, 1180)]).toEqual(['first', 'more', 'last', null]);
    // Con el contador al máximo ya no se espera.
    const late = (lots: number) => areaCallDue(config, state({ lots, since: 59_900 }), 6, 59_999, true);
    expect([late(1), late(3)]).toEqual(['all', 'last']);
    expect([withLots(state({ lots: 3 }), 4, 77), withLots(state(), 0, 5).lots]).toMatchObject([{ lots: 4, since: 77 }, 0]);
  });
});

describe('dónde cae un objeto', () => {
  it('en tierra o en el agua, donde no haya nada', () => {
    const own = withObject(state(), 1, { id: 0, x: 0, y: 0 });
    const [land, water] = [false, true].map((w) => areaGround(config, blocks, own, 1, w));
    expect([land!(0, 0), land!(1, 0), land!(2, 0), land!(0, 1), land!(0, 2), water!(0, 2), water!(1, 0), land!(-1, 0), land!(0, 4)]).toEqual(['', 'a', 'b', '', '', 'A', '', '', '']);
    expect([areaGround(config, blocks, own, 7, false)(0, 0), areaGround(config, blocks, withArea(own, 0, 9), 0, false)(0, 0)]).toEqual(['a', '']);
  });

  /** Un suelo escrito fila a fila. */
  const on = (...rows: string[]) => (x: number, y: number): string => (rows[y]?.[x] ?? '.').replace('.', '');
  const spot = (rows: string[], facing: Direction, width: number, height: number) => objectSpot(on(...rows), { x: 2, y: 2 }, facing, width, height);
  const open = Array<string>(5).fill('aaaaa');

  it('delante, primero a la derecha y hacia arriba', () => {
    const all = (['up', 'down', 'left', 'right'] as const).map((facing) => [[1, 1], [2, 1], [1, 2], [2, 2]].map(([w, h]) => Object.values(spot(open, facing, w!, h!)!)));
    expect(all).toEqual([[[2, 1], [2, 1], [2, 1], [2, 1]], [[2, 3], [2, 3], [2, 4], [2, 4]], [[1, 2], [0, 2], [1, 2], [0, 2]], [[3, 2], [3, 2], [3, 2], [3, 2]]]);
  });

  it('si no cabe, al otro lado; y si tampoco, nada', () => {
    expect(spot(['aaa.a', 'aaa.a', 'aaaaa', 'aaaaa', 'aaaaa'], 'up', 2, 2)).toEqual({ x: 1, y: 1 });
    expect(spot(['aaaaa', 'aaa.a', 'aaaaa', 'aaaaa', 'aaaaa'], 'right', 1, 2)).toEqual({ x: 3, y: 3 });
    expect(spot(['aa.aa', 'aaaaa', 'aaaaa', 'aaaaa', 'aaaaa'], 'up', 1, 2)).toBeNull();
    // Delante no se puede, y a otra altura tampoco.
    expect([spot(['aaaaa', 'aa.aa', 'aaaaa'], 'up', 1, 1), spot(['aaaaa', 'aabaa', 'aaaaa'], 'up', 1, 1), spot(['aaaaa', 'aabaa', 'aa.aa'], 'up', 1, 1)]).toEqual([null, null, { x: 2, y: 1 }]);
    expect(spot(['aaaaa', 'aaaba', 'aaaaa'], 'up', 2, 1)).toEqual({ x: 1, y: 1 });
  });

  it('se dibuja en medio de lo que ocupa y cierra sus casillas; el de la protagonista, si lo hay', () => {
    const placed = withObject(withObject(withObject(state(), 0, { id: 1, x: 1, y: 3 }), 1, { id: 2, x: 0, y: 0 }), 1, { id: 99, x: 0, y: 0 });
    const machines = areaMachines(config, blocks, placed, true, 16);
    expect(machines.map((m) => m.image)).toEqual(['222.png', 'girl.png']);
    expect(machines[0]).toMatchObject({ width: 16, height: 20, foot: 2 + 16 - 1, places: [{ x: 48 + 1, y: 48 - 2, clip: { drawings: [0, 1], ticks: 8 }, closes: [[2, 3], [3, 3], [2, 2], [3, 2]] }] });
    expect(areaMachines(config, blocks, placed, false, 16)[1]!.image).toBe('boy.png');
    expect(areaMachines(config, { ...blocks, spots: [] }, placed, false, 16)).toEqual([]);
  });
});
