import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPalette, pngPalette, type RgbaImage } from './gbaGraphics';
import type { Rgb } from './png';
import { decodeIndexed } from './png';

/** Tiles 8×8 de un PNG en orden de lectura (como los convierte el original a .4bpp/.8bpp). */
export const readTiles = (file: string, bpp: 4 | 8): Uint8Array[] => {
  const { header, pixels } = decodeIndexed(readFileSync(file));
  const out: Uint8Array[] = [];
  for (let ty = 0; ty < header.height / 8; ty++) {
    for (let tx = 0; tx < header.width / 8; tx++) {
      const t = new Uint8Array(64);
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const v = pixels[(ty * 8 + y) * header.width + tx * 8 + x] ?? 0;
          t[y * 8 + x] = bpp === 4 ? v & 0xf : v;
        }
      }
      out.push(t);
    }
  }
  return out;
};

interface BgOptions {
  readonly tiles: Uint8Array[];
  readonly map: Buffer;
  readonly palette: readonly Rgb[];
  readonly widthTiles: number;
  readonly heightTiles: number;
  /** Fondo afín: un byte por casilla, 8bpp, sin volteos (mapa de `widthTiles` de ancho). */
  readonly affine?: boolean;
  readonly bpp8?: boolean;
  readonly transparent?: boolean;
}

/** Dibuja un fondo; los fondos de texto de 64 casillas de ancho van en bloques de 32×32. */
export const composeBg = (o: BgOptions): RgbaImage => {
  const width = o.widthTiles * 8;
  const height = o.heightTiles * 8;
  const rgba = new Uint8Array(width * height * 4);
  for (let ty = 0; ty < o.heightTiles; ty++) {
    for (let tx = 0; tx < o.widthTiles; tx++) {
      const index = o.affine ? ty * o.widthTiles + tx : Math.floor(tx / 32) * 1024 + ty * 32 + (tx % 32);
      const entry = o.affine ? o.map[index] : index * 2 + 1 < o.map.length ? o.map.readUInt16LE(index * 2) : undefined;
      if (entry === undefined) continue;
      const tile = o.tiles[o.affine ? entry : entry & 0x3ff];
      if (!tile) continue;
      const hflip = !o.affine && (entry & 0x400) !== 0;
      const vflip = !o.affine && (entry & 0x800) !== 0;
      const pal = o.affine || o.bpp8 ? 0 : entry >> 12;
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const v = tile[(vflip ? 7 - y : y) * 8 + (hflip ? 7 - x : x)] ?? 0;
          if (v === 0 && o.transparent !== false) continue;
          const c = o.palette[o.affine || o.bpp8 ? v : pal * 16 + v] ?? [0, 0, 0];
          rgba.set([c[0], c[1], c[2], 255], ((ty * 8 + y) * width + tx * 8 + x) * 4);
        }
      }
    }
  }
  return { width, height, rgba };
};

/** Un sprite de `w`×`h` desde el tile `start` (mapeo 1D de OBJ), color 0 transparente. */
export const objFrame = (tiles: Uint8Array[], palette: readonly Rgb[], start: number, w: number, h: number): RgbaImage => {
  const tw = w / 8;
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < tw * (h / 8); i++) {
    const tile = tiles[start + i];
    if (!tile) continue;
    const ox = (i % tw) * 8;
    const oy = Math.floor(i / tw) * 8;
    for (let p = 0; p < 64; p++) {
      const v = tile[p] ?? 0;
      if (v === 0) continue;
      const c = palette[v] ?? [0, 0, 0];
      rgba.set([c[0], c[1], c[2], 255], ((oy + (p >> 3)) * w + ox + (p & 7)) * 4);
    }
  }
  return { width: w, height: h, rgba };
};

/** Fotogramas en vertical (hoja de una columna). */
export const vstack = (frames: readonly RgbaImage[]): RgbaImage => {
  const width = Math.max(...frames.map((f) => f.width));
  const height = frames.reduce((n, f) => n + f.height, 0);
  const rgba = new Uint8Array(width * height * 4);
  let y0 = 0;
  for (const f of frames) {
    for (let y = 0; y < f.height; y++) rgba.set(f.rgba.subarray(y * f.width * 4, (y + 1) * f.width * 4), ((y0 + y) * width) * 4);
    y0 += f.height;
  }
  return { width, height, rgba };
};

/** Dos imágenes una al lado de la otra. */
const beside = (a: RgbaImage, b: RgbaImage): RgbaImage => {
  const width = a.width + b.width;
  const height = Math.max(a.height, b.height);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    if (y < a.height) rgba.set(a.rgba.subarray(y * a.width * 4, (y + 1) * a.width * 4), y * width * 4);
    if (y < b.height) rgba.set(b.rgba.subarray(y * b.width * 4, (y + 1) * b.width * 4), (y * width + a.width) * 4);
  }
  return { width, height, rgba };
};

/** Hoja de sprites por fotogramas de tamaño fijo a partir de los tiles indicados. */
export const sheet = (file: string, palette: readonly Rgb[], w: number, h: number, starts: readonly number[]): RgbaImage => {
  const tiles = readTiles(file, 4);
  return vstack(starts.map((s) => objFrame(tiles, palette, s, w, h)));
};

export interface IntroMovieAssets {
  readonly images: Readonly<Record<string, RgbaImage>>;
  readonly frames: Readonly<Record<string, { readonly width: number; readonly height: number }>>;
}

/**
 * Gráficos de la película de introducción (intro.c, intro_credits_graphics.c): los fondos ya
 * compuestos (las capas que se desplazan por separado, por separado) y las hojas de sprites
 * de una columna con el tamaño de fotograma de cada una.
 */
export const introMovieAssets = (root: string): IntroMovieAssets => {
  const g = (p: string): string => join(root, 'graphics', p);
  const bin = (p: string): Buffer => readFileSync(g(p));
  const images: Record<string, RgbaImage> = {};
  const frames: Record<string, { width: number; height: number }> = {};
  const add = (name: string, img: RgbaImage, frame?: { width: number; height: number }): void => {
    images[name] = img;
    if (frame) frames[name] = frame;
  };

  // ---- Escena 1: hojas y hierba (4 capas, 256×256 de las 256×512 que tiene cada fondo).
  const s1Pal = pngPalette(g('intro/scene_1/bg.png'));
  const s1Tiles = readTiles(g('intro/scene_1/bg.png'), 4);
  for (let i = 0; i < 4; i++) {
    add(`s1_bg${i}`, composeBg({ tiles: s1Tiles, map: bin(`intro/scene_1/bg${i}_map.bin`), palette: s1Pal, widthTiles: 32, heightTiles: 32, transparent: i !== 3 }));
  }
  // Gotas (drops.pal) y logo de GAME FREAK (logo.pal) en drops_logo.png.
  const dropsPal = loadPalette(g('intro/scene_1/drops.pal'));
  const logoPal = loadPalette(g('intro/scene_1/logo.pal'));
  const dl = readTiles(g('intro/scene_1/drops_logo.png'), 4);
  add('s1_drop', vstack([objFrame(dl, dropsPal, 16, 32, 32), objFrame(dl, dropsPal, 24, 32, 32), objFrame(dl, dropsPal, 0, 32, 32)]), { width: 32, height: 32 });
  add('s1_ripple', objFrame(dl, dropsPal, 48, 64, 32));
  // Letras G A M E F R K (16×16) y el logo (32×64).
  add('s1_letters', vstack([80, 84, 88, 92, 96, 100, 104].map((t) => objFrame(dl, logoPal, t, 16, 16))), { width: 16, height: 16 });
  add('s1_logo', objFrame(dl, logoPal, 128, 32, 64));
  add('s1_flygon', sheet(g('intro/scene_1/flygon.png'), pngPalette(g('intro/scene_1/flygon.png')), 64, 32, [0]));
  add('s1_sparkle', sheet(g('intro/scene_1/sparkle.png'), pngPalette(g('intro/scene_3/lightning.png')), 16, 16, [0, 4, 8, 12, 16]), { width: 16, height: 16 });

  // ---- Escena 2: el paseo en bici (árboles lejos y cerca, hierba delante).
  const treesPal = pngPalette(g('intro/scene_2/trees.png'));
  const treesTiles = readTiles(g('intro/scene_2/trees.png'), 4);
  const treesMap = bin('intro/scene_2/trees_map.bin');
  add('s2_bg3', composeBg({ tiles: treesTiles, map: treesMap.subarray(0, 2048), palette: treesPal, widthTiles: 32, heightTiles: 32, transparent: false }));
  add('s2_bg2', composeBg({ tiles: treesTiles, map: treesMap.subarray(2048), palette: treesPal, widthTiles: 32, heightTiles: 32 }));
  const grassPal: Rgb[] = [...Array.from({ length: 240 }, () => [0, 0, 0] as const), ...pngPalette(g('intro/scene_2/grass.png')).slice(0, 16)];
  add('s2_bg1', composeBg({ tiles: readTiles(g('intro/scene_2/grass.png'), 4), map: bin('intro/scene_2/grass_map.bin'), palette: grassPal, widthTiles: 32, heightTiles: 32 }));
  const smallTrees = readTiles(g('intro/scene_2/trees_small.png'), 4);
  const smallPal = pngPalette(g('intro/scene_2/trees_small.png'));
  add('s2_tree_big', objFrame(smallTrees, smallPal, 0, 32, 32));
  add('s2_tree_mid', objFrame(smallTrees, smallPal, 16, 16, 32));
  add('s2_tree_small', objFrame(smallTrees, smallPal, 24, 16, 32));
  const playerPal = loadPalette(g('intro/scene_2/player.pal'));
  add('s2_brendan', sheet(g('intro/scene_2/brendan.png'), playerPal, 64, 64, [0, 64, 128, 192]), { width: 64, height: 64 });
  add('s2_may', sheet(g('intro/scene_2/may.png'), playerPal, 64, 64, [0, 64, 128, 192]), { width: 64, height: 64 });
  add('s2_bicycle', sheet(g('intro/scene_2/bicycle.png'), playerPal, 64, 32, [0, 32, 64, 96]), { width: 64, height: 32 });
  // Flygon: mitad izquierda y derecha (64×64 cada una), juntas.
  const flygonTiles = readTiles(g('intro/scene_2/flygon.png'), 4);
  const flygonPal = pngPalette(g('intro/scene_2/flygon.png'));
  add('s2_flygon', beside(objFrame(flygonTiles, flygonPal, 0, 64, 64), objFrame(flygonTiles, flygonPal, 64, 64, 64)));
  add('s2_manectric', sheet(g('intro/scene_2/manectric.png'), pngPalette(g('intro/scene_2/manectric.png')), 64, 64, [0, 64, 128, 192]), { width: 64, height: 64 });
  add('s2_torchic', sheet(g('intro/scene_2/torchic.png'), pngPalette(g('intro/scene_2/torchic.png')), 32, 32, [0, 16, 32, 48, 64, 80]), { width: 32, height: 32 });
  add('s2_volbeat', sheet(g('intro/scene_2/volbeat.png'), pngPalette(g('intro/scene_2/volbeat.png')), 32, 32, [0, 16]), { width: 32, height: 32 });

  // ---- Escena 3: la Poké Ball, Groudon, Kyogre, las nubes, los rayos y Rayquaza (bg.pal: 256 colores).
  const s3 = (p: string): string => g(`intro/scene_3/${p}`);
  const s3Pal = loadPalette(s3('bg.pal'));
  add('s3_pokeball', composeBg({ tiles: readTiles(s3('pokeball.png'), 8), map: bin('intro/scene_3/pokeball_map.bin'), palette: pngPalette(s3('pokeball.png')), widthTiles: 32, heightTiles: 32, affine: true }));
  for (const mon of ['groudon', 'kyogre'] as const) {
    // Mapa afín de 512×512 (con las poses una debajo de otra); se repite (BGCNT_WRAP).
    add(`s3_${mon}`, composeBg({ tiles: readTiles(s3(`${mon}.png`), 8), map: bin(`intro/scene_3/${mon}.bin`), palette: s3Pal, widthTiles: 64, heightTiles: 64, affine: true }));
    add(`s3_${mon}_bg`, composeBg({ tiles: readTiles(s3('legend_bg.png'), 4), map: bin(`intro/scene_3/${mon}_bg.bin`), palette: s3Pal, widthTiles: 32, heightTiles: 32, transparent: false }));
  }
  const cloudTiles = readTiles(s3('clouds.png'), 4);
  add('s3_clouds_left', composeBg({ tiles: cloudTiles, map: bin('intro/scene_3/clouds_left.bin'), palette: s3Pal, widthTiles: 64, heightTiles: 32 }));
  add('s3_clouds_right', composeBg({ tiles: cloudTiles, map: bin('intro/scene_3/clouds_right.bin'), palette: s3Pal, widthTiles: 64, heightTiles: 32 }));
  add('s3_clouds_sun', composeBg({ tiles: cloudTiles, map: bin('intro/scene_3/clouds_sun.bin'), palette: s3Pal, widthTiles: 32, heightTiles: 32, transparent: false }));
  add('s3_rayquaza', composeBg({ tiles: readTiles(s3('rayquaza.png'), 4), map: bin('intro/scene_3/rayquaza.bin'), palette: s3Pal, widthTiles: 32, heightTiles: 32 }));
  add('s3_rayquaza_clouds', composeBg({ tiles: readTiles(s3('rayquaza_clouds.png'), 4), map: bin('intro/scene_3/rayquaza_clouds.bin'), palette: s3Pal, widthTiles: 32, heightTiles: 32, transparent: false }));
  add('s3_lightning', sheet(s3('lightning.png'), pngPalette(s3('lightning.png')), 32, 32, [0, 16, 32, 48, 64, 80]), { width: 32, height: 32 });
  add('s3_bubbles', sheet(s3('bubbles.png'), pngPalette(s3('bubbles.png')), 16, 32, [0, 8, 16, 24, 32]), { width: 16, height: 32 });
  add('s3_rocks', sheet(g('battle_anims/sprites/rocks.png'), pngPalette(g('battle_anims/sprites/rocks.png')), 32, 32, [0, 16, 32, 48, 64, 80]), { width: 32, height: 32 });
  add('s3_orb', objFrame(readTiles(s3('misc.png'), 4), loadPalette(s3('rayquaza_orb.pal')), 16, 64, 64));
  return { images, frames };
};
