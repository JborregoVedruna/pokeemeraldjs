/** Los adornos del mapa que se mueven aparte: cada uno pintado por su cuenta, en la postura que toque de su animación. */
import type { Material, Model, Vertex } from './model';
import { readModel } from './model';
import { emptyView, project } from './project';
import { readAnimations, type SceneAnimations } from './scene3d';
import type { HeartGoldSource } from './source';
import type { Texture, TextureSet } from './textures';

/** Los adornos que mueven los guiones: el mapa se dibuja sin ellos (ver machines.ts). */
export const MACHINE_PROPS: ReadonlySet<number> = new Set([115, 116, 117, 122, 173, 175, 199, 200]);

/** Lo de curar de los Centros Pokémon: la bandeja donde se ponen las bolas y la pantalla de la pared. */
export const HEALING = { tray: 0x24, screen: 0x25 } as const;
/** Lo mismo, para mirar si un adorno es de esos: si detrás tienen la pared del piso de arriba, se pintan por encima de ella. */
export const HEALING_PROPS: ReadonlySet<number> = new Set(Object.values(HEALING));

/** Cómo se pinta uno: sus animaciones y el fotograma, cuántos cuartos de vuelta lleva y a qué tamaño. */
export interface PropPose {
  readonly animations?: readonly Buffer[];
  readonly frame?: number;
  readonly turn?: number;
  readonly scale?: number;
  /** Que las sombras y demás se queden translúcidas donde no tienen nada detrás; si no, salen macizas. */
  readonly soft?: boolean;
}

/** Un dibujo recortado: sus puntos y dónde cae su esquina respecto al sitio del adorno. */
export interface PropDrawing {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

/** Lo que mide el lienzo en el que se pintan: cabe el más grande con su sitio en el centro. */
const CANVAS = 512;
/** Cuántas animaciones puede tener cada uno en su lista, y dónde empiezan (`MapPropAnimListFile`). */
const LIST = { count: 4, at: 8 } as const;
const NONE = 0xffffffff;
/** Desde qué opacidad se da un material por macizo (como en project.ts). */
const SOLID = 0.97;

/** Las animaciones de un adorno de dentro de los edificios. */
export const propAnimations = (source: HeartGoldSource, id: number): Buffer[] => animationsIn(source, 'a/1/0/8', id);

/** Las animaciones de un adorno, según la lista que toque: la de los de dentro o la de los de fuera. */
export const animationsIn = (source: HeartGoldSource, lists: string, id: number): Buffer[] => {
  const list = source.narc(lists)[id];
  if (!list) return [];
  const files = source.narc('a/1/0/6');
  return Array.from({ length: LIST.count }, (_, i) => list.readUInt32LE(LIST.at + i * 4)).flatMap((n) => (n === NONE || !files[n] ? [] : [files[n]]));
};

/** Gira un punto `angle` radianes, en el sentido de las agujas del reloj visto desde arriba, y lo lleva a su tamaño. */
const turned = (p: Vertex, angle: number, scale: number): Vertex => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return { ...p, x: (p.x * cos - p.z * sin) * scale, y: p.y * scale, z: (p.x * sin + p.z * cos) * scale };
};

/** El modelo en un fotograma de sus animaciones. */
const posed = (file: Buffer, { joints }: SceneAnimations, frame: number, turn: number, scale: number): Model => {
  const model = readModel(file, joints ? (joint, i) => joints.pose(joint, i, frame) : undefined);
  const angle = (turn * Math.PI) / 2;
  return { ...model, triangles: model.triangles.map((t) => ({ ...t, points: t.points.map((p) => turned(p, angle, scale)) as unknown as typeof t.points })) };
};

/** El dibujo que lleva un material en un fotograma, corrido lo que toque. */
const dressed = (set: TextureSet, { swaps, scrolls }: SceneAnimations, frame: number) => (material: Material): Texture | null => {
  const swap = swaps?.get(material.name)?.filter((s) => s.frame <= frame).at(-1);
  const texture = swap?.texture ?? material.texture;
  const painted = texture ? set.paint(texture, swap?.palette ?? material.palette) : null;
  const slide = scrolls?.get(material.name)?.(frame);
  if (!painted || !slide) return painted;
  // Corrido: cada punto sale de otro sitio de la misma textura, que se repite.
  const { width, height, rgba } = painted;
  const [dx, dy] = [Math.round(slide[0] * width), Math.round(slide[1] * height)];
  const moved = new Uint8Array(rgba.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = ((((y + dy) % height) + height) % height) * width + ((((x + dx) % width) + width) % width);
    moved.set(rgba.subarray(from * 4, from * 4 + 4), (y * width + x) * 4);
  }
  return { width, height, rgba: moved };
};

/** Recorta lo que se ve de un lienzo; `null` si no se ve nada. */
const cropped = (rgba: Uint8Array, size: number): PropDrawing | null => {
  let [left, top, right, bottom] = [size, size, -1, -1];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (rgba[(y * size + x) * 4 + 3]) {
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  }
  if (right < 0) return null;
  const [width, height] = [right - left + 1, bottom - top + 1];
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) out.set(rgba.subarray(((top + y) * size + left) * 4, ((top + y) * size + left + width) * 4), y * width * 4);
  return { x: left - size / 2, y: top - size / 2, width, height, rgba: out };
};

/** Pinta un adorno como lo dibujaría un juego de GBA (`rise`: cuánto sube en pantalla cada unidad de altura). */
export const drawProp = (file: Buffer, set: TextureSet, rise: number, { animations: files = [], frame = 0, turn = 0, scale = 1, soft = false }: PropPose = {}): PropDrawing | null => {
  const animations = readAnimations(files);
  const model = posed(file, animations, frame, turn, scale);
  // Lo transparente de cada material en ese fotograma: se cambia en el material, que es lo que mira quien pinta.
  const fades = new Map<Material, Material>();
  const triangles = model.triangles.map((t) => {
    const fade = animations.fades?.get(t.material.name);
    if (!fade) return t;
    if (!fades.has(t.material)) fades.set(t.material, { ...t.material, alpha: fade(frame) });
    return { ...t, material: fades.get(t.material) ?? t.material };
  });
  const paint = (shown: typeof triangles): Uint8Array => project(
    emptyView(CANVAS, CANVAS), [{ model: { ...model, triangles: shown }, at: [CANVAS / 2, 0, CANVAS / 2], scale: [1, 1, 1], paint: dressed(set, animations, frame), ground: () => 0 }], rise,
  ).rgba;
  const whole = paint(triangles);
  const veils = soft ? triangles.filter((t) => t.material.alpha < SOLID) : [];
  if (veils.length === 0) return cropped(whole, CANVAS);
  // Donde solo hay algo translúcido, se queda translúcido: se compara con el mismo dibujo sin ello.
  const solid = paint(triangles.filter((t) => t.material.alpha >= SOLID));
  const alpha = Math.round(Math.max(...veils.map((t) => t.material.alpha)) * 255);
  for (let i = 3; i < whole.length; i += 4) if (whole[i] && !solid[i]) whole[i] = alpha;
  return cropped(whole, CANVAS);
};

/** Junta varios dibujos en una lámina, uno al lado de otro y todos con la misma esquina. */
export const propSheet = (drawings: readonly (PropDrawing | null)[]): { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly sheet: { readonly width: number; readonly height: number; readonly rgba: Uint8Array } } => {
  const seen = drawings.filter((d): d is PropDrawing => d !== null);
  const [x, y] = [Math.min(...seen.map((d) => d.x)), Math.min(...seen.map((d) => d.y))];
  const [width, height] = [Math.max(...seen.map((d) => d.x + d.width)) - x, Math.max(...seen.map((d) => d.y + d.height)) - y];
  // En filas de ocho, para que ninguna lámina sea demasiado ancha.
  const columns = Math.min(8, drawings.length);
  const sheet = { width: width * columns, height: height * Math.ceil(drawings.length / columns), rgba: new Uint8Array(0) };
  sheet.rgba = new Uint8Array(sheet.width * sheet.height * 4);
  drawings.forEach((d, i) => {
    if (!d) return;
    const [left, top] = [(i % columns) * width + d.x - x, Math.floor(i / columns) * height + d.y - y];
    for (let row = 0; row < d.height; row++) sheet.rgba.set(d.rgba.subarray(row * d.width * 4, (row + 1) * d.width * 4), ((top + row) * sheet.width + left) * 4);
  });
  return { x, y, width, height, sheet };
};
