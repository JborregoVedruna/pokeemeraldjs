import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, pngPalette } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba } from '../lib/png';

const DIR = 'graphics/battle_transitions';

type Sheet = { width: number; height: number; pixels: Uint8Array };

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
    const sheet = (name: string): Sheet => {
      const { header, pixels } = decodeIndexed(readFileSync(f(name)));
      // gbagfx da la vuelta a las hojas en escala de grises: el blanco es el color 0.
      return { width: header.width, height: header.height, pixels: pixels.map((p) => (header.colorType === 0 ? 15 - (p & 0xf) : p & 0xf)) };
    };
    const save = (name: string, { width, height, pixels }: Sheet): void => {
      const rgba = new Uint8Array(width * height * 4);
      pixels.forEach((p, i) => {
        if (p) rgba.set([p * 16, 0, 0, 255], i * 4);
      });
      const out = join(ctx.assetsDir, 'battle_transitions', `${name}.png`);
      writeBinary(out, encodeRgba(width, height, rgba));
      outputs.push(out);
    };
    /** Un tilemap de `cols` casillas de ancho. */
    const compose = (tiles: Sheet, map: Buffer, cols: number, rows: number): Sheet => {
      const pixels = new Uint8Array(cols * rows * 64);
      const per = tiles.width / 8;
      for (let i = 0; i < cols * rows && i * 2 + 1 < map.length; i++) {
        const e = map.readUInt16LE(i * 2);
        const t = e & 0x3ff;
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            const sx = (t % per) * 8 + (e & 0x400 ? 7 - x : x);
            const sy = Math.floor(t / per) * 8 + (e & 0x800 ? 7 - y : y);
            pixels[(Math.floor(i / cols) * 8 + y) * cols * 8 + (i % cols) * 8 + x] = tiles.pixels[sy * tiles.width + sx] ?? 0;
          }
      }
      return { width: cols * 8, height: rows * 8, pixels };
    };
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
      playerPic: { male: 'trainers/brendan.png', female: 'trainers/may.png' },
    };
    const out = join(ctx.dataDir, 'battle_transitions.json');
    writeJson(out, { palettes, mugshots });
    outputs.push(out);
    return { name: 'battleTransitions', outputs, count: outputs.length, warnings: [] };
  },
};
