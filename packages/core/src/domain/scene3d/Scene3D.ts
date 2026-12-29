/** Un dibujo de la lámina: dónde está y cuánto mide. */
export interface Scene3DTexture {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Un trozo de la escena con un solo material. */
export interface Scene3DPart {
  /** El dibujo (índice de `textures`), o `null` si es de color liso. */
  readonly texture: number | null;
  /** Desde qué fotograma lleva cada dibujo, si va cambiando. */
  readonly swaps?: readonly (readonly [frame: number, texture: number])[];
  /** Cuánto se corre el dibujo en cada fotograma, en puntos: `s` y `t` seguidos. */
  readonly scroll?: readonly number[];
  /** De 0 a 1; si cambia, una por fotograma. */
  readonly alpha: number | readonly number[];
  /** Cómo sigue el dibujo por los lados: repetido (1, 2) y en espejo (4, 8), en horizontal y en vertical. */
  readonly wrap: number;
  /** Qué caras no se pintan: las de atrás (`back`), las de delante (`front`) o todas valen. */
  readonly hide?: 'back' | 'front';
  /** Los vértices, de siete en siete: el hueso que los mueve, `x`, `y`, `z`, `s`, `t` y el color (0xRRGGBB). */
  readonly vertices: readonly number[];
  /** Los triángulos, de tres en tres vértices. */
  readonly faces: readonly number[];
}

/** Una escena en 3D ya preparada, para pintarla en la pantalla de una consola pequeña. */
export interface Scene3D {
  readonly frames: number;
  readonly textures: readonly Scene3DTexture[];
  /** Los huesos: doce números (tres filas de giro y escala con su traslado) o, si se mueven, doce por fotograma. */
  readonly bones: readonly (readonly number[])[];
  readonly parts: readonly Scene3DPart[];
  /** Los huesos que miran siempre a la cámara, por su número: del todo (`all`) o girando solo sobre su eje de arriba abajo (`y`). */
  readonly facing?: Readonly<Record<number, 'all' | 'y'>>;
}

/** Desde dónde se mira. */
export interface Camera3D {
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
  /** La mitad del ángulo que se ve de arriba abajo, en radianes. */
  readonly halfAngle: number;
  /** Lo más cerca que se pinta. */
  readonly near: number;
  /** Cuántos puntos de alto ocupa ese ángulo. Sin ello, el alto de la pantalla. */
  readonly span?: number;
}

/** Una imagen de cuatro bytes por punto. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
}

type Vec = readonly [number, number, number];
/** Lo que va de `b` a `a`. */
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** El vector perpendicular a los dos. */
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** El producto escalar: cuánto apuntan hacia el mismo lado. */
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** El mismo vector, de largo 1. */
const unit = (a: Vec): Vec => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** La posición de una cámara que mira a un punto desde esa distancia, girada `pitch` hacia abajo (negativo) y `yaw` de lado. */
export const orbit = (target: Vec, distance: number, pitch: number, yaw: number): Vec => [
  target[0] + Math.sin(yaw) * distance * Math.cos(pitch), target[1] + Math.sin(-pitch) * distance, target[2] + Math.cos(yaw) * distance * Math.cos(pitch),
];

/** Un vértice visto desde la cámara: a los lados, hacia arriba y a qué distancia; y lo que le toca del dibujo y del color. */
type Seen = readonly [x: number, y: number, depth: number, s: number, t: number, r: number, g: number, b: number];

/** Lo que vale una lista de un número por fotograma (o de varios) en uno; pasado el último, se queda en él. */
const atFrame = (list: readonly number[], size: number, frame: number): number => Math.min(Math.floor(list.length / size) - 1, Math.max(0, frame)) * size;

/** El punto del dibujo que toca en esa coordenada. */
const wrapped = (v: number, size: number, repeat: boolean, mirror: boolean): number => {
  const i = Math.floor(v);
  if (!repeat) return i < 0 ? 0 : i >= size ? size - 1 : i;
  const m = ((i % size) + size) % size;
  return mirror && Math.floor(i / size) % 2 !== 0 ? size - 1 - m : m;
};

/** Lo cerca que hay que estar de un lado para estar en él. */
const EDGE = 1e-9;
/** De los dos triángulos que comparten un lado, ¿es de este? El lado va en un sentido en cada uno. */
const owns = (dx: number, dy: number, area: number): boolean => (area > 0 ? dy > 0 || (dy === 0 && dx > 0) : dy < 0 || (dy === 0 && dx < 0));

/** Corta un polígono por el plano de cerca. */
const clipped = (points: readonly Seen[], near: number): Seen[] => {
  if (points.every((p) => p[2] >= near)) return [...points];
  const out: Seen[] = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length] as Seen;
    if (a[2] >= near) out.push(a);
    // El lado que cruza el plano se parte justo ahí.
    if (a[2] >= near !== b[2] >= near) {
      const k = (near - a[2]) / (b[2] - a[2]);
      out.push(a.map((v, n) => v + ((b[n] as number) - v) * k) as unknown as Seen);
    }
  });
  return out;
};

/**
 * Pinta un fotograma de la escena encima de lo que haya en `screen`, sin suavizar y con los 32 tonos por color de GBA. Lo translúcido va al
 * final. `depth`: la distancia de lo pintado en cada punto, para juntar varias escenas; sin ella, se empieza de cero.
 */
export const drawScene3D = (screen: Pixels, scene: Scene3D, atlas: Pixels, camera: Camera3D, frame: number, depth: Float32Array = new Float32Array(screen.width * screen.height).fill(Infinity)): void => {
  const { width, height, data } = screen;
  // Los ejes de la cámara: hacia dónde mira, su derecha y su arriba.
  const ahead = unit(minus(camera.to, camera.from));
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  const zoom = (camera.span ?? height) / 2 / Math.tan(camera.halfAngle);
  // Cada hueso, ya visto desde la cámara: a su derecha, hacia arriba y hacia delante.
  const views = scene.bones.map((list, bone) => {
    const from = atFrame(list, 12, frame);
    const facing = scene.facing?.[bone];
    /** Un número del hueso; si mira a la cámara, su giro es el de ella (y se queda con su tamaño). */
    const m = (r: number, c: number): number => {
      if (!facing || c === 3 || (facing === 'y' && c === 1)) return list[from + r * 4 + c] as number;
      const size = Math.hypot(list[from + c] as number, list[from + 4 + c] as number, list[from + 8 + c] as number);
      return size * ([right, up, [-ahead[0], -ahead[1], -ahead[2]]][c] as Vec)[r as 0 | 1 | 2];
    };
    return [right, up, ahead].flatMap((axis) => [0, 1, 2, 3].map((c) => axis[0] * m(0, c) + axis[1] * m(1, c) + axis[2] * m(2, c) - (c === 3 ? dot(axis, camera.from) : 0)));
  });
  /** Lo que se reparte por el triángulo que se está pintando: seis cosas, cada una con lo que vale y lo que cambia a lo ancho y a lo alto. */
  const plane = new Float64Array(18);
  // Cada trozo, con su dibujo y su transparencia de ahora y sus vértices vistos desde la cámara.
  const parts = scene.parts.map((part) => {
    const id = part.swaps?.filter(([at]) => at <= frame).at(-1)?.[1] ?? part.texture;
    const slide = part.scroll ? part.scroll.slice(atFrame(part.scroll, 2, frame)) : [];
    const seen: Seen[] = [];
    const [slideS, slideT] = [slide[0] ?? 0, slide[1] ?? 0];
    const v = part.vertices as number[];
    for (let i = 0; i < v.length; i += 7) {
      const [m, x, y, z, color] = [views[v[i] as number] as number[], v[i + 1] as number, v[i + 2] as number, v[i + 3] as number, v[i + 6] as number];
      const row = (r: number): number => (m[r] as number) * x + (m[r + 1] as number) * y + (m[r + 2] as number) * z + (m[r + 3] as number);
      seen.push([row(0), row(4), row(8), (v[i + 4] as number) + slideS, (v[i + 5] as number) + slideT, (color >> 16) & 255, (color >> 8) & 255, color & 255]);
    }
    const alpha = typeof part.alpha === 'number' ? part.alpha : (part.alpha[atFrame(part.alpha, 1, frame)] ?? 1);
    return { part, seen, alpha, texture: id === null ? null : (scene.textures[id] ?? null) };
  });
  for (const translucent of [false, true]) for (const { part, seen, alpha, texture } of parts) {
    if (alpha <= 0) continue;
    for (let f = 0; f < part.faces.length; f += 3) {
      const polygon = clipped([0, 1, 2].map((k) => seen[part.faces[f + k] as number] as Seen), camera.near);
      // En la pantalla: `x`, `y` y lo demás dividido por la distancia, que es lo que se reparte por igual.
      const flat = polygon.map((p) => [width / 2 + (p[0] / p[2]) * zoom, height / 2 - (p[1] / p[2]) * zoom, 1 / p[2], ...p.slice(3).map((v) => v / p[2])] as number[]);
      for (let n = 1; n + 1 < flat.length; n++) triangle(flat[0] as number[], flat[n] as number[], flat[n + 1] as number[], part, alpha, texture, translucent);
    }
  }

  /** Un triángulo ya en la pantalla, punto por punto. */
  function triangle(a: readonly number[], b: readonly number[], c: readonly number[], part: Scene3DPart, alpha: number, texture: Scene3DTexture | null, translucent: boolean): void {
    const [ax, ay, bx, by, cx, cy] = [a[0], a[1], b[0], b[1], c[0], c[1]] as [number, number, number, number, number, number];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    // Vista de frente, una cara da la vuelta al revés que las agujas del reloj (aquí la `y` va hacia abajo).
    if (Math.abs(area) < 1e-9 || (part.hide === 'back' && area > 0) || (part.hide === 'front' && area < 0)) return;
    const [x0, x1] = [Math.max(0, Math.floor(Math.min(ax, bx, cx))), Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)))];
    const [y0, y1] = [Math.max(0, Math.floor(Math.min(ay, by, cy))), Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)))];
    // Lo que se reparte por el triángulo (la distancia, el dibujo y el color): cuánto vale en la esquina y cuánto cambia por punto.
    const [bdx, bdy, cdx, cdy] = [(cy - ay) / area, -(cx - ax) / area, -(by - ay) / area, (bx - ax) / area];
    for (let n = 0; n < 6; n++) {
      const [va, vb, vc] = [a[n + 2] as number, b[n + 2] as number, c[n + 2] as number];
      const [dx, dy] = [(vb - va) * bdx + (vc - va) * cdx, (vb - va) * bdy + (vc - va) * cdy];
      plane[n * 3] = va + dx * (x0 + 0.5 - ax) + dy * (y0 + 0.5 - ay);
      plane[n * 3 + 1] = dx;
      plane[n * 3 + 2] = dy;
    }
    const [ownsA, ownsB, ownsC] = [owns(cx - bx, cy - by, area), owns(ax - cx, ay - cy, area), owns(bx - ax, by - ay, area)];
    const [repeatS, repeatT, mirrorS, mirrorT] = [1, 2, 4, 8].map((bit) => (part.wrap & bit) !== 0) as [boolean, boolean, boolean, boolean];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax;
      const py = y + 0.5 - ay;
      const wb = px * bdx + py * bdy;
      const wc = px * cdx + py * cdy;
      const wa = 1 - wb - wc;
      if (wa < -EDGE || wb < -EDGE || wc < -EDGE) continue;
      // La raya que comparten dos triángulos, si deja ver lo de detrás, es solo de uno: si no, se mezclaría dos veces.
      if (translucent && ((wa < EDGE && !ownsA) || (wb < EDGE && !ownsB) || (wc < EDGE && !ownsC))) continue;
      // Lo que vale aquí cada cosa: su valor en la esquina más lo que cambia hasta este punto.
      const across = x - x0;
      const down = y - y0;
      const away = 1 / ((plane[0] as number) + (plane[1] as number) * across + (plane[2] as number) * down);
      const i = y * width + x;
      if (away > (depth[i] as number)) continue;
      // El color del dibujo, o blanco si no lleva.
      let r = 255;
      let g = 255;
      let bl = 255;
      let opacity = alpha;
      if (texture) {
        const u = wrapped(((plane[3] as number) + (plane[4] as number) * across + (plane[5] as number) * down) * away, texture.width, repeatS, mirrorS);
        const v = wrapped(((plane[6] as number) + (plane[7] as number) * across + (plane[8] as number) * down) * away, texture.height, repeatT, mirrorT);
        const from = ((texture.y + v) * atlas.width + texture.x + u) * 4;
        r = atlas.data[from] as number;
        g = atlas.data[from + 1] as number;
        bl = atlas.data[from + 2] as number;
        opacity *= (atlas.data[from + 3] as number) / 255;
      }
      if (opacity < 0.03 || opacity < 0.97 !== translucent) continue;
      // Teñido, mezclado con lo de detrás y redondeado a los tonos de GBA.
      const old = (data[i * 4 + 3] as number) / 255;
      const weight = opacity / (opacity + old * (1 - opacity));
      for (let k = 0; k < 3; k++) {
        const n = (3 + k) * 3;
        const tint = ((plane[n] as number) + (plane[n + 1] as number) * across + (plane[n + 2] as number) * down) * away;
        const mixed = (((k === 0 ? r : k === 1 ? g : bl) * tint) / 255) * weight + (data[i * 4 + k] as number) * (1 - weight);
        data[i * 4 + k] = Math.round((mixed >> 3) * (255 / 31));
      }
      data[i * 4 + 3] = Math.round((opacity + old * (1 - opacity)) * 255);
      if (!translucent) depth[i] = away;
    }
  }
};
