/** Un trozo de suelo plano o en cuesta: de dónde a dónde llega (en unidades desde el centro del trozo) y su altura en cada punto. */
export interface Plate {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly heightAt: (x: number, z: number) => number;
}

/** Un adorno o un edificio puesto en el trozo. */
export interface Building {
  readonly id: number;
  readonly at: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
}

/** Un trozo de mapa de 32×32 casillas (land_data). */
export interface Land {
  /** Por casillas: qué es (`behavior`) y si deja pasar. */
  readonly behaviors: Uint8Array;
  readonly blocked: readonly boolean[];
  readonly buildings: readonly Building[];
  /** El modelo del terreno (BMD0). */
  readonly model: Buffer;
  readonly plates: readonly Plate[];
}

/** Casillas por lado de un trozo. */
export const LAND_SIZE = 32;
/** Unidades del modelo por casilla. */
export const UNITS = 16;

/** Un número de coma fija de 32 bits (12 de decimales). */
const fx = (data: Buffer, at: number): number => data.readInt32LE(at) / 4096;

/** Las placas de suelo (BDHC). */
const readPlates = (data: Buffer): Plate[] => {
  if (data.toString('latin1', 0, 4) !== 'BDHC') return [];
  const [points, normals, heights, plates] = [4, 6, 8, 10].map((o) => data.readUInt16LE(o)) as [number, number, number, number];
  const normalsAt = 16 + points * 8;
  const heightsAt = normalsAt + normals * 12;
  const platesAt = heightsAt + heights * 4;
  return Array.from({ length: plates }, (_, i) => {
    const [a, b, n, h] = [0, 2, 4, 6].map((o) => data.readUInt16LE(platesAt + i * 8 + o)) as [number, number, number, number];
    const [ax, az, bx, bz] = [fx(data, 16 + a * 8), fx(data, 20 + a * 8), fx(data, 16 + b * 8), fx(data, 20 + b * 8)];
    const [nx, ny, nz] = [0, 4, 8].map((o) => fx(data, normalsAt + n * 12 + o)) as [number, number, number];
    const d = fx(data, heightsAt + h * 4);
    return { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz), heightAt: (x, z) => -(nx * x + nz * z + d) / (ny || 1) };
  });
};

/** Lee un trozo de mapa. */
export const readLand = (data: Buffer): Land => {
  const [permissions, buildings, model] = [0, 4, 8].map((o) => data.readUInt32LE(o)) as [number, number, number];
  const start = 20 + data.readUInt16LE(18);
  const list = start + permissions;
  return {
    behaviors: Uint8Array.from({ length: LAND_SIZE ** 2 }, (_, i) => data[start + i * 2] ?? 0),
    blocked: Array.from({ length: LAND_SIZE ** 2 }, (_, i) => ((data[start + i * 2 + 1] ?? 0) & 0x80) !== 0),
    buildings: Array.from({ length: Math.floor(buildings / 48) }, (_, i) => {
      const at = list + i * 48;
      const three = (o: number): readonly [number, number, number] => [fx(data, at + o), fx(data, at + o + 4), fx(data, at + o + 8)];
      return { id: data.readUInt32LE(at), at: three(4), scale: three(28) };
    }),
    model: data.subarray(list + buildings, list + buildings + model),
    plates: readPlates(data.subarray(list + buildings + model)),
  };
};

/**
 * Dónde se ve algo colgado de la pared del piso de arriba. Esa pared se pinta colgando del borde del piso, así que lo suyo se lleva a su plano y se mide desde
 * la altura del piso. `null`: detrás, a menos de dos casillas, no hay ningún piso más alto.
 */
export const onWall = (plates: readonly Plate[], x: number, y: number, z: number): { readonly z: number; readonly ground: number } | null => {
  const own = groundUnder(plates, x, y, z) ?? y;
  // Los trozos de suelo de justo detrás que están más altos que el suyo; el de borde más cercano.
  const behind = plates.filter((p) => x >= p.x0 && x <= p.x1 && p.z1 <= z && z - p.z1 < 2 * UNITS && p.heightAt(x, p.z1) > own + 1).sort((a, b) => b.z1 - a.z1)[0];
  return behind ? { z: behind.z1, ground: behind.heightAt(x, behind.z1) } : null;
};

/**
 * La altura del suelo sobre el que está algo a la altura `y`: la placa más alta que no lo tapa y, si todas lo tapan, la más baja. Fuera de las
 * placas vale la más cercana, para lo que asoma por el borde del trozo. Sin placas, `null`.
 */
export const groundUnder = (plates: readonly Plate[], x: number, y: number, z: number): number | null => {
  let near = Infinity;
  let heights: number[] = [];
  for (const p of plates) {
    const [px, pz] = [Math.min(p.x1, Math.max(p.x0, x)), Math.min(p.z1, Math.max(p.z0, z))];
    const away = Math.max(Math.abs(px - x), Math.abs(pz - z));
    if (away > near + 0.01) continue;
    if (away < near - 0.01) heights = [];
    near = Math.min(near, away);
    heights.push(p.heightAt(px, pz));
  }
  if (heights.length === 0) return null;
  const under = heights.filter((h) => h <= y + 1);
  return under.length > 0 ? Math.max(...under) : Math.min(...heights);
};
