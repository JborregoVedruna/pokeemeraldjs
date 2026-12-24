import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, pngPalette, type RgbaImage } from '../lib/gbaGraphics';
import { composeBg, objFrame, readTiles, sheet } from '../lib/introMovie';
import { encodeRgba, type Rgb } from '../lib/png';

/** RGB de 5 bits del GBA a 8 bits. */
const rgb5 = (r: number, g: number, b: number): Rgb => [(r << 3) | (r >> 2), (g << 3) | (g >> 2), (b << 3) | (b >> 2)];

/** Una tabla IntroCreditsSpriteMetadata de intro_credits_graphics.c: dibujo, tamaño, posición y velocidad. */
const sceneryMetadata = (source: string, name: string): { anim: number; w: number; h: number; x: number; y: number; xOff: number }[] => {
  const body = new RegExp(`${name}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(source)?.[1] ?? '';
  return [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => {
    const e = m[1] ?? '';
    const num = (field: string): number => Number(new RegExp(`\\.${field}\\s*=\\s*(0x[0-9a-fA-F]+|\\d+)`).exec(e)?.[1] ?? 0);
    const [w, h] = (/SPRITE_SHAPE\((\d+)x(\d+)\)/.exec(e)?.slice(1) ?? ['32', '32']).map(Number);
    return { anim: num('animNum'), w: w ?? 32, h: h ?? 32, x: num('x'), y: num('y'), xOff: num('xOff') };
  });
};

/** El primer tile de cada animación de una tabla `sAnims_*` (ANIMCMD_FRAME(n, …) de cada sAnim_*). */
const animStarts = (source: string, table: string): number[] => {
  const names = [...(new RegExp(`${table}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(source)?.[1] ?? '').matchAll(/(sAnim_\w+)/g)].map((m) => m[1] ?? '');
  return names.map((n) => Number(new RegExp(`${n}\\[\\]\\s*=\\s*\\{\\s*ANIMCMD_FRAME\\(\\s*(\\d+)`).exec(source)?.[1] ?? 0));
};

/**
 * Créditos (credits.c, data/credits.h, intro_credits_graphics.c):
 *  - Las cinco escenas de la bici (LoadCreditsSceneGraphics): BG1 la hierba con su paleta (mañana, atardecer, noche),
 *    BG3 y BG2 las dos pantallas del mapa del paisaje (nubes y mar, árboles o casas) y sus sprites que pasan; el mar
 *    alterna los colores 9 y 10 (CycleSceneryPalette 0) y la ciudad los 12 y 13 (modo 2): las dos versiones.
 *  - El jugador y el rival en bici (brendan_credits / may_credits, 7 dibujos de 64×64) y la bici (4 de 64×32).
 *  - La hierba de las diapositivas de Pokémon (gBirchGrassTilemap), "THE END" (sTheEnd_LetterMap_*) y las páginas.
 */
export const creditsExtractor: Extractor = {
  name: 'credits',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const g = (p: string): string => join(root, 'graphics', p);
    const s2 = (p: string): string => g(`intro/scene_2/${p}`);
    const bin = (p: string): Buffer => readFileSync(g(p));
    const outputs: string[] = [];
    const warnings: string[] = [];
    const save = (name: string, img: RgbaImage): string => {
      const file = join(ctx.assetsDir, 'credits', `${name}.png`);
      writeBinary(file, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(file);
      return `credits/${name}.png`;
    };
    const graphics = ctx.source.read('src/intro_credits_graphics.c');
    const creditsC = ctx.source.read('src/credits.c');

    // La hierba (paleta 15).
    const grassTiles = readTiles(s2('grass.png'), 4);
    const grassImg = (name: string, pal: readonly Rgb[]): string => {
      const palette: Rgb[] = [...Array.from({ length: 240 }, () => [0, 0, 0] as const), ...pal.slice(0, 16)];
      return save(name, composeBg({ tiles: grassTiles, map: bin('intro/scene_2/grass_map.bin'), palette, widthTiles: 32, heightTiles: 32 }));
    };
    const grassMorning = grassImg('grass_morning', pngPalette(s2('grass.png')));
    const grassSunset = grassImg('grass_sunset', loadPalette(s2('grass_sunset.pal')));
    const grassNight = grassImg('grass_night', loadPalette(s2('grass_night.pal')));

    // Un paisaje: BG3 (pantalla 6) y BG2 (pantalla 7) con una paleta, y su versión con los colores cambiados.
    const scenery = (name: string, tilesFile: string, mapFile: string, pal: readonly Rgb[], swap?: (p: Rgb[]) => void): { bg3: string; bg2: string; bg3b?: string; bg2b?: string } => {
      const tiles = readTiles(s2(tilesFile), 4);
      const map = bin(`intro/scene_2/${mapFile}`);
      const draw = (palette: readonly Rgb[], suffix: string): { bg3: string; bg2: string } => ({
        bg3: save(`${name}_bg3${suffix}`, composeBg({ tiles, map: map.subarray(0, 2048), palette, widthTiles: 32, heightTiles: 32, transparent: false })),
        bg2: save(`${name}_bg2${suffix}`, composeBg({ tiles, map: map.subarray(2048), palette, widthTiles: 32, heightTiles: 32 })),
      });
      const base = draw(pal, '');
      if (!swap) return base;
      const other = [...pal] as Rgb[];
      swap(other);
      const alt = draw(other, '_b');
      return { ...base, bg3b: alt.bg3, bg2b: alt.bg2 };
    };
    const swap910 = (p: Rgb[]): void => {
      const a = p[9] ?? [0, 0, 0];
      p[9] = p[10] ?? [0, 0, 0];
      p[10] = a;
    };
    // CycleSceneryPalette(2): con (vblank & 4) los colores 12/13 son RGB(7,9,15)/RGB(21,20,0); si no, RGB(28,24,0)/RGB(7,9,15).
    const housesPal = loadPalette(s2('houses.pal'));
    const housesA = [...housesPal] as Rgb[];
    housesA[12] = rgb5(7, 9, 15);
    housesA[13] = rgb5(21, 20, 0);
    const oceanMorning = scenery('ocean_morning', 'clouds_bg.png', 'clouds_bg_map.bin', loadPalette(s2('clouds_bg.pal')), swap910);
    const oceanSunset = scenery('ocean_sunset', 'clouds_bg.png', 'clouds_bg_map.bin', loadPalette(s2('clouds_bg_sunset.pal')), swap910);
    const forest = scenery('forest', 'trees.png', 'trees_map.bin', loadPalette(s2('trees_sunset.pal')));
    const city = scenery('city', 'houses.png', 'houses_map.bin', housesA, (p) => {
      p[12] = rgb5(28, 24, 0);
      p[13] = rgb5(7, 9, 15);
    });

    // Los sprites que pasan (CreateMovingScenerySprites): cada dibujo es el tile de su animación.
    const movers = (name: string, file: string, pal: readonly Rgb[], table: string, anims: string, vertical: boolean) => {
      const tiles = readTiles(s2(file), 4);
      const starts = animStarts(graphics, anims);
      return sceneryMetadata(graphics, table).map((m, i) => ({
        image: save(`${name}_${i}`, objFrame(tiles, pal, starts[m.anim] ?? 0, m.w, m.h)),
        x: m.x, y: m.y, xOff: m.xOff, vertical,
      }));
    };
    const clouds = movers('clouds', 'clouds.png', pngPalette(s2('clouds.png')), 'sSpriteMetadata_Clouds', 'sAnims_Clouds', false);
    const cloudsSunset = movers('clouds_sunset', 'clouds.png', loadPalette(s2('clouds_sunset.pal')), 'sSpriteMetadata_Clouds', 'sAnims_Clouds', false);
    const trees = movers('trees', 'trees_small.png', loadPalette(s2('trees_sunset.pal')), 'sSpriteMetadata_Trees', 'sAnims_Trees', true);
    const houses = movers('houses', 'house_silhouette.png', pngPalette(s2('house_silhouette.png')), 'sSpriteMetadata_HouseSilhouette', 'sAnims_HouseSilhouette', true);

    // El jugador y el rival (7 dibujos de 64×64: 0, 64 … 384) y la bici con la paleta de cada uno.
    const riders: Record<string, { sheet: string; bike: string }> = {};
    for (const [gender, who] of [['male', 'brendan'], ['female', 'may']] as const) {
      const pal = pngPalette(s2(`${who}_credits.png`));
      riders[gender] = {
        sheet: save(`${gender}`, sheet(s2(`${who}_credits.png`), pal, 64, 64, [0, 64, 128, 192, 256, 320, 384])),
        bike: save(`${gender}_bicycle`, sheet(s2('bicycle.png'), pal, 64, 32, [0, 32, 64, 96])),
      };
    }

    // La hierba de las diapositivas (Task_LoadShowMons): tiles de starter_choose con su paleta desde el color 1.
    const birchPal = pngPalette(g('starter_choose/tiles.png'));
    const monsBg = save('mons_bg', composeBg({ tiles: readTiles(g('starter_choose/tiles.png'), 4), map: bin('starter_choose/birch_grass.bin'), palette: birchPal, widthTiles: 32, heightTiles: 32, transparent: false }));

    // "THE END" (DrawTheEnd): todo el tile 1 y las letras de 3×5 tiles (desde el 80; bit 7 volteo vertical, bit 6 horizontal).
    const endTiles = readTiles(g('credits/the_end_copyright.png'), 4);
    const endPal = pngPalette(g('intro/copyright.png'));
    const letter = (name: string): number[] =>
      [...(new RegExp(`${name}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(creditsC)?.[1] ?? '').matchAll(/0x[0-9A-Fa-f]+|\d+/g)].map((m) => Number(m[0]));
    const endMap = new Uint16Array(32 * 32).fill(1);
    const put = (map: number[], bx: number, by: number): void => {
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 3; x++) {
          const t = map[y * 3 + x] ?? 0xff;
          endMap[(by + y) * 32 + bx + x] = t === 0xff ? 1 : ((t & 0x3f) + 80) | (t & 0x80 ? 1 << 11 : 0) | (t & 0x40 ? 1 << 10 : 0);
        }
      }
    };
    const T = letter('sTheEnd_LetterMap_T');
    const Hl = letter('sTheEnd_LetterMap_H');
    const E = letter('sTheEnd_LetterMap_E');
    const N = letter('sTheEnd_LetterMap_N');
    const D = letter('sTheEnd_LetterMap_D');
    put(T, 3, 7);
    put(Hl, 7, 7);
    put(E, 11, 7);
    put(E, 16, 7);
    put(N, 20, 7);
    put(D, 24, 7);
    const theEnd = save('the_end', composeBg({ tiles: endTiles, map: Buffer.from(endMap.buffer), palette: endPal, widthTiles: 30, heightTiles: 20, transparent: false }));
    const blank = save('the_end_blank', composeBg({ tiles: endTiles, map: Buffer.from(new Uint16Array(32 * 32).fill(1).buffer), palette: endPal, widthTiles: 30, heightTiles: 20, transparent: false }));

    // Las páginas: 5 entradas por página (sCreditsEntryPointerTable); `_` es la entrada vacía.
    const creditsH = ctx.source.read('src/data/credits.h');
    const entries = new Map<string, { text: string; title: boolean }>();
    for (const m of creditsH.matchAll(/struct CreditsEntry (sCreditsEntry_\w+)\s*=\s*\{\s*\d+,\s*(TRUE|FALSE),\s*(sCreditsText_\w+)\s*\}/g)) {
      entries.set(m[1] ?? '', { text: `credits.${m[3] ?? ''}`, title: m[2] === 'TRUE' });
    }
    const table = /sCreditsEntryPointerTable\[PAGE_COUNT\]\[ENTRIES_PER_PAGE\]\s*=\s*\{([\s\S]*?)\n\};/.exec(creditsH)?.[1] ?? '';
    const empty = entries.get('sCreditsEntry_EmptyString') ?? { text: 'credits.sCreditsText_EmptyString', title: false };
    const pages = [...table.matchAll(/\[PAGE_\w+\]\s*=\s*\{([^}]*)\}/g)].map((m) =>
      (m[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => (s === '_' ? empty : entries.get(s.replace(/^&/, '')) ?? empty)),
    );
    if (pages.length === 0) warnings.push('Sin páginas de créditos');

    // Colores del texto (PrintCreditsText con la paleta 8 de credits.pal): título gris claro con sombra roja; el resto
    // blanco con sombra gris oscuro. Los fundidos de las páginas van a COLOR_LIGHT_GREEN o COLOR_DARK_GREEN.
    const textPal = loadPalette(g('credits/credits.pal'));
    const hex = (c: Rgb | undefined): number => (c ? (c[0] << 16) | (c[1] << 8) | c[2] : 0);
    const json = join(ctx.dataDir, 'credits.json');
    writeJson(json, {
      music: 'mus_credits', endMusic: 'mus_end',
      scenes: {
        ocean_morning: { bg1: grassMorning, ...oceanMorning, cycle: 'swap', movers: clouds },
        ocean_sunset: { bg1: grassSunset, ...oceanSunset, cycle: 'swap', movers: cloudsSunset },
        forest_rival_arrive: { bg1: grassSunset, ...forest, movers: trees },
        forest_catch_rival: { bg1: grassSunset, ...forest, movers: trees },
        city_night: { bg1: grassNight, ...city, cycle: 'swap', movers: houses },
      },
      riders,
      monsBg,
      monBgColors: [hex(rgb5(31, 31, 20)), hex(rgb5(31, 20, 20)), hex(rgb5(20, 20, 31))],
      monSpritePos: [...(/sMonSpritePos\[\]\[2\]\s*=\s*\{([\s\S]*?)\};/.exec(creditsC)?.[1] ?? '').matchAll(/\{\s*(\d+),\s*(\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])]),
      monSlides: Number(/#define NUM_MON_SLIDES (\d+)/.exec(creditsC)?.[1] ?? 71),
      theEnd,
      theEndBlank: blank,
      pages,
      textColors: { title: { fg: hex(textPal[3]), shadow: hex(textPal[4]) }, normal: { fg: hex(textPal[1]), shadow: hex(textPal[2]) } },
      fadeColors: { bike: hex(rgb5(13, 20, 12)), mons: hex(rgb5(7, 11, 6)) },
    });
    outputs.push(json);
    return { name: 'credits', count: pages.length, outputs, warnings };
  },
};
