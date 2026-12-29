/** Voltorb Flip, el juego de levantar cartas del Casino (`src/voltorb_flip`): sus tableros, sus textos y sus dibujos, puestos en la pantalla de GBA. */
import type { FlipCardsBoard, GameConfig } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import { drawCell } from './cells';
import type { Picture } from './characters';
import { cut } from './pictures';
import { drawScreen } from './presentation';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

const RULES = 'src/voltorb_flip/voltorb_flip_game.c';
const FILES = 'files/application/voltorb_flip/voltorb_flip_000000';
/** El banco de sus textos. */
export const FLIP_BANK = '0039';
/** Los tableros que hay por nivel. */
const PER_LEVEL = 10;

/** Los sonidos: levantar una carta, la bomba, las fichas que suben, las que se cobran (y la última), subir y bajar de nivel, la carta que da miedo, perder, acabar, marcar… */
const SOUNDS = {
  flip: 'seq_se_gs_paneru_mekuru', bomb: 'seq_se_gs_coin_hazure', count: 'seq_se_gs_okozukai', pay: 'seq_se_gs_coin_payout_one', paid: 'seq_se_gs_coin_payout_last', up: 'seq_se_gs_slot01', down: 'seq_se_gs_slot03',
  risky: 'seq_me_cardgame1', lost: 'seq_me_cardgame2', won: 'seq_me_mushitori3', memo: 'seq_se_dp_card2', mark: 'seq_se_dp_box01', deny: 'seq_se_dp_box03', move: 'seq_se_dp_select', choose: 'seq_se_dp_decide',
} as const;

/** Lee los tableros; `undefined` si el decompilado no los trae. */
export const readFlipCards = (source: HeartGoldSource): NonNullable<GameConfig['gameCorner']>['flipCards'] => {
  if (!source.exists(RULES)) return undefined;
  const table = /sBoardConfigs\[\d+\] = \{([\s\S]*?)\n\};/.exec(source.text(RULES))?.[1] ?? '';
  // Cada fila: bombas, doses, treses y las que pueden salir gratis por línea y en total.
  const boards = [...table.matchAll(/\{([\d\s,]+)\}/g)].map((m): FlipCardsBoard => {
    const [bombs = 0, twos = 0, threes = 0, maxFreePerLine = 0, maxFree = 0] = (m[1] ?? '').split(',').map(Number);
    return { bombs, twos, threes, maxFreePerLine, maxFree };
  });
  return { levels: Array.from({ length: boards.length / PER_LEVEL }, (_, i) => boards.slice(i * PER_LEVEL, (i + 1) * PER_LEVEL)), sounds: SOUNDS };
};

/** Qué texto del banco es cada uno. Los que en DS dicen de tocar la pantalla van aparte (`game-en.json`). */
const TEXTS = {
  full: 14, play: 15, start: 17, info: 18, quit: 19, whichInfo: 20, howTo: 21, hint: 22, aboutMemos: 23, back: 24, howToText: 25, hintText: 26, risky: 29, first: 30, times: 31, lost: 32, cleared: 33, askQuit: 34, askEmpty: 37, received: 40, up: 41, more: 42, down: 43,
} as const;

/** Los textos de la pantalla (`flipCards.*`), ya con los renglones de GBA. Los huecos son `STR_VAR_1` y `STR_VAR_2`. */
export const flipCardsTexts = (bank: readonly string[], fit: (raw: string) => string): Record<string, string> =>
  Object.fromEntries(Object.entries(TEXTS).flatMap(([id, n]) => (bank[n] === undefined ? [] : [[`flipCards.${id}`, fit(bank[n].replace('{STRVAR_1 3, 1, 0}', '{PLAYER}').replace(/\{STRVAR_1 3, 0, 0\}/g, '{PLAYER}'))]])));

type Decode = Parameters<typeof drawScreen>[1];
type Rgb = readonly [number, number, number];

/** El tablero en GBA: cartas de 24 con dos puntos de marco compartido, y la fila y la columna de las cuentas detrás. En DS había ocho entre carta y carta. */
const [CELL, PITCH, FRAME] = [24, 26, 28] as const;
const [WIDTH, HEIGHT] = [240, 160] as const;
/** La casilla de DS en la que empieza la primera carta, y cuánto hay de una a otra. */
const [DS_FIRST, DS_PITCH] = [6, 32] as const;

/** Un dibujo vacío. */
const blank = (width: number, height: number): Texture => ({ width, height, rgba: new Uint8Array(width * height * 4) });
/** Pega un dibujo en otro. */
const paste = (to: Texture, from: Texture, x: number, y: number): void => {
  for (let line = 0; line < from.height; line++) for (let column = 0; column < from.width; column++) {
    const at = (line * from.width + column) * 4;
    if (from.rgba[at + 3]) to.rgba.set(from.rgba.subarray(at, at + 4), ((y + line) * to.width + x + column) * 4);
  }
};
/** Rellena un rectángulo. */
const fill = (to: Texture, x: number, y: number, width: number, height: number, color: Rgb): void => {
  for (let line = y; line < y + height; line++) for (let column = x; column < x + width; column++) to.rgba.set([...color, 255], (line * to.width + column) * 4);
};
/** Varios dibujos del mismo tamaño, en fila. */
const row = (frames: readonly Texture[]): Texture => {
  const [first] = frames;
  const strip = blank(frames.length * (first?.width ?? 0), first?.height ?? 0);
  frames.forEach((frame, i) => paste(strip, frame, i * frame.width, 0));
  return strip;
};

/** El fondo entero: el tapete, el tablero apretado hasta caber en 160 de alto, las líneas de color que unen cada fila con su cuenta y el panel de la derecha. */
const drawTable = (screen: Texture): Texture => {
  const table = blank(WIDTH, HEIGHT);
  /** El color de un punto de la pantalla de DS. */
  const colorAt = (x: number, y: number): Rgb => [...screen.rgba.subarray((y * screen.width + x) * 4, (y * screen.width + x) * 4 + 3)] as unknown as Rgb;
  // El tapete, del color del de DS por la parte vacía, y su borde.
  fill(table, 0, 0, WIDTH, HEIGHT, colorAt(1, 100));
  fill(table, 1, 1, WIDTH - 2, HEIGHT - 2, colorAt(220, 100));
  // Cinco filas de cartas con su cuenta al final, y debajo, la fila de las cuentas de las columnas.
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (x < 5 || y < 5) paste(table, cut(screen, DS_FIRST + x * DS_PITCH, DS_FIRST + y * DS_PITCH, FRAME, FRAME), 1 + x * PITCH, 1 + y * PITCH);
  // Lo que une las cartas: una raya del color de su línea que cruza el marco. Se toma de en medio de dos cartas de DS.
  for (let line = 0; line < 5; line++) {
    const color = colorAt(DS_FIRST + FRAME + 2, DS_FIRST + line * DS_PITCH + FRAME / 2);
    for (let i = 1; i <= 5; i++) {
      fill(table, 1 + i * PITCH, 1 + line * PITCH + FRAME / 2 - 2, 2, 4, color);
      fill(table, 1 + line * PITCH + FRAME / 2 - 2, 1 + i * PITCH, 4, 2, color);
    }
  }
  return table;
};

/** Los dibujos hechos de piezas, por su número en el NCER: cuáles van en cada tira y qué trozo de ellos. El origen está en el centro del cuadro. */
const [CANVAS, MIDDLE] = [128, 64] as const;
const STRIPS = {
  // El brillo de la carta buena y, detrás, la mecha y la explosión de la bomba.
  effects: { cells: [1, 2, 3, 4, 29, 30, 31, 23, 24, 25, 26, 27, 28], box: [-36, -36, 72, 72] },
  // El cursor del tablero y el lápiz con las marcas abiertas, activo y apagado.
  cursors: { cells: [11, 38, 39], box: [-2, -2, 28, 28] },
  // Los botones de la derecha, sueltos y pulsados, y el marco del que se está eligiendo.
  buttons: { cells: [6, 7], box: [-29, -12, 58, 24] },
  frame: { cells: [8], box: [-31, -14, 62, 28] },
  memo: { cells: [5], box: [-27, -43, 54, 78] },
  // Las marcas quitadas (bomba, 1, 2 y 3), puestas, y el botón de volver.
  toggles: { cells: [19, 22, 21, 20, 15, 18, 17, 16, 9], box: [0, 0, 24, 24] },
} as const;

/** Las casillas de las tiras del fondo de DS, contadas en casillas de ocho: cada una es `[columna, fila]`. */
const card = (tile: number): readonly [number, number] => [tile % 32, Math.floor(tile / 32)];
/** El reverso, el reverso a medio girar, el canto y, de la bomba al 3, cada cara entera y a medio girar. */
const CARDS = [0x17, 0x77, 0x1a, 0x0b, 0x6b, 0x14, 0x74, 0x11, 0x71, 0x0e, 0x6e].map(card);

/** Los colores de un NCGR en PNG, empaquetados como los lee `drawCell`. */
const packTiles = (pixels: Uint8Array): Buffer => {
  const tiles = Buffer.alloc(0x30 + Math.ceil(pixels.length / 2));
  // Dos puntos por byte, el de la izquierda en la mitad baja.
  pixels.forEach((pixel, i) => { tiles[0x30 + (i >> 1)]! |= (pixel & 15) << ((i & 1) * 4); });
  return tiles;
};

/** Los dibujos de la pantalla (`assets/flip_cards`); ninguno si el decompilado no los trae. */
export const flipCardsPictures = (source: HeartGoldSource, decode: Decode): Picture[] => {
  if (!source.exists(`${FILES}02.png`)) return [];
  /** Un dibujo con su nombre. */
  const picture = (name: string, { width, height, rgba }: Texture): Picture => ({ path: `flip_cards/${name}.png`, png: encodeRgba(width, height, rgba) });
  // Las casillas sueltas se sacan pintando un mapa que las tiene todas en orden.
  const { header } = decode(source.binary(`${FILES}02.png`));
  const [across, down] = [header.width / 8, header.height / 8];
  const map = Buffer.alloc(0x24 + across * down * 2);
  map.writeUInt16LE(header.width, 0x18);
  map.writeUInt16LE(header.height, 0x1a);
  for (let i = 0; i < across * down; i++) map.writeUInt16LE(i, 0x24 + i * 2);
  const all = { text: source.text.bind(source), binary: (path: string) => (path === 'all' ? map : source.binary(path)) } as unknown as HeartGoldSource;
  const palette = `${FILES}00.NCLR`;
  const tiles = drawScreen(all, decode, { tiles: `${FILES}02.png`, map: 'all', palette }, 0);
  /** Trozos de la tira, en casillas. */
  const strip = (at: readonly (readonly [number, number])[], width: number, height: number): Texture => row(at.map(([x, y]) => cut(tiles, x * 8, y * 8, width, height)));
  const digits = Array.from({ length: 10 }, (_, n) => n);
  const cells = { tiles: packTiles(decode(source.binary(`${FILES}11.png`)).pixels), palette: source.binary(`${FILES}10.NCLR`), cells: source.binary(`${FILES}12.NCER`) };
  return [
    picture('table', drawTable(drawScreen(source, decode, { tiles: `${FILES}02.png`, map: `${FILES}04.NSCR`, palette }))),
    picture('cards', strip(CARDS, CELL, CELL)),
    // Las marcas de las cartas (la bomba y del 1 al 3), y las cifras de las cuentas: las de los puntos, bajas, y las de las bombas, altas.
    picture('marks', strip([0, 1, 2, 3].map((n) => [n + 1, 1]), 8, 8)),
    picture('points', strip(digits.map((n) => [n + 1, 0]), 8, 8)),
    picture('bombs', strip(digits.map((n) => card(203 + n)), 8, 16)),
    ...Object.entries(STRIPS).map(([name, { cells: numbers, box: [x, y, width, height] }]) => picture(name, row(numbers.map((n) => cut(drawCell(cells, n, CANVAS), MIDDLE + x, MIDDLE + y, width, height))))),
  ];
};
