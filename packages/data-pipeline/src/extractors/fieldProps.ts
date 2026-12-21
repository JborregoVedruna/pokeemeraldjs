import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { FieldPropSprite } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { shadowSizeOf } from '../lib/objectEvents';
import { parseJascPal } from '../lib/pal';
import { decodeIndexed, encodeRgba } from '../lib/png';

/** Gráficos con hoja propia que no son personas (los árboles de bayas los exporta berries). */
const SKIP = new Set(['berry_tree']);

/**
 * Objetos inanimados de los mapas exportados (árboles cortables, rocas, cantos rodados…):
 * su hoja de sprites con la paleta de su OBJ_EVENT_PAL_TAG -> assets/field_props/<id>.png
 * y el índice assets/field_props/index.json (graphicsId -> hoja y tamaño de fotograma).
 */
export const fieldPropsExtractor: Extractor = {
  name: 'fieldProps',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    const mapsDir = join(ctx.dataDir, 'maps');
    const used = new Set<string>();
    for (const file of readdirSync(mapsDir).filter((f) => f.endsWith('.json'))) {
      const map = JSON.parse(readFileSync(join(mapsDir, file), 'utf8')) as { events: { graphicsId?: string }[] };
      for (const e of map.events) if (e.graphicsId && !SKIP.has(e.graphicsId)) used.add(e.graphicsId);
    }
    // Los muñecos y cojines de las bases secretas (decorations.json) y el jugador decorando (decoration.c).
    for (const id of ['brendan_decorating', 'may_decorating']) used.add(id);
    const decorationsFile = join(ctx.dataDir, 'decorations.json');
    if (existsSync(decorationsFile)) {
      for (const d of (JSON.parse(readFileSync(decorationsFile, 'utf8')) as { decorations: { graphicsId?: string }[] }).decorations) if (d.graphicsId) used.add(d.graphicsId);
    }

    const pointers = source.read('src/data/object_events/object_event_graphics_info_pointers.h');
    const infos = source.read('src/data/object_events/object_event_graphics_info.h');
    const picTables = source.read('src/data/object_events/object_event_pic_tables.h');
    const graphics = source.read('src/data/object_events/object_event_graphics.h');
    const movement = source.read('src/event_object_movement.c');
    const palettePath = (tag: string): string | null => {
      const symbol = new RegExp(`\\{\\s*(gObjectEventPal_\\w+)\\s*,\\s*${tag}\\s*\\}`).exec(movement)?.[1];
      return symbol ? new RegExp(`${symbol}\\[\\]\\s*=\\s*INCGFX_U16\\("([^"]+)"`).exec(graphics)?.[1] ?? null : null;
    };

    const index: Record<string, FieldPropSprite> = {};
    for (const id of [...used].sort()) {
      const info = new RegExp(`\\[OBJ_EVENT_GFX_${id.toUpperCase()}\\]\\s*=\\s*&(gObjectEventGraphicsInfo_\\w+)`).exec(pointers)?.[1];
      if (!info) continue;
      const body = new RegExp(`${info}\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(infos)?.[1] ?? '';
      if (!/\.inanimate\s*=\s*TRUE/.test(body)) continue;
      const field = (name: string): string => new RegExp(`\\.${name}\\s*=\\s*([^,\\n]+)`).exec(body)?.[1]?.trim() ?? '';
      const width = Number(field('width'));
      const height = Number(field('height'));
      const table = field('images');
      const pic = new RegExp(`${table}\\[\\]\\s*=\\s*\\{[^}]*?(gObjectEventPic_\\w+)`).exec(picTables)?.[1];
      const picPath = pic ? new RegExp(`${pic}\\[\\]\\s*=\\s*INCGFX_U(?:16|32)\\("([^"]+)\\.png"`).exec(graphics)?.[1] : undefined;
      const pal = palettePath(field('paletteTag'));
      if (!picPath || !pal || !existsSync(join(source.root, `${picPath}.png`))) {
        warnings.push(`Sin sprite para ${id}`);
        continue;
      }
      const { header, pixels } = decodeIndexed(readFileSync(join(source.root, `${picPath}.png`)));
      const palette = parseJascPal(source.read(pal));
      const rgba = new Uint8Array(header.width * header.height * 4);
      for (let i = 0; i < header.width * header.height; i++) {
        const value = pixels[i] ?? 0;
        const [r, g, b] = palette[value] ?? [0, 0, 0];
        rgba.set([r, g, b, value === 0 ? 0 : 255], i * 4);
      }
      const sprite = `field_props/${id}.png`;
      writeBinary(join(ctx.assetsDir, sprite), encodeRgba(header.width, header.height, rgba));
      const shadow = shadowSizeOf(body);
      index[id] = { sprite, frameWidth: width, frameHeight: height, frames: Math.max(1, Math.floor(header.width / width)), ...(shadow ? { shadow } : {}) };
    }
    const file = join(ctx.assetsDir, 'field_props', 'index.json');
    writeJson(file, index);
    return { name: 'fieldProps', outputs: [join(ctx.assetsDir, 'field_props')], count: Object.keys(index).length, warnings };
  },
};
