import type { Material, Model, Vertex } from './model';
import type { Texture } from './textures';
import { Recipes } from './waves';

/** Un modelo colocado en el mapa: dónde (en unidades, 16 por casilla), a qué tamaño y cómo se pintan sus materiales. */
export interface Placed {
  readonly model: Model;
  readonly at: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
  readonly paint: (material: Material) => Texture | null;
  /** La altura del suelo en ese punto del mapa: solo se sube lo que sobresale de él. */
  readonly ground: (x: number, y: number, z: number) => number;
  /** Está delante de la pared que tiene detrás, aunque la pared sea más alta: desde esta altura para arriba se pinta por encima de ella. */
  readonly front?: number;
  /** Las piezas que se suben enteras para no deformarse (pieces.ts): desde qué altura, en ese punto del modelo. */
  readonly pieces?: ReadonlyMap<Model['triangles'][number], (x: number, z: number) => number>;
}

/** Lo que se suma a la altura de lo que está delante, solo para decidir qué tapa a qué: más que cualquier pared. */
const FRONT = 1000;

/** Lo que se ve desde arriba, punto por punto. */
export interface View {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
  /** A qué altura está lo que se ve en cada punto (sin nada, -Infinity). */
  readonly level: Float32Array;
  /** Hasta dónde llega hacia abajo, en unidades, lo que se ve en cada punto: dónde pisa de verdad. */
  readonly depth: Float32Array;
  /** De lo que se mueve, su receta (0: no se mueve). */
  readonly moving: Int32Array;
  readonly recipes: Recipes;
}

/** Una vista vacía. `recipes`: las de otra, para poder copiar trozos entre las dos. */
export const emptyView = (width: number, height: number, recipes = new Recipes()): View => ({ width, height, rgba: new Uint8Array(width * height * 4), level: new Float32Array(width * height).fill(-Infinity), depth: new Float32Array(width * height), moving: new Int32Array(width * height), recipes });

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
  const { width, height, rgba, level, depth, moving, recipes } = view;
  // Lo translúcido que ya se ha mezclado en cada punto: en la raya que comparten dos triángulos no se mezcla dos veces.
  const mixed = new Int32Array(width * height);
  let layer = 0;
  // Lo que deja ver lo de detrás se pinta después de lo opaco.
  for (const translucent of [false, true]) for (const { model, at, scale, paint, ground, front, pieces } of placed) {
    const layers = new Map<Material, number>();
    for (const triangle of model.triangles) {
      const { material, points } = triangle;
      const piece = pieces?.get(triangle);
      let own = layers.get(material);
      if (own === undefined) layers.set(material, (own = ++layer));
      const texture = paint(material);
      if (material.alpha === 0) continue;
      const flat = points.map((p: Vertex) => {
        const [x, y, z] = [p.x * scale[0] + at[0], p.y * scale[1] + at[1], p.z * scale[2] + at[2]];
        return { sx: x, sy: z - (y - (piece ? piece(p.x, p.z) : ground(x, y, z))) * rise, y, z, s: p.s, t: p.t, tint: p.tint };
      }) as unknown as readonly [Flat, Flat, Flat];
      const [a, b, c] = flat;
      const area = (b.sx - a.sx) * (c.sy - a.sy) - (c.sx - a.sx) * (b.sy - a.sy);
      if (Math.abs(area) < 1e-6) continue;
      const [edgeS, edgeT] = [Math.max(a.s, b.s, c.s) - 1e-3, Math.max(a.t, b.t, c.t) - 1e-3];
      const [x0, x1] = [Math.max(0, Math.floor(Math.min(a.sx, b.sx, c.sx))), Math.min(width - 1, Math.ceil(Math.max(a.sx, b.sx, c.sx)))];
      const [y0, y1] = [Math.max(0, Math.floor(Math.min(a.sy, b.sy, c.sy))), Math.min(height - 1, Math.ceil(Math.max(a.sy, b.sy, c.sy)))];
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const [cx, cy] = [px + 0.5, py + 0.5];
        const wb = ((cx - a.sx) * (c.sy - a.sy) - (c.sx - a.sx) * (cy - a.sy)) / area;
        const wc = ((b.sx - a.sx) * (cy - a.sy) - (cx - a.sx) * (b.sy - a.sy)) / area;
        const wa = 1 - wb - wc;
        if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) continue;
        const mix = (f: (v: Flat) => number): number => f(a) * wa + f(b) * wb + f(c) * wc;
        const high = mix((v) => v.y);
        const i = py * width + px;
        const y = front !== undefined && high >= front ? high + FRONT : high;
        if (y < (level[i] ?? 0) - 1e-3) continue;
        let color: readonly number[] = [255, 255, 255, 255];
        let frames: readonly (readonly number[])[] | null = null;
        if (texture) {
          // Sin salirse del trozo de textura del triángulo: en su borde se vería el otro extremo.
          const u = wrap(Math.min(mix((v) => v.s) + 1e-3, edgeS), texture.width, material.repeatS, material.flipS);
          const v = wrap(Math.min(mix((q) => q.t) + 1e-3, edgeT), texture.height, material.repeatT, material.flipT);
          const from = (v * texture.width + u) * 4;
          color = [texture.rgba[from] ?? 0, texture.rgba[from + 1] ?? 0, texture.rgba[from + 2] ?? 0, texture.rgba[from + 3] ?? 0];
          // El mismo punto en todos sus dibujos, si se mueve.
          frames = texture.moving?.frames.map((f) => [0, 1, 2, 3].map((k) => f.rgba[from + k] ?? 0)) ?? null;
        }
        const alpha = ((color[3] ?? 0) / 255) * material.alpha;
        // Lo que en algún momento deja ver lo de detrás se pinta con lo translúcido.
        const alphas = frames?.map((f) => ((f[3] ?? 0) / 255) * material.alpha) ?? [alpha];
        if (alphas.every((v) => v < 0.05) || alphas.some((v) => v < 0.97) !== translucent || (translucent && mixed[i] === own)) continue;
        mixed[i] = own;
        const tint = [0, 1, 2].map((k) => mix((v) => v.tint[k] ?? 1));
        // La receta: lo que se mueve, encima de lo que había; y lo quieto, si deja ver algo que se mueve. Lo que lo tapa del todo la quita.
        const before = translucent ? (moving[i] ?? 0) : 0;
        const under = translucent ? [rgba[i * 4] ?? 0, rgba[i * 4 + 1] ?? 0, rgba[i * 4 + 2] ?? 0] : [0, 0, 0];
        moving[i] = !frames && !before ? 0 : recipes.add(before, under, frames ? (texture?.moving ?? null) : null, (frames ?? [color]).map((f, n) => [...tint.map((t, k) => Math.round((f[k] ?? 0) * t)), alphas[n] ?? 0]));
        for (let k = 0; k < 3; k++) rgba[i * 4 + k] = Math.round((color[k] ?? 0) * (tint[k] ?? 1) * alpha + (rgba[i * 4 + k] ?? 0) * (1 - alpha));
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
