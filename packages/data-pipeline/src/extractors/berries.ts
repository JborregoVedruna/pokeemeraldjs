import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BerryData, BerryInfo, InitialBerryTree } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { parseJascPal } from '../lib/pal';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';
import { speciesIdOf } from './followers';

const TREE_DIR = 'graphics/object_events/pics/berry_trees';
const FRAME = { width: 16, height: 32 } as const;
/** Fotogramas de la hoja: tierra, brote ×2 y árbol ×6 (crecido, en flor y con bayas, 2 cada uno). */
const FRAMES = 9;

/** Primer valor de GROWTH_DURATION / YIELD_RATE (OW_BERRY_GROWTH_RATE y OW_BERRY_YIELD_RATE = GEN_3). */
const firstArg = (field: string | undefined): number => Number(/\(\s*(\d+)/.exec(field ?? '')?.[1] ?? field ?? 0);

/** Los argumentos de GROWTH_DURATION (gen3, gen4, gen5, xy, oras, gen7) y YIELD_RATE (gen3, gen4, xy, oras). */
const argsOf = (field: string | undefined): number[] => (/\(([^)]*)\)/.exec(field ?? '')?.[1] ?? '').split(',').map((v) => Number(v.trim())).filter((v) => Number.isFinite(v));
const GROWTH = ['gen3', 'gen4', 'gen5', 'gen6xy', 'gen6oras', 'gen7'] as const;
const YIELD = ['gen3', 'gen4', 'gen6xy', 'gen6oras'] as const;
/** El color de una baya (`BERRY_COLOR_RED` → `red`). */
const colorOf = (token: string | undefined): string | undefined => token?.replace(/^BERRY_COLOR_/, '').toLowerCase();

/** El número de una etapa del árbol. */
const stageOf = (token: string): number =>
  ({ BERRY_STAGE_NO_BERRY: 0, BERRY_STAGE_PLANTED: 1, BERRY_STAGE_SPROUTED: 2, BERRY_STAGE_TALLER: 3, BERRY_STAGE_FLOWERING: 4, BERRY_STAGE_BERRIES: 5 })[token] ?? 0;

/**
 * Bayas (gBerries de berry.c) y árboles iniciales (EventScript_ResetAllBerries)
 * -> data/berries.json, y una hoja de sprites por árbol -> assets/berry_trees/<baya>.png.
 */
export const berriesExtractor: Extractor = {
  name: 'berries',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    const outputs: string[] = [];
    const berryC = source.read('src/berry.c');
    const start = berryC.indexOf('const struct Berry gBerries[');
    const table = berryC.slice(start, berryC.indexOf('\n};', start));

    // Paletas de NPC: el árbol usa una u otra según la etapa (berryTreePaletteSlotTable, ranura - 2).
    const npcPalettes = [1, 2, 3, 4].map((n) => parseJascPal(source.read(`graphics/object_events/palettes/npc_${n}.pal`)));
    const slotTables = new Map(
      [...berryC.matchAll(/gBerryTreePaletteSlotTable_(\w+)\[\]\s*=\s*\{([^}]*)\}/g)].map((m) => [(m[1] ?? '').toLowerCase(), (m[2] ?? '').split(',').map((v) => Number(v.trim()))]),
    );
    const treeGraphics = source.read('src/data/object_events/berry_tree_graphics_tables.h');
    for (const m of treeGraphics.matchAll(/gBerryTreePaletteSlotTable_(\w+)\[\]\s*=\s*\{([^}]*)\}/g)) {
      slotTables.set((m[1] ?? '').toLowerCase(), (m[2] ?? '').split(',').map((v) => Number(v.trim())));
    }
    type Image = { width: number; height: number; rgba: (x: number, y: number, palette: readonly Rgb[]) => readonly [number, number, number, number] };
    const decode = (file: string): Image => {
      const png = readFileSync(join(source.root, TREE_DIR, file));
      const { header, pixels } = decodeIndexed(png);
      return {
        width: header.width,
        height: header.height,
        rgba: (x, y, palette) => {
          const index = pixels[y * header.width + x] ?? 0;
          const [r, g, b] = palette[index] ?? [0, 0, 0];
          return [r, g, b, index === 0 ? 0 : 255];
        },
      };
    };
    const dirt = decode('dirt_pile.png');
    const sprout = decode('sprout.png');

    const berries: BerryInfo[] = [];
    const idToItem = new Map<string, string>();
    let berryNumber = 0;
    for (const m of table.matchAll(/\[(BERRY_ID_\w+)\]\s*=\s*\{([\s\S]*?)\n    \},/g)) {
      const [, id = '', body = ''] = m;
      if (id === 'BERRY_ID_NONE') continue;
      berryNumber++;
      const field = (name: string): string | undefined => new RegExp(`\\.${name}\\s*=\\s*([^\\n]+?),?\\s*\\n`).exec(body)?.[1];
      const name = /\.name\s*=\s*_\("([^"]*)"\)/.exec(body)?.[1] ?? id;
      const pic = /\.berryTreePicTable\s*=\s*gPicTable_(\w+)BerryTree/.exec(body)?.[1]?.toLowerCase();
      const item = `${id.replace(/^BERRY_ID_/, '').toLowerCase()}_berry`;
      idToItem.set(id, item);
      if (!pic) continue;
      const slots = slotTables.get(pic) ?? [3, 4, 4, 4, 4, 4, 4];
      // SetBerryTreeGraphics usa la etapa - 1 como índice de la tabla.
      const paletteFor = (stage: number): readonly Rgb[] => npcPalettes[(slots[stage - 1] ?? 4) - 2] ?? npcPalettes[0] ?? [];
      let tree: Image;
      try {
        tree = decode(`${pic}.png`);
      } catch {
        warnings.push(`Sin sprite de árbol para ${id} (${pic}.png)`);
        continue;
      }
      // Hoja de 9 fotogramas de 16×32 (los de 16×16 van abajo).
      const sheet = new Uint8Array(FRAME.width * FRAMES * FRAME.height * 4);
      const put = (frame: number, img: Image, sx: number, w: number, h: number, stage: number): void => {
        const palette = paletteFor(stage);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const o = ((FRAME.height - h + y) * FRAME.width * FRAMES + frame * FRAME.width + x) * 4;
            sheet.set(img.rgba(sx + x, y, palette), o);
          }
        }
      };
      put(0, dirt, 0, 16, 16, 1);
      put(1, sprout, 0, 16, 16, 2);
      put(2, sprout, 16, 16, 16, 2);
      for (let f = 0; f < 6; f++) put(3 + f, tree, f * 16, 16, 32, 3 + Math.floor(f / 2));
      // Por baya y no por dibujo: varias comparten el del árbol (Pinia, el de Peragu).
      const sprite = `berry_trees/${item.replace(/_berry$/, '')}.png`;
      writeBinary(join(ctx.assetsDir, sprite), encodeRgba(FRAME.width * FRAMES, FRAME.height, sheet));
      const growth = argsOf(field('growthDuration'));
      const [min, max] = [argsOf(field('minYield')), argsOf(field('maxYield'))];
      // .color = OW_BERRY_COLORS == GEN_6_XY ? BERRY_COLOR_PURPLE : BERRY_COLOR_BLUE
      const colors = [...(field('color') ?? '').matchAll(/BERRY_COLOR_\w+/g)].map((c) => colorOf(c[0]) ?? '');
      const number = (name: string): number => Number(field(name) ?? 0) || 0;
      berries.push({
        item,
        name: name.toUpperCase(),
        minYield: firstArg(field('minYield')),
        maxYield: firstArg(field('maxYield')),
        growthHours: firstArg(field('growthDuration')),
        ...(growth.length > 1 ? { growthByGeneration: Object.fromEntries(GROWTH.map((g, i) => [g, growth[i] ?? 0])) } : {}),
        ...(min.length > 1 && max.length > 1 ? { yieldByGeneration: Object.fromEntries(YIELD.map((g, i) => [g, [min[i] ?? 0, max[i] ?? 0] as const])) } : {}),
        drainRate: number('drainRate'),
        waterBonus: number('waterBonus'),
        weedsBonus: number('weedsBonus'),
        pestsBonus: number('pestsBonus'),
        ...(colors.length > 0 ? { color: colors.at(-1)! } : {}),
        ...(colors.length > 1 ? { colorXy: colors[0]! } : {}),
        sprite,
        id: berryNumber,
        flavors: {
          spicy: Number(field('spicy') ?? 0),
          dry: Number(field('dry') ?? 0),
          sweet: Number(field('sweet') ?? 0),
          bitter: Number(field('bitter') ?? 0),
          sour: Number(field('sour') ?? 0),
          smoothness: Number(field('smoothness') ?? 0),
        },
      });
    }
    outputs.push(join(ctx.assetsDir, 'berry_trees'));

    // Árboles plantados al empezar la partida.
    const defines = new Map([...source.read('include/constants/berry.h').matchAll(/#define\s+(BERRY_TREE_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
    const newGame = source.read('data/scripts/new_game.inc');
    const initialTrees: InitialBerryTree[] = [...newGame.matchAll(/setberrytree\s+(BERRY_TREE_\w+),\s*(BERRY_ID_\w+),\s*(BERRY_STAGE_\w+)/g)].flatMap((m) => {
      const tree = defines.get(m[1] ?? '');
      const item = idToItem.get(m[2] ?? '');
      return tree !== undefined && item ? [{ tree, item, stage: stageOf(m[3] ?? '') }] : [];
    });

    // Mutaciones y plagas (están tras OW_BERRY_MUTATIONS y OW_BERRY_PESTS: se leen siempre y las enciende el motor).
    const mutations = [...(/sBerryMutations\[\]\[3\]\s*=\s*\{([\s\S]*?)\n\};/.exec(berryC)?.[1] ?? '').matchAll(/\{(BERRY_ID_\w+),\s*(BERRY_ID_\w+),\s*(BERRY_ID_\w+)\}/g)]
      .map((m) => [idToItem.get(m[1] ?? '') ?? '', idToItem.get(m[2] ?? '') ?? '', idToItem.get(m[3] ?? '') ?? ''] as const);
    const pests = Object.fromEntries([...(/GetBerryPestSpecies\(u8 berryId\)\s*\{([\s\S]*?)\n\}/.exec(berryC)?.[1] ?? '').matchAll(/case (BERRY_COLOR_\w+):[\s\S]*?\? (SPECIES_\w+)/g)]
      .map((m) => [colorOf(m[1]) ?? '', speciesIdOf(source)(m[2] ?? '')]));
    if (mutations.length === 0 || Object.keys(pests).length === 0) warnings.push('Sin mutaciones o plagas de las bayas');

    const data: BerryData = { berries, initialTrees, mutations, pests };
    writeJson(join(ctx.dataDir, 'berries.json'), data);
    outputs.push(join(ctx.dataDir, 'berries.json'));
    return { name: 'berries', outputs, count: berries.length, warnings };
  },
};
