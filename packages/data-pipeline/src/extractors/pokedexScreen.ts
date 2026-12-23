import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { composeTilemap, loadPalette, PaletteRam, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';
import { rgbInt } from '../lib/tiles';

const DIR = 'graphics/pokedex';

/** Sprites de la interfaz (pokedex.c: anims de interface.png): casilla inicial y tamaño. */
const INTERFACE: readonly [string, number, number, number][] = [
  ['menu_cursor', 4, 8, 16], ['scroll_bar', 3, 8, 8], ['scroll_arrow', 1, 16, 8], ['rotating_ball', 16, 32, 32],
  ['start_button', 48, 32, 16], ['search_text', 40, 32, 16], ['select_button', 32, 32, 16], ['menu_text', 56, 32, 16],
  ['seen_text', 64, 64, 32], ['own_text', 96, 64, 32], ['hoenn_text', 160, 32, 16], ['national_text', 168, 32, 16],
  ...Array.from({ length: 10 }, (_, d) => [`hoenn_digit_${d}`, 128 + d * 2, 8, 16] as [string, number, number, number]),
  ...Array.from({ length: 10 }, (_, d) => [`national_digit_${d}`, 176 + d * 2, 8, 16] as [string, number, number, number]),
];

type Tiles = { readonly width: number; readonly pixels: Uint8Array };

const readTiles = (file: string): Tiles => {
  const { header, pixels } = decodeIndexed(readFileSync(file));
  return { width: header.width, pixels };
};

const blank = (width: number, height: number, color?: Rgb): RgbaImage => {
  const rgba = new Uint8Array(width * height * 4);
  if (color) for (let i = 0; i < width * height; i++) rgba.set([color[0], color[1], color[2], 255], i * 4);
  return { width, height, rgba };
};

/** Un mapa de casillas de 32 de ancho sobre una imagen (las casillas con color 0 dejan ver lo de debajo). */
const drawMap = (target: RgbaImage, tiles: Tiles, map: Buffer, palette: readonly Rgb[]): void => {
  const perRow = tiles.width / 8;
  for (let ty = 0; ty < target.height / 8; ty++)
    for (let tx = 0; tx < target.width / 8; tx++) {
      const offset = (ty * 32 + tx) * 2;
      if (offset + 1 >= map.length) continue;
      const e = map.readUInt16LE(offset);
      const tile = e & 0x3ff;
      const pal = e >> 12;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const sx = (tile % perRow) * 8 + (e & 0x400 ? 7 - x : x);
          const sy = Math.floor(tile / perRow) * 8 + (e & 0x800 ? 7 - y : y);
          const px = (tiles.pixels[sy * tiles.width + sx] ?? 0) & 0xf;
          if (px === 0) continue;
          const c = palette[pal * 16 + px] ?? [0, 0, 0];
          target.rgba.set([c[0], c[1], c[2], 255], ((ty * 8 + y) * target.width + tx * 8 + x) * 4);
        }
    }
};

/** El mapa con la paleta cambiada en las casillas que diga `palette` (null: la suya). */
const repaint = (map: Buffer, palette: (x: number, y: number) => number | null): Buffer => {
  const out = Buffer.from(map);
  for (let i = 0; i * 2 + 1 < out.length; i++) {
    const p = palette(i % 32, Math.floor(i / 32));
    if (p !== null) out.writeUInt16LE((out.readUInt16LE(i * 2) & 0xfff) | (p << 12), i * 2);
  }
  return out;
};

/**
 * Pokédex (pokedex.c, pokedex_area_screen.c, pokedex_cry_screen.c): los fondos de la lista, los menús START, la ficha y
 * sus pantallas (área, grito, tamaño), la búsqueda, los sprites y, en `pokedex_screen.json`, los órdenes de la lista, las
 * medidas de la pantalla de tamaño, el color de cada especie y dónde sale cada una.
 */
export const pokedexScreenExtractor: Extractor = {
  name: 'pokedexScreen',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (n: string): string => join(root, DIR, n);
    if (!existsSync(file('menu.png'))) return { name: 'pokedexScreen', outputs: [], count: 0, warnings: ['Sin gráficos de la Pokédex'] };
    const outputs: string[] = [];
    const warnings: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'pokedex', `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const map = (n: string): Buffer => readFileSync(file(n));
    const menu = readTiles(file('menu.png'));
    const hoenn = loadPalette(file('bg_hoenn.pal'));
    const layer = (tilemap: Buffer, palette: readonly Rgb[], height = 160, back?: Rgb): RgbaImage => {
      const img = blank(240, height, back);
      drawMap(img, menu, tilemap, palette);
      return img;
    };
    // Los fondos en sus tres paletas: la de Hoenn, la nacional y la de los resultados de una búsqueda.
    for (const [look, name] of [['hoenn', 'bg_hoenn'], ['national', 'bg_national'], ['results', 'search_results_bg']] as const) {
      const pal = loadPalette(file(`${name}.pal`));
      // La rueda de sprites y los nombres van entre las dos capas.
      save(`list_back_${look}`, layer(map('list_underlay.bin'), pal, 160, [0, 0, 0]));
      save(`list_front_${look}`, layer(map('list.bin'), pal));
      save(`start_menu_${look}`, layer(map(look === 'results' ? 'start_menu_search_results.bin' : 'start_menu_main.bin'), pal, 96));
      // La ficha; sin capturarlo, los cuadros (paleta 3) usan la paleta 0; al registrarlo, sus 7 primeros colores
      // alternan entre los de las paletas 0 y 3 de Hoenn (Task_HandleCaughtMonPageInput).
      const boxes = (count: number, from = pal, offset = 0): Rgb[] => pal.map((c, i) => (i > 48 && i <= 48 + count ? from[i - 48 + offset] ?? c : c));
      save(`info_${look}`, layer(map('info_screen.bin'), pal, 160, [0, 0, 0]));
      save(`info_unowned_${look}`, layer(map('info_screen.bin'), boxes(15), 160, [0, 0, 0]));
      if (look !== 'results') for (const [state, offset] of [['new', 0], ['caught', 48]] as const) save(`info_${state}_${look}`, layer(map('info_screen.bin'), boxes(7, hoenn, offset), 160, [0, 0, 0]));
      save(`size_${look}`, layer(map('size_screen.bin'), pal, 160, [0, 0, 0]));
      // La flecha del botón de repetir el grito (LoadPlayArrowPalette): se enciende mientras suena.
      for (const [state, color] of [['on', [18, 28, 0]], ['off', [15, 21, 0]]] as const) {
        const lit = color.map((v) => (v << 3) | (v >> 2)) as unknown as Rgb;
        save(`cry_${state}_${look}`, layer(map('cry_screen.bin'), pal.map((c, i) => (i === 5 * 16 + 13 ? lit : c))));
      }
      // HighlightScreenSelectBarItem y HighlightSubmenuScreenSelectBarItem: la elegida con la paleta 2 y las demás con la 4.
      const bar = (tilemap: string, selected: (item: number) => boolean): RgbaImage =>
        layer(repaint(map(tilemap), (x, y) => (y < 2 && x >= 1 && x < 29 ? (selected(Math.floor((x - 1) / 7)) ? 2 : 4) : null)), pal, 24);
      for (let s = 0; s < 4; s++) save(`bar_${s}_${look}`, bar('screen_select_bar_main.bin', (i) => i === s));
      for (let s = 0; s < 3; s++) save(`subbar_${s}_${look}`, bar('screen_select_bar_submenu.bin', (i) => i === s || i === 3));
    }

    // La búsqueda: el fondo entero en cada estado (0 elegido, 1 sin elegir, 3 desactivado) y el cuadro de opciones.
    const search = readTiles(file('search_menu.png'));
    const searchPal = loadPalette(file('search_menu.pal'));
    const searchLayer = (tilemap: Buffer): RgbaImage => {
      const img = blank(240, 160, [0, 0, 0]);
      drawMap(img, search, tilemap, searchPal);
      return img;
    };
    for (const dex of ['hoenn', 'national'] as const) {
      const base = map(`search_menu_${dex}.bin`);
      save(`search_${dex}`, searchLayer(base));
      for (const state of [0, 1, 3]) save(`search_${dex}_${state}`, searchLayer(repaint(base, () => state)));
    }
    {
      // DrawOrEraseSearchParameterBox.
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
      drawMap(img, search, box, searchPal);
      save('search_box', img);
    }

    // Interfaz: cada imagen se arma con sus casillas seguidas (memoria de sprites en 1D).
    const iface = readTiles(file('interface.png'));
    for (const [name, start, w, h] of INTERFACE) {
      const img = blank(w, h);
      const cols = w / 8;
      const strip = Buffer.alloc(32 * (h / 8) * 2);
      for (let k = 0; k < cols * (h / 8); k++) strip.writeUInt16LE(start + k, (Math.floor(k / cols) * 32 + (k % cols)) * 2);
      drawMap(img, iface, strip, hoenn);
      save(name, img);
    }
    // Poké Ball de capturado (sCaughtBall_Gfx, 8×16) con la paleta de la ventana (línea 0).
    save('caught_ball', spriteRgba(file('caught_ball.png'), hoenn, 0xf));
    // Lo que se ve en la rueda si no se ha visto la especie (gSpeciesInfo[SPECIES_NONE].frontPic).
    const unknown = join(root, 'graphics/pokemon/question_mark/circled');
    const mark = spriteRgba(join(unknown, 'anim_front.png'), loadPalette(join(unknown, 'normal.pal')));
    save('unknown_mon', { width: 64, height: 64, rgba: mark.rgba.subarray(0, 64 * 64 * 4) });

    // Grito: el fondo de la onda, el medidor y su aguja.
    save('cry_background', spriteRgba(file('cry_screen_bg.png'), undefined, 0xf));
    save('cry_meter', spriteRgba(file('cry_meter.png'), undefined, 0xf));
    save('cry_needle', spriteRgba(file('cry_meter_needle.png'), undefined, 0xf));

    // Área: el mapa, el brillo (una casilla por combinación de bordes), el círculo y "ÁREA DESCONOCIDA".
    save('area_map', composeTilemap({ tiles: file('region_map.png'), map: file('region_map.bin'), palette: new PaletteRam().load(loadPalette(file('region_map.pal')), 7 * 16), mapWidth: 32, widthTiles: 30, heightTiles: 20, bpp8: true }));
    for (const name of ['area_glow', 'area_marker', 'area_unknown']) save(name, spriteRgba(file(`${name}.png`), undefined, 0xf));

    // --- Datos
    const src = (f: string): string => readFileSync(join(root, f), 'utf8').replace(/\r/g, '');
    const constants = src('include/constants/pokedex.h');
    const national = new Map([...(/enum\s+\w*\s*(?:__attribute__\(\(packed\)\)\s*)?\{([\s\S]*?NATIONAL_DEX_NONE[\s\S]*?)\}/.exec(constants)?.[1] ?? '').matchAll(/^\s*(NATIONAL_DEX_\w+)\s*,/gm)].map((m, i) => [m[1] ?? '', i]));
    const ordersSource = src('src/data/pokemon/pokedex_orders.h');
    const order = (name: string): number[] => {
      const body = new RegExp(`${name}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(ordersSource)?.[1] ?? '';
      return [...body.matchAll(/^\s*(NATIONAL_DEX_\w+)/gm)].map((m) => national.get(m[1] ?? '') ?? 0).filter((n) => n > 0);
    };
    const orders = { alphabetical: order('gPokedexOrder_Alphabetical'), weight: order('gPokedexOrder_Weight'), height: order('gPokedexOrder_Height') };

    // Color, medidas y huella de cada especie (por su número nacional).
    const colors = [...(/enum[^{]*\{([^}]*BODY_COLOR_RED[^}]*)\}/.exec(src('include/constants/pokemon.h'))?.[1] ?? '').matchAll(/BODY_COLOR_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
    const species: Record<number, { color: string; scale: number; y: number; trainerScale: number; trainerY: number }> = {};
    const prints: { number: number; file: string }[] = [];
    const footprintFiles = new Map([...src('src/data/graphics/pokemon.h').matchAll(/gMonFootprint_(\w+)\[\]\s*=\s*INCGFX_U8\("([^"]+)"/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const text = src(`src/data/pokemon/species_info/gen_${n}_families.h`);
      // Primero los bloques de cada especie; luego las macros (UNOWN_MISC_INFO, ARCEUS_SPECIES_INFO…) de las que faltan.
      for (const block of [...text.split(/\n    \[SPECIES_/).slice(1), ...text.split(/\n#define /).slice(1)]) {
        const field = (name: string): string | undefined => new RegExp(`\\.${name}\\s*=\\s*([^,\\n]+)`).exec(block)?.[1]?.trim();
        const number = national.get(field('natDexNum') ?? '');
        if (!number || species[number]) continue;
        const num = (name: string, fallback: number): number => Number(field(name) ?? fallback) || 0;
        species[number] = { color: (field('bodyColor') ?? 'BODY_COLOR_GREEN').replace('BODY_COLOR_', '').toLowerCase(), scale: num('pokemonScale', 256), y: num('pokemonOffset', 0), trainerScale: num('trainerScale', 256), trainerY: num('trainerOffset', 0) };
        const print = footprintFiles.get(/FOOTPRINT\((\w+)\)/.exec(block)?.[1] ?? '');
        if (print) prints.push({ number, file: print });
      }
    }
    // Las huellas, en una hoja de 32 por fila: la especie n en la casilla n (DrawFootprint: color 2 de message_box.png).
    const max = Math.max(0, ...prints.map((p) => p.number));
    const sheet = blank(32 * 16, (Math.floor(max / 32) + 1) * 16);
    for (const { number, file: path } of prints) {
      if (!existsSync(join(root, path))) continue;
      const { header, pixels } = decodeIndexed(readFileSync(join(root, path)));
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          const v = pixels[y * header.width + x] ?? 0;
          const on = header.colorType === 0 ? v === 0 : v !== 0;
          if (on) sheet.rgba.set([255, 255, 255, 255], ((Math.floor(number / 32) * 16 + y) * sheet.width + (number % 32) * 16 + x) * 4);
        }
    }
    save('footprints', sheet);
    const box = loadPalette(join(root, 'graphics/text_window/message_box.png'));

    // Dónde sale cada especie: `routes` en el mapa entero y `spots` (cuevas y demás) con un círculo.
    const area = src('src/pokedex_area_screen.c');
    const block = (name: string): string => new RegExp(`${name}\\[[^=]*=\\s*\\{([\\s\\S]*?)\\};`).exec(area)?.[1] ?? '';
    const moving = [...block('sMovingRegionMapSections').matchAll(/MAPSEC_\w+/g)].map((m) => m[0]);
    const landmarks = Object.fromEntries([...block('sLandmarkData').matchAll(/\{(MAPSEC_\w+),\s*(FLAG_\w+)\}/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const hidden = [...block('sSpeciesHiddenFromAreaScreen').matchAll(/SPECIES_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
    const groups = JSON.parse(readFileSync(join(root, 'data/maps/map_groups.json'), 'utf8')) as Record<string, string[]>;
    const mapInfo = new Map<string, { section: string; kind: 'routes' | 'spots' }>();
    for (const [group, kind] of [['gMapGroup_TownsAndRoutes', 'routes'], ['gMapGroup_Dungeons', 'spots'], ['gMapGroup_SpecialArea', 'spots']] as const)
      for (const name of groups[group] ?? []) {
        const raw = JSON.parse(readFileSync(join(root, 'data/maps', name, 'map.json'), 'utf8')) as { id: string; region_map_section: string };
        mapInfo.set(raw.id, { section: raw.region_map_section, kind });
      }
    const areas: Record<string, { routes: string[]; spots: string[] }> = {};
    const mark2 = (id: string, mapId: string): void => {
      const info = mapInfo.get(mapId);
      if (!info || hidden.includes(id) || (info.kind === 'spots' && (moving.includes(info.section) || info.section === 'MAPSEC_NONE'))) return;
      const entry = (areas[id] ??= { routes: [], spots: [] });
      if (!entry[info.kind].includes(info.section)) entry[info.kind].push(info.section);
    };
    type Encounters = { wild_encounter_groups: { for_maps: boolean; encounters: Record<string, unknown>[] }[] };
    const wild = JSON.parse(readFileSync(join(root, 'src/data/wild_encounters.json'), 'utf8')) as Encounters;
    const visited = new Set<string>();
    for (const e of wild.wild_encounter_groups.find((g) => g.for_maps)?.encounters ?? []) {
      // La Cueva Cambiante tiene varias tablas: sin Regalo Misterioso, la primera.
      if (visited.has(String(e['map']))) continue;
      visited.add(String(e['map']));
      for (const value of Object.values(e)) for (const mon of (value as { mons?: { species: string }[] } | null)?.mons ?? []) mark2(mon.species.replace('SPECIES_', '').toLowerCase(), String(e['map']));
    }
    for (const m of block('sFeebasData').matchAll(/\{SPECIES_(\w+),\s*MAP_GROUP\((\w+)\)/g)) mark2((m[1] ?? '').toLowerCase(), m[2] ?? '');

    // Qué zona hay en cada casilla del mapa (sRegionMap_MapSectionLayout), y la casilla de brillo de cada combinación de bordes.
    const layout = [...(/\{\s*\n([\s\S]*)\};/.exec(src('src/data/region_map/region_map_layout.h'))?.[1] ?? '').matchAll(/\{([^}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((c) => c.trim()).filter(Boolean));
    const glowSource = src('src/data/pokedex_area_glow.h');
    const glowTiles = [...(/enum\s*\{([^}]*)\}/.exec(glowSource)?.[1] ?? '').matchAll(/GLOW_TILE_\w+/g)].map((m) => m[0]);
    const flags = new Map([...area.matchAll(/#define (GLOW_(?:EDGE|CORNER)_\w+)\s+\(1 << (\d+)\)/g)].map((m) => [m[1] ?? '', 1 << Number(m[2])]));
    const glow: Record<number, number> = {};
    for (const m of glowSource.matchAll(/\[([^\]]+)\]\s*=\s*(GLOW_TILE_\w+)/g)) glow[(m[1] ?? '').split('|').reduce((a, f) => a | (flags.get(f.trim()) ?? 0), 0)] = glowTiles.indexOf(m[2] ?? '');

    if (orders.alphabetical.length < 300) warnings.push(`Orden alfabético: ${orders.alphabetical.length}`);
    if (Object.keys(species).length < 300) warnings.push(`Especies: ${Object.keys(species).length}`);
    if (layout.length !== 15 || Object.keys(areas).length < 50) warnings.push(`Mapa: ${layout.length} filas, ${Object.keys(areas).length} especies`);
    const out = join(ctx.dataDir, 'pokedex_screen.json');
    // PrintMonDexNum/PrintMonName: TEXT_DYNAMIC_COLOR_6 (15) con sombra LIGHT_GRAY (3); en la búsqueda, DARK_GRAY (2).
    const text = (pal: readonly Rgb[], shadow: number): { fg: number; shadow: number } => ({ fg: rgbInt(pal[15] ?? [0, 0, 0]), shadow: rgbInt(pal[shadow] ?? [0, 0, 0]) });
    const waves = loadPalette(file('cry_screen_bg.png')).slice(8, 16).map(rgbInt);
    writeJson(out, { listText: text(hoenn, 3), searchText: text(searchPal, 2), footprint: rgbInt(box[2] ?? [0, 0, 0]), waves, orders, colors, species, areas, landmarks, layout, glow });
    outputs.push(out);
    return { name: 'pokedexScreen', outputs, count: outputs.length, warnings };
  },
};
