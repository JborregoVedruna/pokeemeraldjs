import { afterAll, describe, expect, it } from 'vitest';
import { groundUnder, readLand } from '../../src/heartgold/land';
import { loadMatrix, matrixFile, placeHas, placeOf, readMatrix } from '../../src/heartgold/matrix';
import { readModel } from '../../src/heartgold/model';
import { mapName, pascal } from '../../src/heartgold/names';
import { readDictionary, readNarc } from '../../src/heartgold/narc';
import { bounds, cut, paintScanned, paintTiles, readPalette } from '../../src/heartgold/pictures';
import { emptyView, project, type Placed } from '../../src/heartgold/project';
import { rgb15, texturesOf } from '../../src/heartgold/textures';
import { MetatileBook, SHEET_COLUMNS, splitTile } from '../../src/heartgold/tiles';
import { buildingOf, cleanUp, dictionaryOf, displayList, fx16, fx32, landOf, matrixOf, modelBlock, narcOf, nitroOf, platesOf, rgb, sourceOf, squareModel, texBlock, u16, u32, vertex, type Gpu } from './nitro';

afterAll(cleanUp);

/** El color de un punto. */
const at = ({ width, rgba }: { readonly width: number; readonly rgba: Uint8Array }, x: number, y: number): number[] => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
const [RED, GREEN, BLUE, WHITE] = [rgb(31, 0, 0), rgb(0, 31, 0), rgb(0, 0, 31), rgb(31, 31, 31)];

describe('los ficheros de NDS', () => {
  it('un NARC da sus ficheros por orden, y lo que no lo es se rechaza', () => {
    expect(readNarc(narcOf(Buffer.from('uno'), Buffer.alloc(0), Buffer.from('tres'))).map(String)).toEqual(['uno', '', 'tres']);
    expect(() => readNarc(Buffer.from('OTRA cosa'))).toThrow('no es un NARC');
  });

  it('un diccionario dice el nombre de cada entrada y dónde está', () => {
    const data = Buffer.concat([Buffer.alloc(4), dictionaryOf([['casa', u32(7)], ['arbol', u32(9)]])]);
    expect(readDictionary(data, 4).map((e) => [e.name, data.readUInt32LE(e.at)])).toEqual([['casa', 7], ['arbol', 9]]);
  });

  it('el decompilado se lee por su ruta y se recuerda', () => {
    const source = sourceOf({ 'a/uno.txt': 'x\r\ny', 'a/dos.json': '{"n":2}', 'files/a/0/1': narcOf(Buffer.from('z')) });
    expect([source.exists('a/uno.txt'), source.exists('a/tres')]).toEqual([true, false]);
    expect(source.text('a/uno.txt')).toBe('x\ny');
    expect(source.json('a/dos.json')).toEqual({ n: 2 });
    expect(source.list('a')).toEqual(['dos.json', 'uno.txt']);
    expect(String(source.narc('a/0/1')[0])).toBe('z');
    expect(source.narc('a/0/1')).toBe(source.narc('a/0/1'));
  });

  it('las constantes: defines con cuentas y enums con saltos', () => {
    const source = sourceOf({ 'c.h': '#define UNO 1 // uno\n#define DOS (UNO + 1)\n#define MASK (0x4 | UNO)\n#define MENOS DOS - 1\n#define RARO f(x)\n/* #define NADA 3 */\nenum {\n A,\n B = 10,\n C,\n D = OTRA,\n f(x),\n};\n' });
    expect([...source.constants('c.h')]).toEqual([['UNO', 1], ['DOS', 2], ['MASK', 5], ['MENOS', 1], ['A', 0], ['B', 10], ['C', 11], ['D', 12]]);
  });

  it('los nombres de los mapas conservan plantas, números y siglas', () => {
    expect(pascal('NEW_BARK_ELMS_LAB_1F')).toBe('NewBarkElmsLab1F');
    expect(mapName('MAP_GOLDENROD_PC_B2F')).toBe('GoldenrodPCB2F');
  });
});

describe('texturas', () => {
  const palette = [RED, GREEN, BLUE, WHITE];
  const read = (block: Buffer) => texturesOf(nitroOf('BTX0', block))!;

  it('los colores de 15 bits se estiran a 8', () => {
    expect(rgb15(rgb(31, 16, 0))).toEqual([255, 132, 0]);
  });

  it('pinta cada formato con índices, y el color 0 puede no verse', () => {
    const set = read(texBlock([
      { name: 'dos', format: 2, texels: Buffer.alloc(16, 0b11100100), clear0: true }, { name: 'cuatro', format: 3, texels: Buffer.alloc(32, 0x21) },
      { name: 'ocho', format: 4, texels: Buffer.alloc(64, 3) },
    ], [['p', palette]]));
    const two = set.paint('dos', 'p')!;
    expect([0, 1, 2, 3].map((x) => at(two, x, 0))).toEqual([[255, 0, 0, 0], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 255, 255]]);
    expect([0, 1].map((x) => at(set.paint('cuatro', 'p')!, x, 5))).toEqual([[0, 255, 0, 255], [0, 0, 255, 255]]);
    expect(at(set.paint('ocho', 'p')!, 7, 7)).toEqual([255, 255, 255, 255]);
    expect(set.paint('otra', 'p')).toBeNull();
  });

  it('las que llevan transparencia y las de color directo', () => {
    const set = read(texBlock([
      { name: 'a3i5', format: 1, texels: Buffer.alloc(64, (7 << 5) | 1) }, { name: 'a5i3', format: 6, texels: Buffer.alloc(64, 2) }, { name: 'directa', format: 7, texels: u16(...Array.from({ length: 64 }, (_, i) => (i ? BLUE | 0x8000 : RED))) },
    ], [['p', palette]]));
    expect(at(set.paint('a3i5', 'p')!, 0, 0)).toEqual([0, 255, 0, 255]);
    expect(at(set.paint('a5i3', 'p')!, 0, 0)).toEqual([0, 0, 255, 0]);
    expect([0, 1].map((x) => at(set.paint('directa', null)!, x, 0))).toEqual([[255, 0, 0, 0], [0, 0, 255, 255]]);
  });

  it('la comprimida por bloques, con sus cuatro maneras de mezclar', () => {
    // Un bloque por manera; en cada uno, el primer renglón usa los cuatro colores.
    const blocks = u32(0b11100100, 0b11100100, 0b11100100, 0b11100100);
    const set = read(texBlock([{ name: 'bloques', format: 5, texels: Buffer.alloc(0) }], [['p', palette]], blocks, u16(0, 0x4000, 0x8000, 0xc000)));
    const picture = set.paint('bloques', 'p')!;
    const four = (x: number, y: number): number[][] => [0, 1, 2, 3].map((i) => at(picture, x + i, y));
    expect(four(0, 0)).toEqual([[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [0, 0, 0, 0]]);
    expect(four(4, 0)).toEqual([[255, 0, 0, 255], [0, 255, 0, 255], [127, 127, 0, 255], [0, 0, 0, 0]]);
    expect(four(0, 4)[3]).toEqual([255, 255, 255, 255]);
    expect(four(4, 4).slice(2)).toEqual([[159, 95, 0, 255], [95, 159, 0, 255]]);
  });

  it('sin decir la paleta usa la de su nombre o la primera; un fichero sin texturas no da nada', () => {
    const set = read(texBlock([{ name: 'a', format: 4, texels: Buffer.alloc(64) }, { name: 'b', format: 4, texels: Buffer.alloc(64) }], [['otra', [RED]], ['b_pl', [BLUE]]]));
    expect(at(set.paint('a', null)!, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(at(set.paint('b', 'no está')!, 0, 0)).toEqual([0, 0, 255, 255]);
    expect(texturesOf(nitroOf('BMD0', Buffer.from('MDL0')))).toBeNull();
  });
});

describe('modelos', () => {
  /** Los vértices de un modelo de una sola figura. */
  const pointsOf = (shape: readonly Gpu[], rest: Partial<Parameters<typeof modelBlock>[1]> = {}): number[][][] =>
    readModel(nitroOf('BMD0', modelBlock('m', { shapes: [displayList(...shape)], sbc: [4, 0, 5, 0, 1], ...rest }))).triangles.map((t) => t.points.map((p) => [p.x, p.y, p.z].map((v) => Math.round(v * 100) / 100)));

  it('triángulos, cuadrados y tiras', () => {
    const four = [vertex(0, 0, 0), vertex(1, 0, 0), vertex(1, 0, 1), vertex(0, 0, 1)] as const;
    expect(pointsOf([[0x40, u32(0)], ...four.slice(0, 3)])).toEqual([[[0, 0, 0], [1, 0, 0], [1, 0, 1]]]);
    expect(pointsOf([[0x40, u32(1)], ...four])).toHaveLength(2);
    expect(pointsOf([[0x40, u32(2)], ...four])).toEqual([[[0, 0, 0], [1, 0, 0], [1, 0, 1]], [[1, 0, 1], [1, 0, 0], [0, 0, 1]]]);
    expect(pointsOf([[0x40, u32(3)], ...four])).toEqual([[[0, 0, 0], [1, 0, 0], [1, 0, 1]], [[1, 0, 0], [0, 0, 1], [1, 0, 1]]]);
  });

  it('las formas cortas de dar un vértice y lo que se salta', () => {
    const ten = (x: number, y: number, z: number): Buffer => u32((x & 1023) | ((y & 1023) << 10) | ((z & 1023) << 20));
    expect(pointsOf([[0x40, u32(2)], [0x29, u32(0)], [0x24, ten(64, 128, -64)], [0x25, fx16(3, 4)], [0x26, fx16(5, 6)], [0x27, fx16(7, 1)], [0x28, ten(-512, 0, 0)]])).toEqual([
      [[1, 2, -1], [3, 4, -1], [5, 4, 6]], [[5, 4, 6], [3, 4, -1], [5, 7, 1]], [[5, 4, 6], [5, 7, 1], [4.88, 7, 1]],
    ]);
  });

  it('el color, la textura y su escala van con cada vértice', () => {
    const [triangle] = readModel(nitroOf('BMD0', modelBlock('casa', {
      shapes: [displayList([0x40, u32(0)], [0x20, u32(rgb(31, 0, 31))], [0x22, u16(32, -16)], vertex(0, 0, 0), [0x21, u32(0)], vertex(1, 0, 0), vertex(0, 0, 1))],
      materials: [{ name: 'muro', texture: 't', palette: 'p', alpha: 31, wrap: 0xf0000, scale: [2, 3] }], sbc: [4, 0, 5, 0, 1],
    }))).triangles;
    expect(triangle!.points[0]).toMatchObject({ s: 4, t: -3, tint: [1, 0, 1] });
    expect(triangle!.points[1].tint).toEqual([1, 1, 1]);
    expect(triangle!.material).toEqual({ name: 'muro', texture: 't', palette: 'p', alpha: 1, repeatS: true, repeatT: true, flipS: true, flipT: true, scaleS: 2, scaleT: 3, front: false, back: false, lit: false });
  });

  it('los nodos mueven, giran y agrandan, y se guardan en la pila', () => {
    const shape = [[0x40, u32(0)], vertex(1, 0, 0), vertex(0, 1, 0), vertex(0, 0, 1)] as const;
    const move = Buffer.concat([u16(6, 0), fx32(10, 0, 0)]);
    const pivot = Buffer.concat([u16(1 | 8 | 4 | 0x200, 0), fx16(0, 1)]); // eje (0, 0) fijo; el resto, un cuarto de vuelta
    const grow = Buffer.concat([u16(1 | 2, 0), fx32(2, 2, 2)]);
    const full = Buffer.concat([u16(1 | 4), fx16(0), fx16(1, 0, -1, 0, 0, 0, 0, 1)]);
    // El nodo 0 se mueve; el 1, hijo suyo, crece; y se dibuja también con el 0 recuperado de la pila.
    expect(pointsOf(shape, { nodes: [move, grow], sbc: [0x26, 0, 0, 0, 3, 6, 1, 0, 0, 2, 1, 1, 4, 0, 5, 0, 3, 3, 5, 0, 1] })).toEqual([[[12, 0, 0], [10, 2, 0], [10, 0, 2]], [[11, 0, 0], [10, 1, 0], [10, 0, 1]]]);
    expect(pointsOf(shape, { nodes: [pivot], sbc: [6, 0, 0, 0, 4, 0, 5, 0, 1] })).toEqual([[[1, 0, 0], [0, 0, 1], [0, -1, 0]]]);
    expect(pointsOf(shape, { nodes: [full], sbc: [6, 0, 0, 0, 4, 0, 5, 0, 1] })).toEqual([[[0, 1, 0], [-1, 0, 0], [0, 0, 1]]]);
    // Con el padre sacado de la pila (0x40), y una matriz de la pila dentro de la figura.
    expect(pointsOf([[0x14, u32(3)], ...shape], { nodes: [move, move], sbc: [0x26, 0, 0, 0, 3, 0x46, 1, 0, 0, 3, 4, 0, 5, 0, 1] })[0]![0]).toEqual([11, 0, 0]);
  });

  it('la piel que siguen dos huesos a la vez va a medias entre los dos', () => {
    const shape = [[0x40, u32(0)], vertex(1, 0, 0), vertex(0, 1, 0), vertex(0, 0, 1)] as const;
    const [still, moved] = [u16(7, 0), Buffer.concat([u16(6, 0), fx32(2, 0, 0)])];
    // Las matrices de la piel: la de siempre, en 84 bytes cada una.
    const own = Buffer.concat([fx32(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0), Buffer.alloc(36)]);
    // Cada hueso se guarda en su sitio de la pila; la mezcla, mitad y mitad, en el 2, y de ahí se saca.
    expect(pointsOf(shape, { nodes: [still, moved], skin: Buffer.concat([own, own]), sbc: [0x26, 0, 0, 0, 0, 0x26, 1, 0, 0, 1, 9, 2, 2, 0, 0, 128, 1, 1, 128, 3, 2, 4, 0, 5, 0, 1] })).toEqual([[[2, 0, 0], [1, 1, 0], [1, 0, 1]]]);
  });

  it('los carteles se apuntan, del todo o solo de lado', () => {
    const shape = displayList([0x40, u32(0)], vertex(1, 0, 0), vertex(0, 1, 0), vertex(0, 0, 1));
    const facing = (sbc: readonly number[]): string[] => [...readModel(nitroOf('BMD0', modelBlock('m', { shapes: [shape], sbc }))).facing.values()];
    expect([facing([7, 0, 4, 0, 5, 0, 1]), facing([8, 0, 4, 0, 5, 0, 1]), facing([4, 0, 5, 0, 1])]).toEqual([['all'], ['y'], []]);
    // Con la matriz sacada de la pila y vuelta a guardar.
    expect(facing([0x26, 0, 0, 0, 3, 0x67, 0, 4, 3, 3, 4, 4, 0, 5, 0, 1])).toEqual(['all']);
  });

  it('la luz oscurece lo que no la mira', () => {
    const normal = (y: number): Gpu => [0x21, u32((y & 1023) << 10)];
    const shape = displayList([0x40, u32(0)], normal(511), vertex(1, 0, 0), normal(-511), vertex(0, 1, 0), normal(0), vertex(0, 0, 1));
    const [triangle] = readModel(nitroOf('BMD0', modelBlock('m', { shapes: [shape], materials: [{ name: 'm', lit: true }], sbc: [4, 0, 5, 0, 1] }))).triangles;
    // De cara a la luz, casi del todo; de espaldas o sin saber hacia dónde mira, en sombra.
    expect(triangle!.points.map((p) => Math.round(p.tint[0] * 100) / 100)).toEqual([0.95, 0.75, 0.75]);
  });

  it('lo que no se ve no sale, y la escala se quita con su orden', () => {
    const shape = [[0x40, u32(0)], vertex(1, 0, 0), vertex(0, 1, 0), vertex(0, 0, 1)] as const;
    expect(pointsOf(shape, { sbc: [4, 0, 2, 0, 0, 5, 0, 1] })).toEqual([]);
    expect(pointsOf(shape, { scale: 4, sbc: [0x0b, 4, 0, 5, 0, 0x2b, 5, 0, 1] }).map((t) => t[0]![0])).toEqual([4, 1]);
    const empty = nitroOf('BMD0', Buffer.concat([Buffer.from('MDL0'), u32(0), Buffer.from([0, 0]), u16(0, 0, 8, 4, 4)]));
    expect(() => readModel(empty)).toThrow('ningún modelo');
  });
});

describe('trozos de mapa y matrices', () => {
  it('un trozo da sus casillas, sus edificios, su modelo y su suelo', () => {
    const land = readLand(landOf(Buffer.from('BMD0'), { tiles: { 0: [2, false], 33: [105, true] }, buildings: [buildingOf(7, [8, 0, -16], [2, 1, 1])], plates: platesOf({ box: [-16, -16, 16, 16], y: 5 }) }));
    expect([land.behaviors[0], land.blocked[0], land.behaviors[33], land.blocked[33]]).toEqual([2, false, 105, true]);
    expect(land.buildings).toEqual([{ id: 7, at: [8, 0, -16], scale: [2, 1, 1] }]);
    expect(String(land.model)).toBe('BMD0');
    expect(land.plates[0]).toMatchObject({ x0: -16, z0: -16, x1: 16, z1: 16 });
    expect(land.plates[0]!.heightAt(0, 0)).toBe(5);
    expect(readLand(landOf(Buffer.from('BMD0'))).plates).toEqual([]);
  });

  it('el suelo de debajo es el más alto que no tapa, o el más cercano', () => {
    const { plates } = readLand(landOf(Buffer.alloc(0), { plates: platesOf({ box: [0, 0, 16, 16], y: 0 }, { box: [0, 0, 16, 16], y: 20 }, { box: [32, 0, 48, 16], y: 7 }, { box: [64, 0, 80, 16], y: 0, normal: [-1, 1, 0] }) }));
    expect(groundUnder(plates, 8, 10, 8)).toBeCloseTo(0);
    expect(groundUnder(plates, 8, 20, 8)).toBe(20);
    expect(groundUnder(plates, 8, -50, 8)).toBeCloseTo(0);
    expect(groundUnder(plates, 50, 10, 8)).toBe(7);
    expect(groundUnder(plates, 70, 100, 8)).toBe(70);
    expect(groundUnder([], 0, 0, 0)).toBeNull();
  });

  it('una matriz dice qué trozo y de qué mapa es cada hueco, y dónde queda cada mapa', () => {
    const matrix = readMatrix(matrixOf(3, 2, [1, 2, 0xffff, 3, 4, 5], [10, 10, 10, 11, 10, 11]));
    expect(matrix).toEqual({ width: 3, height: 2, headers: [10, 10, 10, 11, 10, 11], lands: [1, 2, 0xffff, 3, 4, 5] });
    const place = placeOf('Ciudad', 10, 'M', matrix)!;
    expect(place).toEqual({ name: 'Ciudad', header: 10, matrix: 'M', column: 0, row: 0, columns: 2, rows: 2 });
    expect([placeHas(place, 63, 63), placeHas(place, 64, 0), placeHas(place, 0, 64)]).toEqual([true, false, false]);
    expect(placeOf('Nada', 99, 'M', matrix)).toBeNull();
    expect(placeOf('Casa', 5, 'M', readMatrix(matrixOf(1, 1, [8])))).toMatchObject({ columns: 1, rows: 1 });
    const name = 'NARC_map_matrix_map_matrix_0001_bin';
    expect(loadMatrix(sourceOf({ [matrixFile(name)]: matrixOf(1, 1, [8]) }), name).lands).toEqual([8]);
  });
});

describe('dibujar un mapa', () => {
  const set = texturesOf(nitroOf('BTX0', texBlock([{ name: 'grass', format: 4, texels: Buffer.from(Array.from({ length: 64 }, (_, i) => (i % 8 < 4 ? 0 : 1))) }], [['grass_pl', [RED, BLUE]]])))!;
  const placed = (extra: Partial<Placed> = {}, alpha = 1, wrap = {}): Placed => {
    const model = readModel(nitroOf('BMD0', squareModel('s', 16, 0)));
    const material = { ...model.triangles[0]!.material, alpha, ...wrap };
    return {
      model: { ...model, triangles: model.triangles.map((t) => ({ ...t, material })) }, at: [8, 0, 8], scale: [1, 1, 1],
      paint: (m) => set.paint(m.texture ?? '', m.palette), ground: () => 0, ...extra,
    };
  };

  it('el suelo se ve de frente, con la textura repetida, en espejo o cortada', () => {
    const row = (p: Placed): number[] => { const v = project(emptyView(16, 16), [p], 1); return [0, 4, 8, 12].map((x) => at(v, x, 3)[0]!); };
    expect(row(placed())).toEqual([255, 0, 255, 0]);
    expect(row(placed({}, 1, { flipS: true }))).toEqual([255, 0, 0, 255]);
    expect(row(placed({}, 1, { repeatS: false }))).toEqual([255, 0, 0, 0]);
  });

  it('lo alto sube en la pantalla y tapa lo de detrás', () => {
    const view = project(emptyView(16, 24), [placed({ at: [8, 0, 16] }), placed({ at: [8, 8, 16], paint: () => null })], 1);
    expect(at(view, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(at(view, 0, 20)).toEqual([255, 0, 0, 255]);
    expect(view.level[0]).toBeCloseTo(8);
    expect(view.depth[0]).toBeCloseTo(8.5);
    // Al revés, lo de abajo no pinta encima.
    expect(at(project(emptyView(16, 24), [placed({ at: [8, 8, 16], paint: () => null }), placed({ at: [8, 0, 16] })], 1), 0, 10)).toEqual([255, 255, 255, 255]);
  });

  it('lo translúcido se mezcla con lo de debajo; lo invisible y lo de canto no se pinta', () => {
    const view = project(emptyView(16, 16), [placed({ paint: () => null }, 0.5), placed()], 1);
    expect(at(view, 0, 0)).toEqual([255, 128, 128, 255]);
    expect(project(emptyView(16, 16), [placed({}, 0)], 1).rgba.every((v) => v === 0)).toBe(true);
    expect(project(emptyView(16, 16), [placed({ scale: [0, 1, 1] })], 1).rgba.every((v) => v === 0)).toBe(true);
  });
});

describe('casillas', () => {
  it('cada casilla distinta se apunta una vez, y la 0 es negra', () => {
    const book = new MetatileBook();
    const [red, empty] = [new Uint8Array(1024).fill(255), new Uint8Array(1024)];
    expect([book.add(red, empty), book.add(red, empty), book.add(red, red), book.count]).toEqual([1, 1, 2, 3]);
    expect([book.covers(1), book.covers(2), book.covers(9)]).toEqual([false, true, false]);
    const sheet = book.sheet();
    expect(sheet).toMatchObject({ width: SHEET_COLUMNS * 16, height: 16, count: 6 });
    expect([at(sheet, 0, 0), at(sheet, 16, 0), at(sheet, 32, 15)]).toEqual([[0, 0, 0, 255], [0, 0, 0, 0], [255, 255, 255, 255]]);
  });

  it('tapa al jugador lo que pisa más al sur que él', () => {
    const view = emptyView(16, 48);
    view.rgba.fill(200);
    // Una pared que pisa en la fila 2 y se ve desde la 0.
    view.depth.fill(33);
    const above = (row: number, open: readonly number[]): boolean => splitTile(view, 0, row, (_, r) => open.includes(r)).above.some((v) => v > 0);
    expect([above(1, [1]), above(0, [1]), above(0, []), above(2, [2])]).toEqual([true, true, false, false]);
    expect(splitTile(view, 0, 0, () => false).below[0]).toBe(198);
    expect(splitTile(emptyView(16, 16), 0, 0, () => true).below.slice(0, 4)).toEqual(new Uint8Array([0, 0, 0, 255]));
  });
});

describe('dibujos planos', () => {
  const palette = readPalette(Buffer.concat([Buffer.alloc(0x28), u16(0, RED, GREEN)]));

  it('por casillas de 8×8', () => {
    const tiles = Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(32, 0x11), Buffer.alloc(32, 0x20)]);
    const picture = paintTiles(tiles, palette, 2);
    expect([picture.width, picture.height]).toEqual([16, 8]);
    expect([at(picture, 0, 0), at(picture, 8, 0), at(picture, 9, 0)]).toEqual([[255, 0, 0, 255], [0, 0, 0, 0], [0, 255, 0, 255]]);
  });

  it('los cifrados se descifran del final al principio', () => {
    const plain = [0x1111, ...Array.from({ length: 14 }, () => 0), 0x0002];
    let seed = 0x5a5a;
    const words = [...plain];
    // La última palabra es la semilla, así que se cifra consigo misma y queda en 0.
    words[15] = seed;
    for (let i = 15; i >= 0; i--) {
      if (i < 15) words[i] = (plain[i] ?? 0) ^ (seed & 0xffff);
      seed = (Math.imul(seed, 0x41c64e6d) + 0x6073) >>> 0;
    }
    const header = Buffer.alloc(0x30);
    header.writeUInt16LE(1, 0x18);
    header.writeUInt16LE(1, 0x1a);
    const picture = paintScanned(Buffer.concat([header, u16(...words)]), palette);
    expect([at(picture, 0, 0), at(picture, 3, 0), at(picture, 4, 0), at(picture, 7, 7)]).toEqual([[255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 0], [0, 0, 0, 0]]);
  });

  it('el rectángulo pintado y los recortes', () => {
    const picture = { width: 4, height: 4, rgba: new Uint8Array(64) };
    expect(bounds(picture)).toBeNull();
    picture.rgba.set([9, 9, 9, 255], (2 * 4 + 1) * 4);
    expect(bounds(picture)).toEqual({ left: 1, right: 1, top: 2, bottom: 2 });
    const piece = cut(picture, 1, 2, 8, 8);
    expect(at(piece, 0, 0)).toEqual([9, 9, 9, 255]);
    expect(bounds(cut(picture, -3, -3, 3, 3))).toBeNull();
  });
});
