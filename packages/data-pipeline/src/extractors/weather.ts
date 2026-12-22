import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { crop, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';

/** Ajuste lineal por canal de una tabla de color del GBA (0–31): salida ≈ m · entrada + c (c en 0–1). */
interface LinearFit {
  readonly m: readonly [number, number, number];
  readonly c: readonly [number, number, number];
}

const fit = (pairs: readonly (readonly [number, number])[]): { m: number; c: number } => {
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (const [x, y] of pairs) {
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
  }
  const n = pairs.length;
  const m = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  return { m: Math.round(m * 1000) / 1000, c: Math.round(((sy - m * sx) / n / 31) * 1000) / 1000 };
};

/** Las baldosas de 8×8 de un PNG indexado en el orden del GBA (por filas). */
const tilesOf = (file: string): { tiles: Uint8Array[]; palette: Rgb[] | null } => {
  const { header, pixels } = decodeIndexed(readFileSync(file));
  const tiles: Uint8Array[] = [];
  for (let ty = 0; ty < header.height / 8; ty++) {
    for (let tx = 0; tx < header.width / 8; tx++) {
      const t = new Uint8Array(64);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) t[y * 8 + x] = pixels[(ty * 8 + y) * header.width + tx * 8 + x] ?? 0;
      tiles.push(t);
    }
  }
  return { tiles, palette: null };
};

/** Un sprite de `w`×`h` casillas con las baldosas desde `start` en orden 1D (CreateSprite con mapeo 1D). */
const sprite1d = (tiles: readonly Uint8Array[], start: number, w: number, h: number, palette: readonly Rgb[]): RgbaImage => {
  const width = w * 8;
  const height = h * 8;
  const rgba = new Uint8Array(width * height * 4);
  for (let t = 0; t < w * h; t++) {
    const tile = tiles[start + t];
    if (!tile) continue;
    const ox = (t % w) * 8;
    const oy = Math.floor(t / w) * 8;
    for (let i = 0; i < 64; i++) {
      const v = tile[i] ?? 0;
      if (v === 0) continue;
      const c = palette[v] ?? [0, 0, 0];
      rgba.set([c[0], c[1], c[2], 255], ((oy + Math.floor(i / 8)) * width + ox + (i % 8)) * 4);
    }
  }
  return { width, height, rgba };
};

/**
 * El clima del mapa (field_weather_effect.c y field_weather.c) -> weather.json y los sprites de graphics/weather: con
 * la paleta del clima (fog.pal, PALTAG_WEATHER) los de la lluvia, la nieve, la ceniza, las nieblas y las burbujas; con
 * la suya las nubes y la arena (PALTAG_WEATHER_2). Las tablas de color que oscurecen o aclaran la paleta del mapa
 * (sDarkenedContrastColorMaps, sDroughtWeatherColors) van como ajuste lineal por canal, para dibujarlas con una capa
 * de multiplicar y otra de sumar.
 */
export const weatherExtractor: Extractor = {
  name: 'weather',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const warnings: string[] = [];
    const outputs: string[] = [];
    const dir = (f: string): string => join(root, 'graphics/weather', f);
    const fog = loadPalette(dir('fog.pal'));
    const save = (name: string, img: RgbaImage): string => {
      const path = `weather/${name}.png`;
      const file = join(ctx.assetsDir, path);
      writeBinary(file, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(file);
      return path;
    };
    const images: Record<string, string> = {};
    for (const [name, file] of [['rain', 'rain.png'], ['snow0', 'snow0.png'], ['snow1', 'snow1.png'], ['bubble', 'bubble.png'], ['ash', 'ash.png'], ['fog_horizontal', 'fog_horizontal.png'], ['fog_diagonal', 'fog_diagonal.png']] as const) {
      if (existsSync(dir(file))) images[name] = save(name, spriteRgba(dir(file), fog));
      else warnings.push(`Falta graphics/weather/${file}`);
    }
    if (existsSync(dir('cloud.png'))) images['cloud'] = save('cloud', spriteRgba(dir('cloud.png')));
    // La arena: los 64×64 de arriba (ANIMCMD_FRAME(0)) y el remolino de 32×32 de las baldosas 64–79 (ANIMCMD_FRAME(64)).
    if (existsSync(dir('sandstorm.png'))) {
      const full = spriteRgba(dir('sandstorm.png'));
      images['sandstorm'] = save('sandstorm', crop(full, 0, 0, 64, 64));
      const { tiles } = tilesOf(dir('sandstorm.png'));
      images['sandstorm_swirl'] = save('sandstorm_swirl', sprite1d(tiles, 64, 4, 4, loadPalette(dir('sandstorm.png'))));
    }

    // sDarkenedContrastColorMaps: el índice n (1…) usa la tabla n - 1.
    const fw = ctx.source.read('src/field_weather.c');
    const body = /sDarkenedContrastColorMaps\[[^\]]*\]\[32\]\s*=\s*\{([\s\S]*?)\n\};/.exec(fw)?.[1] ?? '';
    const tables = [...body.matchAll(/\{([^}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((v) => Number(v.trim())));
    const darken: LinearFit[] = [{ m: [1, 1, 1], c: [0, 0, 0] }];
    for (const table of tables) {
      const f = fit(table.map((v, i) => [i, v] as const));
      darken.push({ m: [f.m, f.m, f.m], c: [f.c, f.c, f.c] });
    }
    if (tables.length === 0) warnings.push('No se encontró sDarkenedContrastColorMaps');
    // sDroughtWeatherColors: 4096 colores por los 4 bits altos de cada canal (DROUGHT_COLOR_INDEX).
    const drought: LinearFit[] = [];
    for (let k = 0; k < 6; k++) {
      const file = dir(`drought/colors_${k}.bin`);
      if (!existsSync(file)) continue;
      const bin = readFileSync(file);
      const channel = (ch: number): { m: number; c: number } => {
        const pairs: [number, number][] = [];
        for (let i = 0; i < 4096; i++) {
          const input = ((i >> (ch * 4)) & 15) * 2;
          const out = (bin.readUInt16LE(i * 2) >> (ch * 5)) & 31;
          pairs.push([input, out]);
        }
        return fit(pairs);
      };
      const [r, g, b] = [channel(0), channel(1), channel(2)];
      drought.push({ m: [r.m, g.m, b.m], c: [r.c, g.c, b.c] });
    }

    // sCloudSpriteMapCoords: las nubes de WEATHER_SUNNY_CLOUDS, en casillas del mapa.
    const effect = ctx.source.read('src/field_weather_effect.c');
    const cloudBody = /sCloudSpriteMapCoords\[\]\s*=\s*\{([\s\S]*?)\};/.exec(effect)?.[1] ?? '';
    const cloudCoords = [...cloudBody.matchAll(/\{\s*(-?\d+)\s*,\s*(-?\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])]);

    const json = join(ctx.dataDir, 'weather.json');
    writeJson(json, { images, darken, drought, cloudCoords });
    outputs.push(json);
    return { name: 'weather', outputs, count: Object.keys(images).length, warnings };
  },
};
