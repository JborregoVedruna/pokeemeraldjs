import { join } from 'node:path';
import type { Decoration, DecorationData } from '@pokejs/core';
import { designatedEntries, parseFields, stringLiterals } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { constToId } from '../lib/names';

/**
 * Adornos (gDecorations de src/data/decoration/header.h) -> data/decorations.json, con lo
 * que caben de cada categoría (los arrays decoration* de SaveBlock1 en include/global.h).
 */
export const decorationsExtractor: Extractor = {
  name: 'decorations',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    const text = source.read('src/data/decoration/header.h');
    const nums = new Map([...source.read('include/constants/decorations.h').matchAll(/#define\s+(DECOR_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
    const decorations: Decoration[] = [];
    for (const { key, body } of designatedEntries(text, 'DECOR_[A-Z0-9_]+')) {
      if (key === 'DECOR_NONE') continue;
      const f = parseFields(body);
      decorations.push({
        id: constToId(key, 'DECOR_'),
        constant: key,
        num: nums.get(key) ?? 0,
        name: stringLiterals(f.get('name') ?? '""'),
        category: constToId(f.get('category') ?? 'DECORCAT_DESK', 'DECORCAT_'),
        price: Number(f.get('price') ?? 0) || 0,
        description: stringLiterals(f.get('description') ?? '""').replace(/\n/g, ' '),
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
    const data: DecorationData = { decorations, capacity, categoryNames };
    const out = join(ctx.dataDir, 'decorations.json');
    writeJson(out, data);
    return { name: 'decorations', outputs: [out], count: decorations.length, warnings };
  },
};
