import { afterAll, describe, expect, it } from 'vitest';
import { storyFrame } from '@pokejs/core';
import { readPoses } from '../../src/heartgold/cells';
import { packCells, readIntroMovie } from '../../src/heartgold/introMovie';
import { paintScreen } from '../../src/heartgold/screens';
import { decodeOwnRgba } from '../../src/lib/png';
import { cleanUp, dictionaryOf, displayList, modelBlock, narcOf, nitroOf, rgb, sourceOf, u16, u32, vertex } from './nitro';

afterAll(cleanUp);

const RED = [255, 0, 0, 255];
/** Una paleta con el color 1 rojo y el 17 (el 1 de la segunda) azul. */
const palette = Buffer.concat([Buffer.alloc(0x28), u16(0, rgb(31, 0, 0), ...Array<number>(15).fill(0), rgb(0, 0, 31), ...Array<number>(14).fill(0))]);
/** Dos casillas: la primera, vacía; la segunda, del color 1 solo en su primer punto. */
const tiles = Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(32), Buffer.from([1]), Buffer.alloc(31)]);
/** Un fondo de ese tamaño con esas casillas puestas (por su sitio en el fichero). */
const screenOf = (width: number, height: number, entries: Readonly<Record<number, number>>): Buffer => {
  const out = Buffer.alloc(0x24 + (width * height) / 32);
  out.writeUInt16LE(width, 0x18);
  out.writeUInt16LE(height, 0x1a);
  Object.entries(entries).forEach(([i, entry]) => out.writeUInt16LE(entry, 0x24 + Number(i) * 2));
  return out;
};
/** Un NCER con `count` dibujos de una pieza de 8 × 8, la segunda casilla, en su origen. */
const cellsOf = (count: number): Buffer => Buffer.concat([Buffer.alloc(0x18), u16(count, 0), u32(24, 0), Buffer.alloc(12), ...Array.from({ length: count }, (_, i) => Buffer.concat([u16(1, 0), u32(i * 6)])), ...Array.from({ length: count }, () => u16(0, 0, 1))]);
/** Un NANR con esas animaciones: de cada una, su clase y, de cada postura, lo que dura y sus datos. */
const animationsOf = (animations: readonly { readonly kind: number; readonly poses: readonly (readonly [number, Buffer])[] }[]): Buffer => {
  const all = animations.flatMap(({ poses }) => poses);
  const [frames, results] = [24 + animations.length * 16, 24 + animations.length * 16 + all.length * 8];
  let [frame, result] = [0, 0];
  const list = animations.map(({ kind, poses }) => Buffer.concat([u16(poses.length, 0, kind, 0), u32(1, (frame += poses.length * 8) - poses.length * 8)]));
  const times = all.map(([time, data]) => Buffer.concat([u32((result += data.length) - data.length), u16(time, 0xbeef)]));
  return Buffer.concat([Buffer.alloc(0x18), u16(animations.length, all.length), u32(24, frames, results), Buffer.alloc(8), ...list, ...times, ...all.map(([, data]) => data)]);
};

describe('las piezas de la película', () => {
  it('un fondo ancho va en hojas de 32 casillas, y cada casilla con sus colores y del revés si toca', () => {
    const { width, height, rgba } = paintScreen({ tiles, palette, screen: screenOf(512, 256, { 0: 1, 1: 1 | 0x400 | 0x1000, 32: 1 | 0x800, 1024: 1 }) });
    const at = (x: number, y: number): number[] => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
    expect([width, height]).toEqual([512, 256]);
    expect([at(0, 0), at(15, 0), at(0, 15), at(256, 0), at(1, 0)]).toEqual([RED, [0, 0, 255, 255], RED, RED, [0, 0, 0, 0]]);
    // Si sus casillas empiezan más adelante en la memoria, se descuentan.
    expect([...paintScreen({ tiles, palette, screen: screenOf(256, 192, { 0: 5 }) }, 4).rgba.subarray(0, 4)]).toEqual(RED);
  });

  it('las posturas: solo el dibujo, con giro y tamaño, o corrido', () => {
    const file = animationsOf([
      { kind: 0, poses: [[4, u16(3)]] },
      { kind: 1, poses: [[2, Buffer.concat([u16(1, 0x8000), u32(8192, 8192), u16(5, 0xfffe)])]] },
      { kind: 2, poses: [[1, u16(2, 0xcccc, 7, 0xffff)], [6, u16(4, 0, 0, 0)]] },
    ]);
    expect([0, 1, 2].map((i) => readPoses(file, i))).toEqual([
      [{ frames: 4, cell: 3, x: 0, y: 0, scale: 1, turn: 0 }],
      [{ frames: 2, cell: 1, x: 5, y: -2, scale: 2, turn: Math.PI }],
      [{ frames: 1, cell: 2, x: 7, y: -1, scale: 1, turn: 0 }, { frames: 6, cell: 4, x: 0, y: 0, scale: 1, turn: 0 }],
    ]);
  });

  it('los dibujos se juntan por filas de ocho, sin el borde que nadie usa', () => {
    /** Un cuadro de 8 × 8 con un punto rojo. */
    const dot = (x: number, y: number) => { const rgba = new Uint8Array(256); rgba.set(RED, (y * 8 + x) * 4); return { width: 8, height: 8, rgba }; };
    const { texture, cell, origin } = packCells('a.png', [dot(2, 3), ...Array.from({ length: 8 }, () => dot(4, 4))]);
    expect([cell, origin, texture.width, texture.height]).toEqual([[3, 2], [2, 1], 24, 4]);
    expect([...texture.rgba.subarray(0, 4)]).toEqual(RED);
    // El noveno, en la segunda fila: su punto, abajo a la derecha.
    expect([...texture.rgba.subarray((3 * 24 + 2) * 4, (3 * 24 + 3) * 4)]).toEqual(RED);
  });
});

/** Los ficheros de la película con dibujos mínimos. */
const opening = (): ReturnType<typeof sourceOf> => {
  const name = (id: number, kind: string): string => `files/demo/opening/gs_opening/gs_opening_${String(id).padStart(8, '0')}.${kind}`;
  const model = nitroOf('BMD0', modelBlock('m', { shapes: [displayList([0x40, u32(0)], vertex(0, 0, 0), vertex(1, 0, 0), vertex(0, 1, 0))], sbc: [4, 0, 5, 0, 1] }));
  const head = dictionaryOf([['a', u32(0)]]);
  const still = nitroOf('BMA0', Buffer.concat([Buffer.from('MAT0'), u32(0), dictionaryOf([['a', u32(8 + head.length)]]), Buffer.from('M\0AM', 'latin1'), u16(1, 0), dictionaryOf([['otro', u32(0, 0, 0, 0, 0x20000000)]])]));
  // Cada juego de dibujos, con seis piezas y seis animaciones de cuatro fotogramas.
  const moves = animationsOf(Array.from({ length: 6 }, (_, cell) => ({ kind: 0, poses: [[4, u16(cell)] as const] })));
  // Nueve emisores que echan una partícula en el primer fotograma, y un dibujo liso.
  const emitter = Buffer.alloc(88);
  emitter.writeInt32LE(4096, 16);
  emitter.writeInt32LE(4096, 44);
  emitter.writeInt16LE(4096, 48);
  emitter.writeUInt16LE(1, 60);
  emitter.writeUInt16LE(4, 62);
  emitter.set([1, 31, 128], 68);
  const sprite = Buffer.concat([Buffer.from(' TPS'), u32(6, 64, 96, 4, 0, 0, 100), Buffer.alloc(64, 0xf9), u16(0, 0x7fff)]);
  const burst = Buffer.concat([Buffer.alloc(8), u16(9, 1), Buffer.alloc(20), ...Array<Buffer>(9).fill(emitter), sprite]);
  return sourceOf(Object.fromEntries([
    ...Array.from({ length: 97 }, (_, id) => id).flatMap((id) => [[name(id, 'NSCR'), screenOf(256, 256, { 0: 1 })], [name(id, 'NCGR'), tiles], [name(id, 'NCLR'), palette], [name(id, 'NANR'), moves], [name(id, 'NCER'), cellsOf(6)]] as const),
    ...[97, 100, 103].flatMap((id) => [[name(id, 'NSBMD'), model], [name(id + 1, 'NSBCA'), still], [name(id + 2, 'NSBTA'), still]] as const),
    ['files/a/0/5/9', narcOf(...Array.from({ length: 4 }, () => Buffer.alloc(4)), burst)],
  ]));
};

describe('la película de introducción', () => {
  it('sin sus ficheros, nada', () => expect(readIntroMovie(sourceOf({}))).toBeNull());

  it('lleva todos los dibujos que pide, y las tres escenas en 3D', () => {
    const { board, files } = readIntroMovie(opening())!;
    const paths = files.map(({ path }) => path);
    const wanted = board.layers.flatMap(({ image, scene }) => [...(image ? [image] : []), ...(scene ? [`${scene.file}.json`, `${scene.file}.png`] : [])]);
    expect([...new Set(wanted)].filter((path) => !paths.includes(path))).toEqual([]);
    expect(paths.filter((path) => !wanted.includes(path))).toEqual([]);
    const atlas = files.find(({ path }) => path === 'films/intro/screen_13.png')!.data as Buffer;
    expect([...decodeOwnRgba(atlas).rgba.subarray(0, 4)]).toEqual(RED);
  });

  it('cuenta lo mismo que la original, en su orden, y acaba en blanco', () => {
    const { board } = readIntroMovie(opening())!;
    /** Las láminas que se ven en un fotograma, de abajo arriba. */
    const seen = (frame: number): string[] => storyFrame(board, frame).flatMap(({ layer }) => layer.image?.replace('films/intro/', '').replace('.png', '') ?? layer.scene?.file.slice(-6) ?? []);
    expect(board).toMatchObject({ music: 'seq_gs_title', skipFrom: 111 });
    // Los derechos, el logo, el amanecer, el campo y los tres sitios.
    expect([seen(0), seen(120), seen(300).slice(0, 2)]).toEqual([['screen_14'], ['screen_13'], ['screen_18', 'sky']]);
    expect(seen(800)).toContain('heroes');
    expect([1000, 1050, 1150].map((frame) => seen(frame)[0])).toEqual(['place0', 'place1', 'place2']);
    // La última capa del final lo tapa todo de blanco.
    const last = storyFrame(board, board.frames - 1).at(-1)!;
    expect([last.layer.color, last.alpha]).toEqual([0xffffff, 1]);
    expect(board.layers.every(({ from, to }) => from < to && to <= board.frames)).toBe(true);
  });
});
