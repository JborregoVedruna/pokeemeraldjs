import type { Scene3D, Scene3DPart, Scene3DTexture } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import { pivotTurn, readModel, type Joint, type Material, type Matrix } from './model';
import { readDictionary } from './narc';
import { texturesOf, type Texture } from './textures';

/** Un número de coma fija de 32 bits (12 de decimales). */
const fx32 = (data: Buffer, at: number): number => data.readInt32LE(at) / 4096;
/** El de 16 bits. */
const fx16 = (data: Buffer, at: number): number => data.readInt16LE(at) / 4096;

/** Cómo mueve una animación los huesos de un modelo. */
export interface JointAnimation {
  readonly frames: number;
  /** Cómo está un hueso en ese fotograma. `rest`: cómo está en reposo. */
  readonly pose: (rest: Joint, index: number, frame: number) => Joint;
}

/** Dónde empieza el primer bloque de un fichero de animación, y dónde su primera animación. */
const firstAnimation = (file: Buffer): number => {
  const block = file.readUInt32LE(0x10);
  const [entry] = readDictionary(file, block + 8);
  if (!entry) throw new Error('la animación está vacía');
  return block + file.readUInt32LE(entry.at);
};

/**
 * Los valores de una curva (NNSG3dJntAnmTinfo): uno por fotograma, o cada dos o cada cuatro, y los de en medio a medias. Pasado el
 * último de esos (`end`), los que quedan vienen de uno en uno.
 */
const sampled = (info: number, frame: number, read: (index: number) => readonly number[], end = (info >> 16) & 0x1fff): readonly number[] => {
  const step = [1, 2, 4][info >>> 30] ?? 1;
  const part = frame % step;
  if (part === 0) return read(frame / step);
  if (frame > end) return read(end / step + part);
  const [a, b] = [read(Math.floor(frame / step)), read(Math.floor(frame / step) + 1)];
  return a.map((v, i) => v + ((b[i] ?? v) - v) * (part / step));
};

/** Lee una animación de huesos (NSBCA). */
export const readJointAnimation = (file: Buffer): JointAnimation => {
  const start = firstAnimation(file);
  const [frames, count] = [file.readUInt16LE(start + 4), file.readUInt16LE(start + 6)];
  const [pivots, turns] = [start + file.readUInt32LE(start + 0x0c), start + file.readUInt32LE(start + 0x10)];
  /** Un giro de la tabla: alrededor de un eje, o los cinco primeros números y el resto, que sale de ellos. */
  const turnAt = (id: number): readonly number[] => {
    const index = id & 0x7fff;
    if (id & 0x8000) {
      const at = pivots + index * 6;
      const flag = file.readUInt16LE(at);
      return pivotTurn(flag & 15, fx16(file, at + 2), fx16(file, at + 4), (flag & 0x10) !== 0, (flag & 0x20) !== 0, (flag & 0x40) !== 0);
    }
    const raw = [0, 1, 2, 3, 4].map((i) => file.readInt16LE(turns + index * 10 + i * 2));
    // El sexto va repartido en los tres últimos bits de los otros cinco, empezando por el quinto.
    const sixth = [4, 0, 1, 2, 3].reduce((sum, i) => ((sum << 3) | ((raw[i] ?? 0) & 7)) & 0x1fff, 0);
    const [a, b, c, d, e] = raw.map((v) => (v >> 3) / 4096) as [number, number, number, number, number];
    const f = ((sixth << 19) >> 19) / 4096;
    // La tercera fila es perpendicular a las otras dos.
    return [a, b, c, d, e, f, b * f - c * e, c * d - a * f, a * e - b * d];
  };
  // De cada hueso, lo que cambia: el traslado, el giro y la escala, cada uno con su curva.
  const joints = Array.from({ length: count }, (_, i) => {
    let at = start + file.readUInt16LE(start + 0x14 + i * 2);
    const flag = file.readUInt32LE(at);
    at += 4;
    const word = (): number => file.readUInt32LE((at += 4) - 4);
    /** Los tres ejes de una parte: `null` si es la de reposo, y si no, lo que vale en cada fotograma. */
    const axes = (identity: number, base: number, constant: number, rest: number, size: 1 | 2): ((frame: number) => number[]) | null => {
      if (flag & 1 || flag & identity) return () => [rest, rest, rest];
      if (flag & base) return null;
      const curves = [0, 1, 2].map((axis) => {
        if (flag & (constant << axis)) {
          const value = fx32(file, at);
          at += 4 * size;
          return () => value;
        }
        const [info, from] = [word(), start + word()];
        const small = (info & 0x20000000) !== 0;
        return (frame: number): number => sampled(info, frame, (n) => [small ? fx16(file, from + n * 2 * size) : fx32(file, from + n * 4 * size)])[0] ?? 0;
      });
      return (frame) => curves.map((curve) => curve(frame));
    };
    const move = axes(0x2, 0x4, 0x8, 0, 1);
    let turn: ((frame: number) => readonly number[]) | null = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
    if (!(flag & 1) && !(flag & 0x40)) {
      if (flag & 0x80) turn = null;
      else if (flag & 0x100) {
        const fixed = turnAt(word() & 0xffff);
        turn = () => fixed;
      } else {
        const [info, from] = [word(), start + word()];
        turn = (frame) => sampled(info, frame, (n) => turnAt(file.readUInt16LE(from + n * 2)));
      }
    }
    return { move, turn, scale: axes(0x200, 0x400, 0x800, 1, 2) };
  });
  return {
    frames,
    pose: (rest, index, frame) => {
      const joint = joints[index];
      return !joint ? rest : { move: joint.move?.(frame) ?? rest.move, turn: joint.turn?.(frame) ?? rest.turn, scale: joint.scale?.(frame) ?? rest.scale };
    },
  };
};

/** Lee una animación de dibujos (NSBTP): de cada material, desde qué fotograma lleva qué dibujo y qué paleta. */
export const readSwaps = (file: Buffer): ReadonlyMap<string, readonly { readonly frame: number; readonly texture: string; readonly palette: string }[]> => {
  const start = firstAnimation(file);
  const [textures, palettes] = [start + file.readUInt16LE(start + 8), start + file.readUInt16LE(start + 10)];
  const name = (at: number, i: number): string => file.toString('latin1', at + i * 16, at + i * 16 + 16).replace(/\0.*$/s, '');
  return new Map(readDictionary(file, start + 12).map((e) => {
    const from = start + file.readUInt16LE(e.at + 6);
    return [e.name, Array.from({ length: file.readUInt16LE(e.at) }, (_, i) => {
      const at = from + i * 4;
      return { frame: file.readUInt16LE(at), texture: name(textures, file[at + 2] ?? 0), palette: name(palettes, file[at + 3] ?? 0) };
    })];
  }));
};

/** Lee una animación de dibujos que se corren (NSBTA): de cada material, cuánto va corrido en cada fotograma, en partes del dibujo. */
export const readScrolls = (file: Buffer): ReadonlyMap<string, (frame: number) => readonly [s: number, t: number]> => {
  const start = firstAnimation(file);
  return new Map(readDictionary(file, start + 8).map((e) => {
    /** Una de sus cinco curvas (dos escalas, giro y dos traslados): un valor fijo o uno por fotograma. */
    const track = (index: number): ((frame: number) => number) => {
      const [info, value] = [file.readUInt32LE(e.at + index * 8), e.at + index * 8 + 4];
      if (info & 0x20000000) return () => fx32(file, value);
      const from = start + file.readUInt32LE(value);
      return (frame) => sampled(info, frame, (n) => [info & 0x10000000 ? fx16(file, from + n * 2) : fx32(file, from + n * 4)], info & 0xffff)[0] ?? 0;
    };
    // Las películas solo usan el traslado. Hacia la derecha el dibujo se corre al revés (Maya).
    const [s, t] = [track(3), track(4)];
    return [e.name, (frame: number) => [-s(frame), t(frame)] as const];
  }));
};

/** Lee una animación de colores (NSBMA): de cada material, su transparencia en cada fotograma, de 0 a 1. */
export const readFades = (file: Buffer): ReadonlyMap<string, (frame: number) => number> => {
  const start = firstAnimation(file);
  return new Map(readDictionary(file, start + 8).map((e) => {
    // Los cuatro colores no cambian en ninguna película: solo se lee la quinta curva, de 0 a 31.
    const info = file.readUInt32LE(e.at + 16);
    return [e.name, (frame: number) => (info & 0x20000000 ? info & 31 : (sampled(info, frame, (n) => [file[start + (info & 0xffff) + n] ?? 0])[0] ?? 0)) / 31];
  }));
};

/** Junta los dibujos en una lámina, uno debajo de otro por columnas. */
export class Atlas {
  private readonly images: { readonly image: Texture; readonly spot: Scene3DTexture }[] = [];
  private readonly known = new Map<string, number>();
  private column = { x: 0, y: 0, width: 0 };

  /** `height`: el alto de la lámina. */
  constructor(private readonly height = 512) {}

  /** Añade un dibujo, si no estaba ya, y devuelve su número. */
  add(image: Texture): number {
    const key = `${image.width}x${image.height}:${Buffer.from(image.rgba).toString('latin1')}`;
    const known = this.known.get(key);
    if (known !== undefined) return known;
    // Si no cabe debajo, empieza otra columna.
    if (this.column.y + image.height > this.height) this.column = { x: this.column.x + this.column.width, y: 0, width: 0 };
    const { x, y, width } = this.column;
    this.images.push({ image, spot: { x, y, width: image.width, height: image.height } });
    this.column = { x, y: y + image.height, width: Math.max(width, image.width) };
    this.known.set(key, this.images.length - 1);
    return this.images.length - 1;
  }

  /** Dónde está cada dibujo. */
  get textures(): Scene3DTexture[] {
    return this.images.map(({ spot }) => spot);
  }

  /** La lámina. */
  png(): Buffer {
    const width = Math.max(1, ...this.images.map(({ spot }) => spot.x + spot.width));
    const height = Math.max(1, ...this.images.map(({ spot }) => spot.y + spot.height));
    const rgba = new Uint8Array(width * height * 4);
    for (const { image, spot } of this.images) for (let row = 0; row < image.height; row++) rgba.set(image.rgba.subarray(row * image.width * 4, (row + 1) * image.width * 4), ((spot.y + row) * width + spot.x) * 4);
    return encodeRgba(width, height, rgba);
  }
}

/** Redondea para que el fichero no pese de más. */
const short = (value: number, digits = 1000): number => Math.round(value * digits) / digits + 0;

/** Las animaciones de una escena: cómo se mueven los huesos y, de cada material, cómo cambia de dibujo, se corre y se transparenta. */
export interface SceneAnimations {
  readonly joints?: JointAnimation;
  readonly swaps?: ReturnType<typeof readSwaps>;
  readonly scrolls?: ReturnType<typeof readScrolls>;
  readonly fades?: ReturnType<typeof readFades>;
  /** Cuántos fotogramas dura; sin ello, los de los huesos. */
  readonly frames?: number;
}

/** Lee unos cuantos ficheros de animación, cada uno de la clase que sea, y los junta. Duran lo que la de los huesos o, sin ella, lo que la más larga. */
export const readAnimations = (files: readonly Buffer[]): SceneAnimations => files.reduce<SceneAnimations>((all, file) => {
  const kind = file.toString('latin1', 0, 4);
  // Todas dicen cuántos fotogramas tienen en el mismo sitio, detrás de su nombre.
  const frames = all.joints?.frames ?? Math.max(all.frames ?? 1, file.readUInt16LE(firstAnimation(file) + 4));
  if (kind === 'BCA0') {
    const joints = readJointAnimation(file);
    return { ...all, joints, frames: joints.frames };
  }
  if (kind === 'BTP0') return { ...all, frames, swaps: readSwaps(file) };
  return kind === 'BTA0' ? { ...all, frames, scrolls: readScrolls(file) } : { ...all, frames, fades: readFades(file) };
}, {});

/**
 * Prepara una escena para el motor: el modelo con sus animaciones ya calculadas fotograma a fotograma. Los dibujos se añaden a `atlas`, que
 * puede ser el mismo para varias escenas (por eso los suyos se ponen al final, con `atlas.textures`).
 */
export const bakeScene = (file: Buffer, atlas: Atlas, { joints, swaps, scrolls, fades, frames = joints?.frames ?? 1 }: SceneAnimations = {}): Omit<Scene3D, 'textures'> => {
  const set = texturesOf(file);
  /** El número de un dibujo con su paleta. */
  const image = (texture: string | null, palette: string | null): number | null => {
    const painted = texture ? set?.paint(texture, palette) : null;
    return painted ? atlas.add(painted) : null;
  };
  const rest = readModel(file);
  const vertices = rest.triangles.flatMap((t) => t.points);
  // Los huesos, por el orden en que aparecen: cada uno es una matriz, siempre la misma para todos sus vértices.
  const bones = new Map<Matrix, number>();
  for (const { bone } of vertices) if (!bones.has(bone)) bones.set(bone, bones.size);
  // Dónde está cada uno en cada fotograma; si no se mueve, una sola vez.
  const first = [...bones.keys()].map((bone) => vertices.findIndex((v) => v.bone === bone));
  const tracks: number[][] = first.map(() => []);
  for (let frame = 0; frame < frames; frame++) {
    const posed = joints ? readModel(file, (joint, i) => joints.pose(joint, i, frame)) : rest;
    first.forEach((at, i) => tracks[i]?.push(...(posed.triangles[Math.floor(at / 3)]?.points[at % 3]?.bone ?? []).map((v) => short(v))));
  }
  /** Si no cambia en ningún fotograma, basta con el primero. */
  const still = (track: number[], size = 12): number[] => (track.every((v, i) => v === track[i % size]) ? track.slice(0, size) : track);
  const all = Array.from({ length: frames }, (_, i) => i);
  const facing = Object.fromEntries([...rest.facing].flatMap(([bone, how]) => (bones.has(bone) ? [[bones.get(bone), how]] : [])));
  // Los triángulos, por materiales, sin repetir vértices.
  const groups = new Map<Material, { readonly vertices: number[]; readonly faces: number[]; readonly known: Map<string, number> }>();
  for (const { material, points } of rest.triangles) {
    let group = groups.get(material);
    if (!group) groups.set(material, (group = { vertices: [], faces: [], known: new Map() }));
    for (const p of points) {
      const color = p.tint.reduce((sum, c) => sum * 256 + Math.round(c * 255), 0);
      const vertex = [bones.get(p.bone) ?? 0, ...p.local.map((v) => short(v)), short(p.s, 16), short(p.t, 16), color];
      const key = vertex.join();
      let index = group.known.get(key);
      if (index === undefined) {
        group.known.set(key, (index = group.known.size));
        group.vertices.push(...vertex);
      }
      group.faces.push(index);
    }
  }
  const parts = [...groups].map(([m, group]): Scene3DPart => {
    const changes = swaps?.get(m.name)?.flatMap(({ frame, texture, palette }) => {
      const id = image(texture, palette);
      return id === null ? [] : [[frame, id] as const];
    });
    const texture = image(m.texture, m.palette);
    // Lo corrido, en puntos del dibujo; y la transparencia, una por fotograma si cambia.
    const size = texture === null ? undefined : atlas.textures[texture];
    const scroll = scrolls?.has(m.name) && size ? still(all.flatMap((f) => (scrolls.get(m.name)?.(f) ?? []).map((v, i) => short(v * (i ? size.height : size.width), 16))), 2) : [];
    const alphas = still(all.map((f) => short(fades?.get(m.name)?.(f) ?? m.alpha)), 1);
    return {
      texture, ...(changes?.length ? { swaps: changes } : {}), ...(scroll.some((v) => v !== 0) ? { scroll } : {}), alpha: alphas.length === 1 ? (alphas[0] ?? 1) : alphas,
      wrap: (m.repeatS ? 1 : 0) + (m.repeatT ? 2 : 0) + (m.flipS ? 4 : 0) + (m.flipT ? 8 : 0),
      ...(m.front !== m.back ? { hide: m.front ? 'back' : 'front' } as const : {}), vertices: group.vertices, faces: group.faces,
    };
  });
  return { frames, bones: tracks.map((track) => still(track)), parts, ...(Object.keys(facing).length ? { facing } : {}) };
};

/** Junta en una sola varias escenas que se ven a la vez (con la misma lámina). */
export const joinScenes = (scenes: readonly Omit<Scene3D, 'textures'>[]): Omit<Scene3D, 'textures'> => scenes.reduce((a, b) => {
  // Los huesos de la segunda van detrás de los de la primera: sus vértices apuntan ahora ahí.
  const from = a.bones.length;
  const facing = { ...a.facing, ...Object.fromEntries(Object.entries(b.facing ?? {}).map(([bone, how]) => [Number(bone) + from, how])) };
  return {
    frames: Math.max(a.frames, b.frames), bones: [...a.bones, ...b.bones],
    parts: [...a.parts, ...b.parts.map((part) => ({ ...part, vertices: part.vertices.map((v, i) => (i % 7 === 0 ? v + from : v)) }))], ...(Object.keys(facing).length ? { facing } : {}),
  };
});
