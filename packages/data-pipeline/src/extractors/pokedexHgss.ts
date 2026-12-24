import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import type { Rgb } from '../lib/png';
import { rgbInt } from '../lib/tiles';
import { INTERFACE, blank, drawMap, interfaceSprite, readTiles, repaint, type Tiles } from './pokedexGraphics';

/** Los colores de los textos de la Pokédex HGSS: el normal y el blanco de sus títulos. */
export interface HgssColors {
  readonly text: { readonly fg: number; readonly shadow: number };
  readonly white: { readonly fg: number; readonly shadow: number };
  /** El de los rótulos del ÁREA: su fondo y la sombra de la letra. */
  readonly label: { readonly fill: number; readonly shadow: number };
}
/** Por tema (light, dark) y aspecto (regional, national, results, search). */
export type HgssPalettes = Record<string, Record<string, HgssColors>>;

const LOOKS = [['regional', 'palette_default'], ['national', 'palette_national'], ['results', 'palette_search_results']] as const;
/** Cada página, con su mapa y su hoja de casillas. */
const PAGES = [['info', 'info_screen', 1], ['stats', 'stats_screen', 1], ['evolutions', 'evo_screen_PE', 2], ['forms', 'forms_screen', 2], ['size', 'size_screen', 3]] as const;

/**
 * La Pokédex al estilo HeartGold y SoulSilver (pokedex_plus_hgss.c): los fondos de cada pantalla en sus dos temas (claro y
 * HGSS_DARK_MODE), los de sus letras en minúscula (HGSS_DECAPPED, con "deca_" delante) y las barras de estadísticas.
 */
export const hgssPokedex = (root: string, save: (name: string, img: RgbaImage) => void): HgssPalettes | null => {
  const file = (n: string): string => join(root, 'graphics/pokedex/hgss', n);
  if (!existsSync(file('tileset_menu1.png'))) return null;
  const map = (n: string): Buffer => readFileSync(file(`${n}.bin`));
  const tiles = (n: string): Tiles => readTiles(file(`${n}.png`));
  const menus = [1, 2, 3].map((n) => tiles(`tileset_menu${n}`));
  const paint = (sheet: Tiles, tilemap: Buffer, palette: readonly Rgb[], height = 160, back?: Rgb): RgbaImage => {
    const img = blank(240, height, back);
    drawMap(img, sheet, tilemap, palette);
    return img;
  };
  const colors: HgssPalettes = {};
  for (const theme of ['light', 'dark'] as const) {
    const suffix = theme === 'dark' ? '_dark' : '';
    const put = (name: string, img: RgbaImage): void => save(`hgss/${theme}/${name}`, img);
    const colorsOf = (pal: readonly Rgb[], shadow = 3): HgssColors => {
      const c = (i: number): number => rgbInt(pal[i] ?? [0, 0, 0]);
      return { text: { fg: c(15), shadow: c(shadow) }, white: { fg: c(1), shadow: c(15) }, label: { fill: c(7), shadow: c(5) } };
    };
    const own: Record<string, HgssColors> = (colors[theme] = {});
    for (const [look, name] of LOOKS) {
      const pal = loadPalette(file(`${name}${suffix}.pal`));
      own[look] = colorsOf(pal);
      for (const [prefix, sheet] of [['', tiles('tileset_menu_list')], ['deca_', tiles('tileset_menu_list_DECA')]] as const) {
        put(`${prefix}list_back_${look}`, paint(sheet, map('tilemap_list_screen_underlay'), pal, 160, [0, 0, 0]));
        put(`${prefix}list_front_${look}`, paint(sheet, map('tilemap_list_screen'), pal));
        put(`${prefix}start_menu_${look}`, paint(sheet, map(look === 'results' ? 'tilemap_start_menu_search_results' : 'tilemap_start_menu'), pal, 96));
      }
      const unowned = pal.map((c, i) => (i > 48 && i < 64 ? pal[i - 48] ?? c : c));
      for (const [page, tilemap, sheet] of PAGES) {
        const menu = menus[sheet - 1]!;
        put(`${page}_${look}`, paint(menu, map(`tilemap_${tilemap}`), pal, 160, [0, 0, 0]));
        if (sheet === 1) put(`${page}_unowned_${look}`, paint(menu, map(`tilemap_${tilemap}`), unowned, 160, [0, 0, 0]));
      }
      // La flecha del botón del grito (TryLoadPlayArrowPalette_HGSS), más clara mientras suena.
      const arrow = theme === 'dark' ? { on: [9, 9, 9], off: [3, 3, 3] } : { on: [29, 9, 4], off: [18, 2, 4] };
      for (const state of ['on', 'off'] as const) {
        const lit = arrow[state].map((v) => (v << 3) | (v >> 2)) as unknown as Rgb;
        put(`cry_${state}_${look}`, paint(menus[2]!, map('tilemap_cry_screen'), pal.map((c, i) => (i === 11 ? lit : c))));
      }
      put(`tabs_area_${look}`, paint(menus[0]!, map('SelectBar'), pal, 24));
    }
    const searchPal = loadPalette(file(`palette_search_menu${suffix}.pal`));
    own['search'] = colorsOf(searchPal, 2);
    const sprites = loadPalette(file(`palette_default${suffix}.pal`));
    for (const [prefix, end] of [['', ''], ['deca_', '_DECA']] as const) {
      const sheet = tiles(`tileset_menu_search${end}`);
      for (const dex of ['hoenn', 'national'] as const) {
        const base = map(`tilemap_search_screen_${dex}`);
        const name = dex === 'hoenn' ? 'regional' : dex;
        put(`${prefix}search_${name}`, paint(sheet, base, searchPal, 160, [0, 0, 0]));
        for (const state of [0, 1, 3]) put(`${prefix}search_${name}_${state}`, paint(sheet, repaint(base, () => state), searchPal, 160, [0, 0, 0]));
      }
      put(`${prefix}search_box`, searchBox(sheet, searchPal));
      const iface = tiles(`tileset_interface${end}`);
      for (const sprite of INTERFACE) put(`${prefix}${sprite[0]}`, interfaceSprite(iface, sprite, sprites));
    }
    put('caught_ball', spriteRgba(join(root, 'graphics/pokedex/caught_ball.png'), sprites, 0xf));
  }
  // La flecha de EVO y sus formas (gSpriteTemplate_Arrow), con sus colores del tema oscuro.
  const rtc = join(root, 'graphics/reset_rtc_screen');
  const arrow = loadPalette(join(rtc, 'arrow.pal'));
  const gray = (v: number): Rgb => [v, v, v];
  save('hgss/light/arrow', spriteRgba(join(rtc, 'arrow_right.png'), arrow));
  save('hgss/dark/arrow', spriteRgba(join(rtc, 'arrow_right.png'), arrow.map((c, i) => (i === 1 ? gray(72) : i === 2 ? gray(24) : c))));
  save('hgss/stat_bars', spriteRgba(file('stat_bars.png'), STAT_BARS));
  return colors;
};

/** sStatBarPalette: lo que se ve en la hoja de las barras (el blanco del hueco, la letra y su sombra). */
const RGB5 = (r: number, g: number, b: number): Rgb => [r, g, b].map((v) => (v << 3) | (v >> 2)) as unknown as Rgb;
const STAT_BARS: readonly Rgb[] = Array.from({ length: 16 }, (_, i) => (i === 1 ? RGB5(31, 31, 31) : i === 15 ? RGB5(22, 22, 22) : RGB5(0, 0, 0)));

/** El cuadro de opciones de la búsqueda (DrawOrEraseSearchParameterBox). */
export const searchBox = (sheet: Tiles, palette: readonly Rgb[]): RgbaImage => {
  const box = Buffer.alloc(32 * 14 * 2);
  const put = (x: number, y: number, e: number): void => void box.writeUInt16LE(e, (y * 32 + x) * 2);
  for (let x = 1; x < 13; x++) {
    put(x, 0, 0x80d);
    for (let y = 1; y < 13; y++) put(x, y, 2);
    put(x, 13, 0xd);
  }
  put(0, 0, 0xc0b);
  for (let y = 1; y < 13; y++) put(0, y, 0x40a);
  put(0, 13, 0x40b);
  const img = blank(13 * 8, 14 * 8);
  drawMap(img, sheet, box, palette);
  return img;
};
