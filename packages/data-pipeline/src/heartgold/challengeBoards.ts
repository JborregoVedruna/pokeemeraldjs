/** Las dos pantallas propias del Frente Batalla: la tabla de tipos de la Mansión y la ruleta de casillas del Arcade, apretadas hasta caber en la de GBA. */
import { encodeRgba } from '../lib/png';
import { drawCell, readPoses, type CellFiles } from './cells';
import type { Picture } from './characters';
import { unpackLz } from './lz';
import { cut } from './pictures';
import { paintScreen } from './screens';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

/** Los fondos y los dibujos sueltos. */
const FILES = { screens: 'a/1/8/3', objects: 'a/1/8/4' } as const;
/** La tabla: 4 × 5 casillas de 64 × 36 puntos, a las que se quitan cuatro de cada lado por donde son lisas. */
const HALL = { columns: 4, rows: 5, width: 64, height: 36, across: [30, 34], down: [20, 24] } as const;
/** Las tres paletas de la tabla: la del dibujo (cada tipo tiene el color de su raya), la casilla elegida y las que no se pueden elegir (BattleHallApp_SetCellPalette). */
const HALL_LOOKS = { hall: null, hall_on: 5, hall_off: 3 } as const;
/** La ruleta: lo que se quita por fuera del marco y por dentro, sin tocar el emblema de en medio. */
const ARCADE = { across: [[49, 57], [199, 207]], down: [[0, 4], [17, 29], [163, 175], [188, 192]] } as const;
/** Las animaciones de las casillas: los 32 efectos y el 3, 2, 1; detrás, la del cursor. Cada una alterna dos dibujos. */
const [PANELS, CURSOR] = [35, 35] as const;
const [PANEL_SIZE, CURSOR_SIZE, CANVAS] = [32, 36, 64] as const;

/** Un tramo que se quita: desde dónde y hasta dónde, sin contar el último. */
type Span = readonly [number, number];

/** Quita de un dibujo esas columnas y esas filas. */
export const squeeze = ({ width, height, rgba }: Texture, across: readonly Span[], down: readonly Span[]): Texture => {
  /** Lo que queda de un lado. */
  const kept = (size: number, spans: readonly Span[]): number[] => Array.from({ length: size }, (_, i) => i).filter((i) => !spans.some(([from, to]) => i >= from && i < to));
  const [columns, rows] = [kept(width, across), kept(height, down)];
  const out = new Uint8Array(columns.length * rows.length * 4);
  // Punto a punto, cada uno de donde estaba.
  rows.forEach((y, line) => columns.forEach((x, column) => out.set(rgba.subarray((y * width + x) * 4, (y * width + x + 1) * 4), (line * columns.length + column) * 4)));
  return { width: columns.length, height: rows.length, rgba: out };
};

/** Varios dibujos del mismo tamaño, en filas de `across`. */
const sheet = (frames: readonly Texture[], across: number): Texture => {
  const [width, height] = [frames[0]?.width ?? 0, frames[0]?.height ?? 0];
  const out = { width: width * across, height: height * Math.ceil(frames.length / across), rgba: new Uint8Array(width * across * height * Math.ceil(frames.length / across) * 4) };
  frames.forEach((frame, i) => {
    const [left, top] = [(i % across) * width, Math.floor(i / across) * height];
    for (let y = 0; y < height; y++) out.rgba.set(frame.rgba.subarray(y * width * 4, (y + 1) * width * 4), ((top + y) * out.width + left) * 4);
  });
  return out;
};

/** El mismo fondo con todas sus casillas en otra paleta. */
export const inPalette = (screen: Buffer, palette: number): Buffer => {
  const copy = Buffer.from(screen);
  for (let at = 0x24; at + 1 < copy.length; at += 2) copy.writeUInt16LE((copy.readUInt16LE(at) & 0xfff) | (palette << 12), at);
  return copy;
};

/** El mismo tramo repetido en cada casilla de la tabla, corrido `offset`. */
const repeated = ([from, to]: Span, size: number, count: number, offset = 0): Span[] => Array.from({ length: count }, (_, i): Span => [from + i * size - offset, to + i * size - offset]);

/** Los dibujos de las dos pantallas; ninguno si el decompilado no los trae. */
export const boardPictures = (source: HeartGoldSource): Picture[] => {
  const screens = source.narc(FILES.screens).map(unpackLz);
  const objects = source.narc(FILES.objects).map(unpackLz);
  /** Un fondo entero, por los números de sus ficheros. */
  const painted = (tiles: number, palette: number, screen: Buffer | undefined): Texture | null => {
    const [t, p] = [screens[tiles], screens[palette]];
    return t && p && screen ? paintScreen({ tiles: t, palette: p, screen }) : null;
  };
  /** Los ficheros de unos dibujos sueltos. */
  const cellsOf = (tiles: number, palette: number, cells: number): CellFiles | null => {
    const [t, p, c] = [objects[tiles], objects[palette], objects[cells]];
    return t && p && c ? { tiles: t, palette: p, cells: c } : null;
  };
  const picture = (name: string, { width, height, rgba }: Texture): Picture => ({ path: `challenge/${name}.png`, png: encodeRgba(width, height, rgba) });
  const out: Picture[] = [];

  // La tabla de la Mansión, en sus tres paletas: cuatro puntos menos por casilla, y sin la franja de abajo.
  const map = screens[24];
  for (const [name, palette] of Object.entries(HALL_LOOKS)) {
    const board = map ? painted(23, 153, palette === null ? map : inPalette(map, palette)) : null;
    const [across, down] = [repeated(HALL.across, HALL.width, HALL.columns), [...repeated(HALL.down, HALL.height, HALL.rows), [180, 192] as const]];
    if (board) out.push(picture(name, squeeze(board, across, down)));
  }
  // Sus cursores: los dos de una casilla y el ancho de la de en medio, recortados igual que lo que rodean.
  const marks = cellsOf(12, 54, 14);
  if (marks) {
    const small = [0, 1].map((n) => squeeze(cut(drawCell(marks, n, 128), 32, 50, HALL.width, HALL.height), [HALL.across], [[HALL.down[0] - 2, HALL.down[1] - 2]]));
    out.push(picture('hall_cursor', sheet(small, 2)), picture('hall_wide', squeeze(cut(drawCell(marks, 2, 128), 0, 44, 128, 34), repeated(HALL.across, HALL.width, 2), [[14, 20]])));
  }

  // La ruleta: tapada con el emblema y con el fondo de las casillas a la vista.
  for (const [name, screen] of [['arcade_closed', 120], ['arcade', 121]] as const) {
    const board = painted(124, 186, screens[screen]);
    if (board) out.push(picture(name, squeeze(board, ARCADE.across, ARCADE.down)));
  }
  // Las casillas: arriba el primer dibujo de cada una y abajo el segundo. Y el cursor, con los suyos.
  const [panels, moves] = [cellsOf(18, 56, 20), objects[19]];
  if (panels && moves) {
    /** Un dibujo de una animación, recortado a lo que mide. */
    const frame = (animation: number, step: number, size: number): Texture =>
      cut(drawCell(panels, readPoses(moves, animation)[step]?.cell ?? 0, CANVAS), (CANVAS - size) / 2, (CANVAS - size) / 2, size, size);
    out.push(picture('arcade_panels', sheet([0, 1].flatMap((step) => Array.from({ length: PANELS }, (_, i) => frame(i, step, PANEL_SIZE))), PANELS)));
    out.push(picture('arcade_cursor', sheet([0, 1].map((step) => frame(CURSOR, step, CURSOR_SIZE)), 2)));
  }
  return out;
};

/** Qué texto del banco de la Mansión es cada uno: confirmar un tipo, confirmar a la jefa y lo que dice ella al meterse en medio. */
const TEXTS = { confirm: 24, confirmBoss: 31, boss: 32 } as const;

/** Los textos de la tabla (`hallBoard.*`), con los renglones de GBA. */
export const boardTexts = (bank: readonly string[], fit: (raw: string) => string): Record<string, string> =>
  Object.fromEntries(Object.entries(TEXTS).flatMap(([id, n]) => (bank[n] === undefined ? [] : [[`hallBoard.${id}`, fit(bank[n].replace('{STRVAR_1 15, 0, 0}', '{STR_VAR_1}').replace('{STRVAR_1 51, 1, 0}', '{STR_VAR_2}'))]])));
