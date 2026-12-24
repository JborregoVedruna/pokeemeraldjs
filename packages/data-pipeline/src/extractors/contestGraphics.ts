import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';

const DIR = 'graphics/contest';

/**
 * Concursos (contest.c, SetupContestGraphics): la interfaz (BG2: interface.png + interface.bin, las dos pantallas:
 * la del concurso y la de describir movimientos) y el público (BG3: audience.png en la casilla 256 + audience.bin),
 * todo con la paleta de interface.png; y los sprites (juez, símbolos del juez, medidor de aplausos, turno siguiente,
 * corazones, caras del público) con la suya. También la pantalla de resultados (results_screen).
 */
export const contestGraphicsExtractor: Extractor = {
  name: 'contestGraphics',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (name: string): string => join(root, DIR, name);
    if (!existsSync(file('interface.png'))) return { name: 'contestGraphics', outputs: [], count: 0, warnings: ['Sin gráficos de concursos'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'contest', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const ram = new PaletteRam().load(loadPalette(file('interface.png')), 0);
    save('interface.png', composeTilemap({ tiles: file('interface.png'), map: file('interface.bin'), palette: ram, mapWidth: 32, widthTiles: 32, heightTiles: 64, transparentZero: true }));
    save('audience.png', composeTilemap({ tiles: file('audience.png'), map: file('audience.bin'), palette: ram, mapWidth: 32, widthTiles: 32, heightTiles: 32, tileBase: 256 }));
    // Silueta en blanco de unos colores de la paleta: lo que el original aclara con BlendPalette.
    const glow = (tiles: string, map: string, targets: ReadonlyMap<number, readonly number[]>, options: { heightTiles: number; tileBase?: number }): RgbaImage => {
      const lit = new PaletteRam();
      for (const [pal, colors] of targets) for (const c of colors) lit.colors[pal * 16 + c] = [255, 255, 255];
      const img = composeTilemap({ tiles, map, palette: lit, mapWidth: 32, widthTiles: 32, transparentZero: true, ...options });
      for (let i = 0; i < img.rgba.length; i += 4) if (img.rgba[i] === 0) img.rgba[i + 3] = 0;
      return img;
    };
    // El segundo dibujo del público (la otra mitad de audience.png, Task_AnimateAudience) y los colores que se aclaran o se
    // apagan con los aplausos (Task_BlendAudienceBackground: el 1 y el 10 de la paleta 1).
    save('audience2.png', composeTilemap({ tiles: file('audience.png'), map: file('audience.bin'), palette: ram, mapWidth: 32, widthTiles: 32, heightTiles: 32, tileBase: 256 - 128 }));
    save('audience_glow.png', glow(file('audience.png'), file('audience.bin'), new Map([[1, [1, 10]]]), { heightTiles: 32, tileBase: 256 }));
    // El ojo del juez en cada recuadro (Task_FlashJudgeAttentionEye: los colores 6 y 7 de las paletas 5 a 8).
    save('judge_eye.png', glow(file('interface.png'), file('interface.bin'), new Map([5, 6, 7, 8].map((p) => [p, [6, 7]])), { heightTiles: 20 }));
    if (existsSync(file('curtain.bin'))) save('curtain.png', composeTilemap({ tiles: file('interface.png'), map: file('curtain.bin'), palette: ram, mapWidth: 32, widthTiles: 32, heightTiles: 32, transparentZero: true }));
    // Corazones de los recuadros (UpdateAppealHearts): las casillas 0x12 (rojo) y 0x14 (negro) de BG0 con la paleta
    // de cada participante (5 a 8): una fila por participante, rojo en la columna 0 y negro en la 1.
    {
      const map = Buffer.alloc(2 * 2 * 4);
      for (let c = 0; c < 4; c++) {
        map.writeUInt16LE(((5 + c) << 12) | 0x12, (c * 2) * 2);
        map.writeUInt16LE(((5 + c) << 12) | 0x14, (c * 2 + 1) * 2);
      }
      const bin = join(tmpdir(), 'pokejs-contest-hearts.bin');
      writeFileSync(bin, map);
      save('hearts.png', composeTilemap({ tiles: file('interface.png'), map: bin, palette: ram, mapWidth: 2, widthTiles: 2, heightTiles: 4, transparentZero: true }));
    }
    // UpdateConditionStars (casilla 0x2034) y DrawStatusSymbol (0x9080 círculo, 0x9084 onda, 0x9086 X, 0x9088
    // remolino; 2×2 casillas, la fila de abajo +16): una tira de 10×2 casillas (la estrella en la 0).
    {
      const top = [0x2034, 0, 0x9080, 0x9081, 0x9084, 0x9085, 0x9086, 0x9087, 0x9088, 0x9089];
      const bottom = [0, 0, 0x9090, 0x9091, 0x9094, 0x9095, 0x9096, 0x9097, 0x9098, 0x9099];
      const map = Buffer.alloc(40);
      [...top, ...bottom].forEach((e, i) => map.writeUInt16LE(e, i * 2));
      const bin = join(tmpdir(), 'pokejs-contest-symbols.bin');
      writeFileSync(bin, map);
      save('symbols.png', composeTilemap({ tiles: file('interface.png'), map: bin, palette: ram, mapWidth: 10, widthTiles: 10, heightTiles: 2, transparentZero: true }));
    }
    for (const name of ['judge', 'judge_symbols', 'applause', 'applause_meter', 'nextturn', 'nextturn_numbers', 'nextturn_random', 'slider_heart', 'faces']) {
      // El corazón deslizante usa la paleta de los símbolos del juez (TAG_CONTEST_SYMBOLS_PAL).
      const pal = name === 'slider_heart' ? loadPalette(file('judge_symbols.png')) : undefined;
      if (existsSync(file(`${name}.png`))) save(`${name}.png`, spriteRgba(file(`${name}.png`), pal));
    }
    // Resultados (contest_util.c): tiles.png con sus tilemaps.
    const results = (n: string): string => join(root, DIR, 'results_screen', n);
    if (existsSync(results('tiles.png'))) {
      const rram = new PaletteRam().load(loadPalette(results('tiles.png')), 0);
      for (const bin of readdirSync(join(root, DIR, 'results_screen')).filter((n) => n.endsWith('.bin'))) {
        save(`results_${bin.replace('.bin', '')}.png`, composeTilemap({ tiles: results('tiles.png'), map: results(bin), palette: rram, mapWidth: 32, transparentZero: true }));
      }
      // Un tilemap hecho aquí (entradas de 16 bits) con las casillas de tiles.png.
      const strip = (name: string, entries: readonly number[], width: number): void => {
        const map = Buffer.alloc(entries.length * 2);
        entries.forEach((e, i) => map.writeUInt16LE(e, i * 2));
        const bin = join(tmpdir(), `pokejs-contest-${name}.bin`);
        writeFileSync(bin, map);
        save(`${name}.png`, composeTilemap({ tiles: results('tiles.png'), map: bin, palette: rram, mapWidth: width, widthTiles: width, heightTiles: entries.length / width, transparentZero: true }));
      };
      // LoadContestResultsTitleBarTilemaps: las 4 primeras filas de interface.bin con el rango en (5,1), la categoría
      // en (15,1) y "RESULTS" en (20,1), todo con la paleta de la categoría (CONTEST_CATEGORY_*).
      const words = (bin: string): number[] => {
        const b = readFileSync(results(bin));
        return Array.from({ length: b.length / 2 }, (_, i) => b.readUInt16LE(i * 2));
      };
      const iface = words('interface.bin');
      const categories = ['cool', 'beauty', 'cute', 'smart', 'tough'];
      for (const rank of ['normal', 'super', 'hyper', 'master']) {
        categories.forEach((cat, palette) => {
          const header = iface.slice(0, 32 * 4);
          const put = (src: number[], x: number, w: number): void => src.forEach((e, i) => { header[(1 + Math.floor(i / w)) * 32 + x + (i % w)] = e; });
          put(words(`title_${rank}.bin`), 5, 10);
          put(words(`title_${cat}.bin`), 15, 5);
          put(words('title.bin'), 20, 6);
          strip(`results_header_${rank}_${cat}`, header.map((e) => (e & 0x0fff) | (palette << 12)), 32);
        });
      }
      // Task_UpdateContestResultBar: los 9 trozos de la barra (0x504C + n, o 0x5057 + n desde 4).
      strip('results_bar', Array.from({ length: 9 }, (_, n) => (n < 4 ? 0x504c + n : 0x5057 + n)), 9);
      // Task_DrawFinalStandingNumber: el puesto (2×2 casillas desde 0x5043 + puesto*2).
      strip('results_place', [...Array.from({ length: 8 }, (_, i) => 0x5043 + i), ...Array.from({ length: 8 }, (_, i) => 0x5053 + i)], 8);
      // Estrellas (0x60B2 vacía, B3 gastada, B4 llena) y corazones (A2 vacío, A3 gastado rojo, A4 rojo, A5 gastado
      // negro, A6 negro) de cada fila.
      const marks = [0x60b2, 0x60b3, 0x60b4, 0x60a2, 0x60a3, 0x60a4, 0x60a5, 0x60a6];
      strip('results_marks', marks, 8);
      // Task_FlashStarsAndHearts: las mismas con los colores 8, 11 y 14 de su paleta encendidos del todo.
      const plain = rram.colors.slice(6 * 16, 7 * 16);
      const five = (v: number): number => v * 8 + (v >> 2);
      rram.load([[255, 255, 255]], 6 * 16 + 8).load([[five(30), five(22), five(11)]], 6 * 16 + 11).load([[five(30), five(29), five(29)]], 6 * 16 + 14);
      strip('results_marks_lit', marks, 8);
      rram.load(plain, 6 * 16);
      // Task_StartHighlightWinnersBox: los recuadros con la paleta 9 y, aparte, su color 1, que late.
      const boxes = readFileSync(results('interface.bin'));
      for (let i = 0; i + 1 < boxes.length; i += 2) boxes.writeUInt16LE((boxes.readUInt16LE(i) & 0xfff) | 0x9000, i);
      const boxFile = join(tmpdir(), 'pokejs-contest-winner-box.bin');
      writeFileSync(boxFile, boxes);
      save('results_winner_box.png', composeTilemap({ tiles: results('tiles.png'), map: boxFile, palette: rram, mapWidth: 32, widthTiles: 32, heightTiles: 20, transparentZero: true }));
      save('results_winner_glow.png', glow(results('tiles.png'), boxFile, new Map([[9, [1]]]), { heightTiles: 20 }));
      const confetti = join(root, 'graphics/misc/confetti.png');
      if (existsSync(confetti)) save('confetti.png', spriteRgba(confetti));
      // El recuadro que entra deslizándose (DrawResultsTextWindow) usa la paleta sMiscBlank_Pal.
      if (existsSync(results('text_window.png'))) save('results_text_window.png', spriteRgba(results('text_window.png'), loadPalette(join(root, 'graphics/interface/blank.pal'))));
    }
    // Marcos de los cuadros (contest_painting.c, LoadContestPaintingFrame): el del salón (lobby), el del museo de cada
    // categoría y el del artista (el de la categoría sobre un fondo de la casilla 0x1015, con la fila de arriba
    // repetida), con las 8 paletas de bg.pal.
    const frames = join(root, 'graphics/picture_frame');
    if (existsSync(join(frames, 'bg.pal'))) {
      const fram = new PaletteRam().load(loadPalette(join(frames, 'bg.pal')), 0);
      const frame = (name: string, tiles: string, map: string): void => {
        save(name, composeTilemap({ tiles: join(frames, tiles), map, palette: fram, mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
      };
      frame('painting_frame_lobby.png', 'lobby.png', join(frames, 'lobby_map.bin'));
      for (const cat of ['cool', 'beauty', 'cute', 'smart', 'tough']) {
        const mapFile = join(frames, `${cat}_map.bin`);
        frame(`painting_frame_${cat}.png`, `${cat}.png`, mapFile);
        const src = readFileSync(mapFile);
        const at = (x: number, y: number): number => src.readUInt16LE((y * 32 + x) * 2);
        const artist = Buffer.alloc(32 * 32 * 2);
        for (let y = 0; y < 20; y++) for (let x = 0; x < 32; x++) artist.writeUInt16LE(0x1015, (y * 32 + x) * 2);
        for (let y = 0; y < 10; y++) for (let x = 0; x < 18; x++) artist.writeUInt16LE(at(x + 6, y + 2), ((y + 2) * 32 + x + 6) * 2);
        for (let x = 0; x < 16; x++) artist.writeUInt16LE(at(7, 2), (2 * 32 + x + 7) * 2);
        const bin = join(tmpdir(), `pokejs-painting-artist-${cat}.bin`);
        writeFileSync(bin, artist);
        frame(`painting_frame_artist_${cat}.png`, `${cat}.png`, bin);
      }
    }
    return { name: 'contestGraphics', outputs, count: outputs.length, warnings: [] };
  },
};
