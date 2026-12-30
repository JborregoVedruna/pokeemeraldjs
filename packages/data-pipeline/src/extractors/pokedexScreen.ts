import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { resolveConditionals } from '../lib/c/preprocessor';
import { composeTilemap, loadPalette, PaletteRam, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';
import { rgbInt } from '../lib/tiles';
import { INTERFACE, blank, drawMap, interfaceSprite, readTiles, repaint } from './pokedexGraphics';
import { isOfVersion, type RawZone } from '../lib/sharedEncounters';
import { ENCOUNTER_SET_VARIABLE } from './maps';
import { hgssPokedex, searchBox } from './pokedexHgss';

const DIR = 'graphics/pokedex';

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
    for (const [look, name] of [['regional', 'bg_hoenn'], ['national', 'bg_national'], ['results', 'search_results_bg']] as const) {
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
      const name = dex === 'hoenn' ? 'regional' : dex;
      save(`search_${name}`, searchLayer(base));
      for (const state of [0, 1, 3]) save(`search_${name}_${state}`, searchLayer(repaint(base, () => state)));
    }
    save('search_box', searchBox(search, searchPal));

    const iface = readTiles(file('interface.png'));
    for (const sprite of INTERFACE) save(sprite[0], interfaceSprite(iface, sprite, hoenn));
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

    // La versión al estilo HGSS (función opcional).
    const hgss = hgssPokedex(root, save);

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
    const footprintFiles = new Map([...src('src/data/graphics/pokemon.h').matchAll(/gMonFootprint_(\w+)\[\]\s*=\s*INCGFX_U8\("([^"]+)"/g)].filter((m) => !/_gba\./.test(m[2] ?? '')).map((m) => [m[1] ?? '', m[2] ?? '']));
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
    // Y otra con las de Game Boy Advance (footprint_gba.png) de las que la tienen distinta.
    const draw = (gba: boolean): RgbaImage => {
      const sheet = blank(32 * 16, (Math.floor(max / 32) + 1) * 16);
      for (const { number, file: normal } of prints) {
        const styled = normal.replace('.png', '_gba.png');
        const path = gba && existsSync(join(root, styled)) ? styled : normal;
        if (!existsSync(join(root, path))) continue;
        const { header, pixels } = decodeIndexed(readFileSync(join(root, path)));
        for (let y = 0; y < 16; y++)
          for (let x = 0; x < 16; x++) {
            const v = pixels[y * header.width + x] ?? 0;
            const on = header.colorType === 0 ? v === 0 : v !== 0;
            if (on) sheet.rgba.set([255, 255, 255, 255], ((Math.floor(number / 32) * 16 + y) * sheet.width + (number % 32) * 16 + x) * 4);
          }
      }
      return sheet;
    };
    save('footprints', draw(false));
    save('footprints_gba', draw(true));
    const box = loadPalette(join(root, 'graphics/text_window/message_box.png'));

    // Dónde sale cada especie: `routes`, el mapa entero, y `spots` (cuevas y demás) con un círculo.
    // Con sus #if resueltos para este juego: en Kanto no hay Feebas.
    const area = resolveConditionals(src('src/pokedex_area_screen.c'), new Map(ctx.source.defines));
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
    // `wild`: lo que sale en cada mapa a cada hora (sin hora: la tabla de siempre) y los que salen fuera de las tablas.
    const wild: { map: string; section: string; kind: 'routes' | 'spots'; time?: string; set?: { variable: string; value: number }; species: string[] }[] = [];
    const add = (map: string, species: readonly string[], time?: string, set = 0): void => {
      const info = mapInfo.get(map);
      const shown = [...new Set(species)].filter((id) => !hidden.includes(id));
      if (!info || shown.length === 0 || (info.kind === 'spots' && (moving.includes(info.section) || info.section === 'MAPSEC_NONE'))) return;
      wild.push({ map, ...info, ...(time ? { time } : {}), ...(set > 0 ? { set: { variable: ENCOUNTER_SET_VARIABLE, value: set } } : {}), species: shown });
    };
    type Encounters = { wild_encounter_groups: { for_maps: boolean; encounters: Record<string, unknown>[] }[] };
    const tables = JSON.parse(readFileSync(join(root, 'src/data/wild_encounters.json'), 'utf8')) as Encounters;
    // Cuántas tablas van de cada mapa y hora: la Cueva Cambiante tiene varias, y una variable dice cuál vale.
    const counts = new Map<string, number>();
    for (const e of tables.wild_encounter_groups.find((g) => g.for_maps)?.encounters ?? []) {
      const label = String(e['base_label'] ?? '');
      const time = /_(Morning|Day|Evening|Night)$/.exec(label)?.[1]?.toLowerCase();
      const key = `${String(e['map'])}:${time ?? ''}`;
      const set = counts.get(key) ?? 0;
      // Las de Verde Hoja repiten el mapa, pero no son otra tabla suya.
      if (set > 0 && isOfVersion(e as RawZone, 'LeafGreen')) continue;
      counts.set(key, set + 1);
      add(String(e['map']), Object.values(e).flatMap((value) => ((value as { mons?: { species: string }[] } | null)?.mons ?? []).map((mon) => mon.species.replace('SPECIES_', '').toLowerCase())), time, set);
    }
    for (const m of block('sFeebasData').matchAll(/\{SPECIES_(\w+),\s*MAP_GROUP\((\w+)\)/g)) add(m[2] ?? '', [(m[1] ?? '').toLowerCase()], 'always');

    // Qué zona hay en cada casilla del mapa (sRegionMap_MapSectionLayout), y la casilla de brillo de cada combinación de bordes.
    const layout = [...(/\{\s*\n([\s\S]*)\};/.exec(src('src/data/region_map/region_map_layout.h'))?.[1] ?? '').matchAll(/\{([^}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((c) => c.trim()).filter(Boolean));
    const glowSource = src('src/data/pokedex_area_glow.h');
    const glowTiles = [...(/enum\s*\{([^}]*)\}/.exec(glowSource)?.[1] ?? '').matchAll(/GLOW_TILE_\w+/g)].map((m) => m[0]);
    const flags = new Map([...area.matchAll(/#define (GLOW_(?:EDGE|CORNER)_\w+)\s+\(1 << (\d+)\)/g)].map((m) => [m[1] ?? '', 1 << Number(m[2])]));
    const glow: Record<number, number> = {};
    for (const m of glowSource.matchAll(/\[([^\]]+)\]\s*=\s*(GLOW_TILE_\w+)/g)) glow[(m[1] ?? '').split('|').reduce((a, f) => a | (flags.get(f.trim()) ?? 0), 0)] = glowTiles.indexOf(m[2] ?? '');

    if (orders.alphabetical.length < 300) warnings.push(`Orden alfabético: ${orders.alphabetical.length}`);
    if (Object.keys(species).length < 300) warnings.push(`Especies: ${Object.keys(species).length}`);
    if (layout.length !== 15 || wild.length < 50) warnings.push(`Mapa: ${layout.length} filas, ${wild.length} mapas`);
    const out = join(ctx.dataDir, 'pokedex_screen.json');
    // PrintMonDexNum/PrintMonName: TEXT_DYNAMIC_COLOR_6 (15) con sombra LIGHT_GRAY (3); en la búsqueda, DARK_GRAY (2).
    const text = (pal: readonly Rgb[], shadow: number): { fg: number; shadow: number } => ({ fg: rgbInt(pal[15] ?? [0, 0, 0]), shadow: rgbInt(pal[shadow] ?? [0, 0, 0]) });
    const waves = loadPalette(file('cry_screen_bg.png')).slice(8, 16).map(rgbInt);
    const label = (name: string): { fill: number; shadow: number } => {
      const pal = loadPalette(file(`${name}.pal`));
      return { fill: rgbInt(pal[7] ?? [0, 0, 0]), shadow: rgbInt(pal[5] ?? [0, 0, 0]) };
    };
    const areaLabels = { regional: label('bg_hoenn'), national: label('bg_national'), results: label('search_results_bg') };
    writeJson(out, { areaLabels, listText: text(hoenn, 3), searchText: text(searchPal, 2), footprint: rgbInt(box[2] ?? [0, 0, 0]), waves, orders, colors, species, wild, landmarks, layout, glow, ...(ctx.source.version === 'firered' ? { regionMaps: true } : {}), ...(hgss ? { hgss } : {}) });
    outputs.push(out);
    return { name: 'pokedexScreen', outputs, count: outputs.length, warnings };
  },
};
