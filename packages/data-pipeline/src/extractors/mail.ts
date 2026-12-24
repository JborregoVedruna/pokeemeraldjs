import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette } from '../lib/gbaGraphics';
import { encodeRgba, type Rgb } from '../lib/png';

/** RGB(r, g, b) del GBA (5 bits) a 8 bits. */
const rgb5 = (r: number, g: number, b: number): Rgb => [(r << 3) | (r >> 2), (g << 3) | (g >> 2), (b << 3) | (b >> 2)];
/** Un color como un solo número. */
const hex = ([r, g, b]: Rgb): number => (r << 16) | (g << 8) | b;

/**
 * Cartas (mail.c): para cada tipo de carta (graphics/mail/<tipo>), su fondo tal y como se ve al leerla: las barras
 * del fondo (BG2 lleno de la casilla 1) con los colores 10/11 de sBgColors según el sexo del jugador y el dibujo de la
 * carta encima (BG1), `mail/<tipo>_male.png` y `_female.png`; y en mail.json los colores del texto (sMailGraphics), la
 * disposición de las palabras y la firma (sMailLayouts_Tall) y el icono del Pokémon (Bead y Dream).
 */
export const mailExtractor: Extractor = {
  name: 'mail',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const c = source.read('src/mail.c');
    const outputs: string[] = [];
    const warnings: string[] = [];
    // sBgColors[gender] = { color 10, color 11 }.
    const bgBlock = /sBgColors\[[^\]]*\]\[2\]\s*=\s*\{([\s\S]*?)\};/.exec(c)?.[1] ?? '';
    const bgColors = [...bgBlock.matchAll(/\{\s*RGB\((\d+),\s*(\d+),\s*(\d+)\),\s*RGB\((\d+),\s*(\d+),\s*(\d+)\)\s*\}/g)].map((m) => [
      rgb5(Number(m[1]), Number(m[2]), Number(m[3])),
      rgb5(Number(m[4]), Number(m[5]), Number(m[6])),
    ] as const);
    const color = (expr: string): Rgb => {
      if (/RGB_WHITE/.test(expr)) return [255, 255, 255];
      const m = /RGB\((\d+),\s*(\d+),\s*(\d+)\)/.exec(expr);
      return m ? rgb5(Number(m[1]), Number(m[2]), Number(m[3])) : [0, 0, 0];
    };
    const graphics = /sMailGraphics\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(c)?.[1] ?? '';
    const tall = /sMailLayouts_Tall\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(c)?.[1] ?? '';
    const lines = [...(/sLineLayouts_Tall\[\]\s*=\s*\{([\s\S]*?)\};/.exec(c)?.[1] ?? '').matchAll(/numEasyChatWords\s*=\s*(\d+),\s*\.xOffset\s*=\s*(\d+),\s*\.height\s*=\s*(\d+)/g)]
      .map((m) => ({ words: Number(m[1]), x: Number(m[2]), height: Number(m[3]) }));
    const mails: Record<string, unknown> = {};
    for (const m of graphics.matchAll(/\[ITEM_TO_MAIL\(ITEM_(\w+)_MAIL\)\]\s*=\s*\{([\s\S]*?)\n\s*\}/g)) {
      const name = (m[1] ?? '').toLowerCase();
      const body = m[2] ?? '';
      const dir = join(source.root, 'graphics/mail', name);
      if (!existsSync(join(dir, 'tiles.png'))) {
        warnings.push(`Sin gráficos de la carta ${name}`);
        continue;
      }
      const pal = loadPalette(join(dir, 'palette.pal'));
      for (const [gender, colors] of [['male', bgColors[0]], ['female', bgColors[1]]] as const) {
        const ram = new PaletteRam().load(pal, 0);
        if (colors) {
          ram.colors[10] = colors[0];
          ram.colors[11] = colors[1];
        }
        // BG2: casilla 1 (paleta 0) en toda la pantalla; BG1: el dibujo de la carta.
        const stripes = Buffer.alloc(32 * 20 * 2);
        for (let i = 0; i < 32 * 20; i++) stripes.writeUInt16LE(1, i * 2);
        const tmp = join(tmpdir(), 'pokejs_mail_stripes.bin');
        writeFileSync(tmp, stripes);
        const back = composeTilemap({ tiles: join(dir, 'tiles.png'), map: tmp, palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20 });
        const front = composeTilemap({ tiles: join(dir, 'tiles.png'), map: join(dir, 'map.bin'), palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20, transparentZero: true });
        for (let i = 0; i < front.width * front.height; i++) if ((front.rgba[i * 4 + 3] ?? 0) > 0) back.rgba.set(front.rgba.subarray(i * 4, i * 4 + 4), i * 4);
        const out = join(ctx.assetsDir, 'mail', `${name}_${gender}.png`);
        writeBinary(out, encodeRgba(back.width, back.height, back.rgba));
        outputs.push(out);
      }
      const layout = new RegExp(`\\[ITEM_TO_MAIL\\(ITEM_${m[1]}_MAIL\\)\\]\\s*=\\s*\\{([\\s\\S]*?)\\}`).exec(tall)?.[1] ?? '';
      const num = (field: string): number => Number(new RegExp(`\\.${field}\\s*=\\s*(\\d+)`).exec(layout)?.[1] ?? 0);
      mails[`${name}_mail`] = {
        image: `mail/${name}`,
        text: { fg: hex(color(/\.textColor\s*=\s*(RGB\([^)]*\)|RGB_WHITE)/.exec(body)?.[1] ?? '')), shadow: hex(color(/\.textShadow\s*=\s*(RGB\([^)]*\)|RGB_WHITE)/.exec(body)?.[1] ?? '')) },
        signatureY: num('signatureYPos'),
        signatureWidth: num('signatureWidth'),
        wordsY: num('wordsYPos'),
        wordsX: num('wordsXPos'),
        // Pokémon de la carta (iconType): Bead en 96,128 y Dream en 40,128.
        icon: name === 'bead' ? { x: 96, y: 128 } : name === 'dream' ? { x: 40, y: 128 } : null,
      };
    }
    const out = join(ctx.dataDir, 'mail.json');
    // La ventana del texto (sWindowTemplates: 2,3) y las líneas (sLineLayouts_Tall).
    writeJson(out, { window: { x: 16, y: 24 }, lines, mails });
    outputs.push(out);
    return { name: 'mail', outputs, count: Object.keys(mails).length, warnings };
  },
};
