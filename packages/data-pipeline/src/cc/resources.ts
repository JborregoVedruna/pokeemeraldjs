import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPalette } from '../lib/gbaGraphics';
import { decodeIndexed, type Rgb } from '../lib/png';

/** Colores en el formato del GBA (15 bits). */
export const gbaPalette = (colors: readonly Rgb[]): Uint8Array => {
  const out = new Uint8Array(colors.length * 2);
  colors.forEach(([r, g, b], i) => {
    const v = (r >> 3) | ((g >> 3) << 5) | ((b >> 3) << 10);
    out[i * 2] = v & 0xff;
    out[i * 2 + 1] = v >> 8;
  });
  return out;
};

/** Convierte un PNG indexado en tiles, como gbagfx (`-mwidth`/`-mheight`: el orden por bloques). */
export const pngTiles = (file: string, bpp: number, opts = ''): Uint8Array => {
  const { header, pixels } = decodeIndexed(readFileSync(file));
  const arg = (name: string): number => Number(new RegExp(`-${name} (\\d+)`).exec(opts)?.[1] ?? 1);
  const mw = arg('mwidth');
  const mh = arg('mheight');
  const wide = header.width / 8;
  const high = header.height / 8;
  const size = bpp * 8;
  let count = Math.floor(wide) * Math.floor(high);
  const limit = /-num_tiles (\d+)/.exec(opts)?.[1];
  if (limit) count = Math.min(count, Number(limit));
  const out = new Uint8Array(count * size);
  let n = 0;
  for (let by = 0; by < high; by += mh)
    for (let bx = 0; bx < wide; bx += mw)
      for (let ty = by; ty < by + mh; ty++)
        for (let tx = bx; tx < bx + mw; tx++) {
          if (n >= count) continue;
          for (let y = 0; y < 8; y++)
            for (let x = 0; x < 8; x++) {
              const v = pixels[(ty * 8 + y) * header.width + tx * 8 + x] ?? 0;
              const at = n * size + y * bpp + ((x * bpp) >> 3);
              if (bpp === 8) out[at] = v;
              else out[at] = (out[at] ?? 0) | ((v & ((1 << bpp) - 1)) << ((x * bpp) & 7));
            }
          n++;
        }
  return out;
};

/**
 * Los gráficos que el original mete con INCGFX/INCBIN, ya descomprimidos: PNG a tiles, paletas, mapas de tiles y los
 * que el makefile junta a partir de varios (graphics_file_rules.mk).
 */
export class ResourceLoader {
  private readonly rules = new Map<string, string[]>();
  constructor(private readonly root: string) {
    const vars = new Map<string, string>();
    const text = readFileSync(join(root, 'graphics_file_rules.mk'), 'utf8').replace(/\\\r?\n/g, ' ');
    const lines = text.split(/\r?\n/);
    const expand = (s: string): string => s.replace(/\$\((\w+)\)/g, (_, v: string) => vars.get(v) ?? '');
    lines.forEach((line, i) => {
      const v = /^(\w+)\s*:=\s*(.*)$/.exec(line);
      if (v?.[1]) vars.set(v[1], expand(v[2] ?? '').trim());
      const rule = /^(\S+):\s+(.+)$/.exec(line);
      if (rule?.[1] && /cat \$\^/.test(lines[i + 1] ?? '')) this.rules.set(expand(rule[1]), expand(rule[2] ?? '').trim().split(/\s+/));
    });
  }

  /** Los datos que incluye un INCBIN, convertidos si hace falta. */
  load(args: readonly string[]): Uint8Array {
    const [path = '', ext = '', opts = ''] = args;
    // `.4bpp.smol`: la compresión no cuenta.
    const full = (path.endsWith('.png') || path.endsWith('.pal') ? path.replace(/\.(png|pal)$/, '') + ext : path).replace(/\.(smolTM|fastSmol|smol|lz|rl)$/, '');
    return this.file(full, path, opts);
  }

  /** Un fichero, hecho desde su dibujo o su paleta si es un formato de la consola. */
  private file(path: string, source: string, opts: string): Uint8Array {
    const kind = /\.(\w+)$/.exec(path)?.[1] ?? '';
    const base = path.slice(0, -kind.length - 1);
    const at = (p: string): string => join(this.root, p);
    if (kind === 'gbapal') {
      const parts = this.rules.get(path);
      if (parts) return this.concat(parts);
      const from = [source, `${base}.pal`, `${base}.png`].find((p) => /\.(pal|png)$/.test(p) && existsSync(at(p)));
      if (from) return gbaPalette(loadPalette(at(from)));
    }
    const bpp = /^([1248])bpp$/.exec(kind)?.[1];
    if (bpp) {
      const parts = this.rules.get(path);
      if (parts) return this.concat(parts);
      const from = [source, `${base}.png`].find((p) => p.endsWith('.png') && existsSync(at(p)));
      if (from) return pngTiles(at(from), Number(bpp), opts);
    }
    if (existsSync(at(path))) return new Uint8Array(readFileSync(at(path)));
    throw new Error(`No sé hacer ${path}`);
  }

  /** Varios ficheros seguidos. */
  private concat(parts: readonly string[]): Uint8Array {
    const all = parts.map((p) => this.file(p, p, ''));
    const out = new Uint8Array(all.reduce((n, a) => n + a.length, 0));
    let n = 0;
    for (const a of all) {
      out.set(a, n);
      n += a.length;
    }
    return out;
  }
}
