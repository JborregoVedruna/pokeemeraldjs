/** Los personajes del mapa: las texturas de DS (mmodel) puestas en la hoja de tres columnas que usa el motor. */
import { OUTFITS, PLAYER_HANDING } from './ids';
import type { CharacterSpriteIndex } from '../extractors/characters';
import { encodeRgba } from '../lib/png';
import { speciesId } from './ids';
import { readModelPeople } from './modelPeople';
import type { HeartGoldSource } from './source';
import { texturesOf, type Texture } from './textures';

/** Un dibujo listo para guardar. */
export interface Picture {
  readonly path: string;
  readonly png: Buffer;
}

const DIR = 'files/data/mmodel/mmodel';
/** Alto de un personaje en GBA: los pies van en su última fila. */
const HEIGHT = 32;
/** Lo que pinta el propio motor (bolas, rocas y árboles) y los que elige una variable. */
const DRAWN = /^(var_\w|item_ball|\w+_frlg)$/;

/** Las filas de la hoja del motor (abajo, arriba, izquierda, derecha), contando desde el primer fotograma de cada postura del original. */
const WALK = [[4, 5, 7], [0, 1, 3], [8, 9, 11], [12, 13, 15]] as const;
/** Los que solo tienen dos por lado (los Pokémon). */
const PAIRS = [[2, 3, 3], [0, 1, 1], [4, 5, 5], [6, 7, 7]] as const;
/** Los que solo tienen uno por lado (montado para nadar). */
const SINGLE = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [3, 3, 3]] as const;

/** Junta fotogramas en una hoja, con `columns` por fila. `drop`: cuánto se bajan para que los pies toquen el suelo. */
export const sheetOf = (frames: readonly Texture[], columns: number, drop: number): Buffer => {
  const first = frames[0];
  if (!first) throw new Error('sin fotogramas');
  const { width, height } = first;
  const [w, h] = [width * columns, height * Math.ceil(frames.length / columns)];
  const rgba = new Uint8Array(w * h * 4);
  frames.forEach((f, i) => {
    const [x0, y0] = [(i % columns) * width, Math.floor(i / columns) * height];
    for (let y = 0; y + drop < height; y++) rgba.set(f.rgba.subarray(y * width * 4, (y + 1) * width * 4), ((y0 + y + drop) * w + x0) * 4);
  });
  return encodeRgba(w, h, rgba);
};

/** Filas vacías que quedan debajo de los pies. */
export const emptyBelow = ({ width, height, rgba }: Texture): number => {
  for (let y = height - 1; y >= 0; y--) for (let x = 0; x < width; x++) if (rgba[(y * width + x) * 4 + 3]) return height - 1 - y;
  return 0;
};

/** El protagonista de cada sexo: los ficheros de cada postura. */
const PLAYER = {
  male: { normal: 'hero', bike: 'cyclehero', surf: 'swimhero', fish: 'fishinghero' },
  female: { normal: 'heroine', bike: 'cycleheroine', surf: 'swimheroine', fish: 'fish_heroine' },
} as const;

/** Lo que sale: los dibujos, el índice que lee el motor y el número de cada `SPRITE_*`, para las variables que eligen uno. */
export interface Characters {
  readonly pictures: readonly Picture[];
  readonly index: CharacterSpriteIndex;
  readonly numbers: ReadonlyMap<string, number>;
}

/** Los fotogramas de cada fichero, por el nombre que llevan dentro (`gsrivel.1`…). */
const readFrames = (source: HeartGoldSource): Map<string, readonly Texture[]> => {
  const out = new Map<string, readonly Texture[]>();
  for (const file of source.list(DIR).filter((f) => f.endsWith('.NSBTX'))) {
    const set = texturesOf(source.binary(`${DIR}/${file}`));
    const keys = [...(set?.textures.keys() ?? [])].sort((a, b) => Number(a.split('.')[1] ?? 0) - Number(b.split('.')[1] ?? 0));
    const name = keys[0]?.replace(/\.\d+$/, '').toLowerCase();
    if (!set || !name || out.has(name)) continue;
    const palette = [...set.palettes.keys()][0] ?? null;
    out.set(name, keys.flatMap((k) => set.paint(k, palette) ?? []));
  }
  return out;
};

/**
 * Todos los personajes. `base`: el índice del juego del que salen los que faltan (los objetos del campo y los de los guiones comunes).
 * `used`: los dibujos que piden los mapas, por si alguno es un Pokémon.
 */
export const extractCharacters = (source: HeartGoldSource, base: CharacterSpriteIndex, used: ReadonlySet<string>, warn: (message: string) => void): Characters => {
  const all = readFrames(source);
  const pictures: Picture[] = [];
  const sprites: Record<string, CharacterSpriteIndex['sprites'][string]> = { ...base.sprites };
  const save = (id: string, frames: readonly Texture[], columns = 3): void => {
    const first = frames[0];
    if (!first) return;
    const path = `characters/${id}.png`;
    pictures.push({ path, png: sheetOf(frames, columns, emptyBelow(first)) });
    sprites[id] = { sheet: path, frameWidth: first.width, frameHeight: first.height, ...(first.height === HEIGHT ? { shadow: 'm' as const } : {}) };
  };
  const pick = (frames: readonly Texture[], rows: readonly (readonly number[])[], from = 0): Texture[] => rows.flat().flatMap((i) => frames[from + i] ?? frames[from] ?? []);
  const standard = (id: string, frames: readonly Texture[], from = 0): void => save(id, pick(frames, frames.length >= 16 ? WALK : frames.length >= 8 ? PAIRS : frames.length === 4 ? SINGLE : [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], from));

  const names = [...source.constants('include/constants/sprites.h')].filter(([name]) => name.startsWith('SPRITE_'));
  const own = new Set(names.map(([name]) => name.replace('SPRITE_', '').toLowerCase()));
  // Los que son un modelo en 3D: el mismo dibujo en todas las posturas.
  const models = readModelPeople(source);
  for (const [id, { frame, sink }] of models) {
    const path = `characters/${id}.png`;
    pictures.push({ path, png: sheetOf(Array.from({ length: 12 }, () => frame), 3, 0) });
    sprites[id] = { sheet: path, frameWidth: frame.width, frameHeight: frame.height, ...(sink > 0 ? { sink } : {}) };
  }
  for (const id of new Set([...own, ...used])) {
    if (models.has(id)) continue;
    if (base.sprites[id] && !all.has(id)) continue;
    const mon = /^mon_(.+)$/.exec(id)?.[1];
    if (mon) {
      sprites[id] = { sheet: `pokemon/${speciesId(`SPECIES_${mon.toUpperCase()}`)}/overworld.png`, frameWidth: 32, frameHeight: 32, shadow: 'm' };
      continue;
    }
    const frames = all.get(id) ?? all.get(id.replace(/_\d+$/, ''));
    if (frames) standard(id, frames);
    else if (used.has(id) && !DRAWN.test(id)) warn(`Sin dibujo para ${id}`);
  }
  // Correr, la bici, nadar, pescar y la postura de los movimientos de campo.
  const player = Object.fromEntries(Object.entries(PLAYER).map(([gender, look]) => {
    const [normal, bike, surf, fish] = [look.normal, look.bike, look.surf, look.fish].map((n) => all.get(n) ?? []);
    standard(look.normal, normal ?? []);
    standard(`${look.normal}_running`, normal ?? [], 16);
    standard(look.bike, bike ?? []);
    standard(look.surf, surf?.length ? surf : (normal ?? []));
    save(look.fish, [8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => fish?.[i] ?? []), 12);
    save(`${look.normal}_field_move`, [4, 5, 4, 7, 4].flatMap((i) => normal?.[i] ?? []), 5);
    return [gender, {
      normal: look.normal, mach_bike: look.bike, acro_bike: look.bike, surfing: look.surf, underwater: look.surf, running: `${look.normal}_running`,
      fishing: look.fish, field_move: `${look.normal}_field_move`, handing: PLAYER_HANDING[gender as keyof typeof PLAYER_HANDING],
    }];
  })) as unknown as CharacterSpriteIndex['player'];
  for (const bike of [PLAYER.male.bike, PLAYER.female.bike]) if (sprites[bike]) sprites[bike] = { ...sprites[bike], tracks: 'bike' };

  // Los trajes: correr, y la postura de los movimientos de campo, que salen de su mismo fichero.
  for (const id of Object.values(OUTFITS).flatMap((outfit) => [outfit.male, outfit.female])) {
    const frames = all.get(id) ?? [];
    standard(`${id}_running`, frames, frames.length > 16 ? 16 : 0);
    save(`${id}_field_move`, [4, 5, 4, 7, 4].flatMap((i) => frames[i] ?? []), 5);
  }

  // Dejar y recoger las Poké Balls: los doce dibujos seguidos, tal como vienen.
  for (const id of new Set([PLAYER_HANDING, ...Object.values(OUTFITS).map((outfit) => outfit.handing)].flatMap(({ male, female }) => [male, female]))) save(id, all.get(id) ?? [], 6);

  // Los suyos se numeran detrás de los de la base, que siguen valiendo para los guiones comunes.
  const numbers = new Map(names.map(([name], i) => [name, base.gfx.length + i] as const));
  const gfx = [...base.gfx, ...names.map(([name]) => name.replace('SPRITE_', '').toLowerCase().replace(/^follower_mon_static_/, 'mon_'))];
  return { pictures, index: { ...base, sprites, gfx, player }, numbers };
};
