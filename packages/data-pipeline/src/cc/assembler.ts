import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Compiler } from './compiler';
import { lex } from './lexer';

interface GasMacro {
  readonly params: readonly { readonly name: string; readonly def: string | null; readonly vararg: boolean }[];
  readonly body: readonly string[];
}

/** Los argumentos separados por comas, sin partir los paréntesis. */
const splitArgs = (text: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  const last = text.slice(from).trim();
  if (last !== '' || out.length > 0) out.push(last);
  return out;
};

/**
 * Ensambla un fichero de scripts del decompilado (`.byte`, `.2byte`, `.4byte`, etiquetas y macros de GNU as) dentro de la
 * memoria del compilador de C. Las etiquetas quedan como nombres suyos y las referencias a funciones y tablas piden que
 * se generen.
 */
export class Assembler {
  private readonly macros = new Map<string, GasMacro>();
  private readonly items: { readonly size: number; readonly expr: string; readonly off: number; readonly at: string }[] = [];
  private readonly labels = new Map<string, number>();
  private off = 0;
  private counter = 0;

  constructor(private readonly c: Compiler, private readonly root: string) {}

  /** Lee un fichero (las definiciones de macros de los .inc y los scripts). */
  file(path: string): void {
    const text = readFileSync(join(this.root, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ');
    this.lines(text.split(/\r?\n/), path);
  }

  /** Coloca los bytes en memoria y devuelve la dirección de cada etiqueta. */
  finish(): Map<string, number> {
    const base = this.c.allocBytes(new Uint8Array(this.off));
    for (const [name, off] of this.labels) this.c.defineSymbol(name, base + off);
    const view = new DataView(this.c.image.buffer);
    const cache = new Map<string, number>();
    for (const it of this.items) {
      let v = cache.get(it.expr);
      if (v === undefined) {
        try {
          v = this.value(it.expr);
        } catch (err) {
          throw new Error(`${it.at}: ${it.expr}: ${(err as Error).message}`);
        }
        cache.set(it.expr, v);
      }
      if (it.size === 1) view.setUint8(base + it.off, v);
      else if (it.size === 2) view.setUint16(base + it.off, v, true);
      else view.setUint32(base + it.off, v >>> 0, true);
    }
    return new Map([...this.labels].filter(([n]) => !n.startsWith('__L')).map(([n, off]) => [n, base + off]));
  }

  /** El valor de una expresión. */
  private value(expr: string): number { return this.c.evaluate(this.c.pp.expand(lex(expr, 'asm'))); }

  /** Ensambla unas líneas, con sus condiciones (`.if`) y repeticiones. */
  private lines(lines: readonly string[], at: string): void {
    const conds: { on: boolean; done: boolean }[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = (lines[i] ?? '').replace(/@.*$/, '').replace(/\.L(?=\w)/g, '__L').replace(/;\s*$/, '').trim();
      if (line === '' || line.startsWith('#')) continue;
      const word = /^\S+/.exec(line)?.[0] ?? '';
      const rest = line.slice(word.length).trim();
      const active = conds.every((x) => x.on);
      if (/^\.(if|ifb|ifnb|ifdef|ifndef)$/.test(word)) {
        const on = active && (word === '.if' ? this.value(rest) !== 0 : word === '.ifb' ? rest === '' : word === '.ifnb' ? rest !== '' : (this.c.pp.macros.has(rest) === (word === '.ifdef')));
        conds.push({ on, done: on });
        continue;
      }
      if (word === '.elseif') {
        const c = conds[conds.length - 1] as { on: boolean; done: boolean };
        c.on = false;
        if (!c.done && conds.every((x) => x === c || x.on)) c.on = c.done = this.value(rest) !== 0;
        continue;
      }
      if (word === '.else') {
        const c = conds[conds.length - 1] as { on: boolean; done: boolean };
        c.on = !c.done;
        c.done = true;
        continue;
      }
      if (word === '.endif') {
        conds.pop();
        continue;
      }
      if (word === '.macro') {
        let j = i + 1;
        let depth = 1;
        for (; j < lines.length; j++) {
          const w = (lines[j] ?? '').trim();
          if (/^\.macro\b/.test(w)) depth++;
          else if (/^\.endm\b/.test(w) && --depth === 0) break;
        }
        if (active) this.define(rest, lines.slice(i + 1, j));
        i = j;
        continue;
      }
      if (!active) continue;
      const label = /^([\w$]+):{1,2}\s*(.*)$/.exec(line);
      if (label) {
        this.labels.set(label[1] as string, this.off);
        if (label[2]) this.lines([label[2]], at);
        continue;
      }
      const size = word === '.byte' ? 1 : word === '.2byte' || word === '.hword' || word === '.short' ? 2 : word === '.4byte' || word === '.word' || word === '.int' ? 4 : 0;
      if (size > 0) {
        for (const expr of splitArgs(rest)) {
          if (expr === '') continue;
          this.items.push({ size, expr, off: this.off, at });
          this.off += size;
        }
        continue;
      }
      if (word === '.align' || word === '.balign') {
        const n = word === '.align' ? 2 ** Number(rest.split(',')[0]) : Number(rest.split(',')[0]);
        this.off = Math.ceil(this.off / n) * n;
        continue;
      }
      if (/^\.(include|section|text|global|globl|error|warning|syntax|purgem|size|type)$/.test(word)) continue;
      const macro = this.macros.get(word.toLowerCase());
      if (!macro) throw new Error(`${at}:${i + 1}: instrucción desconocida ${word}`);
      this.expandMacro(word, macro, rest, at);
    }
  }

  /** Apunta una macro (`.macro`). */
  private define(head: string, body: readonly string[]): void {
    const name = /^\w+/.exec(head)?.[0] ?? '';
    // Los parámetros van separados por comas o por espacios, con valor por defecto.
    const params = splitArgs(head.slice(name.length).replace(/(\w)\s+(?=\w+(:|=|,|\s|$))/g, '$1,')).filter((p) => p !== '').map((p) => {
      const m = /^(\w+)(?::(\w+))?(?:=(.*))?$/.exec(p.trim());
      if (!m) throw new Error(`parámetro de macro raro: ${p}`);
      return { name: m[1] as string, def: m[3] ?? null, vararg: m[2] === 'vararg' };
    });
    this.macros.set(name.toLowerCase(), { params, body });
  }

  /** Ensambla una macro con sus argumentos puestos. */
  private expandMacro(name: string, m: GasMacro, rest: string, at: string): void {
    const values = new Map<string, string>();
    let pos = 0;
    // Entre dos operandos basta un espacio (el original se deja alguna coma).
    const args = splitArgs(rest.replace(/([\w)])\s+(?=[\w(])/g, '$1, '));
    for (let k = 0; k < args.length; k++) {
      const a = args[k] as string;
      const named = /^(\w+)\s*=(?!=)\s*([\s\S]*)$/.exec(a);
      if (named && m.params.some((p) => p.name === named[1])) {
        values.set(named[1] as string, named[2] as string);
        continue;
      }
      const p = m.params[pos];
      if (!p) throw new Error(`${at}: sobran argumentos en ${name} ${rest}`);
      if (p.vararg) {
        values.set(p.name, args.slice(k).join(', '));
        break;
      }
      values.set(p.name, a);
      pos++;
    }
    const id = String(this.counter++);
    const lines = m.body.map((l) => l.replace(/\\(@|\w+)/g, (whole, w: string) => {
      if (w === '@') return id;
      const p = m.params.find((x) => x.name === w);
      if (!p) return whole;
      const v = values.get(w);
      return v === undefined || v === '' ? p.def ?? '' : v;
    }));
    this.lines(lines, `${at} › ${name}`);
  }
}
