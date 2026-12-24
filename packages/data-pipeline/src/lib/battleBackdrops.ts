import { join } from 'node:path';
import type { OriginalSource } from './OriginalSource';
import type { SourceContext } from './SourceContext';

/** Los ficheros de un fondo de combate y cómo se entra en él. */
export interface Backdrop {
  /** Su nombre en minúsculas (BATTLE_ENVIRONMENT_*, BATTLE_TERRAIN_*). */
  readonly id: string;
  readonly tiles?: string;
  readonly map?: string;
  readonly palette?: string;
  /** Lo que pasa por delante al entrar (la hierba, el agua…). */
  readonly entry?: { readonly tiles: string; readonly map: string };
  /** BattleIntroSlide1-3. */
  readonly slide: number;
}

/** El fondo por defecto de la entrada (BattleIntroSlide3: lo de delante se funde). */
const FADE_SLIDE = 3;

/** Los fondos de expansion (gBattleEnvironmentInfo, src/data/battle_environment.h). */
export const battleBackdrops = (source: SourceContext): Backdrop[] => {
  const table = source.read('src/data/battle_environment.h');
  const files = new Map([...source.read('src/data/graphics/battle_environment.h').matchAll(/(gBattleEnvironment(?:Anim)?(?:Tiles|Palette|Tilemap)_\w+)\[\]\s*=\s*INC\w+\("([^"]+)"/g)].map((m) => [m[1] ?? '', join(source.root, m[2] ?? '')]));
  const slideAlias = new Map([...table.matchAll(/#define\s+(\w+_BATTLE_INTRO_SLIDE)\s+BattleIntroSlide(\d)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
  return [...table.matchAll(/^\s{4}\[BATTLE_ENVIRONMENT_(\w+)\]\s*=\s*\{([\s\S]*?)\n\s{4}\},/gm)].map((m) => {
    const body = m[2] ?? '';
    const back = /ENVIRONMENT_BACKGROUND\((\w+)\)/.exec(body)?.[1];
    const front = /ENVIRONMENT_ENTRY\((\w+)\)/.exec(body)?.[1];
    const slide = /\.battleIntroSlide\s*=\s*(\w+)/.exec(body)?.[1] ?? '';
    const [tiles, map] = [files.get(`gBattleEnvironmentTiles_${back}`), files.get(`gBattleEnvironmentTilemap_${back}`)];
    const palette = files.get(/\.palette\s*=\s*(gBattleEnvironmentPalette_\w+)/.exec(body)?.[1] ?? '');
    const entry = { tiles: files.get(`gBattleEnvironmentAnimTiles_${front}`), map: files.get(`gBattleEnvironmentAnimTilemap_${front}`) };
    return {
      id: (m[1] ?? '').toLowerCase(),
      ...(tiles ? { tiles } : {}), ...(map ? { map } : {}), ...(palette ? { palette } : {}),
      ...(entry.tiles && entry.map ? { entry: { tiles: entry.tiles, map: entry.map } } : {}),
      slide: Number(/BattleIntroSlide(\d)/.exec(slide)?.[1] ?? slideAlias.get(slide) ?? FADE_SLIDE),
    };
  });
};

/** Los de Rojo Fuego (sBattleTerrainTable, battle_bg.c, y sBattleIntroSlideFuncs, battle_intro.c), que expansion no conserva. */
export const originalBackdrops = (original: OriginalSource): Backdrop[] => {
  const text = original.read('src/battle_bg.c');
  const files = new Map([...text.matchAll(/(sBattleTerrain\w+)\[\]\s*=\s*INCBIN_U32\("([^"]+)"\)/g)].map((m) => [
    m[1] ?? '', original.path((m[2] ?? '').replace(/\.gbapal\.lz$/, '.pal').replace(/\.4bpp\.lz$/, '.png').replace(/\.lz$/, '')),
  ]));
  const slides = new Map([...original.read('src/battle_intro.c').matchAll(/BattleIntroSlide(\d),\s*\/\/ BATTLE_TERRAIN_(\w+)/g)].map((m) => [m[2] ?? '', Number(m[1])]));
  const table = /sBattleTerrainTable\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(text)?.[1] ?? '';
  return [...table.matchAll(/\[BATTLE_TERRAIN_(\w+)\]\s*=\s*\{([^}]*)\}/g)].map((m) => {
    const file = (field: string): string => {
      const found = files.get(new RegExp(`\\.${field}\\s*=\\s*(\\w+)`).exec(m[2] ?? '')?.[1] ?? '');
      if (!found) throw new Error(`battle_bg.c: el fondo ${m[1] ?? ''} no tiene ${field}`);
      return found;
    };
    return {
      id: (m[1] ?? '').toLowerCase(), tiles: file('tileset'), map: file('tilemap'), palette: file('palette'),
      entry: { tiles: file('entryTileset'), map: file('entryTilemap') }, slide: slides.get(m[1] ?? '') ?? FADE_SLIDE,
    };
  });
};
