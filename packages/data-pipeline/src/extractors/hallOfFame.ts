import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, pngPalette, spriteRgba } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba } from '../lib/png';
import { composeBg, readTiles } from '../lib/introMovie';

/** Las filas de un `static const s16 nombre[][4] = { {a, b, c, d}, ... };` de C. */
const positions = (source: string, name: string): number[][] => {
  const body = new RegExp(`${name}\\[[^\\]]*\\]\\[4\\]\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(source)?.[1] ?? '';
  return [...body.matchAll(/\{([^}]*)\}/g)].map((m) => (m[1] ?? '').split(',').map((n) => Number(n.trim())));
};

/**
 * Salón de la Fama (hall_of_fame.c):
 *  - El fondo (LoadHofBgs): BG3 lleno del tile 2 de japanese_hof.png y BG1 con el tile 1 en las filas 0–1 y 14–19,
 *    mezclado sobre lo de debajo con BLDALPHA_BLEND(16, 7). Se compone ya mezclado en hall_of_fame/bg.png.
 *  - El confeti (confetti.png, 17 dibujos de 8×8) y las posiciones de salida y llegada de los Pokémon
 *    (sHallOfFame_MonFullTeamPositions / ...HalfTeamPositions).
 */
export const hallOfFameExtractor: Extractor = {
  name: 'hallOfFame',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const warnings: string[] = [];
    const outputs: string[] = [];
    const kanto = ctx.source.version === 'firered';
    const bgFile = join(root, `graphics/misc/${kanto ? 'hall_of_fame' : 'japanese_hof'}.png`);
    const confettiFile = join(root, 'graphics/misc/confetti.png');
    if (!existsSync(bgFile) || !existsSync(confettiFile)) return { name: 'hallOfFame', count: 0, outputs, warnings: ['Sin gráficos del Salón de la Fama'] };

    // Los tiles en orden (8×8, de izquierda a derecha y de arriba abajo) y la paleta del PNG en 5 bits.
    const { header, pixels } = decodeIndexed(readFileSync(bgFile));
    const tilesPerRow = header.width / 8;
    const tilePixel = (tile: number, x: number, y: number): number =>
      pixels[(Math.floor(tile / tilesPerRow) * 8 + y) * header.width + (tile % tilesPerRow) * 8 + x] ?? 0;
    const pal = pngPalette(bgFile).map((c) => c.map((v) => v >> 3) as [number, number, number]);
    const to8 = (v: number): number => (v << 3) | (v >> 2);
    const W = 240;
    const H = 160;
    const rgba = new Uint8Array(W * H * 4);
    // Solo BG3 (para Task_Hof_WaitToDisplayPlayer, que deja BG1 a 0 y sube lo de debajo hasta 16/16).
    const rgba3 = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        // BG3: el tile 2 en toda la pantalla (el color 0 es el del fondo).
        const below = pal[tilePixel(2, x % 8, y % 8)] ?? pal[0] ?? [0, 0, 0];
        let out = below;
        const row = Math.floor(y / 8);
        if (row <= 1 || row >= 14) {
          const index = tilePixel(1, x % 8, y % 8);
          const top = pal[index];
          // BG1 (tile 1) mezclado: 16/16 de BG1 más 7/16 de lo de debajo, hasta 31.
          if (index !== 0 && top) out = [0, 1, 2].map((c) => Math.min(31, ((top[c] ?? 0) * 16 + (below[c] ?? 0) * 7) >> 4)) as [number, number, number];
        }
        const i = (y * W + x) * 4;
        rgba3.set([to8(below[0] ?? 0), to8(below[1] ?? 0), to8(below[2] ?? 0), 255], i);
        rgba[i] = to8(out[0] ?? 0);
        rgba[i + 1] = to8(out[1] ?? 0);
        rgba[i + 2] = to8(out[2] ?? 0);
        rgba[i + 3] = 255;
      }
    }
    const bgOut = join(ctx.assetsDir, 'hall_of_fame', 'bg.png');
    writeBinary(bgOut, encodeRgba(W, H, rgba));
    outputs.push(bgOut);
    const bg3Out = join(ctx.assetsDir, 'hall_of_fame', 'bg3.png');
    writeBinary(bg3Out, encodeRgba(W, H, rgba3));
    outputs.push(bg3Out);

    const confetti = spriteRgba(confettiFile);
    const confettiOut = join(ctx.assetsDir, 'hall_of_fame', 'confetti.png');
    writeBinary(confettiOut, encodeRgba(confetti.width, confetti.height, confetti.rgba));
    outputs.push(confettiOut);

    // El diploma (diploma.c): el mapa de 64×32 casillas con las paletas nacional (0) y de Hoenn (1); a la izquierda el
    // de Hoenn y a la derecha el nacional (BG1HOFS = 0 o DISPLAY_WIDTH + 16).
    const dg = (p: string): string => join(root, 'graphics/diploma', p);
    if (existsSync(dg('tiles.png')) && existsSync(dg('tilemap.bin'))) {
      const img = composeBg({
        tiles: readTiles(dg('tiles.png'), 4), map: readFileSync(dg('tilemap.bin')),
        palette: [...loadPalette(dg('national.pal')).slice(0, 16), ...loadPalette(dg('hoenn.pal')).slice(0, 16)], widthTiles: 64, heightTiles: 32, transparent: false,
      });
      const out = join(ctx.assetsDir, 'hall_of_fame', 'diploma.png');
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    }

    const source = ctx.source.read(kanto ? 'src/hall_of_fame_frlg.c' : 'src/hall_of_fame.c');
    const full = positions(source, 'sHallOfFame_MonFullTeamPositions');
    const half = positions(source, 'sHallOfFame_MonHalfTeamPositions');
    if (full.length !== 6 || half.length !== 3) warnings.push('Posiciones del Salón de la Fama incompletas');
    const json = join(ctx.dataDir, 'hall_of_fame.json');
    writeJson(json, {
      bg: 'hall_of_fame/bg.png',
      bg3: 'hall_of_fame/bg3.png',
      diploma: { image: 'hall_of_fame/diploma.png', nationalX: 256, regionalText: kanto ? 'gText_Diploma_Kanto' : 'gText_DexHoenn' },
      // Filas de 8 píxeles de BG1 (las bandas): 0–1 y 14–19.
      bands: [[0, 16], [112, 48]],
      confetti: { sheet: 'hall_of_fame/confetti.png', frames: confetti.height / 8 },
      // La barra superior del PC (HofPCTopBar_AddWindow con hof_pc_topbar.pal; se rellena con el color 15).
      topBar: ((c) => (c ? (c[0] << 16) | (c[1] << 8) | c[2] : 0))(loadPalette(join(root, 'graphics/interface/hof_pc_topbar.pal'))[15]),
      fullTeam: full,
      halfTeam: half,
      // HallOfFame_PrintMonInfo y HallOfFame_PrintPlayerInfo: dónde va cada cosa. En Rojo Fuego los Pokémon no se mueven.
      ...(kanto
        ? { info: { level: 0x20, id: 0x60 }, player: { width: 17, left: 4, right: 130, lines: [3, 18, 32] }, still: true }
        : { info: { level: 0x24, id: 0x68 }, player: { width: 14, left: 0, right: 0x70, lines: [1, 17, 33] } }),
    });
    outputs.push(json);
    return { name: 'hallOfFame', count: 1, outputs, warnings };
  },
};
