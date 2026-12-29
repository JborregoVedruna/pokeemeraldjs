import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { HeartGoldSource } from '../../src/heartgold/source';

/** Las carpetas inventadas, para borrarlas al acabar (`cleanUp` en `afterAll`). */
const temp: string[] = [];

/** Borra las carpetas inventadas. */
export const cleanUp = (): void => temp.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));

/** Escribe esos ficheros en una carpeta nueva. */
export const folderOf = (files: Readonly<Record<string, string | Buffer>>): string => {
  const root = mkdtempSync(join(tmpdir(), 'pokejs-heartgold-'));
  temp.push(root);
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), data);
  }
  return root;
};

/** Un decompilado de HeartGold inventado, solo con esos ficheros. */
export const sourceOf = (files: Readonly<Record<string, string | Buffer>>): HeartGoldSource => new HeartGoldSource(folderOf(files));

/** Números de 16 bits seguidos. */
export const u16 = (...values: number[]): Buffer => {
  const out = Buffer.alloc(values.length * 2);
  values.forEach((v, i) => out.writeUInt16LE(v & 0xffff, i * 2));
  return out;
};

/** Números de 32 bits seguidos. */
export const u32 = (...values: number[]): Buffer => {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => out.writeUInt32LE(v >>> 0, i * 4));
  return out;
};

/** Números de coma fija de 32 bits, y de 16. */
export const fx32 = (...values: number[]): Buffer => u32(...values.map((v) => Math.round(v * 4096)));
export const fx16 = (...values: number[]): Buffer => u16(...values.map((v) => Math.round(v * 4096)));

/** Un color de 15 bits. */
export const rgb = (r: number, g: number, b: number): number => r | (g << 5) | (b << 10);

/** Un NARC con esos ficheros dentro. */
export const narcOf = (...files: readonly Buffer[]): Buffer => {
  let at = 0;
  const table = files.flatMap((f) => [at, (at += f.length)]);
  const btaf = Buffer.concat([Buffer.from('BTAF'), u32(12 + table.length * 4, files.length), u32(...table)]);
  const btnf = Buffer.concat([Buffer.from('BTNF'), u32(16), u32(4, 0x10000)]);
  return Buffer.concat([Buffer.from('NARC'), u32(0x0100fffe, 0, 0x00030010), btaf, btnf, Buffer.from('GMIF'), u32(8 + at), ...files]);
};

/** Un diccionario de Nitro: los datos de cada nombre, todos del mismo tamaño. */
export const dictionaryOf = (entries: readonly (readonly [name: string, data: Buffer])[]): Buffer => {
  const unit = entries[0]?.[1].length ?? 4;
  const names = Buffer.concat(entries.map(([name]) => Buffer.from(name.padEnd(16, '\0'), 'latin1')));
  return Buffer.concat([Buffer.from([0, entries.length]), u16(0, 0, 8), u16(unit, 4 + unit * entries.length), ...entries.map(([, data]) => data), names]);
};

/** Rellena hasta que la longitud sea múltiplo de 8. */
export const pad8 = (data: Buffer): Buffer => Buffer.concat([data, Buffer.alloc((8 - (data.length % 8)) % 8)]);

/** Una textura para `texBlock`. `format`: el de la consola (1-7); `size`: 8 << ancho, 8 << alto. */
export interface TextureSpec {
  readonly name: string;
  readonly format: number;
  readonly texels: Buffer;
  readonly clear0?: boolean;
  readonly size?: readonly [number, number];
}

/** Un bloque TEX0 con esas texturas y paletas; `blocks` y `indices`, los del formato 5. */
export const texBlock = (textures: readonly TextureSpec[], palettes: readonly (readonly [string, readonly number[]])[], blocks: Buffer = Buffer.alloc(0), indices: Buffer = Buffer.alloc(0)): Buffer => {
  let offset = 0;
  const texels: Buffer[] = [];
  const params = textures.map((t) => {
    const at = t.format === 5 ? 0 : offset;
    if (t.format !== 5) {
      const data = pad8(t.texels);
      texels.push(data);
      offset += data.length;
    }
    const [w, h] = t.size ?? [0, 0];
    return [t.name, u32((at >> 3) | (w << 20) | (h << 23) | (t.format << 26) | (t.clear0 ? 1 << 29 : 0), 0)] as const;
  });
  let color = 0;
  const colors: Buffer[] = [];
  const places = palettes.map(([name, values]) => {
    const data = pad8(u16(...values));
    const at = color;
    colors.push(data);
    color += data.length;
    return [name, u16(at >> 3, 0)] as const;
  });
  const [textureNames, paletteNames] = [pad8(dictionaryOf(params)), pad8(dictionaryOf(places))];
  const header = Buffer.alloc(0x3c);
  header.write('TEX0', 0, 'latin1');
  const parts = [pad8(header), textureNames, paletteNames, Buffer.concat(texels), pad8(blocks), pad8(indices), Buffer.concat(colors)];
  const starts: number[] = [];
  let at = 0;
  for (const part of parts) {
    starts.push(at);
    at += part.length;
  }
  const out = Buffer.concat(parts);
  out.writeUInt32LE(out.length, 4);
  out.writeUInt16LE(starts[1] ?? 0, 0x0e);
  out.writeUInt32LE(starts[3] ?? 0, 0x14);
  out.writeUInt32LE(starts[4] ?? 0, 0x24);
  out.writeUInt32LE(starts[5] ?? 0, 0x28);
  out.writeUInt16LE(starts[2] ?? 0, 0x34);
  out.writeUInt32LE(starts[6] ?? 0, 0x38);
  return out;
};

/** Un fichero de Nitro (`BMD0`, `BTX0`) con esos bloques. */
export const nitroOf = (magic: string, ...blocks: readonly Buffer[]): Buffer => {
  const header = Buffer.alloc(0x10 + 4 * blocks.length);
  header.write(magic, 0, 'latin1');
  header.writeUInt16LE(blocks.length, 0x0e);
  let at = header.length;
  blocks.forEach((b, i) => {
    header.writeUInt32LE(at, 0x10 + 4 * i);
    at += b.length;
  });
  return Buffer.concat([header, ...blocks]);
};

/** Una orden de la tarjeta gráfica con sus parámetros. */
export type Gpu = readonly [command: number, params?: Buffer];

/** Una lista de órdenes: de cuatro en cuatro, con sus parámetros detrás. */
export const displayList = (...commands: readonly Gpu[]): Buffer => {
  const out: Buffer[] = [];
  for (let i = 0; i < commands.length; i += 4) {
    const four = commands.slice(i, i + 4);
    out.push(Buffer.from([0, 1, 2, 3].map((k) => four[k]?.[0] ?? 0)), ...four.map(([, params]) => params ?? Buffer.alloc(0)));
  }
  return Buffer.concat(out);
};

/** Un vértice de 16 bits (orden 0x23). */
export const vertex = (x: number, y: number, z: number): Gpu => [0x23, fx16(x, y, z, 0)];

/** Un material para `modelBlock`. */
export interface MaterialSpec {
  readonly name: string;
  readonly texture?: string;
  readonly palette?: string;
  readonly alpha?: number;
  /** Los bits de repetir y espejo (0x10000…). */
  readonly wrap?: number;
  readonly scale?: readonly [number, number];
  /** ¿Le da la luz? */
  readonly lit?: boolean;
}

/** Un bloque MDL0 con un modelo. `scale`: la de las posiciones; `skin`: las matrices de la piel. */
export const modelBlock = (name: string, { nodes = [u16(7, 0)], materials = [{ name: 'mat' }], shapes, sbc, scale = 1, skin = Buffer.alloc(0) as Buffer }: {
  readonly nodes?: readonly Buffer[]; readonly materials?: readonly MaterialSpec[]; readonly shapes: readonly Buffer[]; readonly sbc: readonly number[]; readonly scale?: number; readonly skin?: Buffer;
}): Buffer => {
  // Un diccionario seguido de datos, con la distancia a cada uno.
  const list = (items: readonly (readonly [string, Buffer])[], before = 0): Buffer => {
    const size = dictionaryOf(items.map(([n]) => [n, u32(0)] as const)).length;
    let at = before + size;
    const entries = items.map(([n, data]) => { const here = at; at += data.length; return [n, u32(here)] as const; });
    return Buffer.concat([dictionaryOf(entries), ...items.map(([, data]) => data)]);
  };
  const nodeSet = list(nodes.map((n, i) => [`node${i}`, n] as const));
  const materialData = materials.map((m) => {
    const data = Buffer.alloc(0x34);
    data.writeUInt32LE(((m.alpha ?? 31) << 16) | (m.lit ? 1 : 0), 0x0c);
    data.writeUInt32LE(m.wrap ?? 0, 0x14);
    data.writeUInt16LE(m.scale ? 1 : 0, 0x1e);
    fx32(...(m.scale ?? [1, 1])).copy(data, 0x2c);
    return [m.name, data] as const;
  });
  const bindings = (key: 'texture' | 'palette'): Map<string, number[]> => {
    const out = new Map<string, number[]>();
    materials.forEach((m, i) => { const n = m[key]; if (n) out.set(n, [...(out.get(n) ?? []), i]); });
    return out;
  };
  const materialList = list(materialData, 4);
  const [textures, palettes] = [bindings('texture'), bindings('palette')];
  const size = (m: Map<string, number[]>): number => dictionaryOf([...m].map(([n]) => [n, u32(0)] as const)).length;
  const texAt = 4 + materialList.length;
  const palAt = texAt + size(textures);
  let data = palAt + size(palettes);
  const tail: Buffer[] = [];
  const bound = (m: Map<string, number[]>): Buffer => dictionaryOf([...m].map(([n, ids]) => {
    const entry = Buffer.concat([u16(data), Buffer.from([ids.length, 0])]);
    tail.push(Buffer.from(ids));
    data += ids.length;
    return [n, entry] as const;
  }));
  const materialSet = Buffer.concat([u16(texAt, palAt), materialList, bound(textures), bound(palettes), ...tail]);
  const shapeSet = list(shapes.map((s, i) => [`shape${i}`, Buffer.concat([u32(0, 0, 16, s.length), s])] as const));
  const sbcAt = 0x40 + nodeSet.length;
  const materialAt = sbcAt + sbc.length;
  const shapeAt = materialAt + materialSet.length;
  const header = Buffer.alloc(0x40);
  u32(0, sbcAt, materialAt, shapeAt, shapeAt + shapeSet.length).copy(header);
  fx32(scale).copy(header, 0x1c);
  const model = Buffer.concat([header, nodeSet, Buffer.from(sbc), materialSet, shapeSet, skin]);
  const dictionary = dictionaryOf([[name, u32(0)]]);
  return Buffer.concat([Buffer.from('MDL0'), u32(0), dictionaryOf([[name, u32(8 + dictionary.length)]]), model]);
};

/** El modelo de un cuadrado plano de `size` unidades alrededor del centro, a la altura `y`. */
export const squareModel = (name: string, size: number, y: number, texture = 'grass'): Buffer => {
  const half = size / 2;
  const shape = displayList(
    [0x40, u32(1)], [0x22, u16(0, 0)], vertex(-half / 64, y / 64, -half / 64), [0x22, u16(0, size * 16)],
    vertex(-half / 64, y / 64, half / 64), [0x22, u16(size * 16, size * 16)], vertex(half / 64, y / 64, half / 64), [0x22, u16(size * 16, 0)],
    vertex(half / 64, y / 64, -half / 64), [0x41],
  );
  return modelBlock(name, { shapes: [shape], materials: [{ name: 'mat', texture, palette: 'grass_pl', wrap: 0x30000 }], sbc: [0x0b, 4, 0, 5, 0, 1], scale: 64 });
};

/** Un trozo de mapa. `tiles`: qué es y si está cerrada cada casilla, por su número. */
export const landOf = (model: Buffer, { tiles = {}, buildings = [], plates = Buffer.alloc(0) as Buffer }: {
  readonly tiles?: Readonly<Record<number, readonly [behavior: number, blocked: boolean]>>; readonly buildings?: readonly Buffer[]; readonly plates?: Buffer;
} = {}): Buffer => {
  const permissions = Buffer.alloc(32 * 32 * 2);
  for (const [i, [behavior, blocked]] of Object.entries(tiles)) {
    permissions[Number(i) * 2] = behavior;
    permissions[Number(i) * 2 + 1] = blocked ? 0x80 : 0;
  }
  const props = Buffer.concat(buildings);
  return Buffer.concat([u32(permissions.length, props.length, model.length, plates.length), u16(0x1234, 0), permissions, props, model, plates]);
};

/** Un edificio puesto en un trozo. */
export const buildingOf = (id: number, at: readonly [number, number, number], scale: readonly [number, number, number] = [1, 1, 1]): Buffer =>
  Buffer.concat([u32(id), fx32(...at), u32(0, 0, 0), fx32(...scale), u32(0, 0)]);

/** El suelo (BDHC): rectángulos planos a una altura, o con la normal que se diga. */
export const platesOf = (...plates: readonly { readonly box: readonly [number, number, number, number]; readonly y: number; readonly normal?: readonly [number, number, number] }[]): Buffer => Buffer.concat([
  Buffer.from('BDHC'), u16(plates.length * 2, plates.length, plates.length, plates.length, 0, 0),
  ...plates.flatMap(({ box }) => [fx32(...box)]), ...plates.map(({ normal }) => fx32(...(normal ?? [0, 1, 0]))), ...plates.map(({ y }) => fx32(-y)),
  ...plates.map((_, i) => u16(i * 2, i * 2 + 1, i, i)),
]);

/** Una matriz de mapas. */
export const matrixOf = (width: number, height: number, lands: readonly number[], headers: readonly number[] | null = null, name = 'x'): Buffer => Buffer.concat([
  Buffer.from([width, height, headers ? 1 : 0, headers ? 1 : 0, name.length]), Buffer.from(name),
  ...(headers ? [u16(...headers), Buffer.alloc(headers.length)] : []), u16(...lands),
]);
