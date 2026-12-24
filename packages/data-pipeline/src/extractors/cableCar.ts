import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { pngPalette, spriteRgba } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba } from '../lib/png';

/** Paletas de fondo que carga el teleférico (LoadPalette(gCableCarBg_Pal, BG_PLTT_ID(0), 4 * PLTT_SIZE_4BPP)). */
const BG_PALETTES = 4;

/**
 * Teleférico (cable_car.c). El motor dibuja los cuatro fondos como el original (tilemaps de 32×32 que se repiten y
 * se desplazan, el suelo que se va redibujando a trozos y la torre del cable), así que se exportan:
 * - `cable_car/tiles.png`: las casillas de bg.png, una fila de bloques por paleta (color 0 transparente);
 * - `cable_car/tilemaps.json`: los tilemaps en crudo (u16 por casilla, con paleta y volteos) y el color de fondo;
 * - `cable_car/car.png`: la cabina.
 */
export const cableCarExtractor: Extractor = {
  name: 'cableCar',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const dir = join(ctx.source.root, 'graphics/cable_car');
    if (!existsSync(join(dir, 'bg.png'))) return { name: 'cableCar', outputs: [], count: 0, warnings: ['Sin gráficos del teleférico'] };
    const outputs: string[] = [];
    const out = (name: string): string => {
      const file = join(ctx.assetsDir, 'cable_car', name);
      outputs.push(file);
      return file;
    };

    // Casillas por paleta: la casilla t con la paleta p está en (t % porFila, p * filas + t / porFila).
    const { header, pixels } = decodeIndexed(readFileSync(join(dir, 'bg.png')));
    const palette = pngPalette(join(dir, 'bg.png'));
    const tilesPerRow = header.width / 8;
    const rows = header.height / 8;
    const width = header.width;
    const height = header.height * BG_PALETTES;
    const rgba = new Uint8Array(width * height * 4);
    for (let p = 0; p < BG_PALETTES; p++) {
      for (let y = 0; y < header.height; y++) {
        for (let x = 0; x < width; x++) {
          const px = (pixels[y * width + x] ?? 0) & 0xf;
          if (px === 0) continue;
          const c = palette[p * 16 + px] ?? [0, 0, 0];
          rgba.set([c[0], c[1], c[2], 255], ((p * header.height + y) * width + x) * 4);
        }
      }
    }
    writeBinary(out('tiles.png'), encodeRgba(width, height, rgba));

    const read = (name: string): number[] => {
      const buf = readFileSync(join(dir, name));
      return Array.from({ length: buf.length / 2 }, (_, i) => buf.readUInt16LE(i * 2));
    };
    const backdrop = palette[0] ?? [0, 0, 0];
    writeJson(out('tilemaps.json'), {
      tilesPerRow,
      rowsPerPalette: rows,
      backdrop: (backdrop[0] << 16) | (backdrop[1] << 8) | backdrop[2],
      // Anchos: ground 12 (cinco trozos de 12×3), trees 32×15, mountains 30×20, pylonTop 5×2, pylonPole 2×30.
      ground: read('ground.bin'),
      trees: read('trees.bin'),
      mountains: read('bg_mountains.bin'),
      pylonTop: read('pylon_top.bin'),
      pylonPole: read('pylon_pole.bin'),
    });
    // Sprites con la paleta de la cabina (gCableCar_Pal): la cabina, la puerta (16×8) y un trozo de cable (16×16).
    const carPalette = pngPalette(join(dir, 'cable_car.png'));
    for (const [file, name] of [['cable_car.png', 'car.png'], ['door.png', 'door.png'], ['cable.png', 'cable.png']] as const) {
      const img = spriteRgba(join(dir, file), carPalette);
      writeBinary(out(name), encodeRgba(img.width, img.height, img.rgba));
    }
    return { name: 'cableCar', outputs, count: outputs.length, warnings: [] };
  },
};
