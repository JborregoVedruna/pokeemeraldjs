import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { composeTilemap, loadPalette, PaletteRam } from '../lib/gbaGraphics';
import { composeSheet, encodeSheet, readSheet } from '../lib/indexedLayers';
import { writeBinary } from '../lib/io';
import { encodeRgba } from '../lib/png';

/** Los colores de la ficha según las estrellas (sHoennTrainerCardPals). */
const STARS = ['green', 'bronze', 'copper', 'silver', 'gold'];

/**
 * La ficha de entrenador (trainer_card.c): el fondo (de chico y de chica), el anverso y el reverso con los colores de cada
 * número de estrellas, la estrella y las ocho medallas.
 */
export const trainerCardExtractor: Extractor = {
  name: 'trainerCard',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const file = (n: string): string => join(ctx.source.root, 'graphics/trainer_card', n);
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
    STARS.forEach((name, stars) => {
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
    return { name: 'trainerCard', outputs, count: outputs.length, warnings: [] };
  },
};
