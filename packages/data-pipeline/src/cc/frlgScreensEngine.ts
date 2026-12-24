import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildEngine, type CompiledEngine, type MachineMeta } from './engine';

/** Lo que el juego necesita saber de las pantallas compiladas (assets/screens/engine.json). */
export interface ScreensMeta extends MachineMeta {
  /** El nombre de cada texto que piden los créditos, por su número. */
  readonly texts: readonly string[];
}

interface Layout {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly border_width?: number;
  readonly border_height?: number;
  readonly primary_tileset: string;
  readonly secondary_tileset: string;
  readonly border_filepath: string;
  readonly blockdata_filepath: string;
}

/**
 * Compila las pantallas de Rojo Fuego: el copyright y la película (intro_frlg.c), la portada (title_screen_frlg.c) y los créditos
 * (credits_frlg.c), con los mapas por los que pasan y el número de cada uno de sus textos.
 */
export const buildFrlgScreensEngine = (root: string): Omit<CompiledEngine, 'meta'> & { readonly meta: ScreensMeta } => {
  const credits = readFileSync(join(root, 'src/credits_frlg.c'), 'utf8');
  const maps = [...new Set([...credits.matchAll(/CREDITSOVWLDLOADMAP\((MAP_\w+)/g)].map((m) => m[1] ?? ''))];
  const layouts = (JSON.parse(readFileSync(join(root, 'data/layouts/layouts.json'), 'utf8')) as { layouts: Layout[] }).layouts;
  const layoutOf = (map: string): Layout => {
    const found = layouts.find((l) => l.id === map.replace(/^MAP_/, 'LAYOUT_'));
    if (!found) throw new Error(`Créditos: no hay plano para ${map}`);
    return found;
  };
  const chosen = maps.map(layoutOf);
  const texts = [...new Set([...credits.matchAll(/\b(gCreditsString_\w+|gText_EmptyString2)\b/g)].map((m) => m[1] ?? '')), 'gString_PokemonFireRed_Staff'];
  const generated = [
    '#include "global.h"', '#include "fieldmap.h"', '#include "tilesets.h"', '#include "strings.h"',
    ...[...new Set(chosen.flatMap((l) => [l.primary_tileset, l.secondary_tileset]))].map((t) => `extern const struct Tileset ${t};`),
    ...chosen.flatMap((l, i) => [`static const u16 sMap${i}[] = INCBIN_U16("${l.blockdata_filepath}");`, `static const u16 sBorder${i}[] = INCBIN_U16("${l.border_filepath}");`]),
    'const struct MapLayout gHostLayouts[] = {',
    ...chosen.map((l, i) => `  { .width = ${l.width}, .height = ${l.height}, .border = sBorder${i}, .map = sMap${i}, .primaryTileset = &${l.primary_tileset}, .secondaryTileset = &${l.secondary_tileset}, .isFrlg = TRUE, .borderWidth = ${l.border_width ?? 2}, .borderHeight = ${l.border_height ?? 2} },`),
    '};',
    ...texts.map((t, i) => `const u8 ${t}[] = { ${i & 255}, ${i >> 8} };`),
    '',
  ].join('\n');
  const engine = buildEngine(root, {
    glue: 'frlgScreens.c',
    generated,
    defines: ['FIRERED 1', 'GAME_VERSION VERSION_FIRE_RED', ...maps.map((m, i) => `${m} ${i}`)],
    units: [
      'intro_frlg.c', 'title_screen_frlg.c', 'credits_frlg.c', 'tilesets.c', 'tileset_anims.c', 'fieldmap.c', 'field_camera.c',
      'sprite.c', 'task.c', 'palette.c', 'bg.c', 'window.c', 'blit.c', 'gpu_regs.c', 'trig.c', 'scanline_effect.c', 'malloc.c', 'math_util.c', 'dma3_manager.c', 'main.c', 'menu.c', 'util.c', 'random.c', 'sound.c', 'decompress.c', 'graphics.c',
    ],
    roots: ['HostScreen', 'HostFrame', 'Alloc_'],
    hosted: ['m4aSongNumStart', 'FadeOutBGM', 'FadeOutMapMusic', 'IsNotWaitingForBGMStop'],
  });
  return { ...engine, meta: { ...engine.meta, texts } };
};

/** ¿Trae el decompilado las pantallas de Rojo Fuego? */
export const hasFrlgScreens = (root: string): boolean => existsSync(join(root, 'src/credits_frlg.c'));
