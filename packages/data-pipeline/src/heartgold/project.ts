import type { Material, Model, Vertex } from './model';
import type { Texture } from './textures';

/** Un modelo colocado en el mapa: dónde (en unidades, 16 por casilla), a qué tamaño y cómo se pintan sus materiales. */
export interface Placed {
  readonly model: Model;
  readonly at: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
  readonly paint: (material: Material) => Texture | null;
  /** La altura del suelo en ese punto del mapa: solo se sube lo que sobresale de él. */
  readonly ground: (x: number, y: number, z: number) => number;
}

/** Lo que se ve desde arriba, punto por punto. */
export interface View {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
  /** A qué altura está lo que se ve en cada punto (sin nada, -Infinity). */
  readonly level: Float32Array;
  /** Hasta dónde llega hacia abajo, en unidades, lo que se ve en cada punto: dónde pisa de verdad. */
  readonly depth: Float32Array;
}

/** Una vista vacía. */
export const emptyView = (width: number, height: number): View => ({ width, height, rgba: new Uint8Array(width * height * 4), level: new Float32Array(width * height).fill(-Infinity), depth: new Float32Array(width * height) });

/** El punto de la textura en esa coordenada, repetida, en espejo o cortada en el borde. */
const wrap = (v: number, size: number, repeat: boolean, flip: boolean): number => {
  const i = Math.floor(v);
  if (!repeat) return Math.min(size - 1, Math.max(0, i));
  const m = ((i % size) + size) % size;
  return flip && Math.floor(i / size) % 2 !== 0 ? size - 1 - m : m;
};

/**
 * Pinta los modelos como los dibujaría un juego de GBA: sin perspectiva, el suelo de frente y lo que tiene altura subido `rise` puntos por
 * cada unidad (así se ven a la vez los tejados y las fachadas). Cada punto coge un solo punto de la textura, sin suavizar.
 */
export const project = (view: View, placed: readonly Placed[], rise: number): View => {
  const { width, height, rgba, level, depth } = view;
  // Lo translúcido que ya se ha mezclado en cada punto: en la raya que comparten dos triángulos no se mezcla dos veces.
  const mixed = new Int32Array(width * height);
  let layer = 0;
  // Lo que deja ver lo de detrás se pinta después de lo opaco.
  for (const translucent of [false, true]) for (const { model, at, scale, paint, ground } of placed) {
    const layers = new Map<Material, number>();
    for (const { material, points } of model.triangles) {
      let own = layers.get(material);
      if (own === undefined) layers.set(material, (own = ++layer));
      const texture = paint(material);
      if (material.alpha === 0) continue;
      const flat = points.map((p: Vertex) => {
        const [x, y, z] = [p.x * scale[0] + at[0], p.y * scale[1] + at[1], p.z * scale[2] + at[2]];
        return { sx: x, sy: z - (y - ground(x, y, z)) * rise, y, z, s: p.s, t: p.t, tint: p.tint };
      }) as unknown as readonly [Flat, Flat, Flat];
      const [a, b, c] = flat;
      const area = (b.sx - a.sx) * (c.sy - a.sy) - (c.sx - a.sx) * (b.sy - a.sy);
      if (Math.abs(area) < 1e-6) continue;
      const [x0, x1] = [Math.max(0, Math.floor(Math.min(a.sx, b.sx, c.sx))), Math.min(width - 1, Math.ceil(Math.max(a.sx, b.sx, c.sx)))];
      const [y0, y1] = [Math.max(0, Math.floor(Math.min(a.sy, b.sy, c.sy))), Math.min(height - 1, Math.ceil(Math.max(a.sy, b.sy, c.sy)))];
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const [cx, cy] = [px + 0.5, py + 0.5];
        const wb = ((cx - a.sx) * (c.sy - a.sy) - (c.sx - a.sx) * (cy - a.sy)) / area;
        const wc = ((b.sx - a.sx) * (cy - a.sy) - (cx - a.sx) * (b.sy - a.sy)) / area;
        const wa = 1 - wb - wc;
        if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) continue;
        const mix = (f: (v: Flat) => number): number => f(a) * wa + f(b) * wb + f(c) * wc;
        const y = mix((v) => v.y);
        const i = py * width + px;
        if (y < (level[i] ?? 0) - 1e-3) continue;
        let color: readonly number[] = [255, 255, 255, 255];
        if (texture) {
          const u = wrap(mix((v) => v.s) + 1e-3, texture.width, material.repeatS, material.flipS);
          const v = wrap(mix((q) => q.t) + 1e-3, texture.height, material.repeatT, material.flipT);
          const from = (v * texture.width + u) * 4;
          color = [texture.rgba[from] ?? 0, texture.rgba[from + 1] ?? 0, texture.rgba[from + 2] ?? 0, texture.rgba[from + 3] ?? 0];
        }
        const alpha = ((color[3] ?? 0) / 255) * material.alpha;
        if (alpha < 0.05 || (alpha < 0.97) !== translucent || (translucent && mixed[i] === own)) continue;
        mixed[i] = own;
        for (let k = 0; k < 3; k++) {
          const tinted = (color[k] ?? 0) * mix((v) => v.tint[k] ?? 1);
          rgba[i * 4 + k] = Math.round(tinted * alpha + (rgba[i * 4 + k] ?? 0) * (1 - alpha));
        }
        rgba[i * 4 + 3] = 255;
        if (!translucent) {
          level[i] = y;
          depth[i] = mix((v) => v.z);
        }
      }
    }
  }
  return view;
};

/** Un vértice ya llevado a la pantalla. */
interface Flat {
  readonly sx: number;
  readonly sy: number;
  readonly y: number;
  readonly z: number;
  readonly s: number;
  readonly t: number;
  readonly tint: readonly [number, number, number];
}
