import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { composeTilemap, loadPalette, PaletteRam } from '../lib/gbaGraphics';
import { composeSheet, encodeSheet, readSheet, type Sheet } from '../lib/indexedLayers';
import { writeBinary, writeJson } from '../lib/io';
import { encodeRgba, type Rgb } from '../lib/png';
import { rgbInt } from '../lib/tiles';

const DIR = 'graphics/pokenav';

/** Un trozo de una hoja leída por casillas seguidas (memoria de sprites en 1D). */
const strip = (sheet: Sheet, first: number, cols: number, rows: number): Sheet => {
  const per = sheet.width / 8;
  const pixels = new Uint8Array(cols * rows * 64);
  for (let i = 0; i < cols * rows; i++)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const t = first + i;
        pixels[(Math.floor(i / cols) * 8 + y) * cols * 8 + (i % cols) * 8 + x] = sheet.pixels[(Math.floor(t / per) * 8 + y) * sheet.width + (t % per) * 8 + x] ?? 0;
      }
  return { width: cols * 8, height: rows * 8, pixels };
};

/** Varias hojas del mismo alto, una al lado de otra. */
const beside = (parts: readonly Sheet[]): Sheet => {
  const width = parts.reduce((w, p) => w + p.width, 0);
  const height = parts[0]?.height ?? 0;
  const pixels = new Uint8Array(width * height);
  let left = 0;
  for (const p of parts) {
    for (let y = 0; y < height; y++) pixels.set(p.pixels.subarray(y * p.width, (y + 1) * p.width), y * width + left);
    left += p.width;
  }
  return { width, height, pixels };
};

/** La misma hoja en espejo. */
const mirrored = (sheet: Sheet): Sheet => ({ ...sheet, pixels: sheet.pixels.map((_p, i) => sheet.pixels[Math.floor(i / sheet.width) * sheet.width + sheet.width - 1 - (i % sheet.width)] ?? 0) });

/** El fichero del original: allí el mapa de la región lleva el nombre de la suya. */
const original = (name: string): string => (name === 'region_map' ? 'hoenn_map' : name);

/**
 * Las pantallas del POKéNAV (pokenav_main_menu.c, pokenav_menu_handler_gfx.c, pokenav_region_map.c): la cabecera y la
 * barra de ayuda, el fondo y las opciones del menú, los letreros de cada pantalla y el mapa con su zoom y los planos de las
 * ciudades. `pokenav_screens.json`: colores, planos de cada ciudad y monumentos de cada ruta.
 */
export const pokenavScreensExtractor: Extractor = {
  name: 'pokenavScreens',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { root } = ctx.source;
    const file = (n: string): string => join(root, DIR, n);
    if (!existsSync(file('header.png'))) return { name: 'pokenavScreens', outputs: [], count: 0, warnings: ['Sin gráficos del POKéNAV'] };
    const outputs: string[] = [];
    const warnings: string[] = [];
    const save = (name: string, data: Buffer | Uint8Array): void => {
      const out = join(ctx.assetsDir, 'pokenav', `${name}.png`);
      writeBinary(out, data);
      outputs.push(out);
    };
    const color = (pal: readonly Rgb[], i: number): number => rgbInt(pal[i] ?? [0, 0, 0]);
    // DARK_GRAY y LIGHT_GRAY sobre un fondo; en las listas de Pokémon, el sexo en LIGHT_RED/GREEN o LIGHT_GREEN/BLUE.
    const textFill = (pal: readonly Rgb[], fill = 1) => ({ fg: color(pal, 2), shadow: color(pal, 3), fill: color(pal, fill) });
    const monList = (pal: readonly Rgb[]) => ({ ...textFill(pal), male: { fg: color(pal, 5), shadow: color(pal, 6) }, female: { fg: color(pal, 7), shadow: color(pal, 8) } });

    // La cabecera (BG0): la barra de arriba y, en las filas 21 a 23, la de ayuda, que sube 32 píxeles al abrir algo.
    const headerPal = loadPalette(file('header.png'));
    save('header', encodeSheet(composeSheet(readSheet(file('header.png')), readFileSync(file('header.bin')), 32, 24), headerPal));
    const messagePal = loadPalette(file('message.png'));
    save('message', encodeSheet(composeSheet(readSheet(file('message.png')), readFileSync(file('message.bin')), 32, 20), messagePal));
    save('device', encodeSheet(composeSheet(readSheet(file('device_outline.png')), readFileSync(file('device_outline_map.bin')), 32, 20), loadPalette(file('device_outline.png'))));
    // El fondo de puntos: azul en el menú principal y morado (colores 7 y 8) en CONDICIÓN.
    const dotsPal = loadPalette(file('bg_dots.png'));
    const dots = composeSheet(readSheet(file('bg_dots.png')), readFileSync(file('bg_dots.bin')), 32, 20);
    save('dots_blue', encodeSheet(dots, dotsPal));
    save('dots_purple', encodeSheet(dots, dotsPal.map((c, i) => (i === 1 || i === 2 ? dotsPal[i + 6] ?? c : c))));
    save('nav_icon', encodeSheet(readSheet(file('nav_icon.png')), loadPalette(file('nav_icon.png'))));
    save('blue_light', encodeSheet(readSheet(file('blue_light.png')), loadPalette(file('blue_light.png'))));

    // Las opciones: cuatro trozos de 32×16 (el elegido crece por trozos al entrar), cada una con su paleta.
    const gfx = ctx.source.read('src/pokenav_menu_handler_gfx.c').replace(/\r/g, '');
    const tags = [...gfx.matchAll(/#define (PALTAG_OPTIONS_(?:DEFAULT|BLUE|PINK|BEIGE|RED)) (\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])] as const);
    const firstTag = Math.min(...tags.map(([, n]) => n));
    const optionsPal = loadPalette(file('options/options.pal'));
    const options: Record<string, string> = { region_map: 'RegionMap', condition: 'Condition', match_call: 'MatchCall', ribbons: 'Ribbons', switch_off: 'SwitchOff', party: 'Party', search: 'Search', cool: 'Cool', beauty: 'Beauty', cute: 'Cute', smart: 'Smart', tough: 'Tough', cancel: 'Cancel' };
    for (const [name, label] of Object.entries(options)) {
      const tag = new RegExp(`sOptionsLabelGfx_${label}\\[\\]\\s*=\\s*\\{\\w+, (\\w+)`).exec(gfx)?.[1];
      const pal = (tags.find(([t]) => t === tag)?.[1] ?? firstTag) - firstTag;
      const sheet = readSheet(file(`options/${original(name)}.png`));
      save(`option_${name}`, encodeSheet(beside([0, 1, 2, 3].map((i) => strip(sheet, i * 8, 4, 2))), optionsPal.slice(pal * 16, pal * 16 + 16)));
    }

    // Los letreros de la izquierda: dos trozos de 64×32 o, los de un apartado, de 32×16.
    const main = ctx.source.read('src/pokenav_main_menu.c').replace(/\r/g, '');
    const leftPal = loadPalette(file('left_headers/palette.pal'));
    const leftTag = (name: string): number => Number(new RegExp(`gPokenavLeftHeader${name}_Gfx,(?:\\s*\\.size = \\w+,)?\\s*\\.tag = (\\d+)`).exec(main.slice(main.indexOf('sMenuLeftHeaderSpriteSheets[]')))?.[1] ?? 0);
    for (const [name, label] of [['main_menu', 'MainMenu'], ['condition', 'Condition'], ['ribbons', 'Ribbons'], ['match_call', 'MatchCall'], ['region_map', 'HoennMap']] as const) {
      const sheet = readSheet(file(`left_headers/${original(name)}.png`));
      const pal = leftPal.slice(leftTag(label) * 16, leftTag(label) * 16 + 16);
      for (let part = 0; part * 32 < sheet.height; part++) save(`left_${name}_${part}`, encodeSheet(strip(sheet, part * 32, 8, 4), pal));
    }
    for (const [name, label] of [['party', 'Party'], ['search', 'Search'], ['cool', 'Cool'], ['beauty', 'Beauty'], ['cute', 'Cute'], ['smart', 'Smart'], ['tough', 'Tough']] as const) {
      const sheet = readSheet(file(`left_headers/${original(name)}.png`));
      save(`left_${name}`, encodeSheet(beside([strip(sheet, 0, 4, 2), strip(sheet, 8, 4, 2)]), leftPal.slice(leftTag(label) * 16, leftTag(label) * 16 + 16)));
    }

    // ---- MATCH CALL (pokenav_match_call_gfx.c): el fondo, el cursor de las opciones y la bola de quien quiere revancha.
    const callPal = loadPalette(file('match_call/ui.png'));
    save('call_ui', encodeSheet(composeSheet(readSheet(file('match_call/ui.png')), readFileSync(file('match_call/ui.bin')), 32, 20, 0x80), callPal));
    save('call_cursor', encodeSheet(readSheet(file('match_call/options_cursor.png')), loadPalette(file('match_call/options_cursor.png'))));
    const ballPal = loadPalette(file('match_call/pokeball.pal'));
    for (const i of [0, 1]) save(`call_ball_${i}`, encodeSheet(readSheet(file('match_call/pokeball.png')), ballPal.slice(i * 16, i * 16 + 16)));
    // Las flechas de las listas: 8×16 la de la derecha, y 16×8 la de abajo y la de arriba.
    const arrows = readSheet(file('list_arrows.png'));
    const arrowPal = loadPalette(file('list_arrows.png'));
    save('arrow_right', encodeSheet(strip(arrows, 0, 1, 2), arrowPal));
    save('arrow_down', encodeSheet(strip(arrows, 2, 2, 1), arrowPal));
    save('arrow_up', encodeSheet(strip(arrows, 4, 2, 1), arrowPal));
    const listPal = loadPalette(file('match_call/list_window.pal'));
    const messageBoxPal = loadPalette(file('match_call/call_window.pal'));

    // ---- CONDICIÓN (pokenav_conditions_gfx.c): el fondo del gráfico (al buscar, con el recuadro del puesto), la lista de la
    // derecha (Poké Balls, huecos y CANCELAR), los brillos y la lista de resultados.
    const conditionPal = loadPalette(file('condition/graph.png'));
    const graphMap = Buffer.from(readFileSync(file('condition/graph.bin')));
    save('cond_graph', encodeSheet(composeSheet(readSheet(file('condition/graph.png')), graphMap, 32, 20), conditionPal));
    const box = readFileSync(file('options/options.bin'));
    for (let y = 0; y < 4; y++) box.copy(graphMap, ((5 + y) * 32) * 2, y * 18, y * 18 + 18);
    save('cond_graph_search', encodeSheet(composeSheet(readSheet(file('condition/graph.png')), graphMap, 32, 20), conditionPal));
    const cancelPal = loadPalette(file('condition/cancel.pal'));
    for (const i of [0, 1]) save(`cond_cancel_${i}`, encodeSheet(readSheet(file('condition/cancel.png')), cancelPal.slice(i * 16, i * 16 + 16)));
    save('cond_ball', encodeSheet(readSheet(file('condition/pokeball.png')), cancelPal));
    save('cond_placeholder', encodeSheet(readSheet(file('condition/pokeball_placeholder.png')), cancelPal));
    save('cond_sparkle', encodeSheet(readSheet(file('condition/sparkle.png')), loadPalette(file('condition/sparkle.png'))));
    const conditionTextPal = loadPalette(file('condition/text.pal'));
    const resultsPal = loadPalette(file('condition/search_results.png'));
    save('cond_results', encodeSheet(composeSheet(readSheet(file('condition/search_results.png')), readFileSync(file('condition/search_results.bin')), 32, 20), resultsPal));
    const resultsListPal = loadPalette(file('condition/search_results_list.pal'));

    // ---- CINTAS (pokenav_ribbons_list.c, pokenav_ribbons_summary.c): los dos fondos y las cintas, pequeñas (media casilla
    // y su espejo) y grandes, en sus cinco paletas.
    const ribbonListPal = loadPalette(file('ribbons/list_bg.png'));
    save('ribbon_list', encodeSheet(composeSheet(readSheet(file('ribbons/list_bg.png')), readFileSync(file('ribbons/list_bg.bin')), 32, 20), ribbonListPal));
    const ribbonUiPal = loadPalette(file('ribbons/list_ui.pal'));
    const ribbonPal = loadPalette(file('ribbons/summary_bg.png'));
    save('ribbon_summary', encodeSheet(composeSheet(readSheet(file('ribbons/summary_bg.png')), readFileSync(file('ribbons/summary_bg.bin')), 32, 20), ribbonPal));
    const monInfoPal = loadPalette(file('ribbons/mon_info.pal'));
    const small = readSheet(file('ribbons/icons.png'));
    for (let i = 1; i <= 5; i++) {
      const pal = loadPalette(file(`ribbons/icons${i}.pal`));
      save(`ribbon_small_${i}`, encodeSheet(beside([small, mirrored(small)]), pal));
      save(`ribbon_big_${i}`, encodeSheet(readSheet(file('ribbons/icons_big.png')), pal));
    }
    const summary = ctx.source.read('src/pokenav_ribbons_summary.c').replace(/\r/g, '');
    const icons = [...(/RIBBONGFX_CHAMPION,[\s\S]*?\}/.exec(summary)?.[0] ?? '').matchAll(/(RIBBONGFX_\w+),/g)].map((m) => m[1]);
    const gifts = new Set([...summary.matchAll(/\{\d, \d, (\w+),\s*TRUE\}/g)].map((m) => m[1]));
    // sRibbonGfxData, en el orden en que se enseñan: el dibujo, su paleta y si es de las de regalo (van en su propia fila).
    const ribbons = [...summary.matchAll(/\[(\w+?)_RIBBON(_\w+)?\]\s*=\s*\{ (RIBBONGFX_\w+),\s*TO_PAL_OFFSET\(PALTAG_RIBBON_ICONS_(\d)\)\}/g)].map((m) => ({
      id: `${m[1]}${m[2] ?? ''}`.toLowerCase(), icon: icons.indexOf(m[3]), palette: Number(m[4]), gift: gifts.has(`${m[1]}_RIBBON${m[2] ?? ''}`),
    }));
    if (ribbons.length !== 32 || ribbons.some((r) => r.icon < 0)) warnings.push(`Cintas: ${ribbons.length}`);

    // ---- El mapa: entero (512×512, da la vuelta) para poder ampliarlo, el cursor grande y los planos.
    const map = composeTilemap({ tiles: file('region_map/map.png'), map: file('region_map/map.bin'), palette: new PaletteRam().load(loadPalette(file('region_map/map.pal')), 7 * 16), mapWidth: 64, widthTiles: 64, heightTiles: 64, bpp8: true, affine: true });
    save('map', encodeRgba(map.width, map.height, map.rgba));
    save('map_cursor', encodeSheet(readSheet(file('region_map/cursor_large.png')), loadPalette(file('region_map/cursor.pal'))));
    const zoomTiles = readSheet(file('region_map/zoom_tiles.png'));
    const zoomPal = loadPalette(file('region_map/zoom_tiles.png'));
    const cities = [...ctx.source.read('src/data/region_map/city_map_entries.h').matchAll(/\.mapSecId\s*=\s*(\w+),\s*\.index\s*=\s*(\d+),\s*\.tilemap\s*=\s*gPokenavCityMap_(\w+)/g)].map((m) => ({ section: m[1] ?? '', index: Number(m[2]), image: `city_${(m[3] ?? '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()}` }));
    for (const { image } of cities) save(image, encodeSheet(composeSheet(zoomTiles, readFileSync(file(`region_map/city_maps/${image.slice(5)}.bin`)), 10, 10), zoomPal));
    // La leyenda de los planos: 64 casillas seguidas, de las que se ven 12 que van pasando.
    save('city_legend', encodeSheet(strip(readSheet(file('region_map/city_zoom_text.png')), 0, 64, 1), zoomPal));
    const infoPal = loadPalette(file('region_map/info_window.pal'));

    // ---- Qué es cada zona (GetMapsecType) y los monumentos de cada casilla (landmark.c).
    const regionMap = ctx.source.read('src/region_map.c').replace(/\r/g, '');
    const types = /static u8 GetMapsecType\(mapsec_u16_t \w+\)\n\{[\s\S]*?\n\}/.exec(regionMap)?.[0] ?? '';
    const cityFlags = Object.fromEntries([...types.matchAll(/case (MAPSEC_\w+):\n\s*return FlagGet\((FLAG_VISITED_\w+)\) \? MAPSECTYPE_CITY_CANFLY/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const hidden = Object.fromEntries([...types.matchAll(/case (MAPSEC_\w+):\n\s*return FlagGet\((FLAG_\w+)\) \? MAPSECTYPE_\w+ : MAPSECTYPE_NONE/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const landmarkSource = ctx.source.read('src/landmark.c').replace(/\r/g, '');
    const flagOf = new Map([...landmarkSource.matchAll(/struct Landmark Landmark_(\w+) = \{COMPOUND_STRING\("[^"]*"\), (-1|FLAG_\w+)\}/g)].map((m) => [m[1] ?? '', m[2] === '-1' ? null : m[2] ?? null]));
    const lists = new Map([...landmarkSource.matchAll(/const (Landmarks_\w+)\[\]\s*=\s*\{([\s\S]*?)\};/g)].map((m) => [m[1] ?? '', [...(m[2] ?? '').matchAll(/&Landmark_(\w+)/g)].map((l) => l[1] ?? '')]));
    const landmarks = [...(/sLandmarkLists\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(landmarkSource)?.[1] ?? '').matchAll(/\{(MAPSEC_\w+),\s*(\d+),\s*(Landmarks_\w+)\}/g)].map((m) => ({
      section: m[1] ?? '', index: Number(m[2]), names: (lists.get(m[3] ?? '') ?? []).map((n) => ({ text: `landmark.${n}`, flag: flagOf.get(n) ?? null })),
    }));
    // sRegionMap_MapSectionLayout: la zona de cada casilla.
    const layout = [...(/\{\s*\n([\s\S]*)\};/.exec(ctx.source.read('src/data/region_map/region_map_layout.h'))?.[1] ?? '').matchAll(/\{([^}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((c) => c.trim()).filter(Boolean));
    if (cities.length < 20 || Object.keys(cityFlags).length < 16 || landmarks.length < 30) warnings.push(`Mapa: ${cities.length} planos, ${Object.keys(cityFlags).length} ciudades y ${landmarks.length} monumentos`);

    const out = join(ctx.dataDir, 'pokenav_screens.json');
    writeJson(out, {
      // Texto de la barra de ayuda (WHITE, DARK_GRAY; fondo RED y línea LIGHT_RED), de la descripción (BLUE, LIGHT_GREEN) y de la ventana del mapa.
      help: { fg: color(headerPal, 1), shadow: color(headerPal, 2), fill: color(headerPal, 4), line: color(headerPal, 5) },
      message: { fg: color(messagePal, 8), shadow: color(messagePal, 7), fill: color(messagePal, 6) },
      info: { fg: color(infoPal, 2), shadow: color(infoPal, 3), fill: color(infoPal, 1) },
      call: {
        list: { fg: color(listPal, 2), shadow: color(listPal, 3), fill: color(listPal, 1) },
        // El nombre en la página de datos (sobre rojo) y los títulos de sus apartados.
        name: { fg: color(listPal, 2), shadow: color(listPal, 5), fill: color(listPal, 4) },
        field: { fg: color(listPal, 4), shadow: color(listPal, 5) },
        info: { fg: color(callPal, 2), shadow: color(callPal, 3), fill: color(callPal, 1) },
        message: { fg: color(messageBoxPal, 2), shadow: color(messageBoxPal, 3), fill: color(messageBoxPal, 1) },
      },
      condition: {
        // Sobre el gráfico: azul, con el sexo en rojo o verde; la lista de resultados y su puesto.
        text: { fg: color(conditionTextPal, 8), shadow: color(conditionTextPal, 9) },
        male: { fg: color(conditionTextPal, 4), shadow: color(conditionTextPal, 5) },
        female: { fg: color(conditionTextPal, 6), shadow: color(conditionTextPal, 7) },
        list: monList(resultsListPal), info: textFill(resultsPal),
      },
      ribbons: { list: monList(ribbonUiPal), info: textFill(ribbonListPal), name: monList(monInfoPal), index: textFill(ribbonPal), description: textFill(ribbonPal, 4), icons: ribbons },
      cities, cityFlags, hidden, landmarks, layout,
    });
    outputs.push(out);
    return { name: 'pokenavScreens', outputs, count: outputs.length, warnings };
  },
};
