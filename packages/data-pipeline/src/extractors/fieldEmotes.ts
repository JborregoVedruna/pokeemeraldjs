import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { loadPalette, spriteRgba } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';

/**
 * Bocadillos sobre la cabeza (trainer_see.c): "!" y "?" con la paleta de MAY (sSpriteTemplate_ExclamationQuestionMark)
 * y el corazón con la de NPC_1 (sSpriteTemplate_HeartIcon).
 */
export const fieldEmotesExtractor: Extractor = {
  name: 'fieldEmotes',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const pic = (n: string): string => join(root, 'graphics/field_effects/pics', `${n}.png`);
    const pal = (n: string): string => join(root, 'graphics/object_events/palettes', `${n}.pal`);
    const outputs: string[] = [];
    for (const [name, palette] of [['emotion_exclamation', 'may'], ['emotion_question', 'may'], ['emotion_heart', 'npc_1']] as const) {
      if (!existsSync(pic(name)) || !existsSync(pal(palette))) continue;
      const img = spriteRgba(pic(name), loadPalette(pal(palette)));
      const out = join(ctx.assetsDir, 'field_effects', `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    }
    return { name: 'fieldEmotes', outputs, count: outputs.length, warnings: [] };
  },
};
