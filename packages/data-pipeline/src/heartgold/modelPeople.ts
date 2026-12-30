/** Los «personajes» que en el original son un modelo en 3D y no un dibujo: compuertas, puertas, cajas… (`field/map_object_model_list.c`). */
import { drawProp, type PropDrawing } from './props';
import type { HeartGoldSource } from './source';
import { texturesOf, type Texture } from './textures';

/** Dónde está la lista, y el paquete con los modelos (`FieldEffectManager`). */
const [LIST, MODELS] = ['src/field/map_object_model_list.c', 'a/1/0/3'] as const;
/** Cuánto sube en pantalla cada unidad de altura (como en scenery.ts). */
const RISE = 0.75;
/** Del centro de una casilla a su borde de abajo, que es donde van los pies. */
const HALF = 8;

/** Uno ya pintado: el dibujo de una postura y cuánto baja de los pies. */
export interface ModelPerson {
  readonly frame: Texture;
  readonly sink: number;
}

/** Pone el dibujo en un cuadro con el sitio del personaje en el centro, que es por donde lo coloca el motor. */
export const framed = ({ x, y, width, height, rgba }: PropDrawing): ModelPerson => {
  // A los lados, lo que sobresalga más de los dos; por abajo, hasta los pies o hasta donde llegue.
  const half = Math.max(-x, x + width);
  const sink = Math.max(0, y + height - HALF);
  const frame: Texture = { width: half * 2, height: Math.max(HALF - y, height), rgba: new Uint8Array(half * 2 * Math.max(HALF - y, height) * 4) };
  for (let row = 0; row < height; row++) frame.rgba.set(rgba.subarray(row * width * 4, (row + 1) * width * 4), (row * frame.width + half + x) * 4);
  return { frame, sink };
};

/** Los que hay, por su nombre (`SPRITE_GATE_LEFT` es `gate_left`). */
export const readModelPeople = (source: HeartGoldSource): ReadonlyMap<string, ModelPerson> => {
  if (!source.exists(LIST)) return new Map();
  // La lista va por el número de cada `SPRITE_*`.
  const names = new Map([...source.constants('include/constants/sprites.h')].filter(([name]) => name.startsWith('SPRITE_')).map(([name, n]) => [n, name.replace('SPRITE_', '').toLowerCase()]));
  const body = /sMapObjectModelFiles\[\d*\] = \{([\s\S]*?)\n\};/.exec(source.text(LIST))?.[1] ?? '';
  return new Map([...body.matchAll(/\{\s*(\w+),\s*(\w+)\s*\}/g)].flatMap((m) => {
    const [name, file] = [names.get(Number(m[1])), source.narc(MODELS)[Number(m[2])]];
    const set = file ? texturesOf(file) : null;
    const drawing = file && set ? drawProp(file, set, RISE, { soft: true }) : null;
    return name && drawing ? [[name, framed(drawing)] as const] : [];
  }));
};
