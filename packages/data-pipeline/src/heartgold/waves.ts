/** Las texturas que se mueven en los mapas (el mar, la orilla, las flores): `data/fldtanime.narc`. */
import type { HeartGoldSource } from './source';
import { texturesOf, type MovingTexture, type Texture, type TextureSet } from './textures';

/** Una textura que se mueve: qué dibujo enseña cada vez y cuánto, y dónde están esos dibujos. */
export interface Wave {
  readonly steps: MovingTexture['steps'];
  readonly set: TextureSet;
}

/** Lo que ocupa cada una en la tabla: su nombre (16 letras) y hasta 18 pares de dibujo y duración. */
const [NAME, PAIRS] = [16, 18];
const ENTRY = NAME + PAIRS * 2;
/** Los mapas de DS van a 30 fotogramas por segundo y el motor, a 60. */
const FRAMES = 2;

/** Todas, por el nombre de la textura del mapa a la que sustituyen. */
export const readWaves = (source: HeartGoldSource): ReadonlyMap<string, Wave> => {
  const [table, ...files] = source.narc('data/fldtanime.narc');
  const waves = new Map<string, Wave>();
  if (!table) return waves;
  for (let i = 0; i < table.readUInt32LE(0); i++) {
    const at = 4 + i * ENTRY;
    // El fichero de sus dibujos es el que va en el mismo orden que la tabla.
    const file = files[i];
    const set = file && texturesOf(file);
    if (!set) continue;
    const steps: { frame: number; time: number }[] = [];
    for (let k = 0; k < PAIRS && table[at + NAME + k * 2] !== 0xff; k++) steps.push({ frame: table[at + NAME + k * 2] ?? 0, time: (table[at + NAME + k * 2 + 1] ?? 0) * FRAMES });
    waves.set(table.toString('latin1', at, at + NAME).replace(/\0.*$/s, ''), { steps, set });
  }
  return waves;
};

/**
 * El dibujo con una fila más por abajo: sin perspectiva, la ola acaba un punto antes de donde empieza el agua quieta y se vería la arena entre las
 * dos. Cada punto transparente que tiene encima uno opaco coge su color.
 */
export const lengthen = (texture: Texture): Texture => {
  const rgba = Uint8Array.from(texture.rgba);
  const row = texture.width * 4;
  for (let i = row; i < rgba.length; i += 4) {
    if (texture.rgba[i + 3] === 0 && texture.rgba[i + 3 - row] === 255) rgba.set(texture.rgba.subarray(i - row, i - row + 4), i);
  }
  return { ...texture, rgba };
};

/** La ola que llega a la orilla. */
const SHORE_WAVE = 'swave_p';

/** La textura de un mapa con sus dibujos, si es de las que se mueven: los colores siguen siendo los del mapa. */
export const waving = (waves: ReadonlyMap<string, Wave>, name: string, still: Texture | null, colors: (index: number) => number): Texture | null => {
  const wave = waves.get(name);
  if (!still || !wave) return still;
  const frames = Array.from({ length: Math.max(...wave.steps.map((s) => s.frame)) + 1 }, (_, i) => wave.set.paint(`${name}.${i + 1}`, null, colors) ?? still).map((f) => (name === SHORE_WAVE ? lengthen(f) : f));
  // Lo que se ve al empezar es su primer dibujo, no el que trae el mapa.
  return { ...(frames[wave.steps[0]?.frame ?? 0] ?? still), moving: { name, steps: wave.steps, frames } };
};

/** Lo que enseña cada textura en un momento: el número de su dibujo. */
export type Moment = ReadonlyMap<MovingTexture, number>;

/** El mayor número por el que se dividen los dos. */
const common = (a: number, b: number): number => (b === 0 ? a : common(b, a % b));

/** Los momentos distintos por los que pasan esas texturas a la vez, con lo que dura cada uno, hasta que vuelven a empezar todas juntas. */
export const momentsOf = (textures: readonly MovingTexture[]): { readonly moment: Moment; readonly time: number }[] => {
  const lengths = textures.map((t) => t.steps.reduce((sum, s) => sum + s.time, 0));
  const total = lengths.reduce((a, b) => (a / common(a, b)) * b, 1);
  // Cuándo cambia alguna.
  const changes = new Set<number>([0]);
  textures.forEach((t, i) => {
    const length = lengths[i] ?? 1;
    for (let start = 0; start < total; start += length) {
      let at = start;
      for (const step of t.steps) {
        changes.add(at);
        at += step.time;
      }
    }
  });
  const times = [...changes].sort((a, b) => a - b);
  return times.map((time, i) => ({
    time: (times[i + 1] ?? total) - time,
    moment: new Map(textures.map((t, k) => {
      let left = time % (lengths[k] ?? 1);
      return [t, t.steps.find((s) => (left -= s.time) < 0)?.frame ?? 0] as const;
    })),
  }));
};

/** Cómo se saca el color de un punto que se mueve: lo que tiene debajo y, encima, un color por dibujo. */
interface Recipe {
  /** Otra receta, si lo de debajo también se mueve (la espuma sobre el mar). */
  readonly parent: number;
  readonly under: readonly number[];
  readonly texture: MovingTexture | null;
  /** RGBA de cada dibujo, de 0 a 255 y, el último, de 0 a 1. */
  readonly colors: readonly (readonly number[])[];
  /** Las texturas de las que depende. */
  readonly needs: readonly MovingTexture[];
}

/** Las recetas de una vista. Se repiten mucho (el mar es siempre el mismo trozo), así que cada una se guarda una vez. La 0 es la de lo que no se mueve. */
export class Recipes {
  private readonly list: (Recipe | null)[] = [null];
  private readonly known = new Map<string, number>();

  /** El número de la receta de pintar `colors` encima de `parent` o, si no se movía, de `under`. */
  add(parent: number, under: readonly number[], texture: MovingTexture | null, colors: Recipe['colors']): number {
    const key = `${parent}|${parent ? '' : under.join()}|${texture?.name ?? ''}|${colors.join(';')}`;
    let id = this.known.get(key);
    if (id === undefined) {
      id = this.list.length;
      this.known.set(key, id);
      this.list.push({ parent, under, texture, colors, needs: [...new Set([...this.needs(parent), ...(texture ? [texture] : [])])] });
    }
    return id;
  }

  /** De qué texturas depende una receta. */
  needs(id: number): readonly MovingTexture[] {
    return this.list[id]?.needs ?? [];
  }

  /** El color que da en ese momento. */
  colorAt(id: number, moment: Moment): readonly number[] {
    const recipe = this.list[id];
    if (!recipe) return [0, 0, 0];
    const under = recipe.parent ? this.colorAt(recipe.parent, moment) : recipe.under;
    const [r = 0, g = 0, b = 0, alpha = 1] = recipe.colors[(recipe.texture && moment.get(recipe.texture)) ?? 0] ?? recipe.colors[0] ?? [];
    return [r, g, b].map((v, k) => Math.round(v * alpha + (under[k] ?? 0) * (1 - alpha)));
  }
}
