import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GameConfig } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { composeTilemap, loadPalette, PaletteRam, spriteRgba } from '../lib/gbaGraphics';
import { writeBinary, writeJson } from '../lib/io';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';
import { rgbInt } from '../lib/tiles';

const UI = 'graphics/battle_interface';

/** include/config/battle_info.h. */
export const battleInfoConfig = (source: ExtractContext['source']): NonNullable<GameConfig['battleInfo']> => {
  const names = source.number('B_INFO_SHOW_TRAINER_NAMES');
  return {
    enabled: source.number('B_INFO_ENABLED') !== 0,
    opposingInformation: source.number('B_INFO_OPPOSING_INFORMATION') !== 0,
    accurateDuration: source.number('B_INFO_ALWAYS_SHOW_ACCURATE_DURATION') !== 0,
    trainerNames: names === source.number('B_INFO_SHOW_TRAINER_NAMES_ALWAYS') ? 'always' : names === source.number('B_INFO_SHOW_TRAINER_NAMES_LINK') ? 'link' : 'never',
  };
};

/** Los textos del menú de información (battle_info.c): `battle_info.<efecto>.name` y `.description`, y los rótulos. */
export const battleInfoStrings = (source: ExtractContext['source']): Record<string, string> => {
  const c = source.read('src/battle_info.c');
  const out: Record<string, string> = {};
  const literal = String.raw`COMPOUND_STRING\("((?:[^"\\]|\\.)*)"\)`;
  for (const m of c.matchAll(new RegExp(String.raw`\[INFO_(\w+)\]\s*=\s*\{\s*${literal},[^\n]*\s*${literal}`, 'g'))) {
    const id = (m[1] ?? '').toLowerCase();
    out[`battle_info.${id}.name`] = m[2] ?? '';
    out[`battle_info.${id}.description`] = m[3] ?? '';
  }
  const labels = /sBattleInfoDetailStatLabels\[[^\]]*\]\s*=\s*\{([\s\S]*?)\};/.exec(c)?.[1] ?? '';
  [...labels.matchAll(new RegExp(literal, 'g'))].forEach((m, i) => (out[`battle_info.stat_${i}`] = m[1] ?? ''));
  const one = (key: string, re: RegExp): void => {
    const m = re.exec(c);
    if (m) out[`battle_info.${key}`] = (m[1] ?? '').replace(/\\n/g, '\n');
  };
  one('held_item', /COMPOUND_STRING\("(Held Item)"\)/);
  one('ability', /COMPOUND_STRING\("(Ability)"\)/);
  one('none', /COMPOUND_STRING\("(None)"\)/);
  one('title', /COMPOUND_STRING\("(Active States[^"]*)"\)/);
  one('turns', /StringCopy\(str, COMPOUND_STRING\("([^"]*)"\)\)/);
  one('tera_type', /COMPOUND_STRING\("(Tera\\nType:)"\)/);
  one('last_move', /case INFO_ENCORE:\s*StringCopy\(gStringVar1, COMPOUND_STRING\("([^"]*)"\)/);
  one('a_move', /case INFO_MOVE_DISABLED:\s*StringCopy\(gStringVar1, COMPOUND_STRING\("([^"]*)"\)/);
  return out;
};

/**
 * Los gráficos del menú de información: los dos fondos (240×160), sus casillas de 8×8 sueltas (las tarjetas y los rótulos se
 * arman con ellas), los sprites y el recuadro que recuerda el botón. battle_info.json: los colores de sus textos.
 */
export const battleInfoExtractor: Extractor = {
  name: 'battleInfo',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const file = (n: string): string => join(ctx.source.root, UI, n);
    if (!existsSync(file('battle_status_menu.png'))) return { name: 'battleInfo', outputs: [], count: 0, warnings: ['Sin los gráficos del menú de información'] };
    const outputs: string[] = [];
    const save = (name: string, img: { width: number; height: number; rgba: Uint8Array }): void => {
      const out = join(ctx.assetsDir, 'battle_info', `${name}.png`);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const tiles = file('battle_status_menu.png');
    const pal = loadPalette(file('battle_status_menu.pal'));
    const palette = new PaletteRam().load(pal, 0);
    for (const page of ['overview', 'details']) save(page, composeTilemap({ tiles, map: file(`active_battlers_${page}.bin`), palette, widthTiles: 30, heightTiles: 20 }));
    // Las casillas, con su fondo (el color 0 no es transparente en un BG que está detrás de todo: es el de detrás).
    const { header, pixels } = decodeIndexed(readFileSync(tiles));
    const sheet = new Uint8Array(header.width * header.height * 4);
    for (let i = 0; i < header.width * header.height; i++) {
      const [r, g, b] = pal[(pixels[i] ?? 0) & 0xf] ?? [0, 0, 0];
      sheet.set([r, g, b, 255], i * 4);
    }
    save('tiles', { width: header.width, height: header.height, rgba: sheet });
    const misc = loadPalette(file('misc_indicator.pal'));
    const bar = loadPalette(file('ball_display.png'));
    const text = loadPalette(file('battle_status_text.pal'));
    const popup = loadPalette(file('ability_pop_up.pal'));
    for (const [name, from, colors] of [
      ['cursor', 'arrow_indicator', misc], ['scrollbar', 'scrollbar', misc],
      ['pip_none', 'battle_status_stat_slot_indicator', text], ['pip_up', 'battle_status_stat_raise_indicator', text], ['pip_down', 'battle_status_stat_drop_indicator', text],
      ['endcap_left', 'hpbar_left_endcap', bar], ['endcap_right', 'hpbar_right_endcap', bar],
      ['hint', 'battle_status_window_l', popup],
    ] as const) save(name, spriteRgba(file(`${from}.png`), colors, 0xf));
    const c = (i: number): number => rgbInt((text[i] ?? [0, 0, 0]) as Rgb);
    const json = join(ctx.dataDir, 'battle_info.json');
    // sTextColor_BattleInfo_*: {fondo, letra, sombra}.
    writeJson(json, { text: { fg: c(1), shadow: c(2) }, male: { fg: c(6), shadow: c(5) }, female: { fg: c(7), shadow: c(8) } });
    outputs.push(json);
    return { name: 'battleInfo', outputs, count: outputs.length, warnings: [] };
  },
};
