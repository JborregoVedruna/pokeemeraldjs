import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import type { GameConfig } from '@pokejs/core';
import { buildFrlgScreensEngine, hasFrlgScreens } from '../cc/frlgScreensEngine';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { PaletteRam, crop, hstack, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { composeBg, readTiles } from '../lib/introMovie';
import { writeBinary, writeJson } from '../lib/io';
import { encodeRgba } from '../lib/png';

/** El comienzo y el final de Rojo Fuego, sobre la configuración común: el rival, la casa, el Salón de la Fama y la ficha. */
export const fireRedStart = (config: GameConfig): Partial<GameConfig> => ({
  // ExpandPlaceholder_RivalName, si no se le ha puesto nombre.
  rivalName: { male: 'GREEN', female: 'RED' },
  playerHome: { male: 'HEAL_LOCATION_PALLET_TOWN', female: 'HEAL_LOCATION_PALLET_TOWN' },
  playerPics: { male: 'trainers/red.png', female: 'trainers/leaf.png' },
  trainerCard: {
    ...config.trainerCard,
    // CountPlayerTrainerStars: la nacional completa y los dos minijuegos (200 bayas recogidas y 200 saltos).
    nationalStar: true,
    recordStar: { 'berryPicking.berriesPicked': 200, 'pokemonJump.jumpsInRow': 200 },
    photos: { vars: [1, 2, 3, 4, 5, 6].map((n) => `VAR_TRAINER_CARD_MON_ICON_${n}`), tintVar: 'VAR_TRAINER_CARD_MON_ICON_TINT_IDX' },
    stickers: ['VAR_HOF_BRAG_STATE', 'VAR_EGG_BRAG_STATE', 'VAR_LINK_WIN_BRAG_STATE'],
  },
  ...(config.gameClear ? {
    gameClear: {
      ...config.gameClear,
      continueAt: { male: 'HEAL_LOCATION_PALLET_TOWN', female: 'HEAL_LOCATION_PALLET_TOWN' },
      // SetWarpsToRollCredits (hall_of_fame_frlg.c).
      then: { map: 'IndigoPlateau_Exterior_Frlg', x: 11, y: 6, vars: { VAR_MAP_SCENE_INDIGO_PLATEAU_EXTERIOR: 1 }, flags: ['FLAG_HIDE_MAP_NAME_POPUP'] },
    },
  } : {}),
});

/** Las funciones de C de las pantallas compiladas de las que salen sus sonidos y gritos. */
const SCREEN_SOURCES = ['intro_frlg.c', 'title_screen_frlg.c', 'credits_frlg.c'];

/**
 * Lo que solo tiene Rojo Fuego: sus pantallas compiladas (la película, la portada y los créditos, en assets/screens) y los
 * dibujos y tiempos de la presentación de Oak (oak_speech.c, en assets/oak y data/firered.json).
 */
export const fireRedExtractor: Extractor = {
  name: 'fireRed',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const { root } = source;
    if (source.version !== 'firered' || !hasFrlgScreens(root)) return { name: 'fireRed', outputs: [], count: 0, warnings: [] };
    const outputs: string[] = [];

    const engine = buildFrlgScreensEngine(root);
    const code = SCREEN_SOURCES.map((f) => source.read(`src/${f}`)).join('\n');
    const known = new Set(Object.values(engine.meta.songs));
    const unique = (re: RegExp, prefix = ''): string[] => [...new Set([...code.matchAll(re)].map((m) => m[0].slice(prefix.length).toLowerCase()))].sort();
    const dir = join(ctx.assetsDir, 'screens');
    writeBinary(join(dir, 'engine.js'), Buffer.from(engine.code, 'utf8'));
    writeBinary(join(dir, 'engine.bin'), deflateSync(engine.image, { level: 9 }));
    const cries = [...unique(/\bSPECIES_(?!NONE)\w+/g, 'SPECIES_'), 'nidoran_f'].filter((s) => s in engine.meta.species || s === 'nidoran_f');
    writeJson(join(dir, 'engine.json'), { ...engine.meta, sounds: unique(/\b(?:SE|MUS)_\w+/g).filter((s) => known.has(s)), cries });
    outputs.push(...['engine.js', 'engine.bin', 'engine.json'].map((f) => join(dir, f)));

    const save = (name: string, img: RgbaImage): string => {
      const out = join(ctx.assetsDir, 'oak', `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
      return `oak/${name}.png`;
    };
    const g = (name: string): string => join(root, 'graphics/oak_speech', name);
    const colors = loadPalette(g('bg_tiles.png')).slice(0, 64);
    const bar = loadPalette(join(root, 'graphics/text_window/text_pal2.pal'));
    const tiles = readTiles(g('bg_tiles.png'), 4);
    // Un fondo de 30×20 casillas hecho a trozos, con la barra de arriba (la paleta 13).
    const scene = (backdrop: number, parts: readonly { readonly map: Buffer; readonly x: number; readonly y: number; readonly w: number }[], bars: boolean): RgbaImage => {
      const map = Buffer.alloc(32 * 32 * 2);
      const put = (x: number, y: number, entry: number): void => void map.writeUInt16LE(entry, (y * 32 + x) * 2);
      if (bars) for (let x = 0; x < 30; x++) for (const [y, entry] of [[0, 0xd00f], [1, 0xd00f], [2, 0xd002], [19, 0xd00e]] as const) put(x, y, entry);
      for (const p of parts) for (let i = 0; i * 2 < p.map.length; i++) if (p.y + Math.floor(i / p.w) < 20) put(p.x + (i % p.w), p.y + Math.floor(i / p.w), p.map.readUInt16LE(i * 2));
      const palette = new PaletteRam().load(colors, 0).load(bar, 13 * 16).colors;
      const img = composeBg({ tiles, map, palette, widthTiles: 30, heightTiles: 20 });
      const [r, gr, b] = bar[backdrop] ?? [0, 0, 0];
      for (let i = 0; i < img.rgba.length; i += 4) if (!img.rgba[i + 3]) img.rgba.set(backdrop < 0 ? [0, 0, 0, 255] : [r, gr, b, 255], i);
      return img;
    };
    const page = (n: number) => ({ map: readFileSync(g(`controls_guide_page_${n}.bin`)), x: 1, y: 3, w: 5 });
    const guide = [save('guide_1', scene(15, [], true)), save('guide_2', scene(15, [page(2)], true)), save('guide_3', scene(15, [page(3)], true))];
    const intro = save('intro', scene(-1, [{ map: readFileSync(g('pikachu_intro/tilemap.bin')), x: 0, y: 2, w: 30 }], true));
    const back = composeBg({ tiles: readTiles(g('oak_speech_bg.png'), 4), map: readFileSync(g('oak_speech_bg.bin')), palette: [[0, 0, 0], ...colors.slice(1)], widthTiles: 30, heightTiles: 20, transparent: false });
    // Las fotos van en 8 bits: el jugador, con sus colores desde el 64; Oak y el rival, desde el 96.
    const pic = (name: string, base: number): string => save(name, spriteRgba(g(`${name}/pic.png`), new PaletteRam().load(loadPalette(g(`${name}/pal.pal`)), base).colors));
    const pikachu = loadPalette(g('pikachu_intro/pikachu.pal'));
    const platform = spriteRgba(g('platform.png'), loadPalette(g('platform.pal')));
    const [barColor = [0, 0, 0]] = [bar[15]];
    const speech = source.readPreprocessed('src/oak_speech.c');
    const names = (table: string): string[] => [...(new RegExp(`${table}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(speech)?.[1] ?? '').matchAll(/gNameChoice_\w+/g)].map((m) => m[0]);
    for (const [who, name] of [['red', 'red'], ['leaf', 'leaf']] as const) {
      const file = join(root, `graphics/trainers/front_pics/${name}.png`);
      const img = spriteRgba(file, loadPalette(file));
      const out = join(ctx.assetsDir, `trainers/${who}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    }
    const file = join(ctx.dataDir, 'firered.json');
    writeJson(file, {
      mainMenuBackground: loadPalette(join(root, 'graphics/interface/main_menu_bg.pal'))[0] ?? [0, 0, 0],
      oak: {
        guide, intro, background: save('background', back), bar: barColor,
        pics: { male: pic('red', 64), female: pic('leaf', 64), rival: pic('rival', 96), oak: pic('oak', 96) },
        platform: save('platform', hstack([0, 1, 2].map((i) => crop(platform, 0, i * 32, 32, 32)))),
        pikachu: { body: save('pikachu_body', spriteRgba(g('pikachu_intro/body.png'), pikachu)), ears: save('pikachu_ears', spriteRgba(g('pikachu_intro/ears.png'), pikachu)), eyes: save('pikachu_eyes', spriteRgba(g('pikachu_intro/eyes.png'), pikachu)) },
        species: (/#define INTRO_SPECIES SPECIES_(\w+)/.exec(speech)?.[1] ?? 'NIDORAN_F').toLowerCase(),
        names: { male: names('sMaleNameChoices'), female: names('sFemaleNameChoices'), rival: names('sRivalNameChoices') },
        music: { guide: 'mus_rg_new_game_instruct', intro: 'mus_rg_new_game_intro', exit: 'mus_rg_new_game_exit', speech: 'mus_rg_route24' },
      },
      // WarpToTruck: en su cuarto.
      start: { mapId: 'PalletTown_PlayersHouse_2F_Frlg', x: 6, y: 6, facing: 'up' },
    });
    outputs.push(file);
    return { name: 'fireRed', outputs, count: outputs.length, warnings: names('sRivalNameChoices').length === 4 ? [] : ['Sin los nombres que propone Oak'] };
  },
};
