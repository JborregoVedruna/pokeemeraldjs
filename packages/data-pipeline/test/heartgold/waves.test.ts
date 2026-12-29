import type { MapTile } from '@pokejs/core';
import { afterAll, describe, expect, it } from 'vitest';
import { deckOf, raiseBridges, waterNear } from '../../src/heartgold/bridges';
import { readModel } from '../../src/heartgold/model';
import { emptyView, project, type Placed } from '../../src/heartgold/project';
import { texturesOf, type MovingTexture, type Texture } from '../../src/heartgold/textures';
import { columnsFor, MetatileBook, splitTile, tileMoments } from '../../src/heartgold/tiles';
import { lengthen, momentsOf, readWaves, Recipes, waving } from '../../src/heartgold/waves';
import { cleanUp, narcOf, nitroOf, rgb, sourceOf, squareModel, texBlock, u32 } from './nitro';

afterAll(cleanUp);
const [RED, GREEN, BLUE, WHITE] = [rgb(31, 0, 0), rgb(0, 31, 0), rgb(0, 0, 31), rgb(31, 31, 31)];
const at = ({ width, rgba }: { readonly width: number; readonly rgba: Uint8Array }, x: number, y: number): number[] => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];

/** Una entrada de la tabla: el nombre y sus pares de dibujo y duración. */
const entry = (name: string, ...pairs: number[]): Buffer => {
  const out = Buffer.alloc(52, 0xff);
  out.fill(0, 0, 16);
  out.write(name, 'latin1');
  Buffer.from(pairs).copy(out, 16);
  return out;
};
/** Un fichero de dibujos: cada uno, entero del color de ese índice. */
const drawings = (name: string, ...colors: number[]): Buffer =>
  nitroOf('BTX0', texBlock(colors.map((color, i) => ({ name: `${name}.${i + 1}`, format: 4, texels: Buffer.alloc(64, color) })), [['p', [WHITE, WHITE, WHITE]]]));
/** Una textura lisa que se mueve. */
const moving = (name: string, steps: readonly (readonly [number, number])[]): MovingTexture => ({ name, steps: steps.map(([frame, time]) => ({ frame, time })), frames: [] });

describe('las texturas que se mueven', () => {
  const source = sourceOf({ 'files/data/fldtanime.narc': narcOf(Buffer.concat([u32(3), entry('mar', 0, 18, 1, 9), entry('nada', 0, 1), entry('swave_p', 0, 1)]), drawings('mar', 0, 1), Buffer.from('????'), drawings('swave_p', 0)) });
  const waves = readWaves(source);

  it('la tabla dice qué dibujo toca y cuánto dura, a 60 por segundo; sin dibujos no cuenta', () => {
    expect([...waves.keys()]).toEqual(['mar', 'swave_p']);
    expect(waves.get('mar')!.steps).toEqual([{ frame: 0, time: 36 }, { frame: 1, time: 18 }]);
    expect(readWaves(sourceOf({ 'files/data/fldtanime.narc': narcOf() })).size).toBe(0);
  });

  it('se pintan con los colores del mapa, y las demás se quedan como están', () => {
    const map = texturesOf(nitroOf('BTX0', texBlock([{ name: 'mar', format: 4, texels: Buffer.alloc(64, 2) }], [['mar_pl', [RED, BLUE, GREEN]]])))!;
    const still = map.paint('mar', null)!;
    const sea = waving(waves, 'mar', still, map.colorsOf('mar', null))!;
    expect([at(still, 0, 0), at(sea, 0, 0)]).toEqual([[0, 255, 0, 255], [255, 0, 0, 255]]);
    expect(sea.moving!.frames.map((f) => at(f, 3, 3))).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]]);
    expect(waving(waves, 'otra', still, () => 0)).toBe(still);
    expect(waving(waves, 'mar', null, () => 0)).toBeNull();
    expect(waving(waves, 'swave_p', still, () => 0)!.moving!.frames).toHaveLength(1);
  });

  it('la ola se alarga una fila hacia el mar', () => {
    const picture: Texture = { width: 1, height: 4, rgba: new Uint8Array([9, 9, 9, 0, 1, 2, 3, 255, 0, 0, 0, 0, 0, 0, 0, 0]) };
    expect([...lengthen(picture).rgba]).toEqual([9, 9, 9, 0, 1, 2, 3, 255, 1, 2, 3, 255, 0, 0, 0, 0]);
  });

  it('dos a la vez pasan por todos sus momentos hasta volver a coincidir', () => {
    const [a, b] = [moving('a', [[0, 2], [1, 2]]), moving('b', [[0, 3], [2, 3]])];
    expect(momentsOf([a, b]).map(({ moment, time }) => [moment.get(a), moment.get(b), time])).toEqual([[0, 0, 2], [1, 0, 1], [1, 2, 1], [0, 2, 2], [1, 0, 2], [0, 0, 1], [0, 2, 1], [1, 2, 2]]);
  });

  it('una receta se guarda una vez, y mezcla sobre lo que tiene debajo', () => {
    const recipes = new Recipes();
    const [sea, foam] = [moving('mar', []), moving('espuma', [])];
    const base = recipes.add(0, [0, 0, 0], sea, [[0, 0, 100, 1], [0, 0, 200, 1]]);
    expect(recipes.add(0, [0, 0, 0], sea, [[0, 0, 100, 1], [0, 0, 200, 1]])).toBe(base);
    const top = recipes.add(base, [], foam, [[255, 255, 255, 0], [100, 100, 100, 0.5]]);
    expect(recipes.needs(top)).toEqual([sea, foam]);
    expect(recipes.needs(0)).toEqual([]);
    expect(recipes.colorAt(top, new Map([[sea, 1], [foam, 0]]))).toEqual([0, 0, 200]);
    expect(recipes.colorAt(top, new Map([[sea, 0], [foam, 1]]))).toEqual([50, 50, 100]);
    // Un cristal quieto encima del mar.
    expect(recipes.colorAt(recipes.add(base, [], null, [[200, 0, 0, 0.5]]), new Map([[sea, 1]]))).toEqual([100, 0, 100]);
    expect(recipes.colorAt(0, new Map())).toEqual([0, 0, 0]);
  });
});

describe('dibujar lo que se mueve', () => {
  const plain = (r: number, g: number, b: number, a = 255): Texture => ({ width: 1, height: 1, rgba: new Uint8Array([r, g, b, a]) });
  const sea: MovingTexture = { name: 'mar', steps: [{ frame: 0, time: 10 }, { frame: 1, time: 5 }], frames: [plain(0, 0, 80), plain(0, 0, 255)] };
  const foam: MovingTexture = { name: 'espuma', steps: [{ frame: 0, time: 5 }, { frame: 1, time: 10 }], frames: [plain(248, 248, 248, 0), plain(248, 248, 248)] };
  const square = (paint: Texture, y = 0): Placed => ({ model: readModel(nitroOf('BMD0', squareModel('s', 16, y))), at: [8, 0, 8], scale: [1, 1, 1], paint: () => paint, ground: () => 0 });
  const water = square({ ...sea.frames[0]!, moving: sea });

  it('cada punto recuerda de qué depende; lo que lo tapa se lo quita', () => {
    const view = project(emptyView(16, 16), [water], 0);
    expect(view.recipes.needs(view.moving[0]!)).toEqual([sea]);
    expect(project(emptyView(16, 16), [water, square(plain(9, 9, 9), 4)], 0).moving[0]).toBe(0);
    // Lo que deja ver el mar depende de él, aunque en ese momento no se vea.
    const mixed = project(emptyView(16, 16), [water, square({ ...foam.frames[0]!, moving: foam }, 4)], 0);
    expect(mixed.recipes.needs(mixed.moving[0]!)).toEqual([sea, foam]);
    expect(at(mixed, 0, 0)).toEqual([0, 0, 80, 255]);
  });

  it('la casilla sale con sus momentos, y en la hoja van sus otros dibujos detrás', () => {
    const view = project(emptyView(16, 16), [water], 0);
    const { below, above } = splitTile(view, 0, 0, () => true);
    const moments = tileMoments(view, 0, 0, () => true);
    expect(moments.map((m) => [m.below[2], m.time])).toEqual([[82, 10], [255, 5]]);
    const book = new MetatileBook();
    expect([book.add(below, above, moments), book.add(below, above, moments), book.add(below, above)]).toEqual([1, 1, 2]);
    // Lo de arriba no cambia, así que solo se mueve la pieza de abajo.
    expect(book.animations()).toEqual([{ slot: 2, clock: 0, frames: [6, 10, 7, 5] }]);
    expect([book.covers(1), book.count, book.sheet().count]).toEqual([false, 3, 9]);
    expect(tileMoments(emptyView(16, 16), 0, 0, () => true)).toEqual([]);
  });

  it('una pieza de arriba que aparece a ratos también tapa', () => {
    const [none, some] = [new Uint8Array(1024), new Uint8Array(1024).fill(255)];
    const book = new MetatileBook();
    const id = book.add(some, none, [{ below: some, above: none, time: 1 }, { below: some, above: some, time: 1 }]);
    expect(book.covers(id)).toBe(true);
  });

  it('una hoja muy alta va al doble de ancho', () => {
    expect([columnsFor(8192), columnsFor(8193)]).toEqual([32, 64]);
  });
});

describe('los puentes', () => {
  const tile = (elevation: number, collision = 0): MapTile => ({ collision, elevation, behavior: elevation === 15 ? 'bridge_ocean' : 'normal' }) as MapTile;

  it('la casilla de entrar sube, la del suelo sirve de paso y el resto no cambia de altura', () => {
    const row = [tile(3), tile(3), tile(15), tile(15), tile(15), tile(3, 1)];
    expect(raiseBridges(row, 6).map((t) => t.elevation)).toEqual([3, 0, 4, 15, 15, 3]);
    // La casilla del final de una fila no es vecina de la primera de la siguiente.
    expect(raiseBridges([tile(1), tile(3), tile(15), tile(1)], 2).map((t) => t.elevation)).toEqual([1, 3, 15, 1]);
  });

  it('el tablero es lo que sobresale del agua de al lado, aunque la más cercana la tape él mismo', () => {
    // Tres casillas de agua y una de puente; la de agua de su lado enseña la rampa.
    const view = emptyView(64, 16);
    view.level.fill(0);
    for (let y = 0; y < 16; y++) for (let x = 32; x < 64; x++) if (y < 10) view.level[y * 64 + x] = 12;
    const tiles = [tile(1), tile(1), tile(1), tile(15)];
    const water = waterNear(view, tiles, 4, 3, 0, 0);
    expect(water).toBe(0);
    const deck = deckOf(view, 3, 0, new Uint8Array(1024).fill(200), water);
    expect([deck[3], deck[9 * 64 + 3], deck[10 * 64 + 3]]).toEqual([200, 200, 0]);
    // Sin agua cerca, todo es tablero.
    expect(waterNear(view, [tile(15)], 1, 0, 0, 0)).toBe(-Infinity);
  });
});
