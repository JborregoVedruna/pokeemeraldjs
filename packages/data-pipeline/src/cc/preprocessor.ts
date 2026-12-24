import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { lex, type Hide, type Tok } from './lexer';

interface Macro {
  readonly params: readonly string[] | null;
  readonly variadic: boolean;
  readonly body: readonly Tok[];
}

/** ¿Viene la palabra de esa misma macro? (no se vuelve a expandir). */
const hidden = (h: Hide | undefined, name: string): boolean => {
  for (let x = h; x; x = x.next) if (x.name === name) return true;
  return false;
};
/** Las macros de las dos listas. */
const union = (a: Hide | undefined, b: Hide | undefined): Hide | undefined => {
  let out = b;
  for (let x = a; x; x = x.next) if (!hidden(out, x.name)) out = { name: x.name, next: out };
  return out;
};
/** Las macros que están en las dos listas. */
const intersect = (a: Hide | undefined, b: Hide | undefined): Hide | undefined => {
  let out: Hide | undefined;
  for (let x = a; x; x = x.next) if (hidden(b, x.name)) out = { name: x.name, next: out };
  return out;
};

/** Valor de un literal entero de C. */
export const parseInteger = (v: string): number => {
  const s = v.replace(/[uUlL]+$/, '');
  if (/^0[bB]/.test(s)) return parseInt(s.slice(2), 2);
  if (/^0\d/.test(s)) return parseInt(s, 8);
  return Number(s);
};
const ESC: Readonly<Record<string, number>> = { n: 10, t: 9, r: 13, '0': 0, '\\': 92, "'": 39, '"': 34 };
/** El número de un carácter de C. */
export const charValue = (v: string): number => (v[1] === '\\' ? (ESC[v[2] ?? ''] ?? 0) : v.charCodeAt(1));

/**
 * Preprocesador de C con lo que usa el decompilado: macros con argumentos, `__VA_ARGS__`, `__VA_OPT__`, `#`, `##`,
 * condicionales e includes. Las macros de las cabeceras se conservan entre ficheros (cada una se lee una vez); las de
 * un `.c` se olvidan al acabar con él.
 */
export class Preprocessor {
  readonly macros = new Map<string, Macro>();
  /** Macros que el decompilado no puede cambiar. */
  private readonly locked = new Set<string>();
  private readonly once = new Set<string>();
  private readonly cache = new Map<string, Tok[]>();
  private overlay: Map<string, Macro | undefined> | null = null;
  readonly missing = new Set<string>();
  /** Los enum del fuente, para los #if que los usan. */
  constant: (name: string) => number | undefined = () => undefined;

  constructor(private readonly root: string, private readonly includeDirs: readonly string[]) {}

  /** Pone un `#define` desde fuera. `lock`: el código no lo puede cambiar. */
  define(line: string, lock = true): void {
    const toks = lex(line, '<def>');
    this.directiveDefine(toks);
    if (lock && toks[0]) this.locked.add(toks[0].v);
  }

  /** Expande un fichero; `onHeader(true)` avisa al entrar en una cabecera compartida y `false` al salir. */
  run(file: string, emit: (t: Tok, shared: boolean) => void): void {
    this.overlay = new Map();
    this.file(resolve(this.root, file), emit, false);
    for (const [name, old] of this.overlay) {
      if (old) this.macros.set(name, old);
      else this.macros.delete(name);
    }
    this.overlay = null;
  }

  /** Las palabras de un fichero, leído una sola vez. */
  private tokens(path: string): Tok[] {
    let toks = this.cache.get(path);
    if (!toks) {
      toks = lex(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''), path.slice(this.root.length + 1));
      this.cache.set(path, toks);
    }
    return toks;
  }

  /** La ruta de un `#include`, o `null` si no está. */
  private resolve(name: string, from: string): string | null {
    for (const dir of [dirname(from), ...this.includeDirs.map((d) => join(this.root, d))]) {
      const p = join(dir, name);
      if (existsSync(p)) return p;
    }
    return null;
  }

  /** Pasa un fichero por el preprocesador y va dando sus palabras. */
  private file(path: string, emit: (t: Tok, shared: boolean) => void, shared: boolean): void {
    if (this.once.has(path)) return;
    const toks = this.tokens(path);
    // Una cabecera con guarda no depende de quién la incluye: se lee una sola vez y es de todos.
    const guarded = path.endsWith('.h') && toks[0]?.v === '#' && toks[1]?.v === 'ifndef' && toks[3]?.v === '#' && toks[4]?.v === 'define' && toks[5]?.v === toks[2]?.v;
    if (guarded) this.once.add(path);
    const mine = shared || guarded;
    const stack: { on: boolean; done: boolean; parent: boolean }[] = [];
    let on = true;
    let i = 0;
    let pending: Tok[] = [];
    const flush = (): void => {
      if (pending.length === 0) return;
      for (const t of this.expand(pending)) emit(t, mine);
      pending = [];
    };
    const savedOverlay = this.overlay;
    if (mine) this.overlay = null;
    while (i < toks.length) {
      const t = toks[i] as Tok;
      if (!(t.nl && t.v === '#')) {
        if (on) pending.push(t);
        i++;
        continue;
      }
      let j = i + 1;
      while (j < toks.length && !(toks[j] as Tok).nl) j++;
      const line = toks.slice(i + 1, j);
      i = j;
      const cmd = line[0]?.v;
      const rest = line.slice(1);
      if (cmd === 'if' || cmd === 'ifdef' || cmd === 'ifndef') {
        // Las directivas pueden caer dentro de la llamada a una macro (#if en medio de sus argumentos): se deja pendiente.
        const v: boolean = !on ? false : cmd === 'if' ? this.condition(rest) : this.macros.has(rest[0]?.v ?? '') === (cmd === 'ifdef');
        stack.push({ on: v, done: v, parent: on });
        on = on && v;
      } else if (cmd === 'elif') {
        const s = stack[stack.length - 1];
        if (!s) throw new Error(`#elif suelto en ${path}`);
        const v = s.parent && !s.done && this.condition(rest);
        s.on = v;
        s.done ||= v;
        on = s.parent && v;
      } else if (cmd === 'else') {
        const s = stack[stack.length - 1];
        if (!s) throw new Error(`#else suelto en ${path}`);
        s.on = !s.done;
        s.done = true;
        on = s.parent && s.on;
      } else if (cmd === 'endif') {
        const s = stack.pop();
        on = s ? s.parent : true;
      } else if (!on) continue;
      else if (cmd === 'define') {
        flush();
        this.directiveDefine(rest);
      } else if (cmd === 'undef') {
        flush();
        const name = rest[0]?.v ?? '';
        if (!this.locked.has(name)) {
          this.remember(name);
          this.macros.delete(name);
        }
      } else if (cmd === 'include') {
        flush();
        const first = rest[0];
        if (first?.t !== 's') continue;
        const target = this.resolve(first.v.slice(1, -1), path);
        if (!target) {
          // Las cabeceras que genera el make (mapas, encuentros…) no están: aquí no hacen falta.
          this.missing.add(first.v);
          continue;
        }
        this.file(target, emit, mine);
        if (mine) this.overlay = null;
        else this.overlay = savedOverlay;
      } else if (cmd === 'error') throw new Error(`#error en ${path}: ${rest.map((x) => x.v).join(' ')}`);
      if (pending.length > 4000) {
        // Se vacía en un punto seguro: fuera de cualquier paréntesis.
        let depth = 0;
        for (const p of pending) depth += p.v === '(' ? 1 : p.v === ')' ? -1 : 0;
        if (depth === 0 && !/^[A-Za-z_]/.test(pending[pending.length - 1]?.v ?? '')) flush();
      }
    }
    flush();
    this.overlay = savedOverlay;
  }

  /** Recuerda cómo era una macro antes de cambiarla, para deshacerlo. */
  private remember(name: string): void {
    if (this.overlay && !this.overlay.has(name)) this.overlay.set(name, this.macros.get(name));
  }

  /** Atiende un `#define` del código. */
  private directiveDefine(line: readonly Tok[]): void {
    const name = line[0];
    if (!name || this.locked.has(name.v)) return;
    let params: string[] | null = null;
    let variadic = false;
    let k = 1;
    if (line[1]?.v === '(' && !line[1].sp) {
      params = [];
      for (k = 2; line[k] && line[k]?.v !== ')'; k++) {
        const v = line[k]?.v ?? '';
        if (v === '...') {
          variadic = true;
          if (line[k - 1]?.t !== 'i') params.push('__VA_ARGS__');
        } else if (v !== ',') params.push(v);
      }
      k++;
    }
    this.remember(name.v);
    this.macros.set(name.v, { params, variadic, body: line.slice(k) });
  }

  /** Expansión completa de una lista de tokens. */
  expand(input: readonly Tok[]): Tok[] {
    const out: Tok[] = [];
    // Pila con lo que falta, del revés.
    const work = input.slice().reverse();
    while (work.length > 0) {
      const t = work.pop() as Tok;
      const m = t.t === 'i' ? this.macros.get(t.v) : undefined;
      if (!m || hidden(t.hide, t.v)) {
        out.push(t);
        continue;
      }
      if (!m.params) {
        const body = this.substitute(m, [], { name: t.v, next: t.hide }, t);
        for (let k = body.length - 1; k >= 0; k--) work.push(body[k] as Tok);
        continue;
      }
      if (work[work.length - 1]?.v !== '(') {
        out.push(t);
        continue;
      }
      work.pop();
      const args: Tok[][] = [[]];
      let depth = 0;
      let close: Tok | undefined;
      while (work.length > 0) {
        const x = work.pop() as Tok;
        if (depth === 0 && x.v === ')' && x.t === 'p') {
          close = x;
          break;
        }
        if (x.t === 'p') depth += x.v === '(' ? 1 : x.v === ')' ? -1 : 0;
        if (depth === 0 && x.v === ',' && x.t === 'p' && !(m.variadic && args.length >= m.params.length)) args.push([]);
        else (args[args.length - 1] as Tok[]).push(x);
      }
      if (!close) throw new Error(`Macro ${t.v} sin cerrar en ${t.at ?? '?'}`);
      if (m.params.length === 0) args.length = 0;
      const body = this.substitute(m, args, { name: t.v, next: intersect(t.hide, close.hide) }, t);
      for (let k = body.length - 1; k >= 0; k--) work.push(body[k] as Tok);
    }
    // Como en GCC, al acabar una pasada solo quedan vetados los nombres que se encontraron dentro de su propia macro;
    // lo demás se puede expandir en la siguiente (los RECURSIVELY(R_FOR_EACH(…)) de metaprogram.h dependen de ello).
    return out.map((t) => (t.hide ? { ...t, hide: hidden(t.hide, t.v) ? { name: t.v, next: undefined } : undefined } : t));
  }

  /** El cuerpo de una macro con sus argumentos, `#` y `##` hechos. */
  private substitute(m: Macro, args: readonly Tok[][], hide: Hide, call: Tok): Tok[] {
    const params = m.params ?? [];
    const index = new Map(params.map((p, i) => [p, i]));
    const vaIndex = m.variadic ? params.length - 1 : -1;
    const expanded: (Tok[] | undefined)[] = [];
    const argOf = (i: number): Tok[] => (expanded[i] ??= this.expand(args[i] ?? []));
    const run = (body: readonly Tok[]): Tok[] => {
      const out: Tok[] = [];
      let paste = false;
      const add = (toks: readonly Tok[]): void => {
        if (paste) {
          paste = false;
          const prev = out[out.length - 1];
          const first = toks[0];
          if (prev && first) {
            out.pop();
            const joined = lex(prev.v + first.v, call.at ?? '');
            for (const j of joined) out.push({ ...j, nl: false, sp: prev.sp, hide: intersect(prev.hide, first.hide) });
            out.push(...toks.slice(1));
            return;
          }
        }
        out.push(...toks);
      };
      for (let i = 0; i < body.length; i++) {
        const t = body[i] as Tok;
        const next = body[i + 1];
        if (t.v === '#' && t.t === 'p' && params.length > 0 && next && index.has(next.v)) {
          const text = (args[index.get(next.v) as number] ?? []).map((x, k) => (k > 0 && x.sp ? ' ' : '') + x.v).join('');
          add([{ t: 's', v: JSON.stringify(text), nl: false, sp: t.sp }]);
          i++;
          continue;
        }
        if (t.v === '##' && t.t === 'p') {
          // `, ##__VA_ARGS__`: la coma desaparece si no hay argumentos.
          if (next && index.get(next.v) === vaIndex && vaIndex >= 0 && out[out.length - 1]?.v === ',') {
            if ((args[vaIndex] ?? []).length === 0) out.pop();
            else add(argOf(vaIndex));
            i++;
            continue;
          }
          if (out.length > 0) paste = true;
          continue;
        }
        if (t.v === '__VA_OPT__' && next?.v === '(') {
          let depth = 0;
          let j = i + 1;
          for (; j < body.length; j++) {
            const v = body[j]?.v;
            if (v === '(') depth++;
            else if (v === ')' && --depth === 0) break;
          }
          if (vaIndex >= 0 && argOf(vaIndex).length > 0) add(run(body.slice(i + 2, j)));
          i = j;
          continue;
        }
        const p = t.t === 'i' ? index.get(t.v) : undefined;
        if (p !== undefined) {
          const raw = paste || (next?.v === '##' && next.t === 'p');
          const toks = raw ? args[p] ?? [] : argOf(p);
          if (toks.length === 0 && next?.v === '##') {
            // Argumento vacío pegado a algo: queda solo lo otro.
            i++;
            continue;
          }
          if (toks.length === 0) paste = false;
          else add(toks.map((x, k) => (k === 0 ? { ...x, nl: false, sp: t.sp } : x)));
          continue;
        }
        add([t]);
      }
      return out;
    };
    return run(m.body).map((t) => ({ ...t, nl: false, at: call.at ?? '', hide: union(hide, t.hide) }));
  }

  /** Condición de un #if. */
  private condition(line: readonly Tok[]): boolean {
    const toks: Tok[] = [];
    for (let i = 0; i < line.length; i++) {
      const t = line[i] as Tok;
      if (t.v !== 'defined') {
        toks.push(t);
        continue;
      }
      const paren = line[i + 1]?.v === '(';
      const name = line[i + (paren ? 2 : 1)]?.v ?? '';
      toks.push({ t: 'n', v: this.macros.has(name) ? '1' : '0', nl: false, sp: true });
      i += paren ? 3 : 1;
    }
    const e = this.expand(toks);
    let k = 0;
    const PREC: Readonly<Record<string, number>> = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
    const unary = (): number => {
      const t = e[k++];
      if (!t) return 0;
      if (t.v === '(') {
        const v = ternary();
        k++;
        return v;
      }
      if (t.v === '!') return unary() ? 0 : 1;
      if (t.v === '-') return -unary();
      if (t.v === '+') return unary();
      if (t.v === '~') return ~unary();
      if (t.t === 'n') return parseInteger(t.v);
      if (t.t === 'c') return charValue(t.v);
      if (t.t === 'i') return this.constant(t.v) ?? 0;
      return 0;
    };
    const binary = (min: number): number => {
      let a = unary();
      for (;;) {
        const op = e[k]?.v ?? '';
        const p = PREC[op];
        if (p === undefined || p < min) return a;
        k++;
        const b = binary(p + 1);
        a = op === '||' ? Number(!!a || !!b) : op === '&&' ? Number(!!a && !!b) : op === '|' ? a | b : op === '^' ? a ^ b : op === '&' ? a & b : op === '==' ? Number(a === b) : op === '!=' ? Number(a !== b)
          : op === '<' ? Number(a < b) : op === '>' ? Number(a > b) : op === '<=' ? Number(a <= b) : op === '>=' ? Number(a >= b) : op === '<<' ? a << b : op === '>>' ? a >> b : op === '+' ? a + b : op === '-' ? a - b
            : op === '*' ? a * b : op === '/' ? Math.trunc(a / b) : a % b;
      }
    };
    const ternary = (): number => {
      const c = binary(1);
      if (e[k]?.v !== '?') return c;
      k++;
      const a = ternary();
      k++;
      const b = ternary();
      return c ? a : b;
    };
    return ternary() !== 0;
  }
}
