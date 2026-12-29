/**
 * La película de introducción (intro_movie.c y sus cinco escenas): las láminas y el guion gráfico, capa a capa, que enseña el motor. La DS
 * la reparte en dos pantallas; aquí hay una, de 240 × 160, y en cada momento se ve la que lleva lo importante.
 */
import { orbit, type StoryLayer, type StoryPose, type Storyboard, type Track } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import { drawCell, readPoses } from './cells';
import type { FilmFile } from './films';
import { paintParticles, readParticles, runEmitters } from './particles';
import { bounds, cut } from './pictures';
import { Atlas, bakeScene, readAnimations } from './scene3d';
import { paintScreen } from './screens';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

/** La ventana por la que se ve una capa: izquierda, arriba, derecha y abajo. */
type Box = NonNullable<StoryLayer['box']>;

const DIR = 'files/demo/opening/gs_opening';
const MUSIC = 'seq_gs_title';
/** De la pantalla de DS (256 × 192) a la de GBA: lo que se quita por la izquierda y por arriba. */
const [LEFT, TOP] = [8, 16];
const [WIDTH, HEIGHT] = [240, 160];
const [BLACK, WHITE] = [0x000000, 0xffffff];
/** Hasta dónde llega un cierre circular: de una esquina a la otra, desde el centro. */
const CIRCLE = Math.ceil(Math.hypot(WIDTH, HEIGHT) / 2);
/** El centro de su pantalla, en la nuestra. */
const [CENTER_X, CENTER_Y] = [128 - LEFT, 96 - TOP];

/** Los fondos: su número (NSCR), el de sus casillas (NCGR) y el de sus colores (NCLR). */
const SCREENS: readonly (readonly [screen: number, tiles: number, palette: number])[] = [
  [13, 5, 1], [14, 4, 0], [16, 7, 1], [17, 7, 1], [18, 7, 1],
  [35, 33, 32], [37, 33, 32], [38, 33, 32],
  [42, 40, 39], [43, 40, 39], [44, 40, 39], [45, 40, 39], [46, 40, 39], [47, 40, 39], [48, 40, 39], [49, 40, 39], [50, 41, 39], [51, 41, 39], [52, 41, 39],
  [55, 54, 53], [56, 54, 53], [57, 54, 53], [58, 54, 53],
  [62, 60, 31], [64, 60, 31],
];
/** Los dibujos que se mueven, por el número de sus colores: detrás van sus casillas, sus animaciones y sus piezas. */
const SPRITES = { sky: 23, rival: 65, visitors: 69, heroes: 73, flowers: 77, hands: 81, grass: 85, water: 89, fire: 93 } as const;
type SpriteName = keyof typeof SPRITES;
/** Los tres sitios en 3D: su modelo, sus animaciones y los fotogramas que se ven. */
const PLACES = [{ model: 103, animations: [104, 105], frames: 40 }, { model: 100, animations: [101, 102], frames: 46 }, { model: 97, animations: [98, 99], frames: 98 }] as const;
/** Desde dónde se ven (sCameraParam de la escena 3, con su perspectiva). */
const PLACE_CAMERA = { to: [0, 0, 96], distance: 410.922, pitch: ((0xd602 - 0x10000) * 2 * Math.PI) / 0x10000, half: (0x5c1 * 2 * Math.PI) / 0x10000 } as const;
/** Las partículas de los iniciales: su fichero, los emisores de cada uno (sStarterParticleResIds) y los puntos que mide una unidad. */
const PARTICLES = { archive: 'a/0/5/9', file: 4, unit: 24 } as const;
const STARTERS = [{ sprite: 'grass', emitters: [6, 7, 8] }, { sprite: 'fire', emitters: [3, 4, 5] }, { sprite: 'water', emitters: [0, 1, 2] }] as const;

/** El dibujo de un fondo, dentro de `assets/`. */
const screenImage = (id: number): string => `films/intro/screen_${id}.png`;
/** Un cuadro de color liso por toda la pantalla. */
const veil = (from: number, to: number, color: number, alpha: Track = 1): StoryLayer => ({ from, to, color, alpha });
/** Un cierre circular de ocho fotogramas: se abre o se cierra (IntroMovie_BeginCircleWipeEffect). */
const wipe = (from: number, color: number, opens: boolean): StoryLayer => ({ from, to: from + 8, color, hole: opens ? [[0, 0], [8, CIRCLE]] : [[0, CIRCLE], [8, 0]] });

/** Los dibujos de un juego de piezas, todos en una lámina: lo que mide cada uno y dónde queda su origen. */
interface Sheet {
  readonly image: string;
  readonly texture: Texture;
  readonly cell: readonly [number, number];
  readonly origin: readonly [number, number];
}

/** Cuántos dibujos van en cada fila de una lámina: más ancha no la admiten algunas tarjetas gráficas. */
const ACROSS = 8;

/** Pone unos dibujos iguales de grandes en una lámina, por filas, quitando el borde que ninguno usa. `size`: el lado del cuadro en que vienen, con el origen en medio. */
export const packCells = (image: string, cells: readonly Texture[]): Sheet => {
  const boxes = cells.flatMap((cell) => bounds(cell) ?? []);
  const [left, top] = [Math.min(...boxes.map((b) => b.left)), Math.min(...boxes.map((b) => b.top))];
  const [width, height] = [Math.max(...boxes.map((b) => b.right)) - left + 1, Math.max(...boxes.map((b) => b.bottom)) - top + 1];
  const columns = Math.min(ACROSS, cells.length);
  const total = Math.ceil(cells.length / columns) * height;
  const rgba = new Uint8Array(width * columns * total * 4);
  cells.forEach((cell, i) => {
    const piece = cut(cell, left, top, width, height);
    // Su sitio: su fila y, dentro de ella, su columna.
    const [row, column] = [Math.floor(i / columns), i % columns];
    for (let y = 0; y < height; y++) rgba.set(piece.rgba.subarray(y * width * 4, (y + 1) * width * 4), ((row * height + y) * columns + column) * width * 4);
  });
  const { width: across = 0, height: down = 0 } = cells[0] ?? {};
  return { image, texture: { width: width * columns, height: total, rgba }, cell: [width, height], origin: [across / 2 - left, down / 2 - top] };
};

/** Todo lo que sale en la película. */
interface Movie {
  readonly board: Storyboard;
  readonly files: readonly FilmFile[];
}

/** Las posturas de una animación, puestas en el tiempo. */
const poses = (animations: Buffer, index: number): StoryPose[] => {
  let frame = 0;
  return readPoses(animations, index).map(({ frames, cell, x, y, scale, turn }) => {
    frame += frames;
    return [frame - frames, cell, x, y, Math.round(scale * 1000) / 1000, Math.round(turn * 1000) / 1000];
  });
};

/** La película con sus láminas. Sin los ficheros del original, nada. */
export const readIntroMovie = (source: HeartGoldSource): Movie | null => {
  if (!source.exists(`${DIR}/gs_opening_00000013.NSCR`)) return null;
  /** Un fichero de la película, por su número. */
  const file = (id: number, kind: string): Buffer => source.binary(`${DIR}/gs_opening_${String(id).padStart(8, '0')}.${kind}`);
  const sheets = Object.fromEntries(Object.entries(SPRITES).map(([name, id]) => {
    const files = { palette: file(id, 'NCLR'), tiles: file(id + 1, 'NCGR'), cells: file(id + 3, 'NCER') };
    return [name, packCells(`films/intro/${name}.png`, Array.from({ length: files.cells.readUInt16LE(0x18) }, (_, i) => drawCell(files, i, 256)))];
  })) as unknown as Record<SpriteName, Sheet>;
  /** Una capa con un dibujo que se mueve: su lámina, qué animación hace y dónde. */
  const sprite = (name: SpriteName, animation: number, from: number, to: number, x: Track, y: Track, rest: Partial<StoryLayer> = {}): StoryLayer => {
    const { image, cell, origin } = sheets[name];
    return { from, to, image, cell, origin, poses: poses(file(SPRITES[name] + 2, 'NANR'), animation), x, y, ...rest };
  };
  const screen = (id: number, from: number, to: number, rest: Partial<StoryLayer> = {}): StoryLayer => ({ from, to, image: screenImage(id), x: -LEFT, y: -TOP, ...rest });

  // Las partículas de cada inicial, ya pintadas: un dibujo de cada dos fotogramas, en una lámina.
  const particles = readParticles(source.narc(PARTICLES.archive)[PARTICLES.file] as Buffer);
  const bursts = STARTERS.map(({ sprite: name, emitters }, i) => {
    const frames = runEmitters(emitters.flatMap((id) => particles.emitters[id] ?? []), i + 1);
    const cells = frames.filter((_, n) => n % 2 === 0).map((frame) => paintParticles(frame, particles.textures, WIDTH, HEIGHT, PARTICLES.unit));
    return { frames: frames.length, sheet: packCells(`films/intro/burst_${name}.png`, cells), cells: cells.length };
  });

  const layers: StoryLayer[] = [veil(0, Infinity, BLACK)];
  // 1. Los derechos, quién lo presenta y el amanecer con la silueta de Ho-Oh (intro_movie_scene_1.c).
  layers.push(screen(14, 0, 90, { alpha: [[30, 1], [90, 0]] }));
  layers.push(screen(18, 221, 745, { y: -32 }));
  layers.push(sprite('sky', 0, 222, 745, CENTER_X, 64), sprite('sky', 1, 590, 745, CENTER_X, 64));
  layers.push(screen(17, 221, 745, { y: [[1, -32], [241, -16]] }), screen(16, 221, 745, { y: [[1, -32], [241, 0]] }));
  layers.push(screen(13, 111, 302, { alpha: [[110, 1], [190, 0]] }));
  layers.push(veil(680, 746, WHITE, [[0, 0], [65, 1]]));

  // 2. La hierba, y Eco y Lira (intro_movie_scene_2.c). La cámara baja, pasa de uno a otra y vuelve a subir.
  const field = 746;
  const lira = field + 244;
  const across = (start: number): Track => [[61, start], [151, start - 32], [158, start - 96], [224, start - 128]];
  const down = (start: number, up: number): Track => [[55, start], [60, start + 192], [225, start + 192], [235, start + 192 + up]];
  layers.push(screen(35, field, lira, { tile: true, x: 0, y: [[0, 0], [244, -244 * 64]] }));
  layers.push(screen(37, field, lira, { x: across(-LEFT), y: down(-320 - TOP, 128) }));
  for (const [cell, x] of [[0, 64], [1, 64], [2, 64], [3, 320], [4, 320], [5, 320]] as const) layers.push(sprite('heroes', cell, field, lira, across(x - LEFT), down(-96 - TOP, 128)));
  layers.push(screen(38, field, lira, { x: across(-LEFT), y: [[55, -192 - TOP], [60, -TOP], [225, -TOP], [230, 64 - TOP]] }));
  layers.push(screen(38, field, lira, { x: across(256 - LEFT), y: [[55, -192 - TOP], [60, -TOP], [225, -TOP], [230, 64 - TOP]] }));
  [1, 8, 16, 24, 28, 32, 34, 38, 42, 48].forEach((frame, i) => layers.push(sprite('flowers', i % 4, field + frame, field + frame + 30, CENTER_X, 192 - TOP)));
  layers.push(wipe(field + 236, WHITE, false));

  // 3. Tres sitios de Johto en 3D (intro_movie_scene_3.c).
  let now = lira;
  PLACES.forEach(({ frames }, i) => {
    const { to, distance, pitch, half } = PLACE_CAMERA;
    const end = now + frames + 9;
    layers.push({ from: now, to: end, scene: { file: `films/intro/place${i}`, camera: { from: orbit(to, distance, pitch, 0), to, halfAngle: half, near: 1, span: 180 } } });
    layers.push(wipe(now, i ? BLACK : WHITE, true), wipe(end - 8, BLACK, false));
    now = end;
  });
  // El rival, primero a trozos y luego entero; y los tres perros, cada uno en su franja.
  const rival = now + 9;
  const strips = rival + 111;
  const beasts = strips + 44;
  const visit = beasts + 60;
  const [eusine, unown] = [visit + 56, visit + 145];
  const rocket = unown + 30;
  layers.push(veil(now, rocket + 295, BLACK), screen(46, now, strips + 11));
  [[42, 0, 56], [43, 56, 73], [44, 73, 92], [45, 92, 102]].forEach(([id, from, to], i) => {
    layers.push(screen(id as number, (i ? rival : now) + (from as number), rival + (to as number)));
    if (i === 2) layers.push(sprite('rival', 0, now, rival + 92, CENTER_X, CENTER_Y));
  });
  layers.push(wipe(now + 1, BLACK, true));
  // La franja del medio se queda con él hasta que la tapa Suicune.
  layers.push(screen(46, strips + 5, beasts + 8, { box: [0, [[0, 0], [5, 64 - TOP]], WIDTH, [[0, HEIGHT], [5, 128 - TOP]]] }));
  layers.push({ ...veil(strips + 5, beasts + 8, BLACK), box: [0, 0, WIDTH, [[0, 0], [5, 64 - TOP]]] }, { ...veil(strips + 5, beasts + 8, BLACK), box: [0, [[0, HEIGHT], [5, 128 - TOP]], WIDTH, HEIGHT] });
  // Cada uno entra deprisa por un lado; al rato, la ventana se estrecha y se van yendo.
  const column = (from: number): Box => [[[beasts + 57 - from, 0], [beasts + 60 - from, 70 - LEFT]], 0, [[beasts + 57 - from, WIDTH], [beasts + 60 - from, 185 - LEFT]], HEIGHT];
  const slide = (from: number, start: number, frames: number, leaves: number, away: number): Track => [[0, start - LEFT], [frames, -LEFT], [leaves - from, -LEFT], [leaves - from + 10, away - LEFT]];
  // Eusine y los tres Unown pasan por los huecos de los lados.
  const suicune = { from: beasts, to: rocket + 41 };
  const entei = { from: beasts + 8, to: unown + 10 };
  const raikou = { from: beasts + 15, to: unown + 30 };
  // Detrás de todo, el Equipo Rocket: se ve por los huecos que dejan y la ventana crece hasta llenar la pantalla.
  const grow = (from: number, small: number, large: number): Track => [[41 + from, small], [294 + from, large]];
  const door: Box = [grow(0, 70 - LEFT, 0), grow(0, 64 - TOP, 0), grow(0, 185 - LEFT, WIDTH), grow(0, 128 - TOP, HEIGHT)];
  for (const [id, scroll] of [[52, 8], [51, 32], [50, 48]] as const) layers.push(screen(id, rocket, rocket + 295, { y: grow(0, -TOP, scroll - TOP), box: door }));
  layers.push(screen(47, suicune.from, suicune.to, { x: slide(suicune.from, -256, 7, rocket + 31, -116), box: column(suicune.from) }));
  layers.push(screen(48, entei.from, entei.to, { x: slide(entei.from, 256, 7, unown, 116), box: column(entei.from) }));
  layers.push(screen(49, raikou.from, raikou.to, { x: slide(raikou.from, -256, 1, unown + 20, 116), box: column(raikou.from) }));
  layers.push(sprite('visitors', 0, eusine, eusine + 35, 32 - LEFT, CENTER_Y));
  [[unown, 32], [unown + 10, 160], [rocket + 1, 96]].forEach(([from, y], i) => layers.push(sprite('visitors', i + 1, from as number, (from as number) + (i === 2 ? 81 : 41), CENTER_X, (y as number) - TOP)));

  // 4. Las manos con las Poké Balls, y los tres iniciales (intro_movie_scene_4.c). Las dos pantallas, una encima de otra.
  const hands = rocket + 295;
  layers.push(veil(hands, Infinity, BLACK));
  const [half, cutTop] = [HEIGHT / 2, 56];
  [{ id: 57, back: 55, hand: 0, side: 1 }, { id: 58, back: 56, hand: 1, side: -1 }].forEach(({ id, back, hand, side }, i) => {
    const y = i * half - cutTop;
    const band: Box = side > 0
      ? [[[0, WIDTH], [10, 0]], i * half, [[36, WIDTH], [46, 0]], (i + 1) * half]
      : [[[36, 0], [46, WIDTH]], i * half, [[0, 0], [10, WIDTH]], (i + 1) * half];
    const start = hands + 11;
    layers.push(screen(back, start, start + 46, { y, box: band }));
    layers.push(screen(id, start, start + 46, { y, box: band, x: [[0, 192 * side - LEFT], [10, -LEFT], [36, -LEFT], [46, -192 * side - LEFT]] }));
    layers.push(sprite('hands', hand, start, start + 46, CENTER_X, y + 96, { box: band }));
  });
  layers.push(veil(hands, hands + 10, BLACK, [[0, 1], [10, 0]]));
  now = hands + 58;
  STARTERS.forEach(({ sprite: name }, i) => {
    const burst = bursts[i] as (typeof bursts)[number];
    const { image, cell, origin } = burst.sheet;
    const end = now + burst.frames + 3;
    layers.push({ from: now + 1, to: end, image, cell, origin, x: WIDTH / 2, y: HEIGHT / 2, poses: Array.from({ length: burst.cells }, (_, n) => [n * 2, n, 0, 0, 1, 0] as const) });
    layers.push(sprite(name, 0, now, Math.min(end, now + 27), WIDTH / 2, HEIGHT / 2));
    now = end;
  });
  const sparkle = now + 26;
  layers.push(sprite('hands', 2, sparkle, sparkle + 24, WIDTH / 2, HEIGHT / 2));

  // 5. Suicune en su roca, delante del mar (intro_movie_scene_5.c), y todo se va a blanco.
  const sea = sparkle + 24;
  const last = sea + 18 + 73;
  const scroll = (start: number): Track => [[19, start], [92, start + 64]];
  layers.push(screen(64, sea, last, { y: scroll(-160 - 32) }), screen(62, sea, last, { x: 0, y: scroll(-32) }));
  layers.push(veil(sea, sea + 18, BLACK, [[0, 1], [18, 0]]), veil(sea + 40, last, WHITE, [[0, 0], [50, 1]]));

  // Lo que dura hasta el final, hasta el último fotograma.
  const board: Storyboard = { music: MUSIC, frames: last, skipFrom: 111, layers: layers.map((layer) => ({ ...layer, to: Math.min(layer.to, last) })) };
  const png = (path: string, { width, height, rgba }: Texture): FilmFile => ({ path, data: encodeRgba(width, height, rgba) });
  const files: FilmFile[] = [
    ...SCREENS.map(([id, tiles, palette]) => png(screenImage(id), paintScreen({ screen: file(id, 'NSCR'), tiles: file(tiles, 'NCGR'), palette: file(palette, 'NCLR') }))),
    ...[...Object.values(sheets), ...bursts.map(({ sheet }) => sheet)].map(({ image, texture }) => png(image, texture)),
    ...PLACES.flatMap(({ model, animations }, i) => {
      const atlas = new Atlas();
      const [bones, slides] = animations;
      const scene = bakeScene(file(model, 'NSBMD'), atlas, readAnimations([file(bones, 'NSBCA'), file(slides, 'NSBTA')]));
      return [{ path: `films/intro/place${i}.json`, data: { ...scene, textures: atlas.textures } }, { path: `films/intro/place${i}.png`, data: atlas.png() }];
    }),
  ];
  return { board, files };
};
