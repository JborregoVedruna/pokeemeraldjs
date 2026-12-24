import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { MiningConfig, MiningObject } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { PaletteRam, composeTilemap, crop, hstack, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { writeBinary, writeJson } from '../lib/io';
import { constToId } from '../lib/names';
import { encodeRgba } from '../lib/png';

interface ObjectTables {
  readonly items: readonly { readonly id: string; readonly item: string; readonly path: string }[];
  readonly stones: readonly { readonly id: string; readonly path: string }[];
}
const TABLES = 'src/data/mining_minigame/object_tables.json';
/** Las tablas de objetos de la minería. */
const tables = (source: ExtractContext['source']): ObjectTables => JSON.parse(source.read(TABLES)) as ObjectTables;

/** Lo que se entierra (analyze_sprites.py: las casillas de 16×16 con algo pintado), cómo se sortea y los sonidos. */
export const miningConfig = (source: ExtractContext['source']): MiningConfig | undefined => {
  if (!existsSync(join(source.root, TABLES))) return undefined;
  const { items, stones } = tables(source);
  const tilesOf = (path: string): boolean[] => {
    const img = spriteRgba(join(source.root, path));
    return Array.from({ length: 16 }, (_, i) => crop(img, (i % 4) * 16, Math.floor(i / 4) * 16, 16, 16).rgba.some((v, k) => k % 4 === 3 && v > 0));
  };
  const c = source.read('src/mining_minigame.c');
  const group = (name: string): string[] => {
    const start = c.indexOf(`sItemRarityTable_${name}[]`);
    return [...c.slice(start, c.indexOf('};', start)).matchAll(/MINING_ENTITY_(\w+)/g)].map((m) => m[1] ?? '');
  };
  const sound = (define: string): string => constToId((source.defines.get(define) ?? '').trim(), '');
  const objects: MiningObject[] = [
    ...items.map((o) => ({ id: o.id, item: o.item, tiles: tilesOf(o.path) })),
    ...stones.map((o) => ({ id: o.id, item: null, tiles: tilesOf(o.path) })),
  ];
  return {
    objects,
    // GetRandomMiningItem: Random() % 7; menos de 4, corriente; menos de 6, poco común; si no, raro.
    rarities: [{ weight: 4, ids: group('Common') }, { weight: 2, ids: group('Uncommon') }, { weight: 1, ids: group('Rare') }],
    sounds: {
      hammer: sound('MINING_SE_HIT_HAMMER'), pickaxe: sound('MINING_SE_HIT_PICKAXE'), dugUp: sound('MINING_SE_HIT_DUG_UP'), collapse: sound('MINING_SE_WALL_COLLAPSE'),
      toolSwitch: sound('MINING_SE_TOOL_SWITCH'), sparkle: sound('MINING_SE_ITEM_SPARKLE'), close: 'se_pc_off',
    },
  };
};

/** Los gráficos del minijuego de minería y dónde va cada casilla de la grieta. */
export const miningExtractor: Extractor = {
  name: 'mining',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const dir = join(source.root, 'graphics/mining_minigame');
    if (!existsSync(dir)) return { name: 'mining', outputs: [], count: 0, warnings: ['Sin los gráficos de la minería'] };
    const outputs: string[] = [];
    const save = (path: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'mining', path);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const file = (name: string): string => join(dir, name);
    save('ui.png', composeTilemap({ tiles: file('ui.png'), map: file('ui.bin'), palette: new PaletteRam().load(loadPalette(file('ui.png')), 0), widthTiles: 30, heightTiles: 20 }));
    const tiles = spriteRgba(file('stress_level_terrain.png'), undefined, 0xf);
    save('stress.png', tiles);
    const columns = tiles.width / 8;
    const tile = (n: number): RgbaImage => crop(tiles, (n % columns) * 8, Math.floor(n / columns) * 8, 8, 8);
    const c = source.read('src/mining_minigame.c');
    // Terrain_DrawLayerTileToScreen: las cuatro casillas de cada capa de tierra, en una tira de 16×16.
    const terrain = c.slice(c.indexOf('static void Terrain_DrawLayerTileToScreen'), c.indexOf('static void DrawItemSprite'));
    const layers = [...terrain.matchAll(/case TERRAIN_LAYER_\d:([\s\S]*?)break;/g)].map((m) => [...(m[1] ?? '').matchAll(/Buffer\((0x\w+),/g)].map((t) => parseInt(t[1] ?? '0', 16)));
    save('terrain.png', hstack(layers.map(([a = 0, b = 0, d = 0, e = 0]) => {
      const out: RgbaImage = { width: 16, height: 16, rgba: new Uint8Array(16 * 16 * 4) };
      for (const [n, ox, oy] of [[a, 0, 0], [b, 8, 0], [d, 0, 8], [e, 8, 8]] as const) {
        const t = tile(n);
        for (let y = 0; y < 8; y++) out.rgba.set(t.rgba.subarray(y * 32, y * 32 + 32), ((oy + y) * 16 + ox) * 4);
      }
      return out;
    })));
    save('collapse.png', crop(spriteRgba(file('collapse.png'), undefined, 0xf), 8, 0, 8, 8));
    for (const name of ['cursor', 'buttons']) save(`${name}.png`, spriteRgba(file(`${name}.png`), undefined, 0xf));
    save('message_box.png', spriteRgba(file('message_box.png'), loadPalette(file('message_box.pal'))));
    const hits = loadPalette(file('hit_effects.pal'));
    for (const name of ['hit_effect_hammer', 'hit_effect_pickaxe', 'hit_hammer', 'hit_pickaxe']) save(`${name}.png`, spriteRgba(file(`${name}.png`), hits, 0xf));
    const { items, stones } = tables(source);
    for (const o of items) save(`objects/${o.id.toLowerCase()}.png`, spriteRgba(join(source.root, o.path), undefined, 0xf));
    for (const o of stones) save(`objects/${o.id.toLowerCase()}.png`, spriteRgba(join(source.root, o.path), loadPalette(file('stones/stones.pal')), 0xf));
    // StressLevel_Draw_0…6: [casilla, columna, fila] del primer tramo; cada tramo va tres columnas más a la izquierda.
    const cells = (text: string): number[][] => [...text.matchAll(/Buffer\((0x\w+), (\d+) - stressPosOffset \* 3, (\d)/g)].map((m) => [parseInt(m[1] ?? '0', 16), Number(m[2]), Number(m[3])]);
    const between = (from: string, to: string): string => {
      const start = c.indexOf(from);
      return start < 0 ? '' : c.slice(start, c.indexOf(to, start));
    };
    const stress = Array.from({ length: 7 }, (_, n) => cells(between(`static void StressLevel_Draw_${n}(`, '\n}')));
    const last = cells(between('if (sMiningUiState->stressLevelPos == 7)', '}'));
    const data = join(ctx.dataDir, 'mining.json');
    writeJson(data, { stress, last });
    outputs.push(data);
    const warnings = [
      ...(layers.length === 6 ? [] : ['Minería: no salen las 6 capas de tierra']),
      ...(stress.every((s) => s.length > 0) && last.length > 0 ? [] : ['Minería: falta algún dibujo de la grieta']),
    ];
    return { name: 'mining', outputs, count: outputs.length, warnings };
  },
};
