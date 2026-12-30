/** Los dibujos del Pokéathlon: el campo de cada prueba, lo que hay en él, las señales de los Pokémon y las pantallas de entre medias. */
import { encodeRgba } from '../lib/png';
import { drawCell } from './cells';
import type { Picture } from './characters';
import { unpackLz } from './lz';
import { cut } from './pictures';
import { paintScreen } from './screens';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

/** Un fondo: su nombre, su NARC, los números de su pantalla, sus casillas y su paleta, y el trozo que vale (entero si no se dice). */
type Back = readonly [name: string, narc: string, screen: number, tiles: number, palette: number, crop?: readonly [x: number, y: number, width: number, height: number]];
/** Una tira de dibujos: su NARC, los números de sus piezas, sus casillas y su paleta, el lado de cada cuadro y qué dibujos lleva. */
type Strip = readonly [name: string, narc: string, cells: number, tiles: number, palette: number, size: number, frames: readonly number[]];

/** Los campos, por el nombre con el que los pide el motor. */
const BACKS: readonly Back[] = [
  ['hurdle_0', 'a/1/5/6', 2, 1, 0], ['hurdle_1', 'a/1/5/6', 3, 1, 0], ['hurdle_2', 'a/1/5/6', 4, 1, 0], ['hurdle_goal', 'a/1/5/6', 5, 1, 0],
  ['pennant_field', 'a/2/2/4', 2, 1, 0], ['circle_field', 'a/1/6/7', 6, 5, 4], ['block_field', 'a/2/3/2', 2, 1, 0], ['disc_field', 'a/2/3/5', 1, 2, 0], ['disc_sea', 'a/2/3/5', 5, 4, 3],
  ['lamp_top', 'a/1/6/8', 13, 12, 9], ['lamp_bottom', 'a/1/6/8', 8, 7, 4], ['lamp_posts', 'a/1/6/8', 6, 5, 4],
  ['relay', 'a/1/7/8', 2, 1, 0], ['relay_stands', 'a/1/7/8', 3, 1, 0], ['relay_front', 'a/1/7/8', 4, 1, 0],
  ['ring_field', 'a/2/4/0', 6, 5, 0], ['snow_field', 'a/2/1/7', 2, 1, 0], ['goal_field', 'a/2/3/4', 4, 3, 0],
  // El estadio de la presentación y de la ceremonia, el fondo de los resultados y el de los récords.
  ['stage', 'a/1/5/4', 4, 1, 0, [8, 16, 240, 160]], ['results', 'a/2/1/9', 9, 5, 4, [8, 16, 240, 160]], ['records', 'a/1/7/7', 35, 34, 33, [8, 16, 240, 160]],
];
/** El cartel de cada prueba: su ilustración y su rótulo, que van seguidos por su orden. */
const CARDS = { narc: 'a/2/1/9', events: 10, scene: [52, 42, 32], banner: [22, 12, 11], sceneCrop: [8, 16, 240, 160], bannerCrop: [8, 48, 240, 80] } as const;

/** Lo que hay en los campos y las señales de los Pokémon. */
const STRIPS: readonly Strip[] = [
  ['hurdle', 'a/1/5/6', 11, 12, 6, 64, [0, 2, 3, 4]],
  ['item', 'a/2/2/4', 16, 17, 14, 64, [14]], ['obstacle', 'a/2/2/4', 16, 17, 14, 48, [2]], ['pennant', 'a/2/2/4', 12, 13, 10, 32, [1]], ['carried', 'a/2/2/4', 12, 13, 10, 32, [16, 17, 18, 19, 20, 21, 22, 23, 24, 25]],
  ['zone', 'a/1/6/7', 2, 3, 0, 72, [0, 1, 2, 3]], ['points', 'a/1/6/7', 27, 28, 25, 32, [10, 14, 18, 22]],
  ['brick', 'a/2/3/2', 9, 8, 7, 72, [1, 2, 3]], ['spot', 'a/2/3/2', 9, 8, 7, 40, [45, 46]],
  ['disc', 'a/2/3/5', 17, 18, 15, 32, [1]], ['lamp', 'a/1/6/8', 2, 3, 0, 24, [8, 7]],
  ['bigWall', 'a/1/7/8', 16, 17, 14, 72, [1]], ['wall', 'a/1/7/8', 16, 17, 14, 40, [3]], ['mud', 'a/1/7/8', 16, 17, 14, 72, [2]],
  ['hit', 'a/2/4/0', 15, 16, 13, 64, [11, 12, 13, 14]], ['snowball', 'a/2/1/7', 20, 21, 18, 40, [1]], ['splash', 'a/2/1/7', 20, 21, 18, 64, [6, 7, 8, 9]],
  ['ball', 'a/2/3/4', 17, 18, 15, 32, [2]], ['bigBall', 'a/2/3/4', 17, 18, 15, 48, [3, 4, 5, 6]],
  // La portería, la de la esquina de arriba a la izquierda, y los dos postes de cada equipo.
  ['net', 'a/2/3/4', 17, 18, 15, 64, [1]], ['post', 'a/2/3/4', 17, 18, 15, 32, [8, 9, 10, 11, 12, 13, 14, 15]],
  ['stunned', 'a/2/2/4', 12, 13, 10, 40, [2, 3, 4]], ['tired', 'a/1/7/8', 12, 13, 10, 48, [8, 9, 10]], ['rush', 'a/1/7/8', 16, 17, 14, 72, [16, 17]],
  // Lo común: la cuenta atrás, los aros de cada equipo, las sombras, las cifras y la flecha del elegido.
  ['count', 'a/1/5/3', 2, 3, 0, 72, [0, 1, 2]], ['finish', 'a/1/5/3', 2, 3, 0, 256, [3]], ['rings', 'a/1/5/3', 5, 6, 0, 40, [0, 1, 2, 3]], ['shadow', 'a/1/5/3', 8, 9, 0, 32, [0, 1]],
  ['digits', 'a/1/5/3', 12, 13, 10, 16, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]], ['chosen', 'a/1/5/3', 36, 37, 10, 24, [1]],
  // Las medallas de las cinco copas, la corona y las estrellas de las características.
  ['medals', 'a/2/4/1', 6, 7, 4, 32, [0, 1, 2, 3, 4]], ['stars', 'a/1/6/2', 67, 66, 65, 16, [0, 1, 2, 3, 4, 5]], ['crown', 'a/1/7/7', 2, 1, 0, 32, [0, 1]],
];

/** Varios dibujos del mismo tamaño, uno al lado del otro. */
const strip = (frames: readonly Texture[]): Texture => {
  const [size, height] = [frames[0]?.width ?? 0, frames[0]?.height ?? 0];
  const rgba = new Uint8Array(size * frames.length * height * 4);
  frames.forEach((frame, i) => { for (let y = 0; y < height; y++) rgba.set(frame.rgba.subarray(y * size * 4, (y + 1) * size * 4), (y * size * frames.length + i * size) * 4); });
  return { width: size * frames.length, height, rgba };
};

/** Todos los dibujos; ninguno si el decompilado no los trae. */
export const athleticsPictures = (source: HeartGoldSource): Picture[] => {
  const unpacked = new Map<string, readonly Buffer[]>();
  /** Los ficheros de un NARC, ya sin comprimir. */
  const files = (narc: string): readonly Buffer[] => {
    let list = unpacked.get(narc);
    if (!list) unpacked.set(narc, (list = source.exists(`files/${narc}`) ? source.narc(narc).map(unpackLz) : []));
    return list;
  };
  /** Un fondo, por los números de sus ficheros. */
  const back = ([name, narc, screen, tiles, palette, crop]: Back): Picture[] => {
    const [s, t, p] = [files(narc)[screen], files(narc)[tiles], files(narc)[palette]];
    if (!s || !t || !p) return [];
    const whole = paintScreen({ screen: s, tiles: t, palette: p });
    return [picture(name, crop ? cut(whole, ...crop) : whole)];
  };
  const picture = (name: string, { width, height, rgba }: Texture): Picture => ({ path: `athletics/${name}.png`, png: encodeRgba(width, height, rgba) });
  const { narc, events, scene, banner, sceneCrop, bannerCrop } = CARDS;
  return [
    ...BACKS.flatMap(back),
    // Los carteles: cada prueba tiene sus casillas y su pantalla; la paleta de los rótulos es de todos.
    ...Array.from({ length: events }, (_, i) => [
      ...back([`scene_${i}`, narc, scene[0] + i, scene[1] + i, scene[2] + i, sceneCrop]), ...back([`banner_${i}`, narc, banner[0] + i, banner[1] + i, banner[2], bannerCrop]),
    ]).flat(),
    ...STRIPS.flatMap(([name, from, cells, tiles, palette, size, frames]) => {
      const [c, t, p] = [files(from)[cells], files(from)[tiles], files(from)[palette]];
      return c && t && p ? [picture(name, strip(frames.map((n) => drawCell({ cells: c, tiles: t, palette: p }, n, size))))] : [];
    }),
  ];
};
