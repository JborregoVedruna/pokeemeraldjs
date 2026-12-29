import { readDictionary } from './narc';

/** Una textura ya pintada: RGBA de 8 bits. */
export interface Texture {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
  /** Si se mueve, todos sus dibujos (`waves.ts`). */
  readonly moving?: MovingTexture;
}

/** Una textura que cambia de dibujo cada cierto tiempo (en fotogramas), una y otra vez. */
export interface MovingTexture {
  readonly name: string;
  readonly steps: readonly { readonly frame: number; readonly time: number }[];
  readonly frames: readonly Texture[];
}

/** Un bloque TEX0: sus texturas y sus paletas, por nombre. */
export interface TextureSet {
  readonly textures: ReadonlyMap<string, { readonly param: number }>;
  readonly palettes: ReadonlyMap<string, number>;
  /** Pinta una textura con una paleta, o con los colores de otro juego de texturas (`colors`). */
  readonly paint: (texture: string, palette: string | null, colors?: (index: number) => number) => Texture | null;
  /** Los colores (de 15 bits) con que se pinta esa textura. */
  readonly colorsOf: (texture: string, palette: string | null) => (index: number) => number;
}

/** Un color de 15 bits en sus tres componentes de 8, como los enseña la consola. */
export const rgb15 = (color: number): readonly [number, number, number] => {
  const five = (v: number): number => (v << 3) | (v >> 2);
  return [five(color & 31), five((color >> 5) & 31), five((color >> 10) & 31)];
};

/** Lee el bloque TEX0 que empieza en `at`. */
export const readTextures = (data: Buffer, at: number): TextureSet => {
  const texels = at + data.readUInt32LE(at + 0x14);
  const blocks = at + data.readUInt32LE(at + 0x24);
  const blockIndex = at + data.readUInt32LE(at + 0x28);
  const colors = at + data.readUInt32LE(at + 0x38);
  const textures = new Map(readDictionary(data, at + data.readUInt16LE(at + 0x0e)).map((e) => [e.name, { param: data.readUInt32LE(e.at) }]));
  const palettes = new Map(readDictionary(data, at + data.readUInt16LE(at + 0x34)).map((e) => [e.name, data.readUInt16LE(e.at) << 3]));

  const colorsOf = (name: string, paletteName: string | null) => {
    // La paleta pedida; si no está, la que se llama como la textura y, si tampoco, la primera.
    const base = colors + (palettes.get(paletteName ?? '') ?? palettes.get(`${name}_pl`) ?? [...palettes.values()][0] ?? 0);
    return (index: number): number => (base + index * 2 + 2 <= data.length ? data.readUInt16LE(base + index * 2) : 0);
  };

  const paint = (name: string, paletteName: string | null, color = colorsOf(name, paletteName)): Texture | null => {
    const texture = textures.get(name);
    if (!texture) return null;
    const { param } = texture;
    const offset = (param & 0xffff) << 3;
    const width = 8 << ((param >> 20) & 7);
    const height = 8 << ((param >> 23) & 7);
    const format = (param >> 26) & 7;
    const clear0 = ((param >> 29) & 1) === 1;
    const rgba = new Uint8Array(width * height * 4);
    const put = (pixel: number, c: readonly [number, number, number], alpha: number): void => {
      rgba.set([...c, alpha], pixel * 4);
    };
    if (format === 5) {
      // Bloques de 4×4: 2 bits por punto y, aparte, qué paleta lleva cada bloque y cómo se mezclan sus colores.
      for (let by = 0; by < height; by += 4) for (let bx = 0; bx < width; bx += 4) {
        const block = (by / 4) * (width / 4) + bx / 4;
        const bits = data.readUInt32LE(blocks + offset + block * 4);
        const info = data.readUInt16LE(blockIndex + offset / 2 + block * 2);
        const first = (info & 0x3fff) * 2;
        const mode = info >> 14;
        const [a, b] = [rgb15(color(first)), rgb15(color(first + 1))];
        const mix = (p: number, q: number, over: number) => a.map((v, i) => ((v * p + (b[i] ?? 0) * q) / over) | 0) as unknown as readonly [number, number, number];
        const four: (readonly [number, number, number] | null)[] =
          mode === 0 ? [a, b, rgb15(color(first + 2)), null]
          : mode === 1 ? [a, b, mix(1, 1, 2), null]
          : mode === 2 ? [a, b, rgb15(color(first + 2)), rgb15(color(first + 3))]
          : [a, b, mix(5, 3, 8), mix(3, 5, 8)];
        for (let i = 0; i < 16; i++) {
          const c = four[(bits >>> (i * 2)) & 3];
          put((by + (i >> 2)) * width + bx + (i & 3), c ?? [0, 0, 0], c ? 255 : 0);
        }
      }
      return { width, height, rgba };
    }
    for (let i = 0; i < width * height; i++) {
      const at8 = data[texels + offset + i] ?? 0;
      if (format === 1) put(i, rgb15(color(at8 & 31)), Math.round(((at8 >> 5) * 255) / 7));
      else if (format === 6) put(i, rgb15(color(at8 & 7)), Math.round(((at8 >> 3) * 255) / 31));
      else if (format === 7) {
        const direct = data.readUInt16LE(texels + offset + i * 2);
        put(i, rgb15(direct), direct >> 15 ? 255 : 0);
      } else {
        const depth = format === 2 ? 2 : format === 3 ? 4 : 8;
        const index = ((data[texels + offset + ((i * depth) >> 3)] ?? 0) >> ((i * depth) & 7)) & ((1 << depth) - 1);
        put(i, rgb15(color(index)), index === 0 && clear0 ? 0 : 255);
      }
    }
    return { width, height, rgba };
  };
  return { textures, palettes, paint, colorsOf };
};

/** El bloque TEX0 de un fichero de Nitro (BMD0 o BTX0), o `null` si no lleva texturas. */
export const texturesOf = (file: Buffer): TextureSet | null => {
  // Más corto que su propia cabecera: no es de Nitro.
  if (file.length < 0x10) return null;
  const blocks = file.readUInt16LE(0x0e);
  for (let i = 0; i < blocks; i++) {
    const at = file.readUInt32LE(0x10 + 4 * i);
    if (file.toString('latin1', at, at + 4) === 'TEX0') return readTextures(file, at);
  }
  return null;
};
