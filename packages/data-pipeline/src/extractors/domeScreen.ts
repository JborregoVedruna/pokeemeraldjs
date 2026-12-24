import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, pngPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba } from '../lib/png';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

/**
 * Las pantallas del Domo Batalla (battle_dome.c), en `assets/dome/`:
 * - `tree.png`: el cuadro del torneo (BG1, gDomeTourneyTree con su paleta), 240×160;
 * - `tree_tiles.png`: las casillas del cuadro con la paleta 6 (LINE_PAL), para encender las líneas de avance
 *   (DrawTourneyAdvancementLine copia esas entradas en el BG1);
 * - `card.png` / `match_card.png`: la ficha (BG3, el fondo que se mueve, y BG2, la ficha), con la paleta 5 cambiada a la
 *   naranja de gDomeTourneyMatchCardBg_Pal en la de los combates;
 * - `buttons.png`: los botones del cuadro (Poké Ball y salir/cancelar) con gDomeTourneyTreeButtons_Pal.
 */
export const domeScreenExtractor: Extractor = {
  name: 'domeScreen',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const dir = join(ctx.source.root, 'graphics/battle_frontier');
    const outputs: string[] = [];
    if (!existsSync(join(dir, 'tourney_tree.png'))) return { name: 'domeScreen', outputs, count: 0, warnings: ['Sin graphics/battle_frontier/tourney_tree.png'] };
    const f = (n: string) => join(dir, n);
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'dome', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const treePal = pngPalette(f('tourney_tree.png'));
    const ram = new PaletteRam().load(treePal, 0);
    save('tree.png', composeTilemap({ tiles: f('tourney_tree.png'), map: f('tourney_tree.bin'), palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
    // Las casillas con la paleta 6, en una hoja de 16 por fila (como el PNG).
    {
      const { header, pixels } = decodeIndexed(readFileSync(f('tourney_tree.png')));
      const rgba = new Uint8Array(header.width * header.height * 4);
      for (let i = 0; i < pixels.length; i++) {
        const px = (pixels[i] ?? 0) & 0xf;
        if (px === 0) continue; // los huecos dejan ver el brillo de los fondos 2 y 3
        const c = treePal[6 * 16 + px] ?? [0, 0, 0];
        rgba.set([c[0], c[1], c[2], 255], i * 4);
      }
      save('tree_tiles.png', { width: header.width, height: header.height, rgba });
    }
    // El brillo de las líneas (BG2 con tourney_line_down_map y BG3 con tourney_line_up_map, gDomeTourneyLine_Gfx): se ve
    // por los huecos de las casillas encendidas y se desplaza medio píxel por fotograma (VblankCb_TourneyTree).
    save('line_down.png', composeTilemap({ tiles: f('tourney_line.png'), map: f('tourney_line_down_map.bin'), palette: ram, mapWidth: 32, widthTiles: 32, heightTiles: 32 }));
    save('line_up.png', composeTilemap({ tiles: f('tourney_line.png'), map: f('tourney_line_up_map.bin'), palette: ram, mapWidth: 32, widthTiles: 32, heightTiles: 32 }));
    // La ficha: el fondo (BG3) detrás y la ficha (BG2) delante.
    // BG2 es de 512×512 (cuatro pantallas de 32×32): la ficha de combate está en y = 0 y la del entrenador en y = 160.
    const cardMap = readFileSync(f('tourney_info_card_tilemap.bin'));
    const region = (top: number): string => {
      const out = Buffer.alloc(32 * 20 * 2);
      for (let row = 0; row < 20; row++) {
        const y = top + row;
        const screen = y >= 32 ? 2 : 0;
        for (let x = 0; x < 32; x++) out.writeUInt16LE(cardMap.readUInt16LE((screen * 1024 + (y % 32) * 32 + x) * 2), (row * 32 + x) * 2);
      }
      const tmp = join(tmpdir(), `pokejs_dome_card_${top}.bin`);
      writeFileSync(tmp, out);
      return tmp;
    };
    for (const [name, matchPal, top] of [['card.png', false, 20], ['match_card.png', true, 0]] as const) {
      const r = new PaletteRam().load(treePal, 0);
      if (matchPal) r.load(loadPalette(f('tourney_match_card_bg.pal')), 5 * 16);
      const back = composeTilemap({ tiles: f('tourney_info_card.png'), map: f('tourney_info_card_bg.bin'), palette: r, mapWidth: 32, widthTiles: 30, heightTiles: 20 });
      const front = composeTilemap({ tiles: f('tourney_info_card.png'), map: region(top), palette: r, mapWidth: 32, widthTiles: 30, heightTiles: 20, transparentZero: true });
      for (let i = 0; i < front.width * front.height; i++) if ((front.rgba[i * 4 + 3] ?? 0) > 0) back.rgba.set(front.rgba.subarray(i * 4, i * 4 + 4), i * 4);
      save(name, back);
    }
    // Los botones (OAM 1D: las casillas seguidas en filas de 4 del PNG): la Poké Ball (16×16, casillas 20 y 24), Cancelar
    // (32×16, 8 y 0) y Salir (40 y 32), cada uno con su fotograma normal y el elegido uno al lado del otro.
    {
      const btn = spriteRgba(f('tourney_buttons.png'), loadPalette(f('tourney_buttons.pal')));
      const tileAt = (n: number) => ({ x: (n % 4) * 8, y: Math.floor(n / 4) * 8 });
      const build = (tiles: readonly number[], w: number, h: number): RgbaImage => {
        const tw = w / 8;
        const frames = tiles.length;
        const out = { width: w * frames, height: h, rgba: new Uint8Array(w * frames * h * 4) };
        tiles.forEach((first, fi) => {
          for (let t = 0; t < tw * (h / 8); t++) {
            const src = tileAt(first + t);
            const dx = fi * w + (t % tw) * 8;
            const dy = Math.floor(t / tw) * 8;
            for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
              const si = ((src.y + y) * btn.width + src.x + x) * 4;
              out.rgba.set(btn.rgba.subarray(si, si + 4), ((dy + y) * out.width + dx + x) * 4);
            }
          }
        });
        return out;
      };
      save('ball.png', build([20, 24], 16, 16));
      save('cancel.png', build([8, 0], 32, 16));
      save('exit.png', build([40, 32], 32, 16));
    }
    return { name: 'domeScreen', outputs, count: outputs.length, warnings: [] };
  },
};
