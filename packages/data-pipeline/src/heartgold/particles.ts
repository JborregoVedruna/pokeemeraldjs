/**
 * Las partículas de DS (la biblioteca SPL: spl_generate.c, spl_emitter.c, spl_anim.c y spl_draw_ptcl.c). Aquí se hacen al extraer: se
 * echa a andar cada emisor y se pinta cada fotograma en su dibujo, y el juego solo tiene que enseñarlos seguidos.
 */
import { rgb15, type Texture } from './textures';

type Vec = [number, number, number];
type Color = readonly [number, number, number];

/** De qué valor a cuál va algo a lo largo de la vida de una partícula: sube hasta `rise`, se queda y baja desde `fall` (de 0 a 255). */
interface Curve {
  readonly start: number;
  readonly middle: number;
  readonly end: number;
  readonly rise: number;
  readonly fall: number;
}

/** Un emisor, con lo que dice su ficha. Las distancias van en unidades del mundo y los tiempos, en fotogramas. */
export interface Emitter {
  /** De dónde salen: de un punto (0), de una esfera (1; 4, de dentro), de una circunferencia (2; 3, bien repartidas), de un cilindro (6, 7) o de media esfera (8, 9). */
  readonly shape: number;
  /** Alrededor de qué eje: z (0), y (1), x (2) o el suyo (3). */
  readonly axis: number;
  /** Se estiran hacia donde van. */
  readonly directed: boolean;
  readonly spinsFromStart: boolean;
  readonly at: Vec;
  readonly amount: number;
  readonly radius: number;
  readonly length: number;
  readonly color: Color;
  /** La velocidad hacia fuera y a lo largo del eje. */
  readonly outwards: number;
  readonly along: number;
  readonly scale: number;
  readonly aspect: number;
  readonly turning: readonly [number, number] | null;
  readonly lasts: number;
  readonly life: number;
  /** Cuánto varían, sobre 256: el tamaño, la vida y la velocidad. */
  readonly varies: readonly [number, number, number];
  readonly every: number;
  readonly alpha: number;
  /** Con cuánta velocidad se queda en cada fotograma. */
  readonly keeps: number;
  readonly texture: number;
  readonly repeat: readonly [number, number];
  readonly scales: Curve | null;
  readonly alphas: Curve | null;
  readonly colors: { readonly start: Color; readonly end: Color; readonly rise: number; readonly peak: number; readonly fall: number; readonly smooth: boolean; readonly random?: boolean } | null;
  readonly children: { readonly speed: number; readonly end: number; readonly life: number; readonly keeps: number; readonly scale: number; readonly color: Color | null; readonly amount: number; readonly from: number; readonly every: number; readonly texture: number; readonly shrinks: boolean; readonly fades: boolean; readonly turns: number } | null;
  /** Lo que tira de ellas: hacia abajo, hacia un punto y dándoles vueltas. */
  readonly gravity: Vec | null;
  readonly magnet: { readonly to: Vec; readonly force: number } | null;
  readonly spin: { readonly angle: number; readonly axis: number } | null;
}

/** Un fichero de partículas: sus emisores y sus dibujos, en grises o en color. */
export interface Particles {
  readonly emitters: readonly Emitter[];
  readonly textures: readonly Texture[];
}

const TURN = (2 * Math.PI) / 0x10000;
/** Lo que ocupa la ficha de cada emisor y, en este orden, lo que puede llevar detrás según sus bits (animaciones, hijas y campos de fuerza). */
const BASE = 88;
const HEADER = 32;

/** Los dibujos de un fichero de partículas, a partir de `at`. */
const readSprites = (file: Buffer, at: number, count: number): Texture[] => Array.from({ length: count }, () => {
  const [param, , colors] = [file.readUInt32LE(at + 4), file.readUInt32LE(at + 8), at + file.readUInt32LE(at + 12)];
  const [format, width, height] = [param & 15, 8 << ((param >> 4) & 15), 8 << ((param >> 8) & 15)];
  const texels = at + 32;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    // Cuántos bits por punto: 2 (cuatro colores), 4 (dieciséis) u 8 (los demás, que llevan color y transparencia juntos).
    const bits = format === 2 ? 2 : format === 3 ? 4 : 8;
    const byte = file[texels + ((i * bits) >> 3)] ?? 0;
    const value = (byte >> ((i * bits) & 7)) & ((1 << bits) - 1);
    const [color, alpha] = format === 1 ? [value & 31, Math.round(((value >> 5) * 255) / 7)] : format === 6 ? [value & 7, Math.round(((value >> 3) * 255) / 31)] : [value, value ? 255 : 0];
    rgba.set([...rgb15(file.readUInt16LE(colors + color * 2)), alpha], i * 4);
  }
  at += file.readUInt32LE(at + 28);
  return { width, height, rgba };
});

/** Lee un fichero de partículas (SPL_Load). */
export const readParticles = (file: Buffer): Particles => {
  let at = HEADER;
  const fixed = (offset: number): number => file.readInt32LE(offset) / 4096;
  const half = (offset: number): number => file.readInt16LE(offset) / 4096;
  const vector = (offset: number): Vec => [fixed(offset), fixed(offset + 4), fixed(offset + 8)];
  /** Pasa por encima de un bloque si el bit está puesto, y dice dónde estaba. */
  const block = (flags: number, bit: number, size: number): number | null => {
    if (!((flags >>> bit) & 1)) return null;
    at += size;
    return at - size;
  };
  const emitters = Array.from({ length: file.readUInt16LE(8) }, (): Emitter => {
    const o = at;
    const flags = file.readUInt32LE(o);
    const bits = (from: number, count = 1): number => (flags >>> from) & ((1 << count) - 1);
    at += BASE;
    const [scl, clr, alp] = [block(flags, 8, 12), block(flags, 9, 12), block(flags, 10, 8)];
    block(flags, 11, 12);
    const child = block(flags, 16, 20);
    const [gravity] = [block(flags, 24, 8), block(flags, 25, 8)];
    const [magnet, spin] = [block(flags, 26, 16), block(flags, 27, 4)];
    block(flags, 28, 8);
    block(flags, 29, 16);
    const [repeat, childFlags] = [file.readUInt8(o + 75), child === null ? 0 : file.readUInt16LE(child)];
    const alphas = alp === null ? 0 : file.readUInt16LE(alp);
    return {
      shape: bits(0, 4), axis: bits(6, 2), directed: bits(4, 2) === 1, spinsFromStart: bits(13) === 1,
      at: vector(o + 4), amount: fixed(o + 16), radius: fixed(o + 20), length: fixed(o + 24), color: rgb15(file.readUInt16LE(o + 34)),
      outwards: fixed(o + 36), along: fixed(o + 40), scale: fixed(o + 44), aspect: half(o + 48),
      turning: bits(12) ? [file.readInt16LE(o + 52) * TURN, file.readInt16LE(o + 54) * TURN] : null,
      lasts: file.readUInt16LE(o + 60), life: file.readUInt16LE(o + 62), varies: [file.readUInt8(o + 64), file.readUInt8(o + 65), file.readUInt8(o + 66)],
      every: file.readUInt8(o + 68), alpha: file.readUInt8(o + 69), keeps: (file.readUInt8(o + 70) + 384) / 512, texture: file.readUInt8(o + 71),
      repeat: [1 << (repeat & 3), 1 << ((repeat >> 2) & 3)],
      scales: scl === null ? null : { start: half(scl), middle: half(scl + 2), end: half(scl + 4), rise: file.readUInt8(scl + 6), fall: file.readUInt8(scl + 7) },
      alphas: alp === null ? null : { start: alphas & 31, middle: (alphas >> 5) & 31, end: (alphas >> 10) & 31, rise: file.readUInt8(alp + 4), fall: file.readUInt8(alp + 5) },
      colors: clr === null ? null : {
        start: rgb15(file.readUInt16LE(clr)), end: rgb15(file.readUInt16LE(clr + 2)),
        rise: file.readUInt8(clr + 4), peak: file.readUInt8(clr + 5), fall: file.readUInt8(clr + 6), smooth: (file.readUInt16LE(clr + 8) & 4) !== 0, ...(file.readUInt16LE(clr + 8) & 1 ? { random: true } : {}),
      },
      children: child === null ? null : {
        speed: half(child + 2), end: half(child + 4), life: file.readUInt16LE(child + 6), keeps: file.readUInt8(child + 8) / 256, scale: (file.readUInt8(child + 9) + 1) / 64,
        color: childFlags & 0x40 ? rgb15(file.readUInt16LE(child + 10)) : null,
        amount: file.readUInt8(child + 12), from: file.readUInt8(child + 13), every: file.readUInt8(child + 14), texture: file.readUInt8(child + 15),
        shrinks: (childFlags & 2) !== 0, fades: (childFlags & 4) !== 0, turns: (childFlags >> 3) & 3,
      },
      gravity: gravity === null ? null : [half(gravity), half(gravity + 2), half(gravity + 4)],
      magnet: magnet === null ? null : { to: vector(magnet), force: half(magnet + 12) },
      spin: spin === null ? null : { angle: file.readUInt16LE(spin) * TURN, axis: file.readUInt16LE(spin + 2) },
    };
  });
  return { emitters, textures: readSprites(file, at, file.readUInt16LE(10)) };
};

/** Una partícula volando. */
interface Particle {
  readonly emitter: Emitter;
  readonly child: boolean;
  pos: Vec;
  speed: Vec;
  turn: number;
  readonly turning: number;
  readonly scale: number;
  grown: number;
  color: Color;
  readonly alpha: number;
  seen: number;
  readonly life: number;
  readonly texture: number;
  age: number;
}

/** Cuánto vale una curva en ese momento de la vida (spl_scl_in_out, spl_alp_in_out). */
const curveAt = ({ start, middle, end, rise, fall }: Curve, rate: number): number =>
  rate < rise ? start + ((middle - start) * rate) / rise : rate < fall ? middle : end + ((end - middle) * (rate - 255)) / Math.max(1, 255 - fall);

/** El color en ese momento (spl_clr_in_out): el del principio, el suyo y el del final, mezclándose o de golpe. */
const colorAt = (emitter: Emitter, rate: number): Color => {
  const { colors, color } = emitter;
  if (!colors || rate >= colors.fall) return colors?.end ?? color;
  if (rate < colors.rise) return colors.start;
  const [from, to, since, until] = rate < colors.peak ? [colors.start, color, colors.rise, colors.peak] : [color, colors.end, colors.peak, colors.fall];
  const part = colors.smooth ? (rate - since) / (until - since) : 1;
  return from.map((value, i) => value + ((to[i] ?? 0) - value) * part) as unknown as Color;
};

/** Da la vuelta a un punto alrededor de un eje: x (0), y (1) o z (2). */
const rotate = ([x, y, z]: Vec, axis: number, angle: number): Vec => {
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  if (axis === 0) return [x, y * cos - z * sin, y * sin + z * cos];
  if (axis === 1) return [x * cos + z * sin, y, z * cos - x * sin];
  return [x * cos - y * sin, x * sin + y * cos, z];
};

/** Un azar siempre igual para la misma semilla: la película sale idéntica cada vez que se extrae. */
const randomFrom = (seed: number) => (): number => {
  seed = (Math.imul(seed, 0x5eedf715) + 0x1b0cb173) >>> 0;
  return seed / 0x100000000;
};

/** Echa a andar los emisores y dice cómo están sus partículas en cada fotograma, hasta que no queda ninguna (spl_calc). */
export const runEmitters = (emitters: readonly Emitter[], seed = 1): (readonly Particle[])[] => {
  const random = randomFrom(seed);
  const signed = (): number => random() * 2 - 1;
  /** Un valor que varía hasta esa parte de sí mismo, sobre 256. */
  const varied = (value: number, part: number): number => value * (1 + (signed() * part) / 256);
  const live = emitters.map((emitter) => ({ emitter, owed: 0, particles: [] as Particle[] }));
  const frames: (readonly Particle[])[] = [];
  const longest = Math.max(0, ...emitters.map(({ lasts }) => lasts));
  for (let frame = 0; frame < longest || live.some(({ particles }) => particles.length); frame++) {
    for (const one of live) {
      const { emitter } = one;
      if (frame < emitter.lasts && frame % emitter.every === 0) {
        // Las que tocan ahora; lo que no llega a una entera se queda para la siguiente vez.
        one.owed += emitter.amount;
        const count = Math.floor(one.owed);
        one.owed -= count;
        for (let i = 0; i < count; i++) one.particles.push(born(emitter, random, varied, i / count));
      }
      const children: Particle[] = [];
      for (const particle of one.particles) {
        move(particle);
        // Las hijas salen desde cierto momento de la vida de la madre, cada tantos fotogramas.
        const { children: kind } = emitter;
        const since = particle.age - (particle.life * (kind?.from ?? 0)) / 256;
        if (kind && !particle.child && since >= 0 && Math.floor(since) % kind.every === 0) for (let i = 0; i < kind.amount; i++) children.push(childOf(particle, kind, signed));
        particle.age++;
      }
      one.particles = [...one.particles.filter(({ age, life }) => age <= life), ...children];
    }
    frames.push(live.flatMap(({ particles }) => particles.map((particle) => ({ ...particle }))));
  }
  return frames;
};

/** Hacia cualquier lado del espacio (spl_rndm_get_arb_vec_xyz); las de media esfera, sin bajar del eje. */
const anywhere = ({ shape, axis }: Emitter, random: () => number): Vec => {
  const [turn, z] = [random() * 2 * Math.PI, random() * 2 - 1];
  const flat = Math.sqrt(1 - z * z);
  const way: Vec = [Math.cos(turn) * flat, Math.sin(turn) * flat, z];
  // Qué coordenada va a lo largo del eje: z (0), y (1 y el suyo) o x (2).
  const up = way[axis === 0 ? 2 : axis === 2 ? 0 : 1];
  return shape >= 8 && up < 0 ? (way.map((value) => -value) as Vec) : way;
};
/** Las que salen de una esfera o de media: cuánto se meten hacia dentro (0, nada). */
const BALLS: Readonly<Record<number, 'surface' | 'inside'>> = { 1: 'surface', 4: 'inside', 8: 'surface', 9: 'inside' };

/** Una partícula recién salida (spl_gen_ptcl). `share`: qué parte de la vuelta le toca a esta si se reparten. */
const born = (emitter: Emitter, random: () => number, varied: (value: number, part: number) => number, share = 0): Particle => {
  const ball = BALLS[emitter.shape];
  if (ball) {
    const way = anywhere(emitter, random);
    const far = emitter.radius * (ball === 'surface' ? 1 : random());
    return flying(emitter, random, varied, way.map((value) => value * far) as Vec, way);
  }
  // Las repartidas empiezan por abajo; las demás, en cualquier sitio de la vuelta.
  const angle = emitter.shape === 3 ? -Math.PI / 2 - share * 2 * Math.PI : random() * 2 * Math.PI;
  const { shape, axis, radius, length } = emitter;
  // Alrededor del eje: en el centro, en el borde del círculo o, dentro del cilindro, en cualquier sitio.
  const far = shape === 0 ? 0 : shape === 7 || shape === 5 ? radius * (random() * 2 - 1) : radius;
  const high = shape === 6 || shape === 7 ? length * (random() * 2 - 1) : 0;
  const [a, b] = [Math.cos(angle) * far, Math.sin(angle) * far];
  const place: Vec = axis === 0 ? [a, b, high] : axis === 1 ? [b, high, a] : axis === 2 ? [high, a, b] : [b, high, a];
  // Salen hacia fuera; desde el centro, hacia cualquier lado. En el cilindro, sin contar lo alto.
  const out: Vec = axis === 0 ? [Math.cos(angle), Math.sin(angle), 0] : axis === 2 ? [0, Math.cos(angle), Math.sin(angle)] : [Math.sin(angle), 0, Math.cos(angle)];
  return flying(emitter, random, varied, place, far < 0 ? (out.map((value) => -value) as Vec) : out);
};

/** Echa a volar una partícula desde `place` hacia `out`, con lo que varía de una a otra. */
const flying = (emitter: Emitter, random: () => number, varied: (value: number, part: number) => number, place: Vec, out: Vec): Particle => {
  const [away, along] = [varied(emitter.outwards, emitter.varies[2]), varied(emitter.along, emitter.varies[2])];
  const [slow, fast] = emitter.turning ?? [0, 0];
  return {
    emitter, child: false, pos: place, speed: [out[0] * away, out[1] * away + along, out[2] * away],
    turn: emitter.spinsFromStart ? random() * 2 * Math.PI : 0, turning: slow + (fast - slow) * random(),
    scale: varied(emitter.scale, emitter.varies[0]), grown: 1, color: colorFor(emitter, random), alpha: emitter.alpha, seen: 31,
    life: Math.floor(emitter.life * (1 - (random() * emitter.varies[1]) / 256)) + 1, texture: emitter.texture, age: 0,
  };
};

/** El color con el que sale: el suyo o, si cambia de una a otra, uno de los tres que tiene. */
const colorFor = ({ color, colors }: Emitter, random: () => number): Color => (colors?.random ? ([colors.start, color, colors.end][Math.floor(random() * 3)] as Color) : color);

/** Una hija, que sale de donde está su madre (spl_gen_child). */
const childOf = (mother: Particle, kind: NonNullable<Emitter['children']>, signed: () => number): Particle => ({
  emitter: mother.emitter, child: true, pos: [...mother.pos], speed: mother.speed.map((value) => value * kind.keeps + kind.speed * signed()) as Vec,
  turn: kind.turns ? mother.turn : 0, turning: kind.turns === 2 ? mother.turning : 0,
  scale: mother.scale * mother.grown * kind.scale, grown: 1, color: kind.color ?? mother.color, alpha: (mother.alpha * (mother.seen + 1)) / 32, seen: 31,
  life: kind.life, texture: kind.texture, age: 0,
});

/** Lo que le pasa a una partícula en un fotograma: cambia de tamaño, color y transparencia, y se mueve (MoveParticle). */
const move = (particle: Particle): void => {
  const { emitter, child } = particle;
  const rate = Math.min(255, (particle.age * 256) / particle.life);
  if (child) {
    const { shrinks = false, fades = false, end = 1 } = emitter.children ?? {};
    if (shrinks) particle.grown = end + ((end - 1) * (rate - 255)) / 255;
    if (fades) particle.seen = ((255 - rate) * 31) / 255;
  } else {
    if (emitter.scales) particle.grown = curveAt(emitter.scales, rate);
    if (emitter.alphas) particle.seen = curveAt(emitter.alphas, rate);
    if (!emitter.colors?.random) particle.color = colorAt(emitter, rate);
  }
  // Los campos de fuerza solo mueven a las madres: a ninguna de las que se usan le afectan a las hijas.
  const pull: Vec = child ? [0, 0, 0] : [...(emitter.gravity ?? [0, 0, 0])];
  const { magnet, spin } = emitter;
  if (magnet && !child) magnet.to.forEach((to, i) => (pull[i] = (pull[i] as number) + magnet.force * (to - (particle.pos[i] as number) - (particle.speed[i] as number))));
  if (spin && !child) particle.pos = rotate(particle.pos, spin.axis, spin.angle);
  particle.turn += particle.turning;
  particle.speed = particle.speed.map((value, i) => value * emitter.keeps + (pull[i] as number)) as Vec;
  particle.pos = particle.pos.map((value, i) => value + (particle.speed[i] as number)) as Vec;
};

/** Pinta unas partículas en un cuadro transparente, con el centro del mundo en su centro y `unit` puntos por unidad. */
export const paintParticles = (particles: readonly Particle[], textures: readonly Texture[], width: number, height: number, unit: number): Texture => {
  const rgba = new Uint8Array(width * height * 4);
  for (const { emitter, child, pos, speed, turn, scale, grown, color, alpha, seen, texture } of particles) {
    const sprite = textures[texture];
    const opacity = (alpha * (seen + 1)) / 32 / 31;
    if (!sprite || opacity <= 0) continue;
    // El centro y la mitad de sus lados, ya en puntos. Las que se estiran apuntan hacia donde van.
    const [cx, cy] = [width / 2 + (pos[0] + emitter.at[0]) * unit, height / 2 - (pos[1] + emitter.at[1]) * unit];
    const [wide, tall] = [Math.abs(scale * grown * emitter.aspect * unit), Math.abs(scale * grown * unit)];
    const angle = emitter.directed && !child ? Math.atan2(-speed[0], speed[1]) : turn;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const reach = Math.hypot(wide, tall);
    const [across, down] = child ? [1, 1] : emitter.repeat;
    for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(height, cy + reach); y++) for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(width, cx + reach); x++) {
      // De la pantalla al dibujo: se deshace el giro y el tamaño.
      const [dx, dy] = [x + 0.5 - cx, cy - y - 0.5];
      const [u, v] = [(dx * cos + dy * sin) / wide, (dy * cos - dx * sin) / tall];
      if (Math.abs(u) >= 1 || Math.abs(v) >= 1) continue;
      // Si se repite, las copias van en espejo.
      const mirror = (value: number, times: number): number => (Math.floor(value * times) & 1 ? 1 - ((value * times) % 1) : (value * times) % 1);
      const at = (Math.floor(mirror((1 - v) / 2, down) * sprite.height) * sprite.width + Math.floor(mirror((u + 1) / 2, across) * sprite.width)) * 4;
      const over = ((sprite.rgba[at + 3] ?? 0) / 255) * opacity;
      if (over <= 0) continue;
      // Encima de lo que ya haya, que puede ser transparente.
      const to = (y * width + x) * 4;
      const under = ((rgba[to + 3] ?? 0) / 255) * (1 - over);
      for (let i = 0; i < 3; i++) rgba[to + i] = Math.round((((sprite.rgba[at + i] ?? 0) * (color[i] ?? 0)) / 255 * over + (rgba[to + i] ?? 0) * under) / (over + under));
      rgba[to + 3] = Math.round((over + under) * 255);
    }
  }
  return { width, height, rgba };
};
