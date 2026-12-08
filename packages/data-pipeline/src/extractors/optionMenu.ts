import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { loadPalette } from '../lib/gbaGraphics';
import { rgbInt } from '../lib/tiles';

/**
 * Colores de OPCIONES (option_menu.c): el fondo (sOptionMenuBg_Pal, RGB(17,18,31)) y sOptionMenuText_Pal
 * (graphics/interface/option_menu_text.pal): 1 fondo de las ventanas, 2/3 los nombres (DARK_GRAY/LIGHT_GRAY),
 * 4/5 el valor elegido (RED/LIGHT_RED) y 6/7 los demás valores ({COLOR GREEN}{SHADOW LIGHT_GREEN}).
 */
export const optionMenuExtractor: Extractor = {
  name: 'optionMenu',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const file = join(ctx.source.root, 'graphics/interface/option_menu_text.pal');
    if (!existsSync(file)) return { name: 'optionMenu', outputs: [], count: 0, warnings: ['Sin paleta de OPCIONES'] };
    const p = loadPalette(file);
    const c = (i: number): number => rgbInt(p[i] ?? [0, 0, 0]);
    const out = join(ctx.dataDir, 'option_menu.json');
    const five = (v: number): number => (v << 3) | (v >> 2);
    writeJson(out, {
      background: rgbInt([five(17), five(18), five(31)]),
      fill: c(1),
      label: { fg: c(2), shadow: c(3) },
      selected: { fg: c(4), shadow: c(5) },
      value: { fg: c(6), shadow: c(7) },
    });
    return { name: 'optionMenu', outputs: [out], count: 1, warnings: [] };
  },
};
