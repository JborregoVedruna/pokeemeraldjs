import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { composeTilemap, loadPalette, PaletteRam, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { composeSheet, encodeSheet, readSheet } from '../lib/indexedLayers';
import { encodeRgba } from '../lib/png';

/**
 * Escena de intercambio (trade.c, la variante sin cable, que es la de los intercambios del juego): la plataforma, la
 * consola de cerca y de lejos, el cruce, la señal (con su índice de color en el rojo) y los sprites, en `assets/trade/`;
 * en `trade_scene.json`, las paletas de la señal, su ritmo y los botes de la bola.
 */
export const tradeSceneExtractor: Extractor = {
  name: 'tradeScene',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { root } = ctx.source;
    const f = (name: string): string => join(root, 'graphics/trade', name);
    const outputs: string[] = [];
    if (!existsSync(f('gba.png'))) return { name: 'tradeScene', outputs, count: 0, warnings: ['Sin graphics/trade'] };
    const write = (name: string, data: Uint8Array): void => {
      const out = join(ctx.assetsDir, 'trade', `${name}.png`);
      writeBinary(out, data);
      outputs.push(out);
    };
    const save = (name: string, img: RgbaImage): void => write(name, encodeRgba(img.width, img.height, img.rgba));

    // BG_PLTT_ID(1), 3 paletas; la 3 es la de la señal, en negro mientras no la hay.
    const ram = new PaletteRam().load(loadPalette(f('gba_pal2.pal')), 16, 48);
    const map = (name: string, mapWidth: number): Parameters<typeof composeTilemap>[0] => ({ tiles: f('gba.png'), map: f(name), palette: ram, mapWidth, transparentZero: true });
    // BGCNT_TXT512x256: dos pantallas de 32×32, y la segunda está vacía.
    save('platform', composeTilemap({ ...map('platform.bin', 32), heightTiles: 32 }));
    save('gba', composeTilemap(map('gba_map_wireless.bin', 32)));
    save('gba_close', composeTilemap({ tiles: f('gba_affine.png'), map: f('gba_affine_map_wireless.bin'), palette: ram, affine: true, transparentZero: true }));
    // La columna del cruce: solo se ve en blanco (BlendPalettes(0x8, 16, RGB_WHITEALPHA)).
    const white = new PaletteRam();
    for (let i = 0; i < 256; i++) white.colors[i] = [255, 255, 255];
    save('crossing', composeTilemap({ ...map('crossing_highlight_wireless.bin', 32), palette: white }));
    write('signal', encodeSheet(composeSheet(readSheet(f('wireless_signal.png')), readFileSync(f('wireless_signal.bin')), 32, 32)));

    save('pokeball', spriteRgba(f('pokeball.png')));
    const gba = loadPalette(f('gba.pal'));
    save('screen', spriteRgba(f('gba_screen.png'), gba));
    const link = loadPalette(f('link_mon.pal'));
    save('glow', spriteRgba(f('link_mon_glow.png'), link));
    save('shadow', spriteRgba(f('link_mon_shadow.png'), link));
    // Su color 4 va cambiando: aparte y en blanco, para teñirlo.
    const only = link.map((_, i) => (i === 4 ? ([255, 255, 255] as const) : ([0, 0, 0] as const)));
    const core = spriteRgba(f('link_mon_shadow.png'), only);
    for (let i = 0; i < core.rgba.length; i += 4) if (core.rgba[i] !== 255) core.rgba[i + 3] = 0;
    save('shadow_core', core);

    const header = readFileSync(join(root, 'src/data/trade.h'), 'utf8');
    const body = (name: string): string => new RegExp(`${name}\\[[^=]*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(header)?.[1] ?? '';
    const numbers = (text: string): number[] => [...text.matchAll(/-?(?:0x[0-9a-fA-F]+|\d+)/g)].map((m) => (m[0].startsWith('-') ? -Number(m[0].slice(1)) : Number(m[0])));
    const steps = numbers(body('sWirelessSignalAnimParams'));
    const int = (c: readonly number[]): number => ((c[0] ?? 0) << 16) | ((c[1] ?? 0) << 8) | (c[2] ?? 0);
    const rows = (name: string): number[][] => {
      const colors = loadPalette(f(name)).map(int);
      return Array.from({ length: Math.floor(colors.length / 16) }, (_, i) => colors.slice(i * 16, i * 16 + 16));
    };
    const data = {
      signal: {
        send: rows('wireless_signal_send.pal'),
        receive: rows('wireless_signal_receive.pal'),
        /** [paleta (16 = ninguna), fotogramas de más]. */
        steps: Array.from({ length: Math.floor(steps.length / 2) }, (_, i) => [steps[i * 2] ?? 0, steps[i * 2 + 1] ?? 0]).filter(([, n]) => n !== 0xff),
      },
      bounce: numbers(body('sTradeBallVerticalVelocityTable')),
      coreColors: loadPalette(f('link_mon_shadow.pal')).slice(0, 12).map(int),
    };
    const out = join(ctx.dataDir, 'trade_scene.json');
    writeJson(out, data);
    outputs.push(out);
    const warnings = data.bounce.length >= 108 && data.signal.steps.length > 10 ? [] : [`Intercambio: ${data.bounce.length} botes, ${data.signal.steps.length} pasos de señal`];
    return { name: 'tradeScene', outputs, count: outputs.length, warnings };
  },
};
