/** Lo que se ve en el Frente Batalla al llegar un jefe (frontier_brain_intro.c) y las partículas de sus salas (frontier_particles.c), ya pintado. */
import { CHALLENGES, type ChallengeFacility, type ParticleSheet } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import { drawCell } from './cells';
import type { Picture } from './characters';
import { inPalette } from './challengeBoards';
import { packCells } from './introMovie';
import { unpackLz } from './lz';
import { paintParticles, readParticles, runEmitters } from './particles';
import { cut } from './pictures';
import type { RawCommand } from './scriptSource';
import { paintScreen } from './screens';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

/** Los dibujos de los jefes y las partículas de las salas. */
const FILES = { brains: 'a/1/0/9', particles: 'a/1/8/8' } as const;
/** De cada jefe (sFrontierBrainIntroArgs): los colores, las casillas y las piezas de su retrato, y los colores, las casillas y el fondo de su franja. */
const BRAINS: Readonly<Record<ChallengeFacility, readonly [number, number, number, number, number, number]>> = {
  tower: [186, 185, 187, 202, 201, 203], factory: [174, 173, 175, 193, 192, 194], hall: [182, 181, 183, 199, 198, 200], castle: [170, 169, 171, 190, 189, 191], arcade: [178, 177, 179, 196, 195, 197],
};
/** El «VS»: sus colores, sus casillas y sus piezas. */
const VERSUS = { palette: 59, tiles: 204, cells: 205 } as const;
/** El cuadro en que se pintan las piezas, con su origen en medio, y lo que se queda de cada una. */
const CANVAS = 192;
const [PORTRAIT, STAMP] = [[128, 64], [64, 64]] as const;
/** La franja: lo que se queda de su fondo (al ancho de GBA) y las ocho paletas que se turnan. */
const BAND = { x: 8, y: 46, width: 240, height: 68, palettes: 8 } as const;
/** Los puntos que mide una unidad de las partículas y el cuadro en el que se pintan; una de cada dos fotogramas. */
const PARTICLES = { unit: 4096 / 172, size: 256, every: 2 } as const;
/** Las que en el original no paran hasta que se quitan se pintan soltando este rato, y se repiten. */
const ENDLESS = 60;

/** Varios dibujos igual de anchos, uno debajo de otro. */
const stack = (pictures: readonly Texture[]): Texture => {
  const [width, height] = [pictures[0]?.width ?? 0, pictures[0]?.height ?? 0];
  const rgba = new Uint8Array(width * height * 4 * pictures.length);
  pictures.forEach((picture, i) => rgba.set(picture.rgba, i * width * height * 4));
  return { width, height: height * pictures.length, rgba };
};
/** Dos dibujos iguales, uno al lado del otro. */
const beside = (left: Texture, right: Texture): Texture => {
  const { width, height } = left;
  const rgba = new Uint8Array(width * 2 * height * 4);
  for (let y = 0; y < height; y++) [left, right].forEach((one, i) => rgba.set(one.rgba.subarray(y * width * 4, (y + 1) * width * 4), (y * 2 + i) * width * 4));
  return { width: width * 2, height, rgba };
};

/** Las presentaciones de los jefes: el nombre de los dibujos de cada uno, y los dibujos. Sin los ficheros, nada. */
export const brainShowcases = (source: HeartGoldSource): { readonly names: Readonly<Partial<Record<ChallengeFacility, string>>>; readonly pictures: readonly Picture[] } => {
  const files = source.exists(`files/${FILES.brains}`) ? source.narc(FILES.brains).map(unpackLz) : [];
  const [palette, tiles, cells] = [files[VERSUS.palette], files[VERSUS.tiles], files[VERSUS.cells]];
  if (!palette || !tiles || !cells) return { names: {}, pictures: [] };
  /** El centro de una pieza. */
  const piece = (own: Parameters<typeof drawCell>[0], index: number, [width, height]: readonly [number, number]): Texture =>
    cut(drawCell(own, index, CANVAS), (CANVAS - width) / 2, (CANVAS - height) / 2, width, height);
  const picture = (name: string, { width, height, rgba }: Texture): Picture => ({ path: `showcase/${name}.png`, png: encodeRgba(width, height, rgba) });
  const pictures = [picture('versus', beside(piece({ palette, tiles, cells }, 0, STAMP), piece({ palette, tiles, cells }, 1, STAMP)))];
  for (const facility of CHALLENGES) {
    const [facePalette, faceTiles, faceCells, bandPalette, bandTiles, screen] = BRAINS[facility].map((n) => files[n] as Buffer) as [Buffer, Buffer, Buffer, Buffer, Buffer, Buffer];
    pictures.push(picture(facility, piece({ palette: facePalette, tiles: faceTiles, cells: faceCells }, 0, PORTRAIT)));
    // La franja, una vez con cada paleta: en DS se cambian los colores en cada fotograma.
    pictures.push(picture(`${facility}_band`, stack(Array.from({ length: BAND.palettes }, (_, i) =>
      cut(paintScreen({ tiles: bandTiles, palette: bandPalette, screen: inPalette(screen, i) }), BAND.x, BAND.y, BAND.width, BAND.height)))));
  }
  return { names: Object.fromEntries(CHALLENGES.map((facility) => [facility, facility])), pictures };
};

/** Las partículas de las salas: una lámina por emisor, con el nombre `<fichero>_<emisor>`. */
export const roomParticles = (source: HeartGoldSource): { readonly pictures: readonly Picture[]; readonly sheets: Readonly<Record<string, ParticleSheet>> } => {
  const pictures: Picture[] = [];
  const sheets: Record<string, ParticleSheet> = {};
  const groups = source.exists(`files/${FILES.particles}`) ? source.narc(FILES.particles) : [];
  groups.forEach((file, group) => {
    const { emitters, textures } = readParticles(file);
    emitters.forEach((emitter, n) => {
      const cells = runEmitters([{ ...emitter, lasts: emitter.lasts || ENDLESS }]).filter((_, i) => i % PARTICLES.every === 0)
        .map((frame) => paintParticles(frame, textures, PARTICLES.size, PARTICLES.size, PARTICLES.unit));
      // Alguna sale fuera de lo que se ve: no hay nada que pintar.
      if (!cells.some(({ rgba }) => rgba.some((value) => value > 0))) return;
      const { image, texture, cell, origin } = packCells(`particles/${group}_${n}.png`, cells);
      pictures.push({ path: image, png: encodeRgba(texture.width, texture.height, texture.rgba) });
      sheets[`${group}_${n}`] = { image, cell, origin, frames: cells.length, ...(emitter.lasts ? {} : { again: ENDLESS }) };
    });
  });
  return { pictures, sheets };
};

/** Qué fichero de partículas abre un guion en cada uno de sus huecos (CreateParticleSystem). */
export const particleFiles = (commands: readonly RawCommand[]): ReadonlyMap<string, number> =>
  new Map(commands.flatMap(({ op, args }) => (op === 'CreateParticleSystem' ? [[args[0] ?? '', Number(args[1])] as const] : [])));
