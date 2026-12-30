import { describe, expect, it } from 'vitest';
import { CHAMBERS, PLAQUES, plaquePictures, readTilePuzzles, tilePuzzlePictures, tilePuzzleTexts } from '../../src/heartgold/tilePuzzle';
import type { HeartGoldSource } from '../../src/heartgold/source';

const FILES = 'files/application/annon/puzzle_gra/puzzle_gra_000000';
const SLAB = 'files/demo/legend/legend_000000';

/** Un decompilado con esos ficheros. */
const sourceOf = (files: Readonly<Record<string, string | Buffer>>): HeartGoldSource => ({
  exists: (path: string) => path in files, text: (path: string) => String(files[path]), binary: (path: string) => files[path] as Buffer,
}) as unknown as HeartGoldSource;
/** El ancho y el alto de un PNG. */
const sizeOf = (png: Buffer): readonly [number, number] => [png.readUInt32BE(16), png.readUInt32BE(20)];
/** Un mapa de casillas de esa medida, todas la 1; las raras, del revés o vacías. */
const screen = (width: number, height: number): Buffer => {
  const out = Buffer.alloc(0x24 + (width / 8) * (height / 8) * 2);
  out.writeUInt16LE(width, 0x18);
  out.writeUInt16LE(height, 0x1a);
  for (let i = 0x24; i < out.length; i += 2) out.writeUInt16LE([1, 0x401, 0x801, 0][(i / 2) % 4]!, i);
  return out;
};
/** Una paleta en texto. */
const jasc = (count: number): string => ['JASC-PAL', '0100', String(count), ...Array.from({ length: count }, (_, i) => `${i} ${i} ${i}`)].join('\r\n');
/** Un PNG de mentira: solo su medida, y puntos con y sin color. */
const decode = (file: Buffer): never => ({ header: { width: file.readUInt16LE(0), height: file.readUInt16LE(2) }, pixels: Uint8Array.from({ length: file.readUInt16LE(0) * file.readUInt16LE(2) }, (_, i) => i % 16) }) as never;
const size = (width: number, height: number): Buffer => Buffer.from(Uint16Array.of(width, height).buffer);

describe('los puzles de las ruinas', () => {
  it('lee dónde empieza cada pieza; la repetida vale por la última', () => {
    const table = (name: string): string => `static const AlphPuzzleTile sAlph${name}Puzzle[36] = {\n    ALPH_TILE_BLANK, { 2, 3, FALSE }, { 1, 0, TRUE },\n    ALPH_TILE_BLANK, ALPH_TILE_BLANK, ALPH_TILE_BLANK,\n    { 2, 1, FALSE },\n};\n`;
    const puzzles = readTilePuzzles(sourceOf({ 'src/alph_puzzle.c': ['Kabuto', 'Aerodactyl', 'Omanyte'].map(table).join('') }))!;
    expect(puzzles.boards[0]).toEqual({ pieces: [{ x: 2, y: 0, turns: 0, fixed: true }, { x: 0, y: 1, turns: 1, fixed: false }], hint: 'tilePuzzle.hint0', flag: 'FLAG_SYS_ALPH_PUZZLE_KABUTO' });
    // La que no está en el fichero queda vacía.
    expect([puzzles.boards.length, puzzles.boards[3]!.pieces]).toEqual([4, []]);
    expect(readTilePuzzles(sourceOf({}))).toBeUndefined();
  });

  it('los textos salen del banco', () => {
    expect(tilePuzzleTexts(['x', 'a', 'b', 'c', 'd', 'q'], (raw) => raw.toUpperCase())).toEqual({ 'tilePuzzle.hint0': 'A', 'tilePuzzle.hint1': 'B', 'tilePuzzle.hint2': 'C', 'tilePuzzle.hint3': 'D', 'tilePuzzle.quit': 'Q' });
    expect(tilePuzzleTexts([], String)['tilePuzzle.quit']).toBe('');
  });

  it('los dibujos, con las medidas de GBA', () => {
    const pieces = Object.fromEntries(['04', '05', '06', '07'].map((n) => [`${FILES}${n}.png`, size(32, 512)]));
    const pictures = tilePuzzlePictures(sourceOf({ ...pieces, [`${FILES}11.png`]: size(16, 8), [`${FILES}10.pal`]: jasc(32), [`${FILES}00.pal`]: jasc(48), [`${FILES}12.NSCR`]: screen(256, 256), [`${FILES}13.NSCR`]: screen(128, 32) }), decode);
    expect(pictures.map(({ path, png }) => [path, ...sizeOf(png)])).toEqual([
      ['tile_puzzle/board.png', 240, 192], ['tile_puzzle/frames.png', 96, 32], ...[0, 1, 2, 3].map((n) => [`tile_puzzle/pieces_${n}.png`, 32, 512]),
    ]);
    expect(tilePuzzlePictures(sourceOf({}), decode)).toEqual([]);
  });

  it('las palabras, talladas en su losa', () => {
    // Una fuente con las letras hasta la O: el dibujo de la A tiene los cuatro valores.
    const letters = 0x12a + 26;
    const font = Buffer.alloc(16 + letters * 64 + letters, 8);
    font.writeUInt32LE(16 + letters * 64, 4);
    font.fill(0b00011011, 16, 16 + letters * 64);
    const palette = Buffer.from(Uint8Array.from({ length: 0x28 + 32 }, (_, i) => i));
    const files = { 'files/graphic/font/font_00000003.bin': font, [`${SLAB}15.NCLR`]: palette, [`${SLAB}16.NCGR`]: Buffer.alloc(0x30 + 64, 0x91), [`${SLAB}17.NSCR`]: screen(256, 256) };
    const pictures = plaquePictures(sourceOf(files), ['ESCAPE', 'LIGHT', 'HO OH']);
    expect(pictures.map((p) => p.path)).toEqual(PLAQUES);
    expect(sizeOf(pictures[0]!.png)).toEqual([144, 48]);
    // Con palabra no es la losa pelada.
    expect(pictures[0]!.png.equals(pictures[3]!.png)).toBe(false);
    expect(plaquePictures(sourceOf({}), [])).toEqual([]);
    expect(CHAMBERS.map((c) => c.script)).toEqual(['Script_D24R0202_002', 'Script_D24R0204_002', 'Script_D24R0206_002']);
  });
});
