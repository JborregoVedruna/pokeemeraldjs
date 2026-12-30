import { afterAll, describe, expect, it } from 'vitest';
import { brainShowcases, particleFiles, roomParticles } from '../../src/heartgold/challengeShows';
import { decodeOwnRgba } from '../../src/lib/png';
import { cleanUp, narcOf, rgb, sourceOf, u16, u32 } from './nitro';

afterAll(cleanUp);

/** Los colores: en cada una de sus dieciséis paletas, el rojo dice qué color es y el verde, de qué paleta. */
const palette = Buffer.concat([Buffer.alloc(0x28), u16(...Array.from({ length: 256 }, (_, i) => rgb(i % 16, i >> 4, 0)))]);
/** Dos casillas, lisas, del color `n`. */
const tiles = (n: number): Buffer => Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(64, n * 0x11)]);
/** Un fondo de 256 × 256 de la misma casilla. */
const screen = Buffer.concat([Buffer.alloc(0x24), Buffer.alloc(32 * 32 * 2)]);
screen.writeUInt16LE(256, 0x18);
screen.writeUInt16LE(256, 0x1a);
/** Dos dibujos de una pieza de 8 × 8 en el centro. */
const cells = Buffer.concat([Buffer.alloc(0x18), u16(2, 0), u32(24, 0), Buffer.alloc(12), u16(1, 0), u32(0), u16(1, 0), u32(6), u16(0, 0, 0), u16(0, 0, 0)]);

/** Un fichero de partículas con un emisor por cada duración, y su dibujo; con duración 0, no para. `x`: dónde está. */
const particles = (...emitters: readonly { readonly lasts: number; readonly x?: number }[]): Buffer => {
  const all = emitters.map(({ lasts, x = 0 }) => {
    const one = Buffer.alloc(88);
    one.writeInt32LE(x, 4);
    one.writeInt32LE(4096, 16);
    one.writeUInt16LE(rgb(31, 0, 0), 34);
    one.writeInt32LE(4096 * 4, 44);
    one.writeInt16LE(4096, 48);
    one.writeUInt16LE(lasts, 60);
    one.writeUInt16LE(4, 62);
    one.set([0, 0, 0, 0, 30, 31, 0, 0], 64);
    return one;
  });
  const sprite = Buffer.concat([Buffer.from(' TPS'), u32(4, 64, 96, 8, 0, 0, 104), Buffer.alloc(64, 1), u16(0, rgb(31, 31, 31), 0, 0)]);
  return Buffer.concat([Buffer.alloc(8), u16(all.length, 1), Buffer.alloc(20), ...all, sprite]);
};

describe('la presentación de los jefes del Frente', () => {
  it('de cada uno, su retrato y su franja con las ocho paletas; y el «VS»', () => {
    const files: Buffer[] = Array.from({ length: 207 }, () => tiles(1));
    for (const n of [59, 186, 174, 182, 170, 178, 202, 193, 199, 190, 196]) files[n] = palette;
    for (const n of [205, 187, 175, 183, 171, 179]) files[n] = cells;
    for (const n of [203, 194, 200, 191, 197]) files[n] = screen;
    // El retrato del castillo, de otro color: es el del fichero 169.
    files[169] = tiles(9);
    const { names, pictures } = brainShowcases(sourceOf({ 'files/a/1/0/9': narcOf(...files) }));
    expect(names).toEqual({ tower: 'tower', factory: 'factory', hall: 'hall', castle: 'castle', arcade: 'arcade' });
    const drawn = Object.fromEntries(pictures.map(({ path, png }) => [path, decodeOwnRgba(png)]));
    expect(Object.keys(drawn)).toHaveLength(11);
    const size = (path: string): number[] => [drawn[path]!.width, drawn[path]!.height];
    expect([size('showcase/versus.png'), size('showcase/castle.png'), size('showcase/castle_band.png')]).toEqual([[128, 64], [128, 64], [240, 68 * 8]]);
    /** Un punto de un dibujo: rojo y verde, de 0 a 31. */
    const dot = (path: string, x: number, y: number): number[] => [0, 1].map((i) => (drawn[path]!.rgba[(y * drawn[path]!.width + x) * 4 + i] ?? 0) >> 3);
    expect([dot('showcase/castle.png', 66, 34), dot('showcase/tower.png', 66, 34)]).toEqual([[9, 0], [1, 0]]);
    // Cada dibujo de la franja, con su paleta.
    expect([0, 3, 7].map((i) => dot('showcase/hall_band.png', 100, i * 68 + 5))).toEqual([[1, 0], [1, 3], [1, 7]]);
    expect(brainShowcases(sourceOf({}))).toEqual({ names: {}, pictures: [] });
    expect(brainShowcases(sourceOf({ 'files/a/1/0/9': narcOf(Buffer.alloc(4)) }))).toEqual({ names: {}, pictures: [] });
  });
});

describe('las partículas de las salas', () => {
  it('una lámina por emisor; las que no paran dicen cada cuánto vuelven, y las que no se ven no salen', () => {
    const { sheets, pictures } = roomParticles(sourceOf({ 'files/a/1/8/8': narcOf(particles({ lasts: 1 }), particles({ lasts: 0 }, { lasts: 1, x: 4096 * 100 })) }));
    expect(Object.keys(sheets)).toEqual(['0_0', '1_0']);
    expect(pictures.map(({ path }) => path)).toEqual(['particles/0_0.png', 'particles/1_0.png']);
    expect(sheets['0_0']).not.toHaveProperty('again');
    expect(sheets['1_0']).toMatchObject({ again: 60, image: 'particles/1_0.png' });
    expect(roomParticles(sourceOf({}))).toEqual({ pictures: [], sheets: {} });
    // Una de cada dos fotogramas.
    expect(sheets['1_0']!.frames).toBeGreaterThanOrEqual(30);
  });

  it('cada hueco de un guion, con su fichero', () => {
    expect([...particleFiles([{ op: 'CreateParticleSystem', args: ['0', '3', '1'] }, { op: 'Wait', args: ['1'] }, { op: 'CreateParticleSystem', args: ['3', '4', '1'] }])]).toEqual([['0', 3], ['3', 4]]);
  });
});
