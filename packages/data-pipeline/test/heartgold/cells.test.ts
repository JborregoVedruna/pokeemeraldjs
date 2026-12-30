import { afterAll, describe, expect, it } from 'vitest';
import { badgePictures } from '../../src/heartgold/badges';
import { scratchCardsPictures } from '../../src/heartgold/scratchCards';
import { drawCell, firstCells, shrink } from '../../src/heartgold/cells';
import { HeartGoldSource } from '../../src/heartgold/source';
import { decodeOwnRgba } from '../../src/lib/png';
import { cleanUp, folderOf, narcOf, u16 } from './nitro';

/** Números de 32 bits seguidos. */
const u32 = (...values: number[]): Buffer => {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => out.writeUInt32LE(v, i * 4));
  return out;
};
/** Rojo en el color 1, verde en el 2 y azul en el 17 (el 1 de la segunda paleta). */
const palette = Buffer.concat([Buffer.alloc(0x28), u16(0, 31, 31 << 5, ...Array<number>(14).fill(0), 31 << 10, ...Array<number>(14).fill(0))]);
/** Dos casillas de 16 colores: la primera, del 1 con la esquina del 2; la segunda, del 1. */
const tiles = Buffer.concat([Buffer.alloc(0x30), Buffer.from([0x12]), Buffer.alloc(63, 0x11)]);
/** Un NCER con esos dibujos: cada uno, sus piezas de tres números. */
const cellsOf = (cells: readonly (readonly [number, number, number])[][], boxes = false): Buffer => {
  let at = 0;
  const entries = cells.map((pieces) => {
    const entry = Buffer.concat([u16(pieces.length, 0), u32(at), Buffer.alloc(boxes ? 8 : 0)]);
    at += pieces.length * 6;
    return entry;
  });
  return Buffer.concat([Buffer.alloc(0x18), u16(cells.length, boxes ? 1 : 0), u32(24, 0), Buffer.alloc(12), ...entries, ...cells.flat().map((p) => u16(...p))]);
};
/** Un NANR en el que cada animación enseña ese dibujo. */
const animationsOf = (cells: readonly number[]): Buffer => {
  const [list, frames, results] = [24, 24 + cells.length * 16, 24 + cells.length * 24];
  return Buffer.concat([
    Buffer.alloc(0x18), u16(cells.length, cells.length), u32(list, frames, results), Buffer.alloc(8),
    ...cells.map((_, i) => Buffer.concat([u16(1, 0, 0, 1), u32(1, i * 8)])), ...cells.map((_, i) => u32(i * 2, 0)), u16(...cells),
  ]);
};
/** El color de un punto: `null` si no se ve. */
const at = ({ width, rgba }: { readonly width: number; readonly rgba: Uint8Array }, x: number, y: number): readonly number[] | null => {
  const from = (y * width + x) * 4;
  return rgba[from + 3] ? [...rgba.subarray(from, from + 3)] : null;
};
const [RED, GREEN, BLUE] = [[255, 0, 0], [0, 255, 0], [0, 0, 255]];

describe('los dibujos de varias piezas de DS', () => {
  afterAll(cleanUp);

  it('pone cada pieza en su sitio, con su paleta y dada la vuelta', () => {
    // En (-8, -8) tal cual, en (0, -8) del revés de lado y en (-8, 0) boca abajo y con la segunda paleta.
    const cells = cellsOf([[[0xf8, 0x1f8, 0], [0xf8, 0x1000, 0], [0, 0x21f8, 0x1000]]]);
    const cell = drawCell({ tiles, palette, cells }, 0, 16);
    expect([at(cell, 0, 0), at(cell, 1, 0), at(cell, 15, 0), at(cell, 8, 0)]).toEqual([GREEN, RED, GREEN, RED]);
    expect([at(cell, 0, 8), at(cell, 8, 8)]).toEqual([BLUE, null]);
  });

  it('con sus cajas ocupa el doble cada uno; lo que se sale del cuadro no se pinta', () => {
    const cells = cellsOf([[], [[0x40, 0x40, 0], [0, 0, 1]]], true);
    const cell = drawCell({ tiles, palette, cells }, 1, 16);
    expect(at(cell, 8, 8)).toEqual(RED);
    expect(cell.rgba.filter((v, i) => i % 4 === 3 && v > 0)).toHaveLength(64);
  });

  it('las piezas de 256 colores llevan un color por byte', () => {
    const cell = drawCell({ tiles: Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(64, 17)]), palette, cells: cellsOf([[[0x2000, 0, 0]]]) }, 0, 16);
    expect([at(cell, 8, 8), at(cell, 15, 15), at(cell, 7, 7)]).toEqual([BLUE, BLUE, null]);
  });

  it('cada animación empieza por su dibujo', () => {
    expect(firstCells(animationsOf([4, 0, 9]))).toEqual([4, 0, 9]);
  });

  it('al encoger, cada punto es la media, y se ve si lo está al menos la mitad', () => {
    const rgba = new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255, 9, 9, 9, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const small = shrink({ width: 6, height: 1, rgba }, 3, 1);
    expect([at(small, 0, 0), at(small, 1, 0), at(small, 2, 0)]).toEqual([[128, 0, 128], [9, 9, 9], null]);
  });

  it('las medallas salen en fila; la que no tiene dibujo deja su hueco', () => {
    const files: Buffer[] = Array.from({ length: 60 }, () => Buffer.alloc(0));
    files[46] = tiles;
    files[30] = palette;
    files[58] = cellsOf([[], [[0, 0, 1]]]);
    files[59] = animationsOf([1, 0]);
    const [picture] = badgePictures(new HeartGoldSource(folderOf({ 'files/a/0/4/9': narcOf(...files) })));
    const sheet = decodeOwnRgba(picture!.png);
    expect([picture!.path, sheet.width, sheet.height]).toEqual(['trainer_card/badges.png', 32, 16]);
    expect([at(sheet, 0, 0), at(sheet, 15, 15), at(sheet, 16, 0)]).toEqual([RED, RED, null]);
  });
});

describe('los dibujos de las tarjetas de rascar', () => {
  it('cada juego va en una tira, centrado y sin pasarse de su cuadro', () => {
    // Las tarjetas (0x0A–0x0D), de una pieza de 64 de lado que no cabe en 52; los dibujos (0x1E–0x21), de 8 y uno vacío.
    const files: Buffer[] = Array.from({ length: 0x22 }, () => Buffer.alloc(8));
    const big = Buffer.concat([Buffer.alloc(0x30), Buffer.alloc(2048, 0x11)]);
    [files[0x0a], files[0x0b], files[0x0c], files[0x0d]] = [animationsOf([0, 0, 0, 0]), cellsOf([[[0xe0, 0xc000 | 0x1e0, 0]]]), big, palette];
    [files[0x1e], files[0x1f], files[0x20], files[0x21]] = [animationsOf([0, 1, 1, 1, 1]), cellsOf([[[0, 0, 0]], []]), tiles, palette];
    const source = new HeartGoldSource(folderOf({ 'files/a/2/0/5': narcOf(...files) }));
    const [choices, icons] = scratchCardsPictures(source).map(({ path, png }) => ({ path, ...decodeOwnRgba(png) }));
    expect([choices!.path, choices!.width, choices!.height, icons!.path, icons!.width, icons!.height]).toEqual(['scratch_cards/choices.png', 208, 52, 'scratch_cards/icons.png', 160, 32]);
    // La grande se encoge hasta llenar su cuadro.
    expect([at(choices!, 0, 0), at(choices!, 51, 51)]).toEqual([[255, 0, 0], [255, 0, 0]]);
    // La pequeña queda en medio, y la vacía no pinta nada.
    expect([at(icons!, 11, 12), at(icons!, 13, 13), at(icons!, 48, 16)]).toEqual([null, [255, 0, 0], null]);
  });
});
