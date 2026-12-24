import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Decoration, DecorationData, DecorationPermission } from '@pokejs/core';
import { designatedEntries, parseFields, stringLiterals } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { crop, loadPalette, spriteRgba } from '../lib/gbaGraphics';
import { decodeOwnRgba, encodeRgba } from '../lib/png';
import { constToId } from '../lib/names';
import { objectEventGfxIds } from '../lib/objectEvents';

/**
 * Adornos (gDecorations de src/data/decoration/header.h) -> data/decorations.json, con lo
 * que caben de cada categoría (los arrays decoration* de SaveBlock1 en include/global.h).
 */
export const decorationsExtractor: Extractor = {
  name: 'decorations',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    const text = source.read('src/data/decoration/header.h');
    const nums = new Map([...source.read('include/constants/decorations.h').matchAll(/#define\s+(DECOR_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
    // Metatiles de los adornos: DECOR_TILE(X) es METATILE_SecretBase_X (src/data/decoration/tiles.h).
    const metatileIds = new Map([...source.read('include/constants/metatile_labels.h').matchAll(/#define\s+(METATILE_\w+)\s+(0x[0-9a-fA-F]+|\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
    const gfx = new Map<string, string[]>();
    for (const m of source.read('src/data/decoration/tiles.h').matchAll(/const u16 (DecorGfx_\w+)\[\]\s*=\s*\{([\s\S]*?)\};/g)) {
      gfx.set(m[1] ?? '', (m[2] ?? '').split(',').map((t) => t.trim()).filter(Boolean));
    }
    // Elevaciones de la tarima y el tobogán (sDecorationStandElevations / sDecorationSlideElevation de decoration.c).
    const decorationC = source.read('src/decoration.c');
    const numbers = (name: string): number[] =>
      (new RegExp(`${name}\\[\\]\\s*=\\s*\\{([^}]*)\\}`).exec(decorationC)?.[1] ?? '').split(',').map((n) => n.trim()).filter(Boolean).map(Number);
    const elevations: Record<string, number[]> = { DECOR_STAND: numbers('sDecorationStandElevations'), DECOR_SLIDE: numbers('sDecorationSlideElevation') };
    // Iconos propios (gDecorIcon_* de src/data/graphics/decorations.h) -> assets/decorations/<id>.png.
    const iconFiles = new Map([...source.read('src/data/graphics/decorations.h').matchAll(/const u32 (gDecorIcon_\w+)\[\]\s*=\s*INCGFX_U32\("([^"]+)"/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    // Número de cada OBJ_EVENT_GFX_* (lo que se guarda en VAR_OBJ_GFX_ID_* para los muñecos y cojines).
    const gfxIds = objectEventGfxIds(source.read('include/constants/event_objects.h'));
    const gfxNums = new Map(gfxIds.map((name, i) => [name, i]));
    const outputs: string[] = [];
    // Los adornos sin icono propio se ven con sus metatiles (AddDecorationIconObjectFromObjectEvent, con el tileset de
    // la cueva roja que ya exportan los mapas) o con su sprite (los muñecos y cojines, de field_props).
    const tilesetFile = join(ctx.assetsDir, 'tilesets', 'secretbase-secretbaseredcave.png');
    const tileset = existsSync(tilesetFile) ? decodeOwnRgba(readFileSync(tilesetFile)) : null;
    if (!tileset) warnings.push('Sin el tileset de las bases (exporta antes los mapas): adornos sin icono');
    const metatileIcon = (metatiles: readonly number[], w: number, h: number): Uint8Array | null => {
      if (!tileset) return null;
      const out = new Uint8Array(w * 16 * h * 16 * 4);
      metatiles.forEach((m, i) => {
        // Cada metatile son dos tiles del tileset compuesto: la capa de abajo (2·m) y la de arriba (2·m + 1).
        for (const idx of [m * 2, m * 2 + 1]) {
          const sx = (idx % 32) * 16;
          const sy = Math.floor(idx / 32) * 16;
          for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
              const s = ((sy + y) * tileset.width + sx + x) * 4;
              if ((tileset.rgba[s + 3] ?? 0) === 0) continue;
              const d = ((Math.floor(i / w) * 16 + y) * w * 16 + (i % w) * 16 + x) * 4;
              out.set(tileset.rgba.subarray(s, s + 4), d);
            }
          }
        }
      });
      return out;
    };
    const decorations: Decoration[] = [];
    for (const { key, body } of designatedEntries(text, 'DECOR_[A-Z0-9_]+')) {
      if (key === 'DECOR_NONE') continue;
      const f = parseFields(body);
      const id = constToId(key, 'DECOR_');
      const permission = constToId(f.get('permission') ?? 'DECORPERM_SOLID_FLOOR', 'DECORPERM_');
      const shape = /DECORSHAPE_(\d)x(\d)/.exec(f.get('shape') ?? '');
      const tiles = gfx.get(f.get('tiles') ?? '') ?? [];
      const sprite = tiles[0]?.startsWith('OBJ_EVENT_GFX_') ? constToId(tiles[0], 'OBJ_EVENT_GFX_') : undefined;
      const metatiles = sprite ? [] : tiles.map((t) => metatileIds.get(`METATILE_SecretBase_${/DECOR_TILE\((\w+)\)/.exec(t)?.[1] ?? ''}`) ?? -1);
      if (metatiles.some((m) => m < 0)) warnings.push(`${key}: metatiles sin resolver`);
      const iconPic = /icon\s*=\s*\{\s*(gDecorIcon_\w+)/.exec(body)?.[1];
      const iconSource = iconPic ? iconFiles.get(iconPic) : undefined;
      let icon: string | undefined;
      if (iconSource && existsSync(join(source.root, iconSource))) {
        const img = spriteRgba(join(source.root, iconSource));
        const file = join(ctx.assetsDir, 'decorations', `${id}.png`);
        writeBinary(file, encodeRgba(img.width, img.height, img.rgba));
        outputs.push(file);
        icon = `decorations/${id}.png`;
      } else if (sprite) {
        icon = `field_props/${sprite}.png`;
      } else if (shape && metatiles.length > 0 && metatiles.every((m) => m >= 0)) {
        const w = Number(shape[1]);
        const h = Number(shape[2]);
        const rgba = metatileIcon(metatiles, w, h);
        if (rgba) {
          const file = join(ctx.assetsDir, 'decorations', `${id}.png`);
          writeBinary(file, encodeRgba(w * 16, h * 16, rgba));
          outputs.push(file);
          icon = `decorations/${id}.png`;
        }
      }
      decorations.push({
        id,
        constant: key,
        num: nums.get(key) ?? 0,
        name: stringLiterals(f.get('name') ?? '""'),
        category: constToId(f.get('category') ?? 'DECORCAT_DESK', 'DECORCAT_'),
        price: Number(f.get('price') ?? 0) || 0,
        description: stringLiterals(f.get('description') ?? '""').replace(/\n/g, ' '),
        // DECORPERM_NA_WALL: en la pared.
        permission: (permission === 'na_wall' ? 'wall' : permission) as DecorationPermission,
        width: Number(shape?.[1] ?? 1),
        height: Number(shape?.[2] ?? 1),
        ...(sprite ? { graphicsId: sprite, ...(gfxNums.has(tiles[0] ?? '') ? { graphicsNum: gfxNums.get(tiles[0] ?? '') ?? 0 } : {}) } : { metatiles }),
        ...(elevations[key]?.length ? { elevations: elevations[key] } : {}),
        ...(icon ? { icon } : {}),
      });
    }
    const global = source.read('include/global.h');
    const capacity: Record<string, number> = {};
    for (const [cat, field] of [['desk', 'Desks'], ['chair', 'Chairs'], ['plant', 'Plants'], ['ornament', 'Ornaments'], ['mat', 'Mats'], ['poster', 'Posters'], ['doll', 'Dolls'], ['cushion', 'Cushions']] as const) {
      const m = new RegExp(`decoration${field}\\[(\\d+)\\]`).exec(global);
      if (!m) warnings.push(`Sin capacidad para ${cat}`);
      capacity[cat] = Number(m?.[1] ?? 10);
    }
    // sDecorationCategoryNames (decoration.c) -> textos de strings.c.
    const strings = source.read('src/strings.c');
    const names = (/sDecorationCategoryNames\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/decoration.c'))?.[1] ?? '').match(/gText_\w+/g) ?? [];
    const categoryNames: Record<string, string> = {};
    ['desk', 'chair', 'plant', 'ornament', 'mat', 'poster', 'doll', 'cushion'].forEach((cat, i) => {
      const label = names[i] ?? '';
      categoryNames[cat] = new RegExp(`${label}\\[\\]\\s*=\\s*_\\("([^"]*)"\\)`).exec(strings)?.[1] ?? cat.toUpperCase();
    });
    // Interfaz del PC de adornos: las bolas de "en uso" (MENU_INFO_ICON_BALL_RED / _BLUE de menu_info.png, con la
    // paleta de la ventana de adornos) y el cursor de GUARDAR (put_away_cursor.png, con la paleta de Brendan o May).
    const ui = (name: string, img: { width: number; height: number; rgba: Uint8Array }): void => {
      const file = join(ctx.assetsDir, 'decorations', 'ui', `${name}.png`);
      writeBinary(file, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(file);
    };
    const menuInfo = spriteRgba(join(source.root, 'graphics/interface/menu_info.png'), loadPalette(join(source.root, 'graphics/decorations/decoration_menu.pal')), 0x0f);
    ui('ball_red', crop(menuInfo, (0xae % 16) * 8, Math.floor(0xae / 16) * 8, 8, 8));
    ui('ball_blue', crop(menuInfo, (0xaf % 16) * 8, Math.floor(0xaf / 16) * 8, 8, 8));
    for (const [gender, who] of [['male', 'brendan'], ['female', 'may']] as const) {
      ui(`put_away_cursor_${gender}`, spriteRgba(join(source.root, 'graphics/decorations/put_away_cursor.png'), loadPalette(join(source.root, `graphics/decorations/${who}.pal`)), 0xff, true));
    }
    const data: DecorationData = { decorations, capacity, categoryNames };
    const out = join(ctx.dataDir, 'decorations.json');
    writeJson(out, data);
    return { name: 'decorations', outputs: [out, ...outputs], count: decorations.length, warnings };
  },
};
