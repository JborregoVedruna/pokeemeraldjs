/** Los puzles de piezas de las Ruinas Alfa (`src/alph_puzzle.c`): cómo empieza cada uno, sus textos y sus dibujos, puestos en la pantalla de GBA. */
import type { GameConfig, SpotReaction, TilePuzzlePiece } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import { cut, readPalette } from './pictures';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

const CODE = 'src/alph_puzzle.c';
const FILES = 'files/application/annon/puzzle_gra/puzzle_gra_000000';
/** El banco de sus textos: de la 1 a la 4, las pistas; la 5, si dejarlo. */
export const PUZZLE_BANK = '0002';
const [FIRST_HINT, QUIT] = [1, 5] as const;
/** Los dibujos, en el orden de la orden AlphPuzzle, con la bandera que pone cada uno al resolverlo. */
const PUZZLES = [['Kabuto', 'KABUTO'], ['Aerodactyl', 'AERODACTYL'], ['Omanyte', 'OMANYTE'], ['HoOh', 'HO_OH']] as const;
const SOUNDS = { pick: 'seq_se_gs_sekiban_sentaku', turn: 'seq_se_gs_sekiban_kaiten', deny: 'seq_se_dp_box01', solved: 'seq_se_gs_puzzletoku' } as const;
/** Las casillas por lado y las piezas que hay. */
const [SIDE, COUNT] = [6, 16] as const;

/** Los puzles; `undefined` si el decompilado no los trae. */
export const readTilePuzzles = (source: HeartGoldSource): GameConfig['tilePuzzle'] => {
  if (!source.exists(CODE)) return undefined;
  const code = source.text(CODE);
  const boards = PUZZLES.map(([name, flag], n) => {
    const table = new RegExp(`sAlph${name}Puzzle\\[\\w+\\] = \\{([\\s\\S]*?)\\n\\};`).exec(code)?.[1] ?? '';
    const pieces: TilePuzzlePiece[] = [];
    // Casilla a casilla: vacía, o el número de la pieza, sus cuartos de vuelta y si está fija. Si una pieza sale dos veces vale la última.
    [...table.matchAll(/ALPH_TILE_BLANK|\{ (\d+), (\d), (TRUE|FALSE) \}/g)].forEach((m, i) => {
      if (m[1]) pieces[Number(m[1]) - 1] = { x: i % SIDE, y: Math.floor(i / SIDE), turns: Number(m[2]), fixed: m[3] === 'TRUE' };
    });
    return { pieces: pieces.slice(0, COUNT), hint: `tilePuzzle.hint${n}`, flag: `FLAG_SYS_ALPH_PUZZLE_${flag}` };
  });
  return { boards, sounds: SOUNDS };
};

/** Las pistas y la pregunta de dejarlo, con los renglones de GBA. */
export const tilePuzzleTexts = (bank: readonly string[], fit: (raw: string) => string): Record<string, string> => ({
  ...Object.fromEntries(PUZZLES.map((_, n) => [`tilePuzzle.hint${n}`, fit(bank[FIRST_HINT + n] ?? '')])), 'tilePuzzle.quit': fit(bank[QUIT] ?? ''),
});

type Rgb = readonly [number, number, number];
type Decode = (file: Buffer) => { readonly header: { readonly width: number; readonly height: number }; readonly pixels: Uint8Array };

/** Los colores de un fichero de paleta en texto (JASC-PAL): detrás de tres renglones de cabecera. */
const readColors = (text: string): Rgb[] => text.trim().split(/\r?\n/).slice(3).map((line) => line.trim().split(/\s+/).map(Number) as unknown as Rgb);
/** Los puntos de una casilla en RGBA; el color 0 no se ve. */
const paint = (width: number, height: number, colorAt: (x: number, y: number) => Rgb | undefined): Texture => {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const color = colorAt(x, y);
    if (color) rgba.set([...color, 255], (y * width + x) * 4);
  }
  return { width, height, rgba };
};

/** Los dibujos de la pantalla (`assets/tile_puzzle`); ninguno si el decompilado no los trae. */
export const tilePuzzlePictures = (source: HeartGoldSource, decode: Decode): Picture[] => {
  if (!source.exists(`${FILES}11.png`)) return [];
  const picture = (name: string, { width, height, rgba }: Texture): Picture => ({ path: `tile_puzzle/${name}.png`, png: encodeRgba(width, height, rgba) });
  const tiles = decode(source.binary(`${FILES}11.png`));
  const colors = readColors(source.text(`${FILES}10.pal`));
  /** Un mapa de casillas: cada una lleva su número, si va del revés y su paleta. */
  const screen = (file: string): Texture => {
    const map = source.binary(`${FILES}${file}.NSCR`);
    const [width, height] = [map.readUInt16LE(0x18), map.readUInt16LE(0x1a)];
    return paint(width, height, (x, y) => {
      const entry = map.readUInt16LE(0x24 + 2 * ((y >> 3) * (width / 8) + (x >> 3)));
      const [tile, bank] = [entry & 0x3ff, entry >> 12];
      const [px, py] = [entry & 0x400 ? 7 - (x & 7) : x & 7, entry & 0x800 ? 7 - (y & 7) : y & 7];
      const across = tiles.header.width / 8;
      const color = tiles.pixels[(Math.floor(tile / across) * 8 + py) * tiles.header.width + (tile % across) * 8 + px] ?? 0;
      return color ? colors[bank * 16 + color] : undefined;
    });
  };
  // Las piezas van una debajo de otra, con la tercera paleta de los dibujos sueltos.
  const stone = readColors(source.text(`${FILES}00.pal`)).slice(32);
  return [
    // En DS el tablero mide 256 de ancho: se le quitan ocho por cada lado, que son de muro.
    picture('board', cut(screen('12'), 8, 0, 240, 192)),
    picture('frames', cut(screen('13'), 0, 0, 96, 32)),
    ...PUZZLES.map((_, n) => {
      const { header, pixels } = decode(source.binary(`${FILES}0${n + 4}.png`));
      return picture(`pieces_${n}`, paint(header.width, header.height, (x, y) => (pixels[y * header.width + x] ? stone[pixels[y * header.width + x] ?? 0] : undefined)));
    }),
  ];
};

/** Las salas ocultas de las ruinas, delante de la pared del fondo (`src/alph_checks.c`): qué abre cada una. La cuarta se abre sola al llevar a Ho-Oh. */
export const CHAMBERS: readonly SpotReaction[] = ([
  [{ item: 'escape_rope' }, 'RuinsOfAlphNortheastEntranceFirstRoom', 'D24R0202'], [{ move: 'FIELD_MOVE_FLASH' }, 'RuinsOfAlphSoutheastEntranceFirstRoom', 'D24R0204'],
  [{ item: 'water_stone' }, 'RuinsOfAlphSouthwestEntranceFirstRoom', 'D24R0206'],
] as const).map(([what, mapId, code]) => ({ ...what, mapId, at: [6, 3], facing: 'up', script: `Script_${code}_002` }));

/** El banco con las palabras de las paredes. */
export const PLAQUE_BANK = '0198';
/** Sus dibujos, uno por palabra. */
export const PLAQUES: readonly string[] = PUZZLES.map((_, n) => `tile_puzzle/word_${n}.png`);
const SLAB = 'files/demo/legend/legend_000000';
const UNOWN_FONT = 'files/graphic/font/font_00000003.bin';
/** Dónde está la losa en su pantalla y dónde va el texto en ella (`sAlphHiddenRoomWindowTemplate`: columna 9, fila 10, 14 casillas de ancho). */
const PLAQUE = { x: 56, y: 64, width: 144, height: 48, textX: 16, textY: 16, room: 112 } as const;
/** De la letra A a su dibujo en la fuente (el carácter 0x12B, contando desde 1), y lo que ocupa cada uno. */
const [FIRST_LETTER, GLYPH_BYTES, FONT_START] = [0x12a, 64, 16] as const;
/** Los colores de la paleta de la losa para el trazo y la sombra (MAKE_TEXT_COLOR(15, 14, 9)). */
const INK: Readonly<Record<number, number>> = { 1: 15, 2: 14 };

/** Las palabras talladas en letras Unown (AlphHiddenRoom_ShowMessage), cada una en su losa. */
export const plaquePictures = (source: HeartGoldSource, words: readonly string[]): Picture[] => {
  if (!source.exists(UNOWN_FONT)) return [];
  const [colors, tiles, map, font] = [readPalette(source.binary(`${SLAB}15.NCLR`)), source.binary(`${SLAB}16.NCGR`).subarray(0x30), source.binary(`${SLAB}17.NSCR`), source.binary(UNOWN_FONT)];
  const across = map.readUInt16LE(0x18) / 8;
  /** El color de un punto de la losa: casillas de cuatro bits. */
  const slab = (x: number, y: number): Rgb | undefined => {
    const entry = map.readUInt16LE(0x24 + 2 * ((y >> 3) * across + (x >> 3)));
    const [px, py] = [entry & 0x400 ? 7 - (x & 7) : x & 7, entry & 0x800 ? 7 - (y & 7) : y & 7];
    const pair = tiles[(entry & 0x3ff) * 32 + ((py * 8 + px) >> 1)] ?? 0;
    const color = (px & 1 ? pair >> 4 : pair) & 15;
    return color ? colors[color] : undefined;
  };
  // Los anchos van detrás de los dibujos, uno por letra.
  const widths = font.readUInt32LE(4);
  /** El punto de una letra: cuatro casillas de 8×8 a dos bits por punto. */
  const inkAt = (letter: number, x: number, y: number): number => {
    const row = font.readUInt16LE(FONT_START + letter * GLYPH_BYTES + ((y >> 3) * 2 + (x >> 3)) * 16 + (y & 7) * 2);
    return (row >> (14 - 2 * (x & 7))) & 3;
  };
  return PLAQUES.map((path, n) => {
    const letters = [...(words[n] ?? '')].map((c) => (c === ' ' ? null : FIRST_LETTER + c.charCodeAt(0) - 65));
    const widthOf = (letter: number | null): number => (letter === null ? 6 : (font[widths + letter] ?? 0));
    const total = letters.reduce<number>((sum, letter) => sum + widthOf(letter), 0);
    // Centrada, como el original.
    const picture = paint(PLAQUE.width, PLAQUE.height, (x, y) => slab(PLAQUE.x + x, PLAQUE.y + y));
    let left = PLAQUE.textX + ((PLAQUE.room - total) >> 1);
    for (const letter of letters) {
      if (letter !== null) for (let y = 0; y < 16; y++) for (let x = 0; x < widthOf(letter); x++) {
        const color = colors[INK[inkAt(letter, x, y)] ?? -1];
        if (color) picture.rgba.set([...color, 255], ((PLAQUE.textY + y) * PLAQUE.width + left + x) * 4);
      }
      left += widthOf(letter);
    }
    return { path, png: encodeRgba(picture.width, picture.height, picture.rgba) };
  });
};
