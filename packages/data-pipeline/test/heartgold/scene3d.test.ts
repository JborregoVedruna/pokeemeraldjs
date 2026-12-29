import { describe, expect, it } from 'vitest';
import { filmFiles, readFilms } from '../../src/heartgold/films';
import type { Joint } from '../../src/heartgold/model';
import { Atlas, bakeScene, joinScenes, readAnimations, readFades, readJointAnimation, readScrolls, readSwaps } from '../../src/heartgold/scene3d';
import { decodeOwnRgba } from '../../src/lib/png';
import { dictionaryOf, displayList, fx16, fx32, modelBlock, narcOf, nitroOf, rgb, sourceOf, texBlock, u16, u32, vertex } from './nitro';

const REST: Joint = { move: [7, 7, 7], turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: [2, 2, 2] };
/** Un fichero de animación con una sola, y esos datos dentro. */
const animation = (magic: string, body: Buffer): Buffer => {
  const head = dictionaryOf([['a', u32(0)]]);
  // La animación va detrás del índice; se apunta dónde.
  return nitroOf(magic, Buffer.concat([Buffer.from('XXX0'), u32(0), dictionaryOf([['a', u32(8 + head.length)]]), body]));
};
/** Una animación de huesos. `tables`: los giros por eje y los de cinco números; `data`: las curvas, detrás de los huesos. */
const joints = (frames: number, tracks: readonly Buffer[], { pivots = Buffer.alloc(0) as Buffer, turns = Buffer.alloc(0) as Buffer, data = Buffer.alloc(0) as Buffer } = {}): Buffer => {
  const header = 0x14 + tracks.length * 2 + (tracks.length % 2) * 2;
  const starts = tracks.map((_, i) => header + tracks.slice(0, i).reduce((n, t) => n + t.length, 0));
  const end = header + tracks.reduce((n, t) => n + t.length, 0);
  return animation('BCA0', Buffer.concat([
    Buffer.from('J\0AC', 'latin1'), u16(frames, tracks.length), u32(0, end + data.length, end + data.length + pivots.length), u16(...starts), ...(tracks.length % 2 ? [u16(0)] : []), ...tracks, data, pivots, turns,
  ]));
};
const near = (values: readonly number[]): number[] => values.map((v) => Math.round(v * 100) / 100 + 0);

describe('las animaciones de huesos', () => {
  it('quieto, en reposo o con valores fijos', () => {
    const file = joints(3, [
      u32(1),
      u32(0x4 | 0x80 | 0x400),
      Buffer.concat([u32(0x8 | 0x10 | 0x20 | 0x100 | 0x800 | 0x1000 | 0x2000), fx32(1, 2, 3), u32(0x8000), fx32(4, 0.25, 5, 0.2, 6, 0.17)]),
    ], { pivots: Buffer.concat([u16(8 | 0x20), fx16(0, 1)]) });
    const { frames, pose } = readJointAnimation(file);
    expect(frames).toBe(3);
    expect(pose(REST, 0, 0)).toEqual({ move: [0, 0, 0], turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: [1, 1, 1] });
    expect(pose(REST, 1, 2)).toEqual(REST);
    // Un cuarto de vuelta alrededor del eje z.
    expect(pose(REST, 2, 1)).toEqual({ move: [1, 2, 3], turn: [0, 1, 0, -1, 0, 0, 0, 0, 1], scale: [4, 5, 6] });
    // Un hueso que no está en la animación se queda como estaba.
    expect(pose(REST, 9, 0)).toBe(REST);
  });

  it('las curvas: de uno en uno, de dos en dos y de cuatro en cuatro, y las colas', () => {
    // Un hueso con el traslado en tres curvas distintas, sin giro ni escala. Sus datos van justo detrás.
    const head = 4 + 6 * 4;
    const start = 0x14 + 2 + 2 + head;
    const [ones, twos, fours] = [fx32(0, 1, 2, 3, 4, 5), fx16(0, 2, 4, 5), fx16(0, 4, 5)];
    const file = joints(6, [Buffer.concat([
      u32(0x40 | 0x200), u32(0, start), u32((0x40000000 | 0x20000000 | (4 << 16)) >>> 0, start + ones.length), u32((0x80000000 | 0x20000000 | (4 << 16)) >>> 0, start + ones.length + twos.length),
    ])], { data: Buffer.concat([ones, twos, fours]) });
    const { pose } = readJointAnimation(file);
    expect([0, 1, 2, 3, 4, 5].map((f) => near(pose(REST, 0, f).move))).toEqual([[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3], [4, 4, 4], [5, 5, 5]]);
  });

  it('los giros con cinco números: el sexto va repartido y la tercera fila sale de las otras', () => {
    // Un giro en el plano, con el sexto a 0, y otro con el sexto a 0,5 (2048, repartido de tres en tres bits).
    const packed = (values: readonly number[], sixth: number): Buffer => {
      const raw = values.map((v) => Math.round(v * 4096) << 3);
      [4, 0, 1, 2, 3].forEach((i, n) => { raw[i] = raw[i]! | ((sixth >> (12 - n * 3)) & 7); });
      return u16(...raw);
    };
    const head = 4 + 8;
    const start = 0x14 + 4 + head;
    const file = joints(2, [Buffer.concat([u32(0x2 | 0x200), u32(0, start)])], { data: u16(0, 1), turns: Buffer.concat([packed([0.6, 0.8, 0, -0.8, 0.6], 0), packed([0.6, 0.8, 0, 0, 0], 0x800)]) });
    const { pose } = readJointAnimation(file);
    expect(near(pose(REST, 0, 0).turn)).toEqual([0.6, 0.8, 0, -0.8, 0.6, 0, 0, 0, 1]);
    expect(near(pose(REST, 0, 1).turn)).toEqual([0.6, 0.8, 0, 0, 0, 0.5, 0.4, -0.3, 0]);
  });

  it('un fichero vacío es un fallo', () => {
    expect(() => readJointAnimation(nitroOf('BCA0', Buffer.concat([Buffer.from('JNT0'), u32(0), Buffer.from([0, 0]), u16(0, 0, 8, 4, 4)])))).toThrow('la animación está vacía');
  });
});

/** Cambia el dibujo del material `mat`: el `t` y, desde el fotograma 2, el `u`. */
const swaps = (): Buffer => {
  const dictionary = dictionaryOf([['mat', Buffer.concat([u16(2, 0, 0), u16(0)])]]);
  const [values, names] = [12 + dictionary.length, 12 + dictionary.length + 8];
  dictionary.writeUInt16LE(values, dictionary.readUInt16LE(6) + 4 + 6);
  const text = (...list: string[]): Buffer => Buffer.concat(list.map((n) => Buffer.from(n.padEnd(16, '\0'), 'latin1')));
  return animation('BTP0', Buffer.concat([Buffer.from('M\0PT', 'latin1'), u16(4), Buffer.from([2, 1]), u16(names, names + 32), dictionary, u16(0), Buffer.from([0, 0]), u16(2), Buffer.from([1, 0]), text('t', 'u', 'p')]));
};
/** Un triángulo con dos dibujos posibles, uno rojo y otro verde. */
const model = (): Buffer => nitroOf('BMD0', modelBlock('m', {
  materials: [{ name: 'mat', texture: 't', palette: 'p', alpha: 31, wrap: 0x50000 }],
  shapes: [displayList([0x40, u32(0)], [0x20, u32(rgb(31, 0, 0))], [0x22, u16(0, 16)], vertex(0, 0, 0), vertex(1, 0, 0), vertex(0, 1, 0), vertex(0, 0, 0), vertex(1, 0, 0), vertex(0, 1, 0))], sbc: [6, 0, 0, 0, 4, 0, 5, 0, 1],
}), texBlock([{ name: 't', format: 4, texels: Buffer.alloc(64, 1) }, { name: 'u', format: 4, texels: Buffer.alloc(64, 2) }], [['p', [0, rgb(31, 0, 0), rgb(0, 31, 0)]]]));
const slide = (): Buffer => joints(2, [Buffer.concat([u32(0x10 | 0x20 | 0x40 | 0x200), u32(0, 0x14 + 4 + 4 + 16), fx32(0, 0)])], { data: fx32(0, 3) });

/** El material `mat` se corre: siempre un cuarto a lo ancho, y cada vez más a lo alto. */
const scrolls = (): Buffer => {
  const constant = 0x20000000;
  const curves = u32(constant, 4096, constant, 4096, constant, 0, constant, 1024, 0x10000000 | 2, 0);
  const dictionary = dictionaryOf([['mat', curves]]);
  // Dónde están los dos valores de la última curva: detrás del índice.
  dictionary.writeUInt32LE(8 + dictionary.length, dictionary.readUInt16LE(6) + 4 + 36);
  return animation('BTA0', Buffer.concat([Buffer.from('M\0AT', 'latin1'), u16(2, 0), dictionary, fx16(0, 0.5)]));
};
/** El material `mat` se va; el material `fijo` está siempre igual. */
const fades = (): Buffer => {
  const at = 8 + dictionaryOf([['mat', Buffer.alloc(20)], ['fijo', Buffer.alloc(20)]]).length;
  return animation('BMA0', Buffer.concat([Buffer.from('M\0AM', 'latin1'), u16(2, 0), dictionaryOf([['mat', u32(0, 0, 0, 0, at)], ['fijo', u32(0, 0, 0, 0, 0x20000000 | 31)]]), Buffer.from([31, 0])]));
};

describe('lo que se corre y lo que se transparenta', () => {
  it('se lee de cada material, en cada fotograma', () => {
    const scroll = readScrolls(scrolls()).get('mat')!;
    expect([scroll(0), scroll(1)]).toEqual([[-0.25, 0], [-0.25, 0.5]]);
    const fade = readFades(fades());
    expect([0, 1].map((f) => [fade.get('mat')!(f), fade.get('fijo')!(f)])).toEqual([[1, 1], [0, 1]]);
  });

  it('cada fichero se lee según su clase, y la escena lo lleva todo', () => {
    const scene = bakeScene(model(), new Atlas(), readAnimations([slide(), swaps(), scrolls(), fades()]));
    expect(scene.frames).toBe(2);
    // Sin huesos que se muevan, dura lo que la más larga; con ellos, lo que ellos.
    expect([readAnimations([swaps(), fades()]).frames, readAnimations([swaps(), slide()]).frames, readAnimations([slide(), swaps()]).frames]).toEqual([4, 2, 2]);
    // En puntos del dibujo, que es de 8 × 8.
    expect(scene.parts[0]).toMatchObject({ swaps: [[0, 0], [2, 1]], scroll: [-2, 0, -2, 4], alpha: [1, 0] });
  });

  it('dos escenas en una: los huesos de la segunda van detrás', () => {
    const one = bakeScene(model(), new Atlas());
    const two = { ...bakeScene(model(), new Atlas(), readAnimations([slide()])), facing: { 0: 'y' as const } };
    const both = joinScenes([one, two]);
    expect([both.frames, both.bones.length, both.facing, both.parts.map((p) => p.vertices[0])]).toEqual([2, 2, { 1: 'y' }, [0, 1]]);
    expect(joinScenes([one, one])).not.toHaveProperty('facing');
  });

  it('un cartel sigue siéndolo en la escena', () => {
    const board = nitroOf('BMD0', modelBlock('m', { shapes: [displayList([0x40, u32(0)], vertex(0, 0, 0), vertex(1, 0, 0), vertex(0, 1, 0))], sbc: [7, 0, 4, 0, 5, 0, 1] }));
    expect(bakeScene(board, new Atlas()).facing).toEqual({ 0: 'all' });
  });
});

describe('las escenas preparadas', () => {
  it('sin animaciones: un fotograma, sin repetir vértices', () => {
    const atlas = new Atlas();
    const scene = bakeScene(model(), atlas);
    expect(scene).toEqual({ frames: 1, bones: [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]], parts: [{
      texture: 0, alpha: 1, wrap: 5, faces: [0, 1, 2, 0, 1, 2], vertices: [0, 0, 0, 0, 0, 1, 0xff0000, 0, 1, 0, 0, 0, 1, 0xff0000, 0, 0, 1, 0, 0, 1, 0xff0000],
    }] });
  });

  it('con ellas: el hueso, fotograma a fotograma, y los dibujos que cambian', () => {
    const atlas = new Atlas(8);
    const scene = bakeScene(model(), atlas, { joints: readJointAnimation(slide()), swaps: readSwaps(swaps()) });
    expect([scene.frames, scene.bones]).toEqual([2, [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 3, 0, 1, 0, 0, 0, 0, 1, 0]]]);
    expect(scene.parts[0]).toMatchObject({ texture: 0, swaps: [[0, 0], [2, 1]] });
    // Dos dibujos de 8 × 8 en una lámina de 8 de alto: uno al lado del otro.
    expect(atlas.textures).toEqual([{ x: 0, y: 0, width: 8, height: 8 }, { x: 8, y: 0, width: 8, height: 8 }]);
    const { width, height, rgba } = decodeOwnRgba(atlas.png());
    expect([width, height, [...rgba.subarray(0, 4)], [...rgba.subarray(32, 36)]]).toEqual([16, 8, [255, 0, 0, 255], [0, 255, 0, 255]]);
  });

  it('un cambio a un dibujo que no está no cuenta', () => {
    expect(bakeScene(model(), new Atlas(), { swaps: new Map([['mat', [{ frame: 0, texture: 'x', palette: 'p' }]]]) }).parts[0]).not.toHaveProperty('swaps');
  });
});

describe('las películas', () => {
  const ids = (set: string, from: number): string => `static MagnetTrainCutsceneModelIds sModelIds_${set}[3] = {\n    { ${from}, { 0x01, 0x02 } },\n};\n`.replace(`{ ${from},`, `{ 0x${from.toString(16)},`);
  const triple = '{ 0x1000, 0x2000, -0x1000 }';
  const camera = '{ 0x1000, { 0xC000, 0x0000, 0x0000, 0x0000 }, 0x00, 0x2000, 0x00 }';
  const CODE = `static const u16 sClipPlanes[2][3][2] = {\n${'{ 0x96, 0x100 },'.repeat(6)}\n};\nstatic const VecFx32 sCameraOffsets[2][3] = {\n${`${triple},`.repeat(6)}\n};\nstatic const CameraParam sCameraParams[2][3] = {\n${`${camera},`.repeat(6)}\n};\n${['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((s) => ids(s, 0)).join('')}`;
  const source = sourceOf({ 'src/magnet_train_cutscene.c': CODE, 'files/a/2/3/3': narcOf(model(), slide(), swaps()) });

  it('dos viajes de tres planos, cada uno con su cámara', () => {
    const [there, back] = readFilms(source);
    expect(there!.shots.map((s) => [s.scene, s.sound, s.frames])).toEqual([
      ['train0_0_{time}_{gender}', 'seq_se_gs_linear', undefined], ['train0_1_{time}_{gender}', 'seq_se_gs_linear_lr3', undefined], ['train0_2_{time}', 'seq_se_gs_linear_lr2', 205],
    ]);
    expect(back!.shots[2]).toMatchObject({ scene: 'train1_2_{time}', fanfare: 'seq_gs_e_linear' });
    const { from, to, halfAngle, near: close, span } = there!.shots[0]!.camera;
    // A una unidad del punto que mira, justo encima.
    expect([near(from), to, near([halfAngle]), close, span]).toEqual([[1, 3, -1], [1, 2, -1], [0.79], 150, 180]);
    expect(readFilms(sourceOf({}))).toEqual([]);
  });

  it('los ficheros de cada escena, sin repetir los que valen para los dos', () => {
    const files = filmFiles(source);
    // En el código inventado solo está el primer plano: ocho escenas, con sus datos y su lámina.
    expect(files.map((f) => f.path).filter((p) => p.endsWith('.json'))).toHaveLength(8);
    expect(files.map((f) => f.path)).toContain('films/train1_0_night_female.png');
    expect(files[0]!.data).toMatchObject({ frames: 2, textures: [{ x: 0, y: 0 }, { x: 0, y: 8 }] });
    expect(filmFiles(sourceOf({}))).toEqual([]);
  });

  /** El código de una cámara y el de una tabla de modelos, cada uno con sus animaciones. */
  const view = (name: string): string => `static const Camera ${name} = {\n    .target.x = -FX32_CONST(1),\n    .target.y = 0,\n    .target.z = 0,\n    .param.distance = FX32_CONST(10),\n    .param.angle.x = 0,\n    .param.angle.y = 0x4000,\n    .param.perspective = 0x2000,\n    .nearClip = FX32_CONST(9),\n};\n`;
  const table = (name: string, ...sets: string[]): string => `static const Models ${name}[] = {\n${sets.map((set) => `    {\n        .model = 0,\n        .anims = { ${set} },\n    },\n`).join('')}};\n`;
  const legends = sourceOf({
    'src/application/ho_oh_cinematic.c': ['sHoOhCinematicCamera', 'sHoOhCinematicSecondSceneCamera'].map(view).join('') + ['sHoOhCinematicModels', 'sHoOhCinematicSecondSceneModels'].map((n) => table(n, '1, MODEL_ANIM_NONE', '1', '1')).join(''),
    'src/application/lugia_cinematic.c': view('sLugiaCinematicCamera') + table('sLugiaCinematicModels', '1', '1').replace(/\.model = 0(?![\s\S]*\.model = 0)/, '.model = 9'),
    'files/a/2/4/3': narcOf(model(), slide()), 'files/a/2/4/4': narcOf(model(), slide()),
  });

  it('la llegada de Ho-Oh, en dos planos y según la hora, y la de Lugia', () => {
    const [hoOh, lugia] = readFilms(legends);
    expect([hoOh, lugia].map((f) => f!.shots.map((s) => [s.scene, s.frames]))).toEqual([[['ho_oh0_{light}', 129], ['ho_oh1_{light}', 190]], [['lugia', 232]]]);
    const { from, to, halfAngle, near: close } = hoOh!.shots[0]!.camera;
    // A diez unidades, desde un lado.
    expect([near(from), to, near([halfAngle]), close]).toEqual([[9, 0, 0], [-1, 0, 0], [0.79], 9]);
  });

  it('sus ficheros: uno por hora, y los de Lugia, juntos (el que falta no cuenta)', () => {
    const files = filmFiles(legends);
    expect(files.map((f) => f.path).filter((p) => p.endsWith('.json'))).toEqual([...['ho_oh0', 'ho_oh1'].flatMap((s) => ['day', 'evening', 'night'].map((t) => `films/${s}_${t}.json`)), 'films/lugia.json']);
    expect(files.find((f) => f.path === 'films/lugia.json')!.data).toMatchObject({ frames: 2, parts: [{ texture: 0 }] });
  });
});
