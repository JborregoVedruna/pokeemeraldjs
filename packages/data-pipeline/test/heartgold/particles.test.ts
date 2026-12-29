import { describe, expect, it } from 'vitest';
import { paintParticles, readParticles, runEmitters, type Emitter } from '../../src/heartgold/particles';
import { rgb, u16, u32 } from './nitro';

/** Un emisor que echa una partícula quieta en el centro, con lo que se le cambie. */
const emitter = (over: Partial<Emitter> = {}): Emitter => ({
  shape: 0, axis: 0, directed: false, spinsFromStart: false, at: [0, 0, 0], amount: 1, radius: 0, length: 0, color: [255, 255, 255], outwards: 0, along: 0,
  scale: 1, aspect: 1, turning: null, lasts: 1, life: 3, varies: [0, 0, 0], every: 1, alpha: 31, keeps: 1, texture: 0, repeat: [1, 1],
  scales: null, alphas: null, colors: null, children: null, gravity: null, magnet: null, spin: null, ...over,
});
/** Las partículas de cada fotograma de un emisor. */
const run = (over: Partial<Emitter>) => runEmitters([emitter(over)]);
/** Lo lejos que está una partícula del eje z, del y o del x. */
const far = (pos: readonly number[], skip: number): number => Math.hypot(...pos.filter((_, i) => i !== skip));

describe('las partículas de DS', () => {
  it('salen cada tantos fotogramas, las que tocan, y duran lo suyo', () => {
    // Media por vez: sale una de cada dos.
    expect(run({ amount: 0.5, lasts: 4, life: 1 }).map((frame) => frame.length)).toEqual([0, 1, 1, 1, 1, 0]);
    expect(run({ every: 2, lasts: 3, life: 0 }).map((frame) => frame.length)).toEqual([1, 0, 1, 0]);
    expect(runEmitters([])).toEqual([]);
  });

  it('salen de un círculo o de un cilindro, alrededor de su eje, y hacia fuera', () => {
    [0, 1, 2, 3].forEach((axis) => {
      const skip = axis === 0 ? 2 : axis === 2 ? 0 : 1;
      const [start] = run({ shape: 2, axis, radius: 5 })[0]!;
      expect(far(start!.pos, skip)).toBeCloseTo(5);
      expect(far(run({ shape: 2, axis, radius: 5, outwards: 1 })[0]![0]!.pos, skip)).toBeCloseTo(6);
      const inside = run({ shape: 7, axis, radius: 5, length: 9, amount: 30 })[0]!;
      expect(inside.every(({ pos }) => far(pos, skip) <= 5 && Math.abs(pos[skip]!) <= 9)).toBe(true);
      expect(inside.some(({ pos }) => pos[skip]! !== 0)).toBe(true);
    });
  });

  it('salen de una esfera, de media o repartidas por la circunferencia, y con el color que toque', () => {
    const at = (shape: number, axis = 1) => run({ shape, axis, radius: 5, amount: 40 })[0]!.map(({ pos }) => pos);
    /** Lo lejos que están del centro. */
    const away = (all: readonly (readonly number[])[]) => all.map((pos) => Math.hypot(...pos));
    // En la superficie o por dentro.
    for (const shape of [1, 8]) expect(away(at(shape)).every((far) => Math.abs(far - 5) < 1e-6)).toBe(true);
    for (const shape of [4, 9]) expect([away(at(shape)).every((far) => far <= 5), away(at(shape)).some((far) => far < 4)]).toEqual([true, true]);
    // La media esfera no baja de su eje; la entera, sí.
    [[0, 2], [1, 1], [2, 0], [3, 1]].forEach(([axis, coordinate]) => {
      expect(at(8, axis).every((pos) => pos[coordinate!]! >= 0)).toBe(true);
      expect(at(1, axis).some((pos) => pos[coordinate!]! < 0)).toBe(true);
    });
    // Hacia fuera desde la esfera.
    expect(Math.hypot(...run({ shape: 1, radius: 5, outwards: 1 })[0]![0]!.pos)).toBeCloseTo(6);
    // Cuatro repartidas: una en cada cuarto de vuelta.
    const four = run({ shape: 3, axis: 0, radius: 5, amount: 4 })[0]!.map(({ pos }) => pos.map((n) => Math.round(n) + 0));
    expect(four).toEqual([[0, -5, 0], [-5, 0, 0], [0, 5, 0], [5, 0, 0]]);
    // Cada una, de uno de sus tres colores, y así se queda.
    const [start, end] = [[0, 0, 0], [0, 0, 255]] as const;
    const frames = run({ amount: 40, life: 2, colors: { start, end, rise: 0, peak: 1, fall: 2, smooth: true, random: true } });
    const colors = frames[0]!.map(({ color }) => color.join());
    expect([...new Set(colors)].sort()).toEqual(['0,0,0', '0,0,255', '255,255,255']);
    expect(frames[1]!.map(({ color }) => color.join())).toEqual(colors);
  });

  it('se frenan, caen, las atrae un punto y dan vueltas', () => {
    const last = (over: Partial<Emitter>) => run({ life: 2, ...over }).filter((frame) => frame.length).at(-1)![0]!;
    expect(last({ along: 8, keeps: 0.5 }).pos[1]).toBeCloseTo(4 + 2 + 1);
    expect(last({ gravity: [0, -1, 0] }).pos[1]).toBeCloseTo(-6);
    expect(last({ magnet: { to: [4, 0, 0], force: 0.5 } }).pos[0]).toBeGreaterThan(1);
    [[0, 1], [1, 0], [2, 0]].forEach(([axis, coordinate]) => {
      // Media vuelta en cada fotograma: al tercero está al otro lado.
      const moved = last({ shape: 2, axis: axis!, radius: 3, spin: { angle: Math.PI, axis: axis! } });
      const start = run({ shape: 2, axis: axis!, radius: 3 })[0]![0]!;
      expect(moved.pos[coordinate!]).toBeCloseTo(-start.pos[coordinate!]!);
    });
    const [turned] = run({ turning: [0.5, 0.5], spinsFromStart: true })[1]!;
    expect(turned!.turning).toBe(0.5);
    expect(turned!.turn).toBeGreaterThan(1);
  });

  it('cambian de tamaño, de transparencia y de color a lo largo de su vida', () => {
    const [start, end] = [[0, 0, 0], [0, 0, 255]] as const;
    const frames = run({
      life: 3, scales: { start: 0, middle: 2, end: 0, rise: 64, fall: 192 }, alphas: { start: 0, middle: 31, end: 0, rise: 128, fall: 128 },
      colors: { start, end, rise: 32, peak: 96, fall: 160, smooth: true }, color: [255, 0, 0],
    }).map(([particle]) => particle).filter((particle) => particle !== undefined);
    expect(frames.map(({ grown }) => Number(grown.toFixed(1)))).toEqual([0, 2, 2, 2]);
    expect(frames.map(({ seen }) => Math.round(seen))).toEqual([0, 16, 31, 15]);
    expect(frames.map(({ color }) => color.map(Math.round))).toEqual([[0, 0, 0], [128, 0, 0], [128, 0, 128], [0, 0, 255]]);
    // Sin mezcla, de golpe.
    expect(run({ colors: { start, end, rise: 0, peak: 255, fall: 256, smooth: false }, color: [9, 9, 9] })[0]![0]!.color).toEqual([9, 9, 9]);
  });

  it('las hijas salen de su madre, y encogen o se desvanecen', () => {
    const children = { speed: 0, end: 0, life: 2, keeps: 0, scale: 0.5, color: [1, 2, 3] as const, amount: 2, from: 128, every: 1, texture: 7, shrinks: true, fades: true, turns: 2 };
    const frames = run({ life: 3, along: 1, turning: [1, 1], children });
    const born = frames.map((frame) => frame.filter(({ child }) => child));
    expect(born.map((list) => list.length)).toEqual([0, 0, 2, 4, 6, 4, 2, 0]);
    expect(born[2]![0]).toMatchObject({ texture: 7, color: [1, 2, 3], scale: 0.5, grown: 1, turning: 1 });
    expect(born[4]![0]!.grown).toBeLessThan(1);
    expect(born[4]![0]!.seen).toBeLessThan(31);
    // Sin color suyo, el de la madre; y sin giro, derechas.
    expect(run({ life: 3, turning: [1, 1], children: { ...children, color: null, turns: 0, shrinks: false, fades: false } }).flat().find(({ child, age }) => child && age === 1)).toMatchObject({ color: [255, 255, 255], turn: 0, turning: 0, grown: 1, seen: 31 });
  });

  it('se pintan alrededor del centro, giradas, estiradas y mezcladas con lo de debajo', () => {
    // Un dibujo de 2 × 2: blanco arriba a la izquierda y lo demás, transparente.
    const sprite = { width: 2, height: 2, rgba: new Uint8Array([255, 255, 255, 255, ...Array<number>(12).fill(0)]) };
    const paint = (over: Partial<Emitter>) => {
      const { rgba } = paintParticles(run(over)[0]!, [sprite], 4, 4, 2);
      return Array.from({ length: 4 }, (_, y) => Array.from({ length: 4 }, (_, x) => (rgba[(y * 4 + x) * 4 + 3] ? '#' : '.')).join(''));
    };
    expect(paint({})).toEqual(['##..', '##..', '....', '....']);
    // Un cuarto de vuelta hacia la izquierda lo baja.
    expect(paint({ turning: [Math.PI / 2, Math.PI / 2] })).toEqual(['....', '....', '##..', '##..']);
    // Si se estira hacia donde va y va hacia abajo, queda boca abajo.
    expect(paint({ directed: true, along: -0.0001 })).toEqual(['....', '....', '..##', '..##']);
    // Repetido dos veces, en espejo.
    expect(paint({ repeat: [2, 1] })).toEqual(['#..#', '#..#', '....', '....']);
    expect(paint({ texture: 5 })).toEqual(Array(4).fill('....'));
    // Dos a medias, una encima de otra.
    const half = paintParticles(run({ amount: 2, alpha: 15.5, color: [200, 100, 0] })[0]!, [sprite], 4, 4, 2);
    expect([...half.rgba.subarray(0, 4)]).toEqual([200, 100, 0, 192]);
  });

  it('lee la ficha de cada emisor, con lo que lleva detrás, y los dibujos', () => {
    const base = (flags: number): Buffer => {
      const out = Buffer.alloc(88);
      out.writeUInt32LE(flags >>> 0, 0);
      out.writeInt32LE(4096 * 3, 16);
      out.writeUInt16LE(rgb(31, 0, 0), 34);
      out.writeInt16LE(8192, 48);
      out.writeInt16LE(16384, 52);
      out.set([1, 2, 3, 0, 4, 31, 128, 6, 0, 0, 0, 0b1001], 64);
      return out;
    };
    // El primero lleva de todo; el segundo, nada.
    const all = (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11) | (1 << 12) | (1 << 16) | (0x3f << 24) | 0x10 | 0x80 | 2;
    const extras = [
      Buffer.concat([u16(4096, 8192, 0), Buffer.from([10, 20]), u32(0)]),
      Buffer.concat([u16(rgb(0, 31, 0), rgb(0, 0, 31)), Buffer.from([1, 2, 3, 0]), u16(4, 0)]),
      Buffer.concat([u16(1 | (2 << 5) | (3 << 10), 0), Buffer.from([4, 5, 0, 0])]), Buffer.alloc(12),
      Buffer.concat([u16(0x40 | 6 | (2 << 3), 4096, 2048, 9), Buffer.from([128, 31]), u16(rgb(31, 31, 31)), Buffer.from([2, 3, 4, 5, 0, 0, 0, 0])]),
      u16(4096, 0, 0, 0), Buffer.alloc(8), Buffer.concat([u32(4096, 0, 0), u16(2048, 0)]), u16(32768, 2), Buffer.alloc(8), Buffer.alloc(16),
    ];
    /** Un dibujo de 8 × 8 con su cabecera; los datos van delante de los colores. */
    const sprite = (format: number, bits: number, first: number): Buffer => {
      const texels = Buffer.alloc((64 * bits) / 8);
      texels[0] = first;
      return Buffer.concat([Buffer.from(' TPS'), u32(format, texels.length, 32 + texels.length, 8, 0, 0, 40 + texels.length), texels, u16(0, rgb(31, 0, 0), rgb(0, 31, 0), rgb(0, 0, 31))]);
    };
    const file = Buffer.concat([Buffer.alloc(8), u16(2, 5), Buffer.alloc(20), base(all), ...extras, base(0), sprite(1, 8, (7 << 5) | 1), sprite(6, 8, (31 << 3) | 2), sprite(2, 2, 3), sprite(3, 4, 1), sprite(4, 8, 2)]);
    const { emitters: [full, plain], textures } = readParticles(file);
    expect(full).toMatchObject({
      shape: 2, axis: 2, directed: true, amount: 3, color: [255, 0, 0], aspect: 2, turning: [Math.PI / 2, 0], varies: [1, 2, 3], every: 4, alpha: 31, keeps: 1, texture: 6, repeat: [2, 4],
      scales: { start: 1, middle: 2, end: 0, rise: 10, fall: 20 }, alphas: { start: 1, middle: 2, end: 3, rise: 4, fall: 5 },
      colors: { start: [0, 255, 0], end: [0, 0, 255], rise: 1, peak: 2, fall: 3, smooth: true },
      children: { speed: 1, end: 0.5, life: 9, keeps: 0.5, scale: 0.5, color: [255, 255, 255], amount: 2, from: 3, every: 4, texture: 5, shrinks: true, fades: true, turns: 2 },
      gravity: [1, 0, 0], magnet: { to: [1, 0, 0], force: 0.5 }, spin: { angle: Math.PI, axis: 2 },
    });
    expect(plain).toMatchObject({ shape: 0, directed: false, turning: null, scales: null, alphas: null, colors: null, children: null, gravity: null, magnet: null, spin: null });
    expect(textures.map(({ rgba }) => [...rgba.subarray(0, 4)])).toEqual([[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 0, 0, 255], [0, 255, 0, 255]]);
    expect(textures.map(({ width, height }) => [width, height])).toEqual(Array(5).fill([8, 8]));
  });
});
