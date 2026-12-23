import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { crop, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';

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
    if (tables.length === 0) warnings.push('No se encontró sDarkenedContrastColorMaps');
    // Las tablas, como imagen para la GPU: una fila por índice (la 0 no cambia nada) y 32 columnas, con el valor en gris.
    const darken: RgbaImage = { width: 32, height: tables.length + 1, rgba: new Uint8Array(32 * (tables.length + 1) * 4) };
    [Array.from({ length: 32 }, (_, v) => v), ...tables].forEach((table, row) =>
      table.forEach((v, x) => darken.rgba.set([v * 8 + (v >> 2), v * 8 + (v >> 2), v * 8 + (v >> 2), 255], (row * 32 + x) * 4)));
    images['color_darken'] = save('color_darken', darken);
    // sDroughtWeatherColors: 4096 colores por los 4 bits altos de cada canal (DROUGHT_COLOR_INDEX = b·256 + g·16 + r). Seis
    // etapas de 16 filas; en cada fila, los 16 verdes seguidos de sus 16 rojos.
    const drought: RgbaImage = { width: 256, height: 96, rgba: new Uint8Array(256 * 96 * 4) };
    for (let k = 0; k < 6; k++) {
      const file = dir(`drought/colors_${k}.bin`);
      if (!existsSync(file)) continue;
      const bin = readFileSync(file);
      for (let n = 0; n < 4096; n++) {
        const color = bin.readUInt16LE(n * 2);
        const ch = [color & 31, (color >> 5) & 31, (color >> 10) & 31].map((v) => v * 8 + (v >> 2));
        drought.rgba.set([...ch, 255], (k * 4096 + n) * 4);
      }
    }
    images['color_drought'] = save('color_drought', drought);

    // sCloudSpriteMapCoords: las nubes de WEATHER_SUNNY_CLOUDS, en casillas del mapa.
    const effect = ctx.source.read('src/field_weather_effect.c');
    const cloudBody = /sCloudSpriteMapCoords\[\]\s*=\s*\{([\s\S]*?)\};/.exec(effect)?.[1] ?? '';
    const cloudCoords = [...cloudBody.matchAll(/\{\s*(-?\d+)\s*,\s*(-?\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])]);

    const json = join(ctx.dataDir, 'weather.json');
    writeJson(json, { images, cloudCoords });
    outputs.push(json);
    return { name: 'weather', outputs, count: Object.keys(images).length, warnings };
  },
};
