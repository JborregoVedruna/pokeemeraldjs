import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, pngPalette, spriteRgba } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';

/**
 * Teleférico (cable_car.c): el fondo de las montañas (bg_mountains.bin con las casillas de bg.png) y la cabina
 * (cable_car.png) para la escena del viaje entre la Ruta 112 y el Monte Cenizo.
 */
export const cableCarExtractor: Extractor = {
  name: 'cableCar',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const dir = join(ctx.source.root, 'graphics/cable_car');
    if (!existsSync(join(dir, 'bg.png'))) return { name: 'cableCar', outputs: [], count: 0, warnings: ['Sin gráficos del teleférico'] };
    const outputs: string[] = [];
    const save = (name: string, img: { width: number; height: number; rgba: Uint8Array }): void => {
      const out = join(ctx.assetsDir, 'cable_car', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const ram = new PaletteRam().load(pngPalette(join(dir, 'bg.png')), 0);
    for (const [map, name] of [['bg_mountains.bin', 'mountains.png'], ['trees.bin', 'trees.png'], ['ground.bin', 'ground.png']] as const) {
      if (existsSync(join(dir, map))) save(name, composeTilemap({ tiles: join(dir, 'bg.png'), map: join(dir, map), palette: ram, mapWidth: map === 'bg_mountains.bin' ? 30 : 30, transparentZero: map !== 'bg_mountains.bin' }));
    }
    save('car.png', spriteRgba(join(dir, 'cable_car.png')));
    return { name: 'cableCar', outputs, count: outputs.length, warnings: [] };
  },
};
