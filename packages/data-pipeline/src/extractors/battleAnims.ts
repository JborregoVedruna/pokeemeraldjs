import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { buildBattleAnimEngine } from '../cc/battleAnimEngine';
import { pngPalette, spriteRgba } from '../lib/gbaGraphics';
import { writeBinary, writeJson } from '../lib/io';
import type { ExtractContext, ExtractReport, Extractor } from '../lib/Extractor';
import { encodeRgba } from '../lib/png';

/** Dibujos sueltos de las animaciones que usa la escena por su cuenta. */
const LOOSE_SPRITES = ['gold_stars', 'pokeblock'] as const;

/**
 * Animaciones de combate tal cual el original: compila los scripts (data/battle_anim_scripts.s) y su código en C
 * (src/battle_anim*.c, con los sprites, las tareas, las paletas y los fondos que usan) a un módulo de JavaScript y una
 * imagen de memoria (cc/battleAnimEngine.ts). La escena los carga la primera vez que hace falta
 * (assets/battle_anims/engine.js, .bin y .json) y los ejecuta con AnimMachine. Los sonidos que piden, en `sounds`.
 */
export const battleAnimsExtractor: Extractor = {
  name: 'battleAnims',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { root } = ctx.source;
    const engine = buildBattleAnimEngine(root);
    const dir = join(ctx.assetsDir, 'battle_anims');
    const sounds = new Set<string>();
    const sources = ['data/battle_anim_scripts.s', 'src/pokeball.c', ...readdirSync(join(root, 'src')).filter((f) => /^battle_anim.*\.c$/.test(f)).map((f) => `src/${f}`)];
    const known = new Set(Object.values(engine.meta.songs));
    for (const file of sources) for (const m of readFileSync(join(root, file), 'utf8').matchAll(/\bSE_\w+/g)) if (known.has(m[0].toLowerCase())) sounds.add(m[0].toLowerCase());

    const outputs = ['engine.js', 'engine.bin', 'engine.json'].map((f) => join(dir, f));
    writeBinary(outputs[0] as string, Buffer.from(engine.code, 'utf8'));
    writeBinary(outputs[1] as string, deflateSync(engine.image, { level: 9 }));
    writeJson(outputs[2] as string, { ...engine.meta, sounds: [...sounds].sort() });
    for (const name of LOOSE_SPRITES) {
      const png = join(root, 'graphics/battle_anims/sprites', `${name}.png`);
      const img = spriteRgba(png, pngPalette(png));
      const out = join(dir, `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    }
    return { name: 'battleAnims', outputs, count: Object.keys(engine.meta.moves).length, warnings: [] };
  },
};
