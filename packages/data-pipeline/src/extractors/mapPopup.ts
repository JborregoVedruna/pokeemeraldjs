import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';
import { rgbInt } from '../lib/tiles';

const DIR = 'graphics/map_popup';
const THEMES = ['wood', 'marble', 'stone', 'brick', 'underwater', 'stone2'] as const;

/**
 * Cartel del nombre del lugar (map_name_popup.c, OW_POPUP_GENERATION 3): la ventana 1,1 de 10×3 con el fondo
 * del tema (sMapPopUp_Table) y su marco (sMapPopUp_OutlineTable con DrawMapNamePopUpFrame: 12 casillas arriba,
 * 3 a cada lado y 12 abajo), con la paleta de sMapPopUp_PaletteTable. Cada tema sale en una imagen de 96×40
 * (la esquina de la pantalla); map_popup.json dice qué tema tiene cada MAPSEC y los colores del texto.
 */
export const mapPopupExtractor: Extractor = {
  name: 'mapPopup',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (n: string): string => join(root, DIR, n);
    if (!existsSync(file('wood.png'))) return { name: 'mapPopup', outputs: [], count: 0, warnings: ['Sin carteles de lugar'] };
    const outputs: string[] = [];
    const text: Record<string, { fg: number; shadow: number }> = {};
    const render = (theme: string, pal: readonly Rgb[]): RgbaImage => {
      const img: RgbaImage = { width: 96, height: 40, rgba: new Uint8Array(96 * 40 * 4) };
      const body = decodeIndexed(readFileSync(file(`${theme}.png`)));
      const outline = decodeIndexed(readFileSync(file(`${theme}_outline.png`)));
      const put = (src: { header: { width: number }; pixels: Uint8Array }, tile: number, tx: number, ty: number): void => {
        const per = src.header.width / 8;
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            const px = (src.pixels[(Math.floor(tile / per) * 8 + y) * src.header.width + (tile % per) * 8 + x] ?? 0) & 0xf;
            if (!px) continue;
            const c = pal[px] ?? [0, 0, 0];
            img.rgba.set([c[0], c[1], c[2], 255], ((ty * 8 + y) * 96 + tx * 8 + x) * 4);
          }
      };
      // Fondo: 80×24 en la casilla 1,1 (BlitBitmapToWindow).
      for (let t = 0; t < 30; t++) put(body, t, 1 + (t % 10), 1 + Math.floor(t / 10));
      // Marco: arriba 0..11 (x = i - 1 + 1), lados 12..17, abajo 18..29.
      for (let i = 0; i < 12; i++) put(outline, i, i, 0);
      for (let r = 0; r < 3; r++) {
        put(outline, 12 + r * 2, 0, 1 + r);
        put(outline, 13 + r * 2, 11, 1 + r);
      }
      for (let i = 0; i < 12; i++) put(outline, 18 + i, i, 4);
      return img;
    };
    for (const theme of THEMES) {
      if (!existsSync(file(`${theme}.png`))) continue;
      // sMapPopUp_PaletteTable: la madera usa la de su fondo; los demás, la de su marco.
      const pal = loadPalette(file(theme === 'wood' ? 'wood.png' : `${theme}_outline.png`));
      const out = join(ctx.assetsDir, 'map_popup', `${theme}.png`);
      writeBinary(out, encodeRgba(96, 40, render(theme, pal).rgba));
      outputs.push(out);
      // FONT_NORMAL: letra 2 y sombra 3 de la paleta 14.
      text[theme] = { fg: rgbInt(pal[2] ?? [0, 0, 0]), shadow: rgbInt(pal[3] ?? [0, 0, 0]) };
    }
    // Con burbujas bajo el agua (WEATHER_UNDERWATER_BUBBLES), el tema submarino con underwater.pal.
    if (existsSync(file('underwater.pal'))) {
      const pal = loadPalette(file('underwater.pal'));
      const out = join(ctx.assetsDir, 'map_popup', 'underwater_bubbles.png');
      writeBinary(out, encodeRgba(96, 40, render('underwater', pal).rgba));
      outputs.push(out);
      text['underwater_bubbles'] = { fg: rgbInt(pal[2] ?? [0, 0, 0]), shadow: rgbInt(pal[3] ?? [0, 0, 0]) };
    }
    // Las franjas de Blanco y Negro (OW_POPUP_GENERATION GEN_5), en sus dos colores.
    const bw: Record<string, { fg: number; shadow: number }> = {};
    for (const color of ['black', 'white']) {
      if (!existsSync(file(`bw/${color}.pal`))) continue;
      const pal = loadPalette(file(`bw/${color}.pal`));
      for (const n of ['primary', 'secondary']) {
        const img = spriteRgba(file(`bw/bw_${n}.png`), pal);
        const out = join(ctx.assetsDir, 'map_popup', `bw_${n}_${color}.png`);
        writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
        outputs.push(out);
      }
      bw[color] = { fg: rgbInt(pal[2] ?? [0, 0, 0]), shadow: rgbInt(pal[3] ?? [0, 0, 0]) };
    }
    const source = readFileSync(join(root, 'src/map_name_popup.c'), 'utf8');
    const table = /sMapSectionToThemeId\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(source)?.[1] ?? '';
    const sections: Record<string, string> = {};
    for (const m of table.matchAll(/\[(MAPSEC_\w+)\]\s*=\s*MAPPOPUP_THEME_(\w+)/g)) sections[m[1] ?? ''] = (m[2] ?? 'WOOD').toLowerCase();
    const json = join(ctx.dataDir, 'map_popup.json');
    writeJson(json, { default: 'wood', sections, text, bw });
    outputs.push(json);
    return { name: 'mapPopup', outputs, count: outputs.length, warnings: [] };
  },
};
