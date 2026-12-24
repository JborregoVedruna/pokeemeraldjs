import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GameConfig } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { PaletteRam, composeTilemap, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { writeBinary, writeJson } from '../lib/io';
import { constToId } from '../lib/names';
import { decodeIndexed, encodeRgba } from '../lib/png';

/** MUS_BXPY_BACKGROUND y SE_BXPY_* (include/config/bxpy.h). */
export const bringPickConfig = (source: ExtractContext['source']): NonNullable<GameConfig['bringPick']> => {
  const song = (define: string): string => constToId((source.defines.get(define) ?? '').trim(), '');
  return {
    music: song('MUS_BXPY_BACKGROUND'),
    sounds: { move: song('SE_BXPY_GENERIC'), error: song('SE_BXPY_ERROR'), page: song('SE_BXPY_SWITCH_PAGE'), remove: song('SE_BXPY_REMOVE') },
  };
};

/** Los gráficos de la pantalla de elegir equipo (bxpy_graphics_emerald.h y _champions.h), con sus dos aspectos. */
export const bringPickExtractor: Extractor = {
  name: 'bringPick',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const dir = join(ctx.source.root, 'graphics/bxpy');
    const outputs: string[] = [];
    const save = (path: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'bring_pick', path);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const colors: Record<string, unknown> = {};
    const hex = (c: readonly number[] | undefined): number => (c ? (c[0]! << 16) | (c[1]! << 8) | c[2]! : 0);
    for (const [skin, folder] of [['classic', 'emerald'], ['champions', 'champions']] as const) {
      const file = (name: string): string => join(dir, folder, name);
      // LoadBXPYPalettes: las dos del fondo de los equipos primero y después la del papel pintado.
      const ram = new PaletteRam().load(loadPalette(file('partyBg.png')).slice(0, 32), 0).load(loadPalette(file('wallpaper.png')).slice(0, 16), 32);
      save(`${skin}/wallpaper.png`, composeTilemap({ tiles: file('wallpaper.png'), map: file('wallpaper.bin'), palette: ram, widthTiles: 32, heightTiles: 32 }));
      save(`${skin}/party_bg.png`, composeTilemap({ tiles: file('partyBg.png'), map: file('partyBg.bin'), palette: ram, widthTiles: 30, heightTiles: 20, transparentZero: true }));
      const cursor = loadPalette(file('cursor.png'));
      const highlight = loadPalette(file('highlight.png'));
      save(`${skin}/cursor.png`, spriteRgba(file('cursor.png'), cursor, 0xf));
      for (const name of ['highlight', 'selected', 'selected_tail']) save(`${skin}/${name}.png`, spriteRgba(file(`${name}.png`), highlight, 0xf));
      for (const name of ['gender', 'hp']) save(`${skin}/${name}.png`, spriteRgba(join(dir, `${name}.png`), cursor, 0xf));
      // sBXPYWindowFontColors: [color, sombra] de cada texto.
      const text = loadPalette(file('palettes/text.pal'));
      const pair = (fg: number, shadow: number, pal = text): { fg: number; shadow: number } => ({ fg: hex(pal[fg]), shadow: hex(pal[shadow]) });
      colors[skin] = { player: pair(1, 4), chosen: pair(2, 5), enemy: pair(1, 3), help: pair(1, 2), order: pair(14, 13, highlight) };
    }
    // Los tipos, cada uno con la paleta que dice gTypesInfo (13, 14 o 15).
    const types = join(dir, 'types.png');
    const { header, pixels } = decodeIndexed(readFileSync(types));
    const pal = loadPalette(types);
    const rows = [...ctx.source.readPreprocessed('src/data/types_info.h').matchAll(/\[TYPE_(\w+)\]\s*=\s*\{[\s\S]*?\.palette\s*=\s*(\d+)/g)];
    const order = Object.fromEntries(ctx.source.enumValues(ctx.source.read('include/constants/pokemon.h'), 'TYPE_NONE'));
    const rgba = new Uint8Array(header.width * header.height * 4);
    const frames: Record<string, number> = {};
    for (const [, name = '', slot = '13'] of rows) {
      const frame = order[`TYPE_${name}`];
      if (frame === undefined || (frame + 1) * 16 > header.height) continue;
      frames[name.toLowerCase()] = frame;
      for (let i = frame * 16 * header.width; i < (frame + 1) * 16 * header.width; i++) {
        const v = (pixels[i] ?? 0) & 0xf;
        const c = v ? pal[(Number(slot) - 13) * 16 + v] : null;
        if (c) rgba.set([c[0], c[1], c[2], 255], i * 4);
      }
    }
    save('types.png', { width: header.width, height: header.height, rgba });
    const data = join(ctx.dataDir, 'bring_pick.json');
    writeJson(data, { colors, types: frames });
    outputs.push(data);
    return { name: 'bringPick', outputs, count: outputs.length, warnings: rows.length === 0 ? ['Sin las paletas de los tipos (gTypesInfo)'] : [] };
  },
};
