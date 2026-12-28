import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readNarc } from './narc';

/** El decompilado de HeartGold (carpeta hermana, solo lectura): sus ficheros de texto y los que lleva empaquetados como en el cartucho. */
export class HeartGoldSource {
  private readonly narcs = new Map<string, Buffer[]>();
  private readonly texts = new Map<string, string>();

  constructor(readonly root: string) {}

  /** ¿Está ese fichero? */
  exists(path: string): boolean {
    return existsSync(join(this.root, path));
  }

  /** Un fichero de texto. */
  text(path: string): string {
    let text = this.texts.get(path);
    if (text === undefined) this.texts.set(path, (text = readFileSync(join(this.root, path), 'utf8').replace(/\r\n/g, '\n')));
    return text;
  }

  /** Un fichero JSON. */
  json<T>(path: string): T {
    return JSON.parse(this.text(path)) as T;
  }

  /** Un fichero binario. */
  binary(path: string): Buffer {
    return readFileSync(join(this.root, path));
  }

  /** Los nombres de una carpeta, ordenados. */
  list(path: string): string[] {
    return readdirSync(join(this.root, path)).sort();
  }

  /** Lo que lleva dentro un NARC del cartucho (`a/0/6/5`). */
  narc(path: string): readonly Buffer[] {
    let files = this.narcs.get(path);
    if (!files) this.narcs.set(path, (files = readNarc(this.binary(`files/${path}`))));
    return files;
  }

  /** Las constantes numéricas de una cabecera: `#define` (con sumas y otras constantes) y las de los `enum`. */
  constants(path: string): ReadonlyMap<string, number> {
    const out = new Map<string, number>();
    const value = (text: string): number | null => {
      const parts = text.replace(/[()]/g, ' ').trim().split(/\s*([+|-])\s*/);
      let total = 0;
      let sign = '+';
      for (const part of parts) {
        if (part === '+' || part === '-' || part === '|') {
          sign = part;
          continue;
        }
        const n = /^(0x[\da-f]+|\d+)$/i.test(part) ? Number(part) : out.get(part);
        if (n === undefined) return null;
        total = sign === '-' ? total - n : sign === '|' ? total | n : total + n;
      }
      return total;
    };
    const text = this.text(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const m of text.matchAll(/^#define[ \t]+(\w+)[ \t]+(.+?)[ \t]*$|\benum\b[^{;]*\{([^}]*)\}/gm)) {
      if (m[1]) {
        const v = value(m[2] ?? '');
        if (v !== null) out.set(m[1], v);
        continue;
      }
      let next = 0;
      for (const item of (m[3] ?? '').split(',')) {
        const [name, given] = item.split('=').map((s) => s.trim());
        if (!name || !/^\w+$/.test(name)) continue;
        if (given) next = value(given) ?? next;
        out.set(name, next++);
      }
    }
    return out;
  }
}
