import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba, readChunks, type Rgb } from '../lib/png';
import { rgb555, rgbInt } from '../lib/tiles';

const UI = 'graphics/battle_interface';

/** sTeraIndicatorDataPtrs: un indicador por tipo. */
const TERA_TYPES = ['normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', 'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark', 'fairy', 'stellar'] as const;

/** Los dibujos del indicador del clima y el clima del motor al que corresponden. */
const WEATHER_INDICATORS = [
  ['rain', 'rain'], ['heavy_rain', 'heavy_rain'], ['sun', 'sun'], ['intense_sun', 'harsh_sun'], ['sandstorm', 'sandstorm'],
  ['hail', 'hail'], ['snow', 'snow'], ['fog', 'fog'], ['strong_wind', 'strong_winds'],
] as const;

type Indexed = { width: number; height: number; pixels: Uint8Array };

/** Una imagen transparente de ese tamaño. */
const blank = (width: number, height: number): RgbaImage => ({ width, height, rgba: new Uint8Array(width * height * 4) });

/** Dibuja un mapa de casillas (entradas de 16 bits, `stride` casillas por fila) en una imagen. */
const drawMap = (
  target: RgbaImage, tiles: Indexed, map: Buffer, stride: number, rows: [number, number], cols: number,
  color: (pal: number, px: number) => Rgb | null,
): void => {
  const per = tiles.width / 8;
  for (let ty = rows[0]; ty < rows[1]; ty++)
    for (let tx = 0; tx < cols; tx++) {
      // Mapas de 64 de ancho: dos pantallas de 32×32 seguidas.
      const screen = Math.floor(tx / 32);
      const offset = (screen * 32 * 32 + ty * 32 + (tx % 32)) * 2;
      if (stride === 32 && offset + 1 >= map.length) continue;
      if (offset + 1 >= map.length) continue;
      const e = map.readUInt16LE(offset);
      const tile = e & 0x3ff;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const sx = (tile % per) * 8 + (e & 0x400 ? 7 - x : x);
          const sy = Math.floor(tile / per) * 8 + (e & 0x800 ? 7 - y : y);
          const px = (tiles.pixels[sy * tiles.width + sx] ?? 0) & 0xf;
          if (px === 0) continue;
          const c = color(e >> 12, px);
          if (!c) continue;
          const dy = (ty - rows[0]) * 8 + y;
          target.rgba.set([c[0], c[1], c[2], 255], (dy * target.width + tx * 8 + x) * 4);
        }
    }
};

/** Casillas `from`..`from+count-1` (8×8, en orden) de una hoja, en fila, con su color por índice. */
const tileStrip = (sheet: Indexed, from: number, count: number, color: (px: number) => Rgb | null): RgbaImage => {
  const img = blank(count * 8, 8);
  const per = sheet.width / 8;
  for (let k = 0; k < count; k++) {
    const t = from + k;
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const px = sheet.pixels[(Math.floor(t / per) * 8 + y) * sheet.width + (t % per) * 8 + x] ?? 0;
        const c = color(px);
        if (c) img.rgba.set([c[0], c[1], c[2], 255], (y * img.width + k * 8 + x) * 4);
      }
  }
  return img;
};

/** Lee un PNG por los números de sus colores. */
const indexed = (file: string): Indexed => {
  const { header, pixels } = decodeIndexed(readFileSync(file));
  return { width: header.width, height: header.height, pixels };
};

/** La paleta de un PNG. */
const pngPalette = (file: string): Rgb[] => {
  const plte = readChunks(readFileSync(file)).find((c) => c.type === 'PLTE')?.data ?? [];
  return Array.from({ length: Math.floor(plte.length / 3) }, (_, i) => [plte[i * 3] ?? 0, plte[i * 3 + 1] ?? 0, plte[i * 3 + 2] ?? 0]);
};

/**
 * Interfaz de combate (battle_bg.c, battle_interface.c, battle_controller_player.c):
 * - el cuadro de texto (gBattleTextboxTilemap): sus tres pantallas (mensaje, acción y movimientos, BG0_Y 0/160/320)
 *   y el cursor (casillas 1 y 2 con la paleta 1);
 * - los recuadros de PS (healthbox_singles_*), las piezas de la barra de PS y EXP, y los estados (PSN, PAR…);
 * - los fondos de cada entorno (gBattleEnvironmentInfo: su tilemap y su paleta);
 * - battle.json con los colores de cada ventana de texto, los del PP y los del recuadro.
 */
export const battleInterfaceExtractor: Extractor = {
  name: 'battleInterface',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const ui = (n: string): string => join(root, UI, n);
    if (!existsSync(ui('textbox.png'))) return { name: 'battleInterface', outputs: [], count: 0, warnings: ['Sin gráficos de combate'] };
    const outputs: string[] = [];
    const warnings: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'battle', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };

    // Arena Batalla: los símbolos del juicio (círculo, triángulo, cruz y la raya; 16×16 cada uno), con su paleta
    // (gBattleArenaJudgmentSymbolsPalette) y el índice 0 transparente.
    {
      const file = join(ctx.source.root, 'graphics/battle_frontier/arena_judgment_symbols.png');
      if (existsSync(file)) {
        const raw = readFileSync(file);
        const { header, pixels } = decodeIndexed(raw);
        const pal: Rgb[] = [];
        for (let o = 8; o < raw.length;) {
          const len = raw.readUInt32BE(o);
          const type = raw.toString('ascii', o + 4, o + 8);
          if (type === 'PLTE') for (let i = 0; i < len; i += 3) pal.push([raw[o + 8 + i] ?? 0, raw[o + 9 + i] ?? 0, raw[o + 10 + i] ?? 0] as unknown as Rgb);
          o += 12 + len;
        }
        const img = blank(header.width, header.height);
        for (let i = 0; i < pixels.length; i++) {
          const idx = pixels[i] ?? 0;
          const c = pal[idx] as unknown as number[] | undefined;
          if (idx === 0 || !c) continue;
          img.rgba[i * 4] = c[0] ?? 0;
          img.rgba[i * 4 + 1] = c[1] ?? 0;
          img.rgba[i * 4 + 2] = c[2] ?? 0;
          img.rgba[i * 4 + 3] = 255;
        }
        save('arena_judgment_symbols.png', img);
      }
    }

    // Cuadro de texto: paletas 0 y 1 (textbox.gbapal).
    const textPal = [...loadPalette(ui('textbox_0.pal')), ...loadPalette(ui('textbox_1.pal'))];
    const textTiles = indexed(ui('textbox.png'));
    const textMap = readFileSync(ui('textbox_map.bin'));
    for (const [name, top] of [['textbox_msg', 0], ['textbox_action', 20], ['textbox_move', 40]] as const) {
      const img = blank(240, 160);
      drawMap(img, textTiles, textMap, 32, [top, top + 20], 30, (p, px) => textPal[p * 16 + px] ?? null);
      save(`${name}.png`, img);
    }
    // El cursor: casillas 1 y 2 del cuadro. MoveSelectionCreateCursorAt / ActionSelectionCreateCursorAt las copian
    // con CopyToBgTilemapBufferRect_ChangePalette(..., 0x11): con 17, CopyTileMapEntry deja la entrada tal cual (sin
    // bits de paleta), así que se dibujan con la paleta 0 (textbox_0), no con la 1.
    const cursor = (pal: readonly Rgb[]): RgbaImage => {
      const img = blank(8, 16);
      const a = tileStrip(textTiles, 1, 1, (px) => (px ? pal[px] ?? null : null));
      const b = tileStrip(textTiles, 2, 1, (px) => (px ? pal[px] ?? null : null));
      img.rgba.set(a.rgba, 0);
      img.rgba.set(b.rgba, 8 * 8 * 4);
      return img;
    };
    save('cursor.png', cursor(textPal.slice(0, 16)));

    // Resumen del equipo al empezar (CreatePartyStatusSummarySprites): la barra (4 trozos de 32×8 en una tira) con su
    // paleta y las bolas (ball_display: llena, vacía, con estado y debilitado, de 8×8) con la suya.
    for (const name of ['ball_status_bar', 'ball_display']) {
      const s = indexed(ui(`${name}.png`));
      const pal = loadPalette(ui(`${name}.png`));
      const img = blank(s.width, s.height);
      for (let i = 0; i < s.width * s.height; i++) {
        const px = (s.pixels[i] ?? 0) & 0xf;
        if (!px) continue;
        const c = pal[px] ?? [0, 0, 0];
        img.rgba.set([c[0], c[1], c[2], 255], i * 4);
      }
      save(`${name}.png`, img);
    }

    // Mecánicas (src/data/graphics/gimmicks.h): el botón de cada una (32×64: apagado y encendido, cada uno con su paleta)
    // y el indicador junto al nivel (8×16, con la paleta de su grupo: mega, misc o tera).
    const cut = (file: string, pal: readonly Rgb[], top: number, height: number): RgbaImage => {
      const s = indexed(ui(file));
      const img = blank(s.width, height);
      for (let y = 0; y < height; y++)
        for (let x = 0; x < s.width; x++) {
          const px = (s.pixels[(top + y) * s.width + x] ?? 0) & 0xf;
          const c = px ? pal[px] : null;
          if (c) img.rgba.set([c[0], c[1], c[2], 255], (y * s.width + x) * 4);
        }
      return img;
    };
    for (const [file, id] of [['mega', 'mega'], ['z_move', 'z_move'], ['burst', 'ultra_burst'], ['dynamax', 'dynamax'], ['tera', 'tera']] as const) {
      const pal = loadPalette(ui(`${file}_trigger.png`));
      save(`gimmick_${id}_off.png`, cut(`${file}_trigger.png`, pal, 0, 32));
      save(`gimmick_${id}_on.png`, cut(`${file}_trigger.png`, pal, 32, 32));
    }
    const miscPal = loadPalette(ui('misc_indicator.pal'));
    const teraPal = loadPalette(ui('tera_indicator.pal'));
    save('indicator_mega.png', cut('mega_indicator.png', loadPalette(ui('mega_indicator.png')), 0, 16));
    for (const id of ['alpha', 'omega', 'dynamax']) save(`indicator_${id}.png`, cut(`${id}_indicator.png`, miscPal, 0, 16));
    for (const type of TERA_TYPES) save(`indicator_tera_${type}.png`, cut(`${type}_indicator.png`, teraPal, 0, 16));

    // Partículas de las Poké Balls al abrirse (sBallParticles de battle_anim_throw.c): 8 dibujos de 8×8 por hoja, y de cada
    // bola su hoja, el color con el que se tiñe el Pokémon, sus dibujos y cómo se mueven.
    const throwC = readFileSync(join(root, 'src/battle_anim_throw.c'), 'utf8');
    for (const [file, palette, name] of [['particles.png', 'circle_impact.png', 'ball_particles.png'], ['particles2.png', 'particles2.png', 'ball_particles2.png']] as const) {
      const sheet = indexed(join(root, 'graphics/battle_anims/sprites', file));
      const pal = loadPalette(join(root, 'graphics/battle_anims/sprites', palette));
      save(name, tileStrip(sheet, 0, 8, (px) => (px & 0xf ? pal[px & 0xf] ?? null : null)));
    }
    const ballParticles: Record<string, { sheet: number; color: number; anim: number; motion: string }> = {};
    for (const m of throwC.matchAll(/\[BALL_(\w+)\]\s*=\s*\{\s*POKE_BALL_ANIMATION\(\w+, gBattleAnimSpriteGfx_Particles(2?), \w+\),\s*\.openFadeColor = RGB\((\d+), (\d+), (\d+)\),\s*\.animNums = (\d+),\s*\.particleAnimationFunc = (\w+)BallOpenParticleAnimation/g)) {
      ballParticles[(m[1] ?? '').toLowerCase()] = {
        sheet: m[2] ? 2 : 1, color: rgbInt(rgb555(Number(m[3]) | (Number(m[4]) << 5) | (Number(m[5]) << 10))), anim: Number(m[6]), motion: (m[7] ?? '').toLowerCase(),
      };
    }
    if (Object.keys(ballParticles).length === 0) warnings.push('Sin las partículas de las Poké Balls');

    const teraColors: Record<string, number> = {};
    for (const m of readFileSync(join(root, 'src/data/types_info.h'), 'utf8').matchAll(/\[TYPE_(\w+)\]\s*=\s*\{([\s\S]*?)\n {4}\},/g)) {
      const value = /\.teraTypeRGBValue\s*=\s*(RGB_WHITE|RGB\((\d+),\s*(\d+),\s*(\d+)\))/.exec(m[2] ?? '');
      if (value) teraColors[(m[1] ?? '').toLowerCase()] = rgbInt(value[1] === 'RGB_WHITE' ? rgb555(0x7fff) : rgb555(Number(value[2]) | (Number(value[3]) << 5) | (Number(value[4]) << 10)));
    }
    // Recuadros: paleta de ball_status_bar (TAG_HEALTHBOX_PAL); la imagen ya está en su forma (-mwidth 8).
    const hbPal = loadPalette(ui('ball_status_bar.png'));
    const sprite = (file: string): RgbaImage => {
      const s = indexed(file);
      const img = blank(s.width, s.height);
      for (let i = 0; i < s.width * s.height; i++) {
        const px = (s.pixels[i] ?? 0) & 0xf;
        if (!px) continue;
        const c = hbPal[px] ?? [0, 0, 0];
        img.rgba.set([c[0], c[1], c[2], 255], i * 4);
      }
      return img;
    };
    save('healthbox_player.png', sprite(ui('healthbox_singles_player.png')));
    save('healthbox_opponent.png', sprite(ui('healthbox_singles_opponent.png')));
    // Con los PS en tanto por ciento (B_HP_PERCENTAGE_DISPLAY), más alto.
    save('healthbox_opponent_large.png', sprite(ui('healthbox_singles_opponent_large.png')));
    // Los tipos junto al recuadro (type_icons.c): 19 casillas de 8×16, las diez primeras con una paleta y las demás con otra.
    const strip = blank(8 * 19, 16);
    for (const [n, first, count] of [[1, 0, 10], [2, 10, 9]] as const) {
      const icons = indexed(join(root, `graphics/types/battle_icons${n}.png`));
      const pal = loadPalette(join(root, `graphics/types/battle_icons${n}.pal`));
      for (let i = 0; i < count; i++) for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) {
        const px = (icons.pixels[(i * 16 + y) * icons.width + x] ?? 0) & 0xf;
        const c = px ? pal[px] : null;
        if (c) strip.rgba.set([c[0], c[1], c[2], 255], (y * strip.width + (first + i) * 8 + x) * 4);
      }
    }
    save('type_icons.png', strip);
    // Sombras de los rivales (gEnemyMonShadowsSized_Gfx): cuatro tamaños de 64×8, con la paleta de los recuadros.
    save('enemy_shadows.png', sprite(ui('enemy_mon_shadows_sized.png')));
    save('enemy_shadow_gba.png', sprite(ui('enemy_mon_shadow.png')));
    // Zona Safari (gHealthboxSafariGfx): "Safari Balls" y las que quedan en vez de los PS.
    save('healthbox_safari.png', sprite(ui('healthbox_safari.png')));
    // Dobles (gHealthboxDoublesPlayerGfx / OpponentGfx): dos sprites de 64×32 seguidos, sin PS en números ni EXP.
    save('healthbox_doubles_player.png', sprite(ui('healthbox_doubles_player.png')));
    save('healthbox_doubles_opponent.png', sprite(ui('healthbox_doubles_opponent.png')));
    // El final del recuadro de dobles cuando se ven los números en vez de la barra (HEALTHBOX_GFX_*_FRAME_END).
    for (const who of ['player', 'opponent']) save(`healthbox_end_${who}.png`, sprite(ui(`healthbox_doubles_${who}_frameend.png`)));
    // Sustituto (gBattleAnimSpriteGfx_Substitute / SubstituteBack, y los suyos de Game Boy Advance) con su paleta.
    for (const [file, name] of [['substitute.png', 'substitute_front.png'], ['substitute_back.png', 'substitute_back.png'], ['substitute_gba.png', 'substitute_front_gba.png'], ['substitute_back_gba.png', 'substitute_back_gba.png']] as const) {
      const path = join(root, 'graphics/battle_anims/sprites', file);
      if (!existsSync(path)) continue;
      const img = indexed(path);
      const pal = loadPalette(path);
      const out = blank(img.width, img.height);
      for (let i = 0; i < img.width * img.height; i++) {
        const px = (img.pixels[i] ?? 0) & 0xf;
        const c = px ? pal[px] : null;
        if (c) out.rgba.set([c[0], c[1], c[2], 255], i * 4);
      }
      save(name, out);
    }
    const color = (px: number): Rgb | null => (px & 0xf ? hbPal[px & 0xf] ?? null : null);
    // La barra de PS es otro sprite, con la paleta de ball_display (TAG_HEALTHBAR_PAL).
    const barPal = loadPalette(ui('ball_display.png'));
    const barColor = (px: number): Rgb | null => (px & 0xf ? barPal[px & 0xf] ?? null : null);
    const hp = indexed(ui('hpbar.png'));
    const anim = indexed(ui('hpbar_anim.png'));
    const exp = indexed(ui('expbar.png'));
    save('hp_label.png', tileStrip(hp, 1, 2, barColor));
    save('hp_black.png', tileStrip(hp, 0, 1, barColor));
    save('hp_empty.png', tileStrip(hp, 3, 1, barColor));
    save('hp_green.png', tileStrip(hp, 11, 1, barColor));
    save('hp_yellow.png', tileStrip(anim, 8, 1, barColor));
    save('hp_red.png', tileStrip(anim, 17, 1, barColor));
    if (existsSync(ui('misc_frameend.png'))) save('hp_frame_end.png', tileStrip(indexed(ui('misc_frameend.png')), 0, 1, barColor));
    // La bolita de los salvajes que ya se han capturado (HEALTHBOX_GFX_STATUS_BALL_CAUGHT).
    if (existsSync(ui('ball_caught_indicator.png'))) save('caught_ball.png', tileStrip(indexed(ui('ball_caught_indicator.png')), 0, 1, barColor));
    save('exp_empty.png', tileStrip(exp, 0, 1, color));
    save('exp_full.png', tileStrip(exp, 8, 1, color));
    // Estados: tres casillas por fila; el índice 12 (12 + combatiente) toma el color del estado (sStatusIconColors).
    const status = indexed(ui('status.png'));
    const statusColors: Record<string, number> = {
      poison: (24 << 0) | (12 << 5) | (24 << 10),
      paralysis: 23 | (23 << 5) | (3 << 10),
      sleep: 20 | (20 << 5) | (17 << 10),
      freeze: 17 | (22 << 5) | (28 << 10),
      burn: 28 | (14 << 5) | (10 << 10),
      frostbite: 17 | (22 << 5) | (28 << 10),
    };
    (['poison', 'paralysis', 'sleep', 'freeze', 'burn', 'frostbite'] as const).forEach((kind, row) => {
      const tint = rgb555(statusColors[kind] ?? 0);
      save(`status_${kind}.png`, tileStrip(status, row * 3, 3, (px) => ((px & 0xf) === 12 ? tint : color(px))));
    });

    // Fondos de cada entorno (gBattleEnvironmentInfo de src/data/battle_environment.h).
    const envSource = readFileSync(join(root, 'src/data/battle_environment.h'), 'utf8');
    const gfxSource = readFileSync(join(root, 'src/data/graphics/battle_environment.h'), 'utf8');
    const fileOf = new Map<string, string>();
    for (const m of gfxSource.matchAll(/(gBattleEnvironment(?:Anim)?(?:Tiles|Palette|Tilemap)_\w+)\[\]\s*=\s*INC\w+\("([^"]+)"/g)) fileOf.set(m[1] ?? '', m[2] ?? '');
    const environments: string[] = [];
    // La entrada en escena (battle_intro.c): BattleIntroSlide1-3 de cada entorno y su capa de delante (la hierba, el agua…).
    const slideAlias = new Map([...envSource.matchAll(/#define\s+(\w+_BATTLE_INTRO_SLIDE)\s+BattleIntroSlide(\d)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
    const environmentSlides: Record<string, number> = {};
    for (const m of envSource.matchAll(/^\s{4}\[BATTLE_ENVIRONMENT_(\w+)\]\s*=\s*\{([\s\S]*?)\n\s{4}\},/gm)) {
      const id = (m[1] ?? '').toLowerCase();
      const body = m[2] ?? '';
      const bg = /ENVIRONMENT_BACKGROUND\((\w+)\)/.exec(body)?.[1];
      const palSym = /\.palette\s*=\s*(gBattleEnvironmentPalette_\w+)/.exec(body)?.[1];
      const tilesFile = bg ? fileOf.get(`gBattleEnvironmentTiles_${bg}`) : undefined;
      const mapFile = bg ? fileOf.get(`gBattleEnvironmentTilemap_${bg}`) : undefined;
      const palFile = palSym ? fileOf.get(palSym) : undefined;
      if (!tilesFile || !mapFile || !palFile || !existsSync(join(root, tilesFile))) {
        warnings.push(`Entorno ${id} sin gráficos`);
        continue;
      }
      // LoadPalette(..., BG_PLTT_ID(2), 3 paletas): el tilemap usa las paletas 2 a 4.
      const pal = loadPalette(join(root, palFile));
      const img = blank(240, 160);
      for (let i = 0; i < 240 * 160; i++) img.rgba.set([0, 0, 0, 255], i * 4);
      drawMap(img, indexed(join(root, tilesFile)), readFileSync(join(root, mapFile)), 64, [0, 20], 30, (p, px) => pal[(p - 2) * 16 + px] ?? null);
      save(`env_${id}.png`, img);
      environments.push(id);
      // El fondo entero (512 de ancho): la mitad de arriba y la de abajo se deslizan en sentidos contrarios.
      const whole = blank(512, 160);
      for (let i = 0; i < 512 * 160; i++) whole.rgba.set([0, 0, 0, 255], i * 4);
      drawMap(whole, indexed(join(root, tilesFile)), readFileSync(join(root, mapFile)), 64, [0, 20], 64, (p, px) => pal[(p - 2) * 16 + px] ?? null);
      save(`env_slide_${id}.png`, whole);
      const entry = /ENVIRONMENT_ENTRY\((\w+)\)/.exec(body)?.[1];
      const entryTiles = entry ? fileOf.get(`gBattleEnvironmentAnimTiles_${entry}`) : undefined;
      const entryMap = entry ? fileOf.get(`gBattleEnvironmentAnimTilemap_${entry}`) : undefined;
      if (entryTiles && entryMap && existsSync(join(root, entryTiles))) {
        const front = blank(256, 256);
        drawMap(front, indexed(join(root, entryTiles)), readFileSync(join(root, entryMap)), 32, [0, 32], 32, (p, px) => (px ? pal[(p - 2) * 16 + px] ?? null : null));
        save(`env_entry_${id}.png`, front);
      }
      // BattleIntroSlidePartner: los dos equipos entran de frente en dos bandas (sus mapas, con las casillas del Frente).
      if (id === 'frontier') {
        for (const side of ['opponent', 'player']) {
          const map = join(root, `graphics/battle_frontier/multi_battle_intro_bg_${side}.bin`);
          if (!existsSync(map)) continue;
          const band = blank(512, 256);
          drawMap(band, indexed(join(root, tilesFile)), readFileSync(map), 64, [0, 32], 64, (p, px) => (px ? pal[(p - 2) * 16 + px] ?? null : null));
          save(`env_partner_${side}.png`, band);
        }
      }
      const slide = /\.battleIntroSlide\s*=\s*(\w+)/.exec(body)?.[1] ?? '';
      environmentSlides[id] = Number(/BattleIntroSlide(\d)/.exec(slide)?.[1] ?? slideAlias.get(slide) ?? 3);
    }

    // Los entrenadores de espaldas (TRAINER_BACK_PIC, 64×64 por dibujo) con la paleta de su foto, y su animación al lanzar.
    const picsSource = readFileSync(join(root, 'src/data/graphics/trainers.h'), 'utf8');
    const picFile = new Map([...picsSource.matchAll(/(gTrainer(?:Front|Back)Pic_\w+|gTrainer(?:BackPic)?Palette_\w+)\[\]\s*=\s*INCGFX_U\d+\("([^"]+\.(?:png|pal))"/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const animFrames = new Map([...picsSource.matchAll(/AnimCmd (sAnim\w+)\[\]\s*=\s*\{([\s\S]*?)\};/g)].map((m) => [m[1] ?? '', [...(m[2] ?? '').matchAll(/ANIMCMD_FRAME\((\d+),\s*(\d+)/g)].map((f) => [Number(f[1]), Number(f[2])])]));
    const animTables = new Map([...picsSource.matchAll(/AnimCmd \*const (sBackAnims_\w+)\[\]\s*=\s*\{([\s\S]*?)\};/g)].map((m) => [m[1] ?? '', (m[2] ?? '').match(/sAnim\w+/g) ?? []]));
    const trainerBacks: Record<string, { image: string; idle: number; throw: number[][] }> = {};
    for (const m of picsSource.matchAll(/\[TRAINER_PIC_(\w+)\]\s*=\s*\{[^}]*?\.backPic\s*=\s*TRAINER_BACK_PIC\(\s*\d+\s*,\s*(\w+)\s*,\s*(\w+)\s*,\s*(\w+)/g)) {
      const id = (m[1] ?? '').toLowerCase();
      const file = picFile.get(m[2] ?? '');
      if (id === 'none' || id === 'count' || !file || !existsSync(join(root, file))) continue;
      const own = picFile.get(m[3] ?? '') ?? picFile.get((m[3] ?? '').replace('gTrainerPalette_', 'gTrainerFrontPic_')) ?? file;
      const pal = own.endsWith('.pal') ? loadPalette(join(root, own)) : pngPalette(join(root, own));
      const src = indexed(join(root, file));
      const img = blank(src.width, src.height);
      for (let i = 0; i < src.width * src.height; i++) {
        const px = (src.pixels[i] ?? 0) & 0xf;
        const c = px ? pal[px] : null;
        if (c) img.rgba.set([c[0], c[1], c[2], 255], i * 4);
      }
      save(`trainer_back_${id}.png`, img);
      const [idle, thrown] = animTables.get(m[4] ?? '') ?? [];
      trainerBacks[id] = { image: `trainer_back_${id}`, idle: animFrames.get(idle ?? '')?.[0]?.[0] ?? Number(/GeneralFrame(\d)/.exec(idle ?? '')?.[1] ?? 0), throw: animFrames.get(thrown ?? '') ?? [[0, 1]] };
    }

    // Recuadro de habilidad (ability_pop_up.png, B_ABILITY_POP_UP): dos sprites de 64×32 con su paleta.
    const popupPath = ui('ability_pop_up.png');
    let popupPal: Rgb[] = [];
    if (existsSync(popupPath)) {
      const img = indexed(popupPath);
      popupPal = loadPalette(ui('ability_pop_up.pal'));
      const out = blank(img.width, img.height);
      for (let i = 0; i < img.width * img.height; i++) {
        const px = (img.pixels[i] ?? 0) & 0xf;
        const col = px ? popupPal[px] : null;
        if (col) out.rgba.set([col[0], col[1], col[2], 255], i * 4);
      }
      save('ability_pop_up.png', out);
    }

    // Fondos de los campos (DrawTerrainTypeBattleBackground: el fondo del movimiento, con una sola paleta).
    for (const terrain of ['', 'new_'].flatMap((look) => ['electric', 'misty', 'grassy', 'psychic'].map((t) => `${look}${t}`))) {
      const base = join(root, 'graphics/battle_anims/backgrounds', `${terrain}_terrain`);
      if (!existsSync(`${base}.png`)) {
        warnings.push(`Sin el fondo del campo ${terrain}`);
        continue;
      }
      const pal = loadPalette(`${base}.pal`);
      const img = blank(240, 160);
      const back = pal[0] ?? [0, 0, 0];
      for (let i = 0; i < 240 * 160; i++) img.rgba.set([back[0], back[1], back[2], 255], i * 4);
      drawMap(img, indexed(`${base}.png`), readFileSync(`${base}.bin`), 64, [0, 20], 30, (_p, px) => pal[px] ?? null);
      save(`env_terrain_${terrain}.png`, img);
    }
    // Ventana de la última bola (last_used_ball_r_cycle: las flechas, índices 8 y 9, ocultas salvo al pulsar R) y la de
    // "información del movimiento" (move_info_window_l), con la paleta del recuadro de habilidad.
    for (const [file, name] of [['last_used_ball_r_cycle.png', 'last_ball_window'], ['move_info_window_l.png', 'move_info_window']] as const) {
      if (!existsSync(ui(file))) continue;
      const src = indexed(ui(file));
      const draw = (index: (px: number) => number): RgbaImage => {
        const img = blank(src.width, src.height);
        for (let i = 0; i < src.width * src.height; i++) {
          const px = index((src.pixels[i] ?? 0) & 0xf);
          const col = px ? popupPal[px] : null;
          if (col) img.rgba.set([col[0], col[1], col[2], 255], i * 4);
        }
        return img;
      };
      save(`${name}.png`, draw((px) => (px === 8 || px === 9 ? 13 : px)));
      if (name === 'last_ball_window') save(`${name}_arrows.png`, draw((px) => (px === 8 ? 10 : px === 9 ? 11 : px)));
    }

    // Indicador del clima al elegir acción (B_SHOW_WEATHER_INDICATOR, sSpriteSheet_WeatherIndicators): cada uno con su paleta.
    for (const [file, name] of WEATHER_INDICATORS) {
      const path = ui(`weather_indicators/${file}.png`);
      const pal = pngPalette(path);
      const src = indexed(path);
      const img = blank(src.width, src.height);
      for (let i = 0; i < src.width * src.height; i++) {
        const px = (src.pixels[i] ?? 0) & 0xf;
        const col = px ? pal[px] : null;
        if (col) img.rgba.set([col[0], col[1], col[2], 255], i * 4);
      }
      save(`weather_${name}.png`, img);
    }

    // Colores de las ventanas (sTextOnWindowsInfo_Normal) y del PP (gPPTextPalette / text_pp.pal).
    const menuPal = loadPalette(ui('text.pal'));
    const ppPal = loadPalette(ui('text_pp.pal'));
    const c = (x: Rgb | undefined): number => rgbInt(x ?? [0, 0, 0]);
    const out = join(ctx.dataDir, 'battle_interface.json');
    writeJson(out, {
      message: { fg: c(textPal[1]), shadow: c(textPal[6]), fill: c(textPal[15]) },
      menu: { fg: c(menuPal[13]), shadow: c(menuPal[15]), fill: c(menuPal[14]) },
      // GetCurrentPPToMaxPPState: 0 amarillo, 1 naranja, 2 rojo, 3 normal.
      pp: [0, 1, 2, 3].map((s) => ({ fg: c(ppPal[s * 2]), shadow: c(ppPal[s * 2 + 1]) })),
      healthbox: { fg: c(hbPal[1]), shadow: c(hbPal[3]), fill: c(hbPal[2]) },
      // sBattlerTextColor (7 sobre 1) y sAbilityTextColor (9 sobre 1).
      abilityPopUp: { name: { fg: c(popupPal[7]), shadow: c(popupPal[1]) }, ability: { fg: c(popupPal[9]), shadow: c(popupPal[1]) } },
      environments,
      environmentSlides,
      trainerBacks,
      playerBacks: ctx.source.version === 'firered' ? { male: 'red', female: 'leaf' } : { male: 'brendan', female: 'may' },
      ballParticles,
      // GetTeraTypeRGB (gTypesInfo[].teraTypeRGBValue): el color con el que se tiñe un Pokémon teracristalizado.
      teraColors,
    });
    outputs.push(out);
    return { name: 'battleInterface', outputs, count: outputs.length, warnings };
  },
};
