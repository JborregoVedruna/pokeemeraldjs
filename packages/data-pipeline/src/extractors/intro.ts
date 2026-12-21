import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { encodeRgba } from '../lib/png';
import { introMovieAssets } from '../lib/introMovie';
import { PaletteRam, composeTilemap, crop, hstack, loadPalette, paletteMask, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';

/** Texto de una etiqueta `.string` de un .inc (varias líneas unidas, sin el `$`). */
const incText = (inc: string, label: string): string => {
  const block = new RegExp(`^${label}::\\s*\\n((?:\\s*\\.string\\s+"[^"]*"\\s*\\n?)+)`, 'm').exec(inc)?.[1] ?? '';
  return [...block.matchAll(/\.string\s+"([^"]*)"/g)].map((m) => m[1] ?? '').join('').replace(/\$$/, '');
};

/**
 * Comienzo del juego (intro.c, title_screen.c, main_menu.c, field_special_scene.c):
 * pantalla de copyright, pantalla de título (Rayquaza, nubes, logo, "EMERALD VERSION",
 * PRESS START), fondo del menú principal y la presentación del profesor Birch (fondo,
 * plataforma, Birch, Brendan y May) con sus textos. Imágenes a assets/intro/ y datos a
 * data/intro.json.
 */
export const introExtractor: Extractor = {
  name: 'intro',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    const g = (p: string): string => join(source.root, 'graphics', p);
    const out = join(ctx.assetsDir, 'intro');
    const save = (name: string, img: RgbaImage): string => {
      writeBinary(join(out, name), encodeRgba(img.width, img.height, img.rgba));
      return `intro/${name}`;
    };

    // ---- Copyright (intro.c: gIntroCopyright_*), 240×160.
    const copyrightPal = new PaletteRam().load(loadPalette(g('intro/copyright.png')), 0);
    const copyright = save('copyright.png', composeTilemap({ tiles: g('intro/copyright.png'), map: g('intro/copyright.bin'), palette: copyrightPal, widthTiles: 30, heightTiles: 20 }));

    // ---- Título: pokemon_logo.gbapal (14 paletas) y detrás rayquaza_and_clouds (paleta 14).
    const titleRam = new PaletteRam().load(loadPalette(g('title_screen/pokemon_logo.pal')), 0, 224).load(loadPalette(g('title_screen/rayquaza_and_clouds.pal')), 224);
    const rayquaza = save('title_rayquaza.png', composeTilemap({ tiles: g('title_screen/rayquaza.png'), map: g('title_screen/rayquaza.bin'), palette: titleRam }));
    // Las marcas de Rayquaza (paleta 14, color 15) cambian de color: se exportan aparte en blanco.
    const markings = save('title_markings.png', paletteMask({ tiles: g('title_screen/rayquaza.png'), map: g('title_screen/rayquaza.bin'), palette: titleRam, colorIndex: 14 * 16 + 15 }));
    const clouds = save('title_clouds.png', composeTilemap({ tiles: g('title_screen/clouds.png'), map: g('title_screen/clouds.bin'), palette: titleRam, transparentZero: true }));
    const logo = save('title_logo.png', composeTilemap({ tiles: g('title_screen/pokemon_logo.png'), map: g('title_screen/pokemon_logo.bin'), palette: titleRam, affine: true, mapWidth: 32, transparentZero: true }));
    const version = save('title_version.png', spriteRgba(g('title_screen/emerald_version.png')));
    // PRESS START y el copyright: tiles 1..20 y 21..40 de press_start.png (bloques de 4×1 tiles).
    const pressSheet = spriteRgba(g('title_screen/press_start.png'));
    const tileAt = (t: number): RgbaImage => crop(pressSheet, (Math.floor(t / 4) % 5) * 32 + (t % 4) * 8, Math.floor(t / 20) * 8, 8, 8);
    const strip = (from: number): RgbaImage => hstack(Array.from({ length: 20 }, (_, i) => tileAt(from + i)));
    const pressStart = save('title_press_start.png', strip(1));
    const titleCopyright = save('title_copyright.png', strip(21));

    // ---- Menú principal: color de fondo (main_menu_bg.pal).
    const menuBg = loadPalette(g('interface/main_menu_bg.pal'));

    // ---- Presentación de Birch: fondo degradado (paleta 0) y plataforma (paleta 1) por separado.
    const birchPals = [...loadPalette(g('birch_speech/bg0.pal')), ...loadPalette(g('birch_speech/bg1.pal'))];
    const gradient = loadPalette(g('birch_speech/bg2.pal')).slice(8, 16);
    const birchRam = new PaletteRam().load(birchPals, 0).load(gradient, 1);
    const birchBase = { tiles: g('birch_speech/shadow.png'), map: g('birch_speech/map.bin'), palette: birchRam, widthTiles: 30, heightTiles: 20 };
    // El fondo (paleta 0) se ilumina cargando el degradado de bg2.pal (FadePlatformOut/In):
    // se exporta iluminado (colores de bg0.pal) y el motor lo funde desde/hacia negro.
    const birchBg = save('birch_bg.png', composeTilemap({ ...birchBase, palette: new PaletteRam().load(birchPals, 0), onlyPalette: 0 }));
    const birchPlatform = save('birch_platform.png', composeTilemap({ ...birchBase, onlyPalette: 1, transparentZero: true }));
    const birch = save('birch.png', spriteRgba(g('birch_speech/birch.png')));
    const brendan = save('brendan.png', spriteRgba(g('trainers/front_pics/brendan.png'), loadPalette(g('trainers/palettes/brendan.pal'))));
    const may = save('may.png', spriteRgba(g('trainers/front_pics/may.png'), loadPalette(g('trainers/palettes/may.pal'))));

    // ---- Textos de Birch.
    const inc = source.read('data/text/birch_speech.inc');
    const mainMenu = source.read('src/main_menu.c');
    const names = (label: string): string[] => [...(new RegExp(`${label}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(mainMenu)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? '');
    const thisIs = /gText_ThisIsAPokemon\[\]\s*=\s*_\("([^"]*)"\)/.exec(source.read('src/strings.c'))?.[1];
    const texts = {
      welcome: incText(inc, 'gText_Birch_Welcome'),
      thisIsAPokemon: (thisIs ?? incText(inc, 'gText_Birch_Pokemon')).replace(/\{PAUSE \d+\}/g, ''),
      mainSpeech: incText(inc, 'gText_Birch_MainSpeech'),
      andYouAre: incText(inc, 'gText_Birch_AndYouAre'),
      boyOrGirl: incText(inc, 'gText_Birch_BoyOrGirl'),
      whatsYourName: incText(inc, 'gText_Birch_WhatsYourName'),
      soItsPlayer: incText(inc, 'gText_Birch_SoItsPlayer'),
      yourePlayer: incText(inc, 'gText_Birch_YourePlayer'),
      areYouReady: incText(inc, 'gText_Birch_AreYouReady'),
    };
    for (const [k, v] of Object.entries(texts)) if (!v) warnings.push(`Falta el texto de Birch ${k}`);

    // ---- Elección del inicial (starter_choose.c): la mochila de Birch sobre la hierba (BG2 sobre BG3),
    // las Poké Balls y la mano (pokeball_selection.png: bola, bola inclinada a un lado y al otro, mano)
    // y el círculo blanco que hay detrás del Pokémon elegido.
    const sc = (p: string): string => g(`starter_choose/${p}`);
    const starterRam = new PaletteRam().load(loadPalette(sc('tiles.png')), 0);
    const grass = composeTilemap({ tiles: sc('tiles.png'), map: sc('birch_grass.bin'), palette: starterRam, widthTiles: 30, heightTiles: 20 });
    const bag = composeTilemap({ tiles: sc('tiles.png'), map: sc('birch_bag.bin'), palette: starterRam, widthTiles: 30, heightTiles: 20, transparentZero: true });
    for (let i = 0; i < bag.rgba.length; i += 4) if ((bag.rgba[i + 3] ?? 0) > 0) grass.rgba.set(bag.rgba.subarray(i, i + 4), i);
    const starterBg = save('starter_bag.png', grass);
    const starterBalls = save('starter_balls.png', spriteRgba(sc('pokeball_selection.png')));
    const starterCircle = save('starter_circle.png', spriteRgba(sc('starter_circle.png')));
    const strings = source.read('src/strings.c');
    const cString = (name: string): string => new RegExp(`${name}\\[\\]\\s*=\\s*_\\("([^"]*)"\\)`).exec(strings)?.[1] ?? '';

    // ---- Película de introducción (intro.c): imágenes, tiempos (TIMER_*) y posiciones de los destellos.
    const movie = introMovieAssets(source.root);
    const movieImages: Record<string, string> = {};
    for (const [name, img] of Object.entries(movie.images)) movieImages[name] = save(`movie/${name}.png`, img);
    const introC = source.read('src/intro.c');
    const timers: Record<string, number> = {};
    for (const m of introC.matchAll(/#define\s+TIMER_(\w+)\s+(\d+)/g)) timers[m[1] ?? ''] = Number(m[2]);
    const sparkleCoords = [...(/sSparkleCoords\[\]\[2\]\s*=\s*\{([\s\S]*?)\};/.exec(introC)?.[1] ?? '').matchAll(/\{\s*(\d+)\s*,\s*(\d+)\s*\}/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    if (Object.keys(timers).length === 0) warnings.push('Sin tiempos de la película de introducción');

    // Intro de RHH (expansion_intro.c, EXPANSION_INTRO): "POWERED BY" (BG3, 4bpp) y los créditos (BG2, 8bpp) con
    // credits.pal; el huevo mareado (32×32 por fotograma) y Porygon (64×64) con su paleta y la variocolor.
    let expansionIntro: Record<string, unknown> | undefined;
    if (source.number('EXPANSION_INTRO') !== 0) {
      const creditsPal = new PaletteRam().load(loadPalette(g('expansion_intro/credits.pal')), 0, 48);
      const shiny = loadPalette(g('expansion_intro/sprites/shiny.pal'));
      expansionIntro = {
        poweredBy: save('expansion_powered_by.png', composeTilemap({ tiles: g('expansion_intro/powered_by.png'), map: g('expansion_intro/powered_by.bin'), palette: creditsPal, mapWidth: 32, widthTiles: 30, heightTiles: 20 })),
        credits: save('expansion_credits.png', composeTilemap({ tiles: g('expansion_intro/rhh_credits.png'), map: g('expansion_intro/rhh_credits.bin'), palette: creditsPal, mapWidth: 32, widthTiles: 30, heightTiles: 20, bpp8: true, transparentZero: true })),
        dizzy: save('expansion_dizzy_egg.png', spriteRgba(g('expansion_intro/sprites/dizzy_egg.png'), undefined, 0xf)),
        porygon: save('expansion_porygon.png', spriteRgba(g('expansion_intro/sprites/porygon.png'), undefined, 0xf)),
        porygonShiny: save('expansion_porygon_shiny.png', spriteRgba(g('expansion_intro/sprites/porygon.png'), shiny, 0xf)),
        sounds: { hop: 'se_bike_hop', slap: 'se_m_double_slap' },
        // PlayCryInternal(SPECIES_NONE, 0, 120, …): el grito de SPECIES_NONE (su cryId) a volumen 120.
        cry: { species: (/\[SPECIES_NONE\]\s*=\s*\{[\s\S]*?\.cryId\s*=\s*CRY_(\w+)/.exec(source.read('src/data/pokemon/species_info.h'))?.[1] ?? 'PORYGON').toLowerCase(), volume: 120 },
      };
    }

    const labels = source.read('include/constants/metatile_labels.h');
    const metatile = (name: string): number => Number(new RegExp(`METATILE_InsideOfTruck_${name}\\s+(0x[0-9A-Fa-f]+)`).exec(labels)?.[1] ?? 0);
    const data = {
      copyright,
      ...(expansionIntro ? { expansionIntro } : {}),
      title: { rayquaza, markings, clouds, logo, version, pressStart, copyright: titleCopyright, music: 'mus_title' },
      mainMenu: { background: menuBg[0] ?? [0, 0, 0], window: menuBg[1] ?? [255, 255, 255] },
      birch: {
        background: birchBg,
        platform: birchPlatform,
        birch,
        players: { male: brendan, female: may },
        lotad: 'SPECIES_LOTAD',
        music: 'mus_route122',
        texts,
        presetNames: { male: names('sMalePresetNames'), female: names('sFemalePresetNames') },
      },
      movie: {
        music: { intro: 'mus_intro', battle: 'mus_intro_battle' },
        sounds: { blast: 'se_intro_blast' },
        images: movieImages,
        frames: movie.frames,
        timers,
        sparkleCoords,
      },
      // Elección del inicial (starter_choose.c): posiciones de las bolas, la mano y las etiquetas.
      starter: {
        background: starterBg,
        balls: starterBalls,
        circle: starterCircle,
        texts: { inTrouble: cString('gText_BirchInTrouble'), confirm: cString('gText_ConfirmStarterChoice') },
        ballCoords: [[60, 64], [120, 88], [180, 64]],
        cursorCoords: [[60, 32], [120, 56], [180, 32]],
        labelCoords: [[0, 9], [16, 10], [8, 4]],
        monPosition: [120, 64],
      },
      // Camión de la mudanza (field_special_scene.c): sonidos y casillas de la puerta.
      truck: {
        map: 'InsideOfTruck',
        sounds: { move: 'se_truck_move', stop: 'se_truck_stop', unload: 'se_truck_unload', door: 'se_truck_door' },
        boxes: [1, 2, 3], // LOCALID_TRUCK_BOX_TOP, _BOTTOM_L, _BOTTOM_R (orden del map.json)
        // Puerta (x=4, y=1..3): cerrada mientras viaja y con luz al abrirla.
        door: { x: 4, ys: [1, 2, 3], closed: ['Top', 'Mid', 'Bottom'].map((p) => metatile(`DoorClosedFloor_${p}`)), open: ['Top', 'Mid', 'Bottom'].map((p) => metatile(`ExitLight_${p}`)) },
      },
    };
    const file = join(ctx.dataDir, 'intro.json');
    writeJson(file, data);
    return { name: 'intro', outputs: [file, out], count: 1, warnings };
  },
};
