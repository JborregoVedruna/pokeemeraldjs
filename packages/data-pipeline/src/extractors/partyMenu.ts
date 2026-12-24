import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { PaletteRam, composeTilemap, pngPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba, type Rgb } from '../lib/png';
import { TileSheet, renderTiles, rgbInt } from '../lib/tiles';

const DIR = 'graphics/party_menu';

/**
 * Pantalla del equipo (party_menu.c): el fondo, las cajas de cada Pokémon en todos sus estados (normal, elegida,
 * debilitada, cambiando de sitio, vacía) con las paletas que carga LoadPartyBoxPalette, el botón SALIR con su
 * paleta de seleccionado, las Poké Balls del menú, los iconos de objeto y de estado, y los colores de las barras
 * de PS y del género.
 */
export const partyMenuExtractor: Extractor = {
  name: 'partyMenu',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const root = source.root;
    const file = (name: string): string => join(root, DIR, name);
    if (!existsSync(file('bg.png'))) return { name: 'partyMenu', outputs: [], count: 0, warnings: ['Sin gráficos del equipo'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'party_menu', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const h = source.read('src/data/party_menu.h');
    const ids = (name: string): number[] =>
      (new RegExp(`${name}\\[\\]\\s*=\\s*\\{([^}]*)\\}`).exec(h)?.[1] ?? '').split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n));

    // gPartyMenuBg_Pal: 11 líneas; palBuffer es su copia.
    const pal = pngPalette(file('bg.png'));
    const ram = new PaletteRam().load(pal, 0);
    save('bg.png', composeTilemap({ tiles: file('bg.png'), map: file('bg.bin'), palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
    // Botones SALIR / CONFIRMAR elegidos: las mismas casillas del fondo con la paleta 2 (SetBgTilemapPalette).
    const bgMap = readFileSync(file('bg.bin'));
    const sheet = new TileSheet(file('bg.png'));
    const line = (n: number): Rgb[] => pal.slice(n * 16, n * 16 + 16);
    const bgRect = (left: number, top: number, w: number, hh: number, palette: number): RgbaImage => {
      const tiles: number[] = [];
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) tiles.push(bgMap.readUInt16LE(((top + y) * 32 + left + x) * 2) & 0x3ff);
      return renderTiles(sheet, tiles, w, line(palette));
    };
    save('cancel_selected.png', bgRect(23, 17, 7, 2, 2));
    for (const [name, left, top] of [['confirm', 23, 16], ['cancel_multi', 23, 18]] as const) {
      const bin = file(`${name === 'confirm' ? 'confirm' : 'cancel'}_button.bin`);
      if (!existsSync(bin)) continue;
      const buf = readFileSync(bin);
      const tiles = Array.from({ length: 14 }, (_, i) => buf.readUInt16LE(i * 2) & 0x3ff);
      save(`${name}.png`, renderTiles(sheet, tiles, 7, line(1)));
      save(`${name}_selected.png`, renderTiles(sheet, tiles, 7, line(2)));
      void left;
      void top;
    }

    // Cajas: los tiles de cada plantilla (u8) con la paleta de la ventana (línea 3) y los colores de su estado.
    const offsets1 = ids('sPartyBoxPalOffsets1');
    const offsets2 = ids('sPartyBoxPalOffsets2');
    const boxPalette = (pairs: [number[], number[]][]): Rgb[] => {
      const p = line(3).slice();
      for (const [idList, offs] of pairs) idList.forEach((id, i) => (p[offs[i] ?? 0] = pal[id] ?? [0, 0, 0]));
      return p;
    };
    const states: Record<string, Rgb[]> = {
      normal: boxPalette([[ids('sPartyBoxEmptySlotPalIds1'), offsets1], [ids('sPartyBoxEmptySlotPalIds2'), offsets2]]),
      selected: boxPalette([[ids('sPartyBoxCurrSelectionPalIds1'), offsets1], [ids('sPartyBoxCurrSelectionPalIds2'), offsets2]]),
      // Los del compañero al enseñar los dos equipos (PARTY_PAL_MULTI_ALT).
      partner: boxPalette([[ids('sPartyBoxMultiPalIds1'), offsets1], [ids('sPartyBoxMultiPalIds2'), offsets2]]),
      fainted: boxPalette([[ids('sPartyBoxFaintedPalIds1'), offsets1], [ids('sPartyBoxFaintedPalIds2'), offsets2]]),
      fainted_selected: boxPalette([[ids('sPartyBoxCurrSelectionFaintedPalIds'), offsets1], [ids('sPartyBoxCurrSelectionPalIds2'), offsets2]]),
      switching: boxPalette([[ids('sPartyBoxSelectedForActionPalIds1'), offsets1], [ids('sPartyBoxSelectedForActionPalIds2'), offsets2]]),
      switching_selected: boxPalette([[ids('sPartyBoxSelectedForActionPalIds1'), offsets1], [ids('sPartyBoxCurrSelectionPalIds2'), offsets2]]),
    };
    const noMon = boxPalette([[ids('sPartyBoxNoMonPalIds'), ids('sPartyBoxNoMonPalOffsets')]]);
    const slot = (name: string, width: number): number[] => [...readFileSync(file(`${name}.bin`))].slice(0, width * (name.startsWith('slot_main') ? 7 : 3));
    for (const [name, width] of [['slot_main', 10], ['slot_main_no_hp', 10], ['slot_wide', 18], ['slot_wide_no_hp', 18]] as const) {
      const tiles = slot(name, width);
      for (const [state, p] of Object.entries(states)) save(`${name}_${state}.png`, renderTiles(sheet, tiles, width, p, true));
    }
    save('slot_wide_empty.png', renderTiles(sheet, slot('slot_wide_empty', 18), 18, noMon, true));

    // Sprites: Poké Balls (cerrada/abierta), iconos de objeto/carta y de estado.
    save('pokeball.png', spriteRgba(file('pokeball.png')));
    save('pokeball_small.png', spriteRgba(file('pokeball_small.png')));
    save('hold_icons.png', spriteRgba(file('hold_icons.png')));
    const status = join(root, 'graphics/interface/status_icons.png');
    if (existsSync(status)) save('status_icons.png', spriteRgba(status));

    const color = (id: number): number => rgbInt(pal[id] ?? [0, 0, 0]);
    const pair = (name: string): [number, number] => {
      const [a, b] = ids(name);
      return [color(a ?? 0), color(b ?? 0)];
    };
    const l3 = line(3);
    const data = {
      // Colores de las letras de las cajas (índices 2 y 3 de su paleta) y del hueco vacío de la barra (13 y 2).
      text: { fg: rgbInt(l3[3] ?? [0, 0, 0]), shadow: rgbInt(l3[2] ?? [0, 0, 0]) },
      hpEmpty: [rgbInt(l3[13] ?? [0, 0, 0]), rgbInt(l3[2] ?? [0, 0, 0])],
      // [color de la línea de arriba, color de las dos de abajo] (sHPBar*PalIds: 9 y 10).
      hpBar: { green: pair('sHPBarGreenPalIds'), yellow: pair('sHPBarYellowPalIds'), red: pair('sHPBarRedPalIds') },
      // [letra, sombra] (sGender*PalIds en los colores 11 y 12).
      gender: { male: pair('sGenderMalePalIds'), female: pair('sGenderFemalePalIds') },
      messageText: { fg: rgbInt(line(14)[2] ?? [0, 0, 0]) },
    };
    const out = join(ctx.dataDir, 'party_menu.json');
    writeJson(out, data);
    outputs.push(out);
    return { name: 'partyMenu', outputs, count: outputs.length, warnings: [] };
  },
};
