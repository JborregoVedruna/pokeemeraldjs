/** Los sellos de las Poké Balls: qué es cada uno (seal_data.c), sus dibujos (el NARC 0/8/7) y lo que sueltan al abrirse la bola (el 0/9/5). */
import type { BallCapsule, PlacedSeal, SealEffects, SealsConfig } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import { drawCell } from './cells';
import { packCells } from './introMovie';
import { unpackLz } from './lz';
import { paintParticles, readParticles, runEmitters } from './particles';
import { cut } from './pictures';
import { paintScreen } from './screens';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

const DATA = 'src/seal_data.c';
/** Las cápsulas que llevan algunos entrenadores: ocho sellos de tres bytes cada una. */
const TRAINERS = 'application/custom_ball/edit/gs_cb_data.narc';
/** Los bancos con los nombres de los sellos, de uno y de varios, y el de los textos de su pantalla. */
export const SEAL_BANKS = { one: '0015', many: '0016', screen: '0011', none: '0040' } as const;
/** MAX_CAPSULES, MAX_SEALS_ON_CAPSULE, SEAL_INVENTORY_QMAX y SEAL_MYSTERY; la cápsula por dentro mide 60 puntos (BallCapsuleEditor_IsSealOnCapsule). */
export const SEALS: SealsConfig = { capsules: 12, perCapsule: 8, most: 99, radius: 60, gifts: 77 };
/** Dónde está el centro de la cápsula en las coordenadas del original. */
const CENTER = { x: 190, y: 70 } as const;
/** Las letras, de la A a la interrogación (Seal_IsLetterSeal), y los fotogramas que tardan los demás según lo lejos que estén (gBallSealEmitDelays). */
const TIMING = { letters: [0x32, 0x4d], delays: [0, 8, 14, 20] } as const;
/** Los ficheros de la pantalla: sus colores, sus casillas y sus fondos. */
const FILES = { narc: 'a/0/8/7', table: { palette: 1, tiles: 7, screen: 10 }, back: { palette: 2, tiles: 9, screen: 13 }, seal: { palette: 6, cells: 38 }, capsule: { palette: 3, tiles: 17, cells: 19 }, hand: { palette: 5, tiles: 32, cells: 34 } } as const;
const PARTICLES = 'a/0/9/5';
/** Los puntos que mide una unidad de las partículas (172 / 4096) y el cuadro en el que se pintan: cabe la pantalla de lado a lado. */
const EFFECT = { unit: 4096 / 172, size: 256 } as const;

/** Lo que hay que saber de un sello: el fichero de su dibujo y el de sus partículas. */
interface SealEntry { readonly picture: number; readonly particles: number }

/** La tabla de los sellos; el primero es «ninguno». */
export const readSealTable = (source: HeartGoldSource): SealEntry[] =>
  [...source.text(DATA).matchAll(/\{ (0x\w+), 0x\w+, (0x\w+), 0x\w+, 0x\w+ \}/g)].map(([, picture, particles]) => ({ picture: Number(picture), particles: Number(particles) }));

/** La cápsula de un entrenador (SetTrMonCapsule), por su número desde el 1. */
export const trainerCapsule = (source: HeartGoldSource, id: number): BallCapsule | null => {
  if (id === 0 || !source.exists(`files/${TRAINERS}`)) return null;
  const all = source.narc(TRAINERS)[0] as Buffer;
  const seals = Array.from({ length: SEALS.perCapsule }, (_, i): PlacedSeal => {
    const at = ((id - 1) * SEALS.perCapsule + i) * 3;
    return { id: all[at] ?? 0, x: (all[at + 1] ?? 0) - CENTER.x, y: (all[at + 2] ?? 0) - CENTER.y };
  }).filter((seal) => seal.id > 0);
  return seals.length > 0 ? { id: 0, seals } : null;
};

/** Los textos de los sellos: sus nombres y los de la pantalla. */
export const sealTexts = (bank: (id: string) => readonly string[], fit: (raw: string) => string): Record<string, string> => {
  const [one, many, screen] = [bank(SEAL_BANKS.one), bank(SEAL_BANKS.many), bank(SEAL_BANKS.screen)];
  /** Los nombres de un banco, por su número. */
  const names = (key: string, list: readonly string[]): [string, string][] => list.flatMap((name, id) => (id > 0 && name ? [[`${key}.${id}`, fit(name)] as [string, string]] : []));
  const said = { edit: 0, quit: 1, set: 2, remove: 3, shift: 4, ok: 5, cancel: 6, choose: 7, whatDo: 8, removed: 9, shiftWith: 10, shifted: 11, finished: 12, confirming: 13, askQuit: 14, full: 15, left: 16 };
  return {
    ...Object.fromEntries([...names('seals', one), ...names('sealsMany', many)]),
    ...Object.fromEntries(Object.entries(said).flatMap(([id, n]) => (screen[n] === undefined ? [] : [[`seals.${id}`, fit(screen[n])]]))),
    'seals.none': fit(bank(SEAL_BANKS.none)[79] ?? ''),
  };
};

/** Una lámina con sus dibujos en fila, todos del mismo tamaño. */
const strip = (cells: readonly Texture[], size: number, across: number): Texture => {
  const [width, height] = [size * across, size * Math.ceil(cells.length / across)];
  const rgba = new Uint8Array(width * height * 4);
  cells.forEach((cell, i) => {
    const [left, top] = [(i % across) * size, Math.floor(i / across) * size];
    for (let y = 0; y < size; y++) rgba.set(cell.rgba.subarray(y * size * 4, (y + 1) * size * 4), ((top + y) * width + left) * 4);
  });
  return { width, height, rgba };
};

/** La mesa de trabajo, encogida de los 256 puntos de DS a los 240 de GBA: se quitan columnas lisas, y por debajo queda sitio para una línea de texto. */
const table = (screen: Texture): Texture => {
  const rgba = new Uint8Array(240 * 160 * 4);
  // Sobran las del borde y unas de entre las dos columnas de sellos.
  const columns = Array.from({ length: 256 }, (_, x) => x).filter((x) => x >= 5 && !(x >= 57 && x < 68));
  for (let y = 0; y < 160; y++) columns.forEach((from, x) => {
    // Los botones de DS de abajo se tapan con el color de su panel.
    const at = (y * 256 + (y >= 148 ? 20 : from)) * 4;
    rgba.set(screen.rgba.subarray(at, at + 4), (y * 240 + x) * 4);
  });
  return { width: 240, height: 160, rgba };
};

/** Los dibujos de los sellos y sus partículas, y cómo se enseñan (`assets/seals`). */
export const sealFiles = (source: HeartGoldSource): { readonly pictures: readonly Picture[]; readonly effects: SealEffects } | null => {
  if (!source.exists(DATA)) return null;
  const files = source.narc(FILES.narc).map(unpackLz);
  /** Uno de sus fondos. */
  const screen = ({ palette, tiles, screen: n }: { readonly palette: number; readonly tiles: number; readonly screen: number }): Texture =>
    paintScreen({ tiles: files[tiles] as Buffer, palette: files[palette] as Buffer, screen: files[n] as Buffer });
  /** Unas piezas, en cuadros de `size`. */
  const pieces = ({ palette, tiles, cells }: { readonly palette: number; readonly tiles: number; readonly cells: number }, count: number, size: number): Texture[] =>
    Array.from({ length: count }, (_, i) => drawCell({ tiles: files[tiles] as Buffer, palette: files[palette] as Buffer, cells: files[cells] as Buffer }, i, size));
  /** Un dibujo con su nombre. */
  const picture = (name: string, { width, height, rgba }: Texture): Picture => ({ path: `seals/${name}.png`, png: encodeRgba(width, height, rgba) });
  const list = readSealTable(source);
  const pictures = [
    picture('table', table(screen(FILES.table))),
    picture('backdrop', cut(screen(FILES.back), 16, 0, 240, 160)),
    picture('icons', strip(list.flatMap(({ picture: tiles }) => pieces({ ...FILES.seal, tiles }, 1, 24)), 24, 16)),
    picture('capsules', strip(pieces(FILES.capsule, 2, 64), 64, 2)),
    picture('hands', strip(pieces(FILES.hand, 2, 64), 64, 2)),
  ];
  // Lo que suelta cada uno, ya pintado: un dibujo de cada dos fotogramas. Varios comparten el mismo.
  const particles = source.narc(PARTICLES);
  const effects: Record<number, SealEffects['effects'][number]> = {};
  const done = new Map<number, SealEffects['effects'][number]>();
  list.forEach(({ particles: n }, id) => {
    if (id === 0) return;
    if (!done.has(n)) {
      const { emitters, textures } = readParticles(particles[n] as Buffer);
      const cells = runEmitters(emitters.slice(0, 1), n).filter((_, i) => i % 2 === 0).map((frame) => paintParticles(frame, textures, EFFECT.size, EFFECT.size, EFFECT.unit));
      const sheet = packCells(`seals/effect_${n}.png`, cells);
      pictures.push({ path: sheet.image, png: encodeRgba(sheet.texture.width, sheet.texture.height, sheet.texture.rgba) });
      done.set(n, { image: sheet.image, cell: sheet.cell, origin: sheet.origin, frames: cells.length });
    }
    effects[id] = done.get(n) as SealEffects['effects'][number];
  });
  return { pictures, effects: { ...TIMING, effects } };
};
