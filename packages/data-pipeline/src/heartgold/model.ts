import { readDictionary } from './narc';

/** Un vértice: dónde está (en unidades del modelo; 16 por casilla) y qué punto de la textura le toca. */
export interface Vertex {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly s: number;
  readonly t: number;
  /** El color con que se tiñe, de 0 a 1. */
  readonly tint: readonly [number, number, number];
  /** Dónde está dentro del hueso que lo mueve, y la matriz de ese hueso (la misma para todos los suyos). */
  readonly local: readonly [number, number, number];
  readonly bone: Matrix;
}

/** Lo que hace falta de un material para pintarlo. */
export interface Material {
  readonly name: string;
  readonly texture: string | null;
  readonly palette: string | null;
  /** De 0 a 1. */
  readonly alpha: number;
  readonly repeatS: boolean;
  readonly repeatT: boolean;
  readonly flipS: boolean;
  readonly flipT: boolean;
  readonly scaleS: number;
  readonly scaleT: number;
  /** Qué caras se pintan. */
  readonly front: boolean;
  readonly back: boolean;
  /** ¿Le da la luz? */
  readonly lit: boolean;
}

/** Un triángulo con su material. */
export interface Triangle {
  readonly material: Material;
  readonly points: readonly [Vertex, Vertex, Vertex];
}

/** Un modelo: su nombre y sus triángulos, ya colocados. */
export interface Model {
  readonly name: string;
  readonly triangles: readonly Triangle[];
  /** Los huesos que miran siempre a la cámara: del todo (`all`) o girando solo sobre su eje de arriba abajo (`y`). */
  readonly facing: ReadonlyMap<Matrix, 'all' | 'y'>;
}

/** Una matriz de 3×4 por filas: giro y escala, y el traslado al final de cada una. */
export type Matrix = readonly number[];
const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** `a` por `b`: primero se aplica `b`. */
const multiply = (a: Matrix, b: Matrix): Matrix => {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    let sum = c === 3 ? (a[r * 4 + 3] ?? 0) : 0;
    for (let k = 0; k < 3; k++) sum += (a[r * 4 + k] ?? 0) * (b[k * 4 + c] ?? 0);
    out.push(sum);
  }
  return out;
};

/** Una matriz de la consola: tres filas de tres números, y el traslado en la cuarta. */
const readMatrix = (data: Buffer, at: number): Matrix => [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => fx32(data, at + (c * 3 + r) * 4)));

/** El punto transformado por la matriz. */
const apply = (m: Matrix, x: number, y: number, z: number): readonly [number, number, number] => {
  const row = (r: number): number => (m[r * 4] ?? 0) * x + (m[r * 4 + 1] ?? 0) * y + (m[r * 4 + 2] ?? 0) * z + (m[r * 4 + 3] ?? 0);
  return [row(0), row(1), row(2)];
};

/** Un número de coma fija de 32 bits (12 de decimales). */
const fx32 = (data: Buffer, at: number): number => data.readInt32LE(at) / 4096;
/** El de 16 bits. */
const fx16 = (data: Buffer, at: number): number => data.readInt16LE(at) / 4096;

/** Cómo está puesto un hueso: su traslado, su giro (por columnas, como lo guarda la consola) y su escala. */
export interface Joint {
  readonly move: readonly number[];
  readonly turn: readonly number[];
  readonly scale: readonly number[];
}

/** El giro alrededor de un eje (NNS_G3D pivot): el eje, dos números y sus signos. */
export const pivotTurn = (pivot: number, a: number, b: number, negative: boolean, flipC: boolean, flipD: boolean): number[] => {
  const [row, column] = [Math.floor(pivot / 3), pivot % 3];
  const [r0, r1] = [0, 1, 2].filter((v) => v !== row) as [number, number];
  const [c0, c1] = [0, 1, 2].filter((v) => v !== column) as [number, number];
  const turn = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  turn[pivot] = negative ? -1 : 1;
  turn[r0 * 3 + c0] = a;
  turn[r0 * 3 + c1] = b;
  turn[r1 * 3 + c0] = flipC ? -b : b;
  turn[r1 * 3 + c1] = flipD ? -a : a;
  return turn;
};

/** La matriz de un hueso. */
const jointMatrix = ({ move, turn, scale }: Joint): Matrix => {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) out.push(...[0, 1, 2].map((c) => (turn[c * 3 + r] ?? 0) * (scale[c] ?? 1)), move[r] ?? 0);
  return out;
};

/** Cómo está puesto un nodo en reposo (NNSG3dResNodeData). */
const readJoint = (data: Buffer, start: number): Joint => {
  const flag = data.readUInt16LE(start);
  const m00 = fx16(data, start + 2);
  let at = start + 4;
  let move = [0, 0, 0];
  if (!(flag & 1)) {
    move = [0, 4, 8].map((o) => fx32(data, at + o));
    at += 12;
  }
  // Por columnas, como las guarda la consola.
  let turn = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (!(flag & 2)) {
    if (flag & 8) {
      const [a, b] = [fx16(data, at), fx16(data, at + 2)];
      at += 4;
      turn = pivotTurn((flag >> 4) & 15, a, b, (flag & 0x100) !== 0, (flag & 0x200) !== 0, (flag & 0x400) !== 0);
    } else {
      turn = [m00, ...Array.from({ length: 8 }, (_, i) => fx16(data, at + i * 2))];
      at += 16;
    }
  }
  const scale = flag & 4 ? [1, 1, 1] : [0, 4, 8].map((o) => fx32(data, at + o));
  return { move, turn, scale };
};

/** Los materiales del modelo, con la textura y la paleta que se les ata por nombre. */
const readMaterials = (data: Buffer, set: number): Material[] => {
  const bound = (at: number): Map<number, string> => {
    const out = new Map<number, string>();
    for (const e of readDictionary(data, at)) {
      const list = set + data.readUInt16LE(e.at);
      for (let i = 0; i < (data[e.at + 2] ?? 0); i++) out.set(data[list + i] ?? 0, e.name);
    }
    return out;
  };
  const textures = bound(set + data.readUInt16LE(set));
  const palettes = bound(set + data.readUInt16LE(set + 2));
  return readDictionary(data, set + 4).map((e, i) => {
    const at = set + data.readUInt32LE(e.at);
    const param = data.readUInt32LE(at + 0x14);
    const flag = data.readUInt16LE(at + 0x1e);
    const scaled = (flag & 1) !== 0 && (flag & 2) === 0;
    return {
      name: e.name, texture: textures.get(i) ?? null, palette: palettes.get(i) ?? null,
      alpha: ((data.readUInt32LE(at + 0x0c) >> 16) & 31) / 31,
      back: (data.readUInt32LE(at + 0x0c) & 0x40) !== 0, front: (data.readUInt32LE(at + 0x0c) & 0x80) !== 0,
      lit: (data.readUInt32LE(at + 0x0c) & 15) !== 0,
      repeatS: (param & 0x10000) !== 0, repeatT: (param & 0x20000) !== 0, flipS: (param & 0x40000) !== 0, flipT: (param & 0x80000) !== 0,
      scaleS: scaled ? fx32(data, at + 0x2c) : 1, scaleT: scaled ? fx32(data, at + 0x30) : 1,
    };
  });
};

/** De dónde viene la luz (de arriba, de frente y un poco de la izquierda) y cuánto se ve lo que está en sombra: la del campo, simplificada. */
const LIGHT = [-0.4, 0.8, 0.45] as const;
const SHADE = 0.75;

/** Cuántos parámetros lleva cada orden de la tarjeta gráfica que no se usa aquí. */
const PARAMETERS: Readonly<Record<number, number>> = {
  0x10: 1, 0x12: 1, 0x13: 1, 0x14: 1, 0x16: 16, 0x17: 12, 0x18: 16, 0x19: 12, 0x1a: 9, 0x1b: 3, 0x1c: 3, 0x20: 1, 0x21: 1, 0x22: 1, 0x23: 2, 0x24: 1,
  0x25: 1, 0x26: 1, 0x27: 1, 0x28: 1, 0x29: 1, 0x2a: 1, 0x2b: 1, 0x30: 1, 0x31: 1, 0x32: 1, 0x33: 1, 0x34: 32, 0x40: 1,
};

/** Los vértices de una figura, ya en triángulos, según su lista de órdenes. */
const readShape = (data: Buffer, start: number, length: number, initial: Matrix, stack: ReadonlyMap<number, Matrix>, scale: number, material: Material): Triangle[] => {
  const out: Triangle[] = [];
  let matrix = initial;
  let [x, y, z, s, t] = [0, 0, 0, 0, 0];
  let tint: readonly [number, number, number] = [1, 1, 1];
  let kind = 0;
  let run: Vertex[] = [];
  const triangle = (a?: Vertex, b?: Vertex, c?: Vertex): void => {
    if (a && b && c) out.push({ material, points: [a, b, c] });
  };
  const vertex = (): void => {
    const [px, py, pz] = apply(matrix, x * scale, y * scale, z * scale);
    run.push({ x: px, y: py, z: pz, s: s * material.scaleS, t: t * material.scaleT, tint, local: [x * scale, y * scale, z * scale], bone: matrix });
    const n = run.length;
    if (kind === 0 && n === 3) (triangle(run[0], run[1], run[2]), (run = []));
    else if (kind === 1 && n === 4) (triangle(run[0], run[1], run[2]), triangle(run[0], run[2], run[3]), (run = []));
    // En una tira, uno de cada dos va al revés: se le da la vuelta para que todos miren hacia el mismo lado.
    else if (kind === 2 && n >= 3) triangle(run[n - (n % 2 ? 3 : 2)], run[n - (n % 2 ? 2 : 3)], run[n - 1]);
    else if (kind === 3 && n >= 4 && n % 2 === 0) (triangle(run[n - 4], run[n - 3], run[n - 2]), triangle(run[n - 3], run[n - 1], run[n - 2]));
  };
  /** El color de una cara según hacia dónde mira: con luz, cuanto menos mire hacia ella, más oscura. */
  const lighted = (at: number): readonly [number, number, number] => {
    if (!material.lit) return [1, 1, 1];
    const [nx, ny, nz] = [0, 10, 20].map((shift) => ((data.readUInt32LE(at) >>> shift) << 22) >> 22) as [number, number, number];
    const [o, n] = [apply(matrix, 0, 0, 0), apply(matrix, nx, ny, nz)];
    const way = [n[0] - o[0], n[1] - o[1], n[2] - o[2]] as const;
    const toward = (way[0] * LIGHT[0] + way[1] * LIGHT[1] + way[2] * LIGHT[2]) / (Math.hypot(...way) || 1);
    const light = SHADE + (1 - SHADE) * Math.max(0, toward);
    return [light, light, light];
  };
  for (let at = start; at < start + length;) {
    const packed = at;
    at += 4;
    for (let i = 0; i < 4; i++) {
      const command = data[packed + i] ?? 0;
      const p = at;
      at += 4 * (PARAMETERS[command] ?? 0);
      const low = (o = 0): number => fx16(data, p + o);
      const ten = (shift: number): number => ((data.readUInt32LE(p) >>> shift) << 22) >> 22;
      if (command === 0x14) matrix = stack.get(data.readUInt32LE(p) & 31) ?? matrix;
      else if (command === 0x21) tint = lighted(p);
      else if (command === 0x20) {
        const c = data.readUInt16LE(p);
        tint = [(c & 31) / 31, ((c >> 5) & 31) / 31, ((c >> 10) & 31) / 31];
      } else if (command === 0x22) [s, t] = [data.readInt16LE(p) / 16, data.readInt16LE(p + 2) / 16];
      else if (command === 0x23) ([x, y, z] = [low(), low(2), low(4)], vertex());
      else if (command === 0x24) ([x, y, z] = [ten(0) / 64, ten(10) / 64, ten(20) / 64], vertex());
      else if (command === 0x25) ([x, y] = [low(), low(2)], vertex());
      else if (command === 0x26) ([x, z] = [low(), low(2)], vertex());
      else if (command === 0x27) ([y, z] = [low(), low(2)], vertex());
      else if (command === 0x28) ([x, y, z] = [x + ten(0) / 4096, y + ten(10) / 4096, z + ten(20) / 4096], vertex());
      else if (command === 0x40) (kind = data.readUInt32LE(p) & 3, (run = []));
    }
  }
  return out;
};

/** Cuántos bytes lleva detrás cada orden de dibujo del modelo (SBC). */
const SBC_LENGTH: Readonly<Record<number, number>> = { 2: 2, 3: 1, 4: 1, 5: 1, 6: 3, 7: 1, 8: 1, 0x0a: 8, 0x0c: 2, 0x0d: 2 };

/** Lee el primer modelo de un BMD0. `pose`: cómo poner cada hueso, si no va en reposo. */
export const readModel = (data: Buffer, pose: (joint: Joint, index: number) => Joint = (joint) => joint): Model => {
  const block = data.readUInt32LE(0x10);
  const [entry] = readDictionary(data, block + 8);
  if (!entry) throw new Error('el BMD0 no lleva ningún modelo');
  const base = block + data.readUInt32LE(entry.at);
  const [sbc, materialSet, shapeSet] = [4, 8, 12].map((o) => base + data.readUInt32LE(base + o)) as [number, number, number];
  const scale = fx32(data, base + 0x1c);
  const nodes = readDictionary(data, base + 0x40).map((e, i) => jointMatrix(pose(readJoint(data, base + 0x40 + data.readUInt32LE(e.at)), i)));
  const materials = readMaterials(data, materialSet);
  const shapes = readDictionary(data, shapeSet).map((e) => shapeSet + data.readUInt32LE(e.at));
  const triangles: Triangle[] = [];
  const stack = new Map<number, Matrix>();
  const world = new Map<number, Matrix>();
  const facing = new Map<Matrix, 'all' | 'y'>();
  // Dónde empiezan las matrices que deshacen la postura en que se pegó la piel a cada hueso (NNSG3dResEvpMtx).
  const skin = base + data.readUInt32LE(base + 0x10);
  let current = IDENTITY;
  let visible = true;
  let grown = 1;
  let material = materials[0];
  for (let at = sbc; ;) {
    const code = data[at++] ?? 1;
    const command = code & 31;
    const [a, b] = [data[at] ?? 0, data[at + 1] ?? 0];
    if (command === 1) break;
    let length = command === 9 ? 2 + b * 3 : (SBC_LENGTH[command] ?? 0);
    if (command === 6 || command === 7 || command === 8) {
      const [store, restore] = [(code & 0x20) !== 0, (code & 0x40) !== 0];
      if (command === 6) {
        const parent = restore ? (stack.get(data[at + 3 + (store ? 1 : 0)] ?? 0) ?? current) : (world.get(b) ?? current);
        current = a === b ? (nodes[a] ?? IDENTITY) : multiply(parent, nodes[a] ?? IDENTITY);
        world.set(a, current);
        if (store) stack.set(data[at + 3] ?? 0, current);
      } else {
        // Un cartel: el hueso de siempre, apuntado como que mira a la cámara (quien lo pinta le quita el giro).
        current = [...(restore ? (stack.get(data[at + 1 + (store ? 1 : 0)] ?? 0) ?? current) : current)];
        facing.set(current, command === 7 ? 'all' : 'y');
        if (store) stack.set(b, current);
      }
      length += (store ? 1 : 0) + (restore ? 1 : 0);
    } else if (command === 9) {
      // La piel que siguen varios huesos a la vez: la mezcla de sus matrices, cada una con su peso (de 256).
      const mixed = new Array<number>(12).fill(0);
      for (let i = 0; i < b; i++) {
        const [from, node, weight] = [2, 3, 4].map((o) => data[at + o + i * 3] ?? 0) as [number, number, number];
        multiply(stack.get(from) ?? IDENTITY, readMatrix(data, skin + node * 84)).forEach((v, n) => { mixed[n] = (mixed[n] ?? 0) + (v * weight) / 256; });
      }
      stack.set(a, mixed);
    } else if (command === 2) visible = (b & 1) !== 0;
    else if (command === 3) current = stack.get(a) ?? current;
    else if (command === 4) material = materials[a];
    else if (command === 0x0b) grown = code & 0x20 ? 1 : scale;
    else if (command === 5 && visible && material) {
      const shape = shapes[a] ?? 0;
      triangles.push(...readShape(data, shape + data.readUInt32LE(shape + 8), data.readUInt32LE(shape + 12), current, stack, grown, material));
    }
    at += length;
  }
  return { name: entry.name, triangles, facing };
};
