import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { composeTilemap, crop, hstack, loadPalette, PaletteRam, spriteRgba } from '../lib/gbaGraphics';
import { composeSheet, encodeSheet, readSheet } from '../lib/indexedLayers';
import { writeBinary, writeJson } from '../lib/io';
import { encodeRgba } from '../lib/png';

/** Los colores de la ficha según las estrellas (sHoennTrainerCardPals). */
const STARS = ['green', 'bronze', 'copper', 'silver', 'gold'];
/** Los de Rojo Fuego (sKantoTrainerCardPals). */
const KANTO_STARS = ['blue', 'green', 'bronze', 'silver', 'gold'];

/**
 * La ficha de entrenador (trainer_card.c): el fondo (de chico y de chica), el anverso y el reverso con los colores de cada
 * número de estrellas, la estrella y las ocho medallas.
 */
export const trainerCardExtractor: Extractor = {
  name: 'trainerCard',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const kanto = ctx.source.version === 'firered';
    const file = (n: string): string => join(ctx.source.root, kanto && n !== 'star.pal' ? 'graphics/trainer_card/frlg' : 'graphics/trainer_card', n);
    if (!existsSync(file('tiles.png'))) return { name: 'trainerCard', outputs: [], count: 0, warnings: ['Sin gráficos de la ficha'] };
    const outputs: string[] = [];
    const save = (name: string, data: Buffer | Uint8Array): void => {
      const out = join(ctx.assetsDir, 'trainer_card', `${name}.png`);
      writeBinary(out, data);
      outputs.push(out);
    };
    const layer = (map: string, palette: PaletteRam): Uint8Array | Buffer => {
      const image = composeTilemap({ tiles: file('tiles.png'), map: file(`${map}.bin`), palette, mapWidth: 30, widthTiles: 30, heightTiles: 20, transparentZero: true });
      return encodeRgba(image.width, image.height, image.rgba);
    };
    (kanto ? KANTO_STARS : STARS).forEach((name, stars) => {
      const colors = loadPalette(file(`${name}.pal`));
      save(`front_${stars}`, layer('front', new PaletteRam().load(colors, 0)));
      save(`back_${stars}`, layer('back', new PaletteRam().load(colors, 0)));
      save(`bg_male_${stars}`, layer('bg', new PaletteRam().load(colors, 0)));
    });
    save('bg_female', layer('bg', new PaletteRam().load(loadPalette(file('female_bg.pal')), 16)));
    // La estrella es la casilla 143 de la ficha.
    const star = Buffer.alloc(2);
    star.writeUInt16LE(143, 0);
    save('star', encodeSheet(composeSheet(readSheet(file('tiles.png')), star, 1, 1), loadPalette(file('star.pal'))));
    save('badges', encodeSheet(readSheet(file('badges.png')), loadPalette(file('badges.png'))));
    if (kanto) {
      // Las pegatinas: una columna por color y una fila por logro.
      const sheets = [1, 2, 3, 4].map((n) => crop(spriteRgba(file('stickers.png'), loadPalette(file(`stickers${n}.pal`))), 0, 0, 16, 64));
      const all = hstack(sheets);
      save('stickers', encodeRgba(all.width, all.height, all.rgba));
    }
    // Dónde va cada cosa (Print…OnCard de trainer_card.c), con la ventana en 8, 8; el retrato, desde la suya (152, 40).
    const layout = join(ctx.dataDir, 'trainer_card.json');
    writeJson(layout, kanto
      ? { left: 28, right: 152, name: 36, id: { x: 140, width: 80 }, money: 64, pokedex: 80, time: 96, portrait: [165, 44], badges: 128, back: { left: 16, nameLeft: 144 }, photos: [24, 120], stickers: [16, 16] }
      : { left: 24, right: 136, name: 41, id: { x: 128, width: 96 }, money: 65, pokedex: 81, time: 97, portrait: [153, 40], badges: 120, back: { left: 24 } });
    outputs.push(layout);
    return { name: 'trainerCard', outputs, count: outputs.length, warnings: [] };
  },
};
