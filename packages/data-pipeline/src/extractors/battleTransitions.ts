import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, pngPalette } from '../lib/gbaGraphics';
import { composeSheet, encodeSheet, readSheet, type Sheet } from '../lib/indexedLayers';

const DIR = 'graphics/battle_transitions';

/**
 * Transiciones de entrada al combate (battle_transition.c), en `assets/battle_transitions/` y `battle_transitions.json`:
 * las capas ya montadas, con el índice de color en el rojo (índice × 16; el 0, transparente) para que el juego les ponga
 * la paleta de cada momento, y esas paletas.
 */
export const battleTransitionsExtractor: Extractor = {
  name: 'battleTransitions',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const f = (name: string): string => join(root, DIR, name);
    const outputs: string[] = [];
    if (!existsSync(f('shrinking_box.png'))) return { name: 'battleTransitions', outputs, count: 0, warnings: [`Sin ${DIR}`] };
    const sheet = (name: string): Sheet => readSheet(f(name));
    const save = (name: string, layer: Sheet): void => {
      const out = join(ctx.assetsDir, 'battle_transitions', `${name}.png`);
      writeBinary(out, encodeSheet(layer));
      outputs.push(out);
    };
    const compose = composeSheet;
    const map = (name: string): Buffer => readFileSync(f(name));
    save('big_pokeball', compose(sheet('big_pokeball.png'), map('big_pokeball_map.bin'), 30, 20));
    save('mugshot_banner', compose(sheet('elite_four_bg.png'), map('elite_four_bg_map.bin'), 32, 20));
    for (const name of ['team_aqua', 'team_magma', 'kyogre', 'groudon', 'frontier_logo', 'frontier_logo_center']) save(name, compose(sheet(`${name}.png`), map(`${name}.bin`), 32, 32));
    for (const name of ['regice', 'registeel', 'regirock']) save(name, compose(sheet('regis.png'), map(`${name}.bin`), 32, 20));
    save('rayquaza', compose(sheet('rayquaza.png'), map('rayquaza.bin'), 32, 64));
    for (const name of ['pokeball', 'pokeball_trail', 'shrinking_box', 'frontier_logo_circles']) save(name, sheet(`${name}.png`));
    // Los cuadros del Frente: sus cuatro tamaños, uno debajo de otro (dos casillas lisas delante de cada juego).
    const blank = sheet('frontier_squares_blanktiles.png');
    const sizes = [1, 2, 3, 4].map((n) => {
      const own = sheet(`frontier_squares_${n}.png`);
      const tiles = new Uint8Array(18 * 64);
      const copy = (from: Sheet, count: number, at: number): void => {
        for (let t = 0; t < count; t++) for (let i = 0; i < 64; i++) tiles[(at + t) * 64 + i] = from.pixels[(Math.floor(t / (from.width / 8)) * 8 + (i >> 3)) * from.width + (t % (from.width / 8)) * 8 + (i & 7)] ?? 0;
      };
      copy(blank, 2, 0);
      copy(own, 16, 2);
      return compose({ width: 8, height: 18 * 8, pixels: tiles }, map('frontier_squares.bin'), 4, 4);
    });
    save('frontier_squares', { width: 32, height: 128, pixels: Uint8Array.from(sizes.flatMap((s) => [...s.pixels])) });

    const int = (c: readonly number[]): number => ((c[0] ?? 0) << 16) | ((c[1] ?? 0) << 8) | (c[2] ?? 0);
    const rows = (colors: readonly (readonly number[])[]): number[][] => Array.from({ length: Math.max(1, Math.ceil(colors.length / 16)) }, (_, i) => colors.slice(i * 16, i * 16 + 16).map(int));
    const pal = (name: string): number[][] => rows(loadPalette(f(`${name}.pal`)));
    const colorsOf = (name: string): number[] => loadPalette(f(`${name}_bg.pal`)).map(int);
    const palettes = {
      pokeball: rows(loadPalette(join(root, 'graphics/field_effects/palettes/pokeball.pal'))),
      evil_team: pal('evil_team'), regice: pal('regice'), registeel: pal('registeel'), regirock: pal('regirock'),
      kyogre_flash: pal('kyogre_pt1'), kyogre_bright: pal('kyogre_pt2'), groudon_flash: pal('groudon_pt1'), groudon_bright: pal('groudon_pt2'),
      rayquaza: pal('rayquaza'),
      frontier_logo: rows(pngPalette(f('frontier_logo.png'))),
      frontier_logo_circles: rows(pngPalette(f('frontier_logo_circles.png'))),
      frontier_squares: rows(pngPalette(f('frontier_squares_blanktiles.png'))),
    };
    const mugshots = {
      opponent: Object.fromEntries(['purple', 'green', 'pink', 'blue', 'yellow'].map((c) => [c, colorsOf(c).slice(0, 10)])),
      player: { male: colorsOf('brendan').slice(0, 6), female: colorsOf('may').slice(0, 6) },
      playerPic: ctx.source.version === 'firered' ? { male: 'trainers/red.png', female: 'trainers/leaf.png' } : { male: 'trainers/brendan.png', female: 'trainers/may.png' },
    };
    const out = join(ctx.dataDir, 'battle_transitions.json');
    writeJson(out, { palettes, mugshots });
    outputs.push(out);
    return { name: 'battleTransitions', outputs, count: outputs.length, warnings: [] };
  },
};
