import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, pngPalette } from '../lib/gbaGraphics';
import { composeSheet, encodeSheet, readSheet } from '../lib/indexedLayers';

/**
 * Escena de evolución (evolution_scene.c, evolution_graphics.c): las dos capas del fondo que se mueve (con el índice de
 * color en el rojo), el destello, y en `evolution_scene.json` las paletas por las que pasa y a qué ritmo.
 */
export const evolutionSceneExtractor: Extractor = {
  name: 'evolutionScene',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const dir = join(root, 'graphics/evolution_scene');
    const outputs: string[] = [];
    if (!existsSync(join(dir, 'bg.png'))) return { name: 'evolutionScene', outputs, count: 0, warnings: ['Sin graphics/evolution_scene'] };
    const save = (name: string, data: Uint8Array): void => {
      const out = join(ctx.assetsDir, 'evolution', `${name}.png`);
      writeBinary(out, data);
      outputs.push(out);
    };
    const tiles = readSheet(join(dir, 'bg.png'));
    for (const layer of ['inner', 'outer']) save(`bg_${layer}`, encodeSheet(composeSheet(tiles, readFileSync(join(dir, `bg_${layer}.bin`)), 32, 32)));
    const sparkle = join(root, 'graphics/misc/evo_sparkle.png');
    save('sparkle', encodeSheet(readSheet(sparkle), pngPalette(sparkle)));

    const source = readFileSync(join(root, 'src/evolution_scene.c'), 'utf8');
    const table = (name: string): number[][] => {
      const body = new RegExp(`${name}\\[[^=]*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(source)?.[1] ?? '';
      return [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((n) => Number(n.trim())));
    };
    const int = (c: readonly number[]): number => ((c[0] ?? 0) << 16) | ((c[1] ?? 0) << 8) | (c[2] ?? 0);
    const colors = (name: string): number[] => loadPalette(join(dir, name)).map(int);
    const all = colors('bg_anim.pal');
    const palettes = table('sBgAnim_PalIndexes').map((row) => row.map((i) => all[i] ?? 0));
    const stages = table('sBgAnim_PaletteControl');
    const out = join(ctx.dataDir, 'evolution_scene.json');
    writeJson(out, { intro: colors('bg_anim_intro.pal').slice(0, 16), palettes, stages });
    outputs.push(out);
    const warnings = palettes.length === 50 && stages.length === 4 ? [] : [`Paletas de la evolución: ${palettes.length}, etapas: ${stages.length}`];
    return { name: 'evolutionScene', outputs, count: outputs.length, warnings };
  },
};
