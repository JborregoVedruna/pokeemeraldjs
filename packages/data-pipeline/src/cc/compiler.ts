import { lex, type Tok } from './lexer';
import { Parser, type ParserHost } from './parser';
import { Preprocessor } from './preprocessor';
import {
  F32, F64, S16, S32, S64, Scope, U32, U64, U8, VOID, alignOf, sizeOf,
  type CType, type Expr, type FuncType, type GlobalFunc, type GlobalVar, type Init, type InitList, type LocalVar, type Member, type Stmt, type StructType,
} from './types';

/** Valor de una expresión: su JavaScript, su tipo y, si se sabe, cuánto vale. */
interface Val { readonly c: string; readonly t: CType; readonly v?: number; /** Booleano de JS. */ readonly b?: boolean }
/** Dirección: una parte que se calcula y un desplazamiento fijo. */
interface Addr { readonly b: string; readonly o: number }
type Place =
  | { readonly k: 'js'; readonly name: string; readonly t: CType }
  | { readonly k: 'mem'; readonly a: Addr; readonly t: CType; readonly bit?: { readonly shift: number; readonly width: number } };

export interface CompilerOptions {
  readonly root: string;
  readonly includeDirs: readonly string[];
  /** Un gráfico (`INCGFX`, `INCBIN`): sus bytes ya descomprimidos. */
  readonly resource: (args: readonly string[]) => Uint8Array;
  /** Funciones que pone el motor (no se compilan aunque estén en el fuente). */
  readonly hosted: ReadonlySet<string>;
  /** Variables que rellena el motor: se reservan a cero. */
  readonly blank: ReadonlySet<string>;
  /** Dónde empiezan las variables y los datos fijos. */
  readonly rwBase: number;
  readonly roBase: number;
}

/** ¿Es un entero? */
const isInt = (t: CType): boolean => t.k === 'int';
/** ¿Es un puntero? */
const isPtr = (t: CType): boolean => t.k === 'ptr';
/** El tipo con el que se calcula: lo más pequeño que un `int` pasa a `int`. */
const promote = (t: CType): CType => (t.k === 'int' ? (t.size < 4 ? S32 : t) : t.k === 'float' ? t : U32);
/** El tipo común de una operación entre dos (usual arithmetic conversions). */
const common = (a: CType, b: CType): CType => {
  if (a.k === 'float' || b.k === 'float') return (a.k === 'float' && a.size === 8) || (b.k === 'float' && b.size === 8) ? F64 : F32;
  const x = promote(a);
  const y = promote(b);
  if (x.k !== 'int' || y.k !== 'int') return U32;
  if (x.size === 8 || y.size === 8) return (x.size === 8 && !x.signed) || (y.size === 8 && !y.signed) ? U64 : S64;
  return x.signed && y.signed ? S32 : U32;
};
/** `from` cabe siempre en `to`. */
const fits = (from: CType, to: CType): boolean => {
  if (from.k === 'ptr' && to.k === 'ptr') return true;
  if (from.k === 'ptr' && to.k === 'int' && to.size === 4) return true;
  if (from.k !== 'int' || to.k !== 'int' || to.bool) return from.k === 'int' && to.k === 'int' && !!from.bool;
  if (from.bool) return true;
  if (from.signed === to.signed) return from.size <= to.size;
  return !from.signed && from.size < to.size;
};
/** El número recortado a lo que cabe en ese tipo. */
const wrap = (v: number, t: CType): number => {
  if (t.k === 'ptr') return v >>> 0;
  if (t.k === 'float') return t.size === 4 ? Math.fround(v) : v;
  if (t.k !== 'int') return v;
  const n = Math.trunc(v);
  if (t.bool) return v ? 1 : 0;
  if (t.size === 8) return n;
  if (t.size === 4) return t.signed ? n | 0 : n >>> 0;
  if (t.size === 2) return t.signed ? (n << 16) >> 16 : n & 0xffff;
  return t.signed ? (n << 24) >> 24 : n & 0xff;
};
/** El código que recorta un valor a lo que cabe en ese tipo. */
const wrapCode = (c: string, t: CType): string => {
  if (t.k === 'ptr') return `(${c}|0)`;
  if (t.k === 'float') return t.size === 4 ? `Math.fround(${c})` : c;
  if (t.k !== 'int') return c;
  if (t.bool) return `(${c}?1:0)`;
  if (t.size === 8) return `Math.trunc(${c})`;
  if (t.size === 4) return t.signed ? `(${c}|0)` : `(${c}>>>0)`;
  if (t.size === 2) return t.signed ? `(${c}<<16>>16)` : `(${c}&65535)`;
  return t.signed ? `(${c}<<24>>24)` : `(${c}&255)`;
};
/** La vista de memoria con la que se lee ese tipo. */
const view = (t: CType): string => (t.k === 'float' ? (t.size === 4 ? 'F32' : 'F64') : t.k === 'int' ? `${t.signed ? 'S' : 'U'}${t.size * 8}` : 'S32');
const SHIFT: Readonly<Record<string, string>> = { S8: '', U8: '', S16: '>>1', U16: '>>1', S32: '>>2', U32: '>>2', F32: '>>2', F64: '>>3' };
/** El código de una dirección. */
const addrCode = (a: Addr): string => (a.b === '' ? String(a.o) : a.o === 0 ? a.b : `(${a.b}+${a.o})`);
/** El código que lee o escribe ahí un valor de ese tipo. */
const access = (a: Addr, t: CType): string => {
  const w = view(t);
  if (w === 'S64' || w === 'U64') return `L64[${addrCode(a)}]`;
  if (a.b === '') return `${w}[${a.o >> (SHIFT[w] ? Number(SHIFT[w]?.slice(2)) : 0)}]`;
  return `${w}[${addrCode(a)}${SHIFT[w] ?? ''}]`;
};

/**
 * Compilador de C a JavaScript para el código del decompilado: la memoria es un único bloque de bytes (como en el GBA:
 * los punteros son números y las variables tienen su dirección), así que las conversiones, uniones y trucos del original
 * funcionan igual. Solo se compila lo que hace falta: cada función o tabla se genera la primera vez que alguien la usa.
 */
export class Compiler implements ParserHost {
  readonly pp: Preprocessor;
  readonly shared = new Scope(null);
  private readonly vars = new Map<string, GlobalVar>();
  private readonly funcs = new Map<string, GlobalFunc>();
  private readonly symbolAddr = new Map<string, number>();
  private readonly queue: (() => void)[] = [];
  private readonly out: string[] = [];
  private readonly table: string[] = ['null'];
  /** Funciones sin cuerpo que se usan, y datos sin definición. */
  readonly externFuncs = new Set<string>();
  readonly externVars = new Set<string>();
  /** Bytes iniciales de la memoria. */
  readonly image: Uint8Array;
  /** Tamaño de cada gráfico, por dirección. */
  /** Fichero del original de cada función generada. */
  readonly sources = new Map<string, string>();
  /** Quién llama a cada función. */
  readonly callers = new Map<string, Set<string>>();
  readonly resources = new Map<number, number>();
  private rw: number;
  private ro: number;
  private units = 0;
  private readonly strings = new Map<string, number>();
  private readonly resourceCache = new Map<string, Uint8Array>();

  // Función que se está generando.
  private fn: { name: string; ret: CType; temps: number; frame: number; labels: Set<string>; retAddr: number } | null = null;

  constructor(private readonly opts: CompilerOptions) {
    this.pp = new Preprocessor(opts.root, opts.includeDirs);
    this.image = new Uint8Array(24 * 1024 * 1024);
    this.rw = opts.rwBase;
    this.ro = opts.roBase;
  }

  /** Dónde acaba la memoria que se puede escribir. */
  get rwEnd(): number { return this.rw; }
  /** Dónde acaba la memoria de solo lectura. */
  get roEnd(): number { return this.ro; }

  // ---------------------------------------------------------------- unidades

  /** Declaraciones que el original toma de las cabeceras del compilador. */
  prelude(text: string): void {
    const p = new Parser(this, this.pp.expand(lex(text, '<prelude>')), this.shared);
    while (!p.done) p.external();
  }

  /** Lee un fichero .c: apunta sus declaraciones. */
  unit(file: string): void {
    this.units++;
    const unitScope = new Scope(this.shared);
    let toks: Tok[] = [];
    let shared = false;
    const flush = (): void => {
      if (toks.length === 0) return;
      const p = new Parser(this, toks, shared ? this.shared : unitScope);
      while (!p.done) p.external();
      toks = [];
    };
    this.pp.run(file, (t, isShared) => {
      if (isShared !== shared) {
        flush();
        shared = isShared;
      }
      toks.push(t);
      // Se lee cada declaración en cuanto acaba.
    });
    flush();
  }

  /** Apunta una variable, o devuelve la que ya hay si no es `static`. */
  linkVar(name: string, type: CType, isStatic: boolean, scope: Scope): GlobalVar {
    if (!isStatic || this.opts.blank.has(name)) {
      let v = this.vars.get(name);
      if (!v) {
        v = { kind: 'var', name, type, init: null, defined: false, scope: null, addr: -1, ro: false, align: 0 };
        this.vars.set(name, v);
      } else if (v.type.k === 'array' && type.k === 'array' ? v.type.n <= 0 && type.n > 0 : v.type.k !== type.k) v.type = type;
      scope.ids.set(name, v);
      return v;
    }
    const old = scope.ids.get(name);
    if (old?.kind === 'var') {
      if (old.type.k === 'array' && old.type.n < 0) old.type = type;
      return old;
    }
    const v: GlobalVar = { kind: 'var', name, type, init: null, defined: false, scope: null, addr: -1, ro: false, align: 0 };
    scope.ids.set(name, v);
    return v;
  }

  /** La variable o la función global con ese nombre. */
  lookup(name: string): GlobalVar | GlobalFunc | undefined { return this.vars.get(name) ?? this.funcs.get(name); }

  /** Apunta una función, o devuelve la que ya hay si no es `static`. */
  linkFunc(name: string, type: CType, isStatic: boolean, scope: Scope): GlobalFunc {
    const ft = type as FuncType;
    const old = isStatic ? scope.ids.get(name) : this.funcs.get(name);
    if (old?.kind === 'func') {
      scope.ids.set(name, old);
      return old;
    }
    const shared = scope === this.shared;
    const f: GlobalFunc = { kind: 'func', name, js: isStatic && !shared ? `f_${name}_${this.units}` : `f_${name}`, type: ft, body: null, scope: null, id: 0, queued: false };
    scope.ids.set(name, f);
    if (!isStatic) this.funcs.set(name, f);
    return f;
  }

  /** Dirección de un nombre del ensamblador (los scripts). */
  defineSymbol(name: string, addr: number): void { this.symbolAddr.set(name, addr); }

  /** Reserva sitio para unos bytes fijos. */
  allocBytes(bytes: Uint8Array, align = 4): number {
    const at = this.reserve(bytes.length, align, true);
    this.image.set(bytes, at);
    return at;
  }

  /** Reserva memoria y devuelve su dirección. */
  private reserve(size: number, align: number, ro: boolean): number {
    const at = Math.ceil((ro ? this.ro : this.rw) / align) * align;
    if (ro) this.ro = at + size;
    else this.rw = at + size;
    if (!ro && this.rw > this.opts.roBase) throw new Error('No caben las variables');
    if (this.ro > this.image.length) throw new Error('No caben los datos');
    return at;
  }

  // ---------------------------------------------------------------- nombres

  /** La dirección de una variable; la coloca la primera vez que se usa. */
  private varAddr(v: GlobalVar): number {
    if (v.addr >= 0) return v.addr;
    const known = this.symbolAddr.get(v.name);
    if (known !== undefined) return known;
    const blank = this.opts.blank.has(v.name);
    if (!v.defined && !blank) {
      this.externVars.add(v.name);
      return 0;
    }
    if (blank) v.init = null;
    let init: Init | null = null;
    if (v.init) init = new Parser(this, v.init, v.scope ?? this.shared).init();
    if (v.type.k === 'array' && v.type.n < 0) v.type = { ...v.type, n: init ? this.initLength(v.type, init) : 0 };
    if (!init) v.ro = false;
    v.addr = this.reserve(sizeOf(v.type), Math.max(4, v.align, alignOf(v.type)), v.ro);
    if (init) {
      const at = v.addr;
      const type = v.type;
      const i = init;
      this.queue.push(() => this.writeInit(type, i, at, v.name));
    }
    return v.addr;
  }

  /** El número de una función en la tabla de punteros. */
  private funcId(f: GlobalFunc): number {
    if (f.id === 0) {
      f.id = this.table.length;
      this.table.push(this.use(f));
    }
    return f.id;
  }

  /** Nombre en JS de una función, pidiendo que se genere. */
  private use(f: GlobalFunc): string {
    if (this.fn) (this.callers.get(f.name) ?? this.callers.set(f.name, new Set()).get(f.name))?.add(this.fn.name);
    if (this.opts.hosted.has(f.name) || !f.body) {
      this.externFuncs.add(f.name);
      return `H.${f.name}`;
    }
    if (!f.queued) {
      f.queued = true;
      this.queue.push(() => this.genFunction(f));
    }
    return f.js;
  }

  // ---------------------------------------------------------------- constantes y datos

  /** El valor de una expresión constante. Falla si no lo es. */
  constant(e: Expr): number {
    const v = this.val(e);
    if (v.v === undefined) throw new Error(`No es constante: ${v.c}`);
    return v.v;
  }

  /** El tipo de una expresión. */
  typeOf(e: Expr): CType { return this.val(e, true).t; }

  /** Los datos de un fichero incluido (INCBIN), leídos una sola vez. */
  private resource(args: readonly string[]): Uint8Array {
    const key = args.join('|');
    let r = this.resourceCache.get(key);
    if (!r) {
      r = this.opts.resource(args);
      this.resourceCache.set(key, r);
    }
    return r;
  }

  /** Cuántos elementos tiene un array sin tamaño, por lo que se le pone. */
  initLength(t: CType, init: Init): number {
    if (t.k !== 'array') return 0;
    if (init.k === 'str') return this.bytesOf(init.v).length;
    if (init.k === 'res') return Math.ceil(this.resource(init.args).length / sizeOf(t.of));
    if (init.k === 'comp') return init.t.k === 'array' ? init.t.n : 0;
    if (init.k !== 'list') return 0;
    if (init.items.length === 1 && init.items[0]?.v.k === 'res') return this.initLength(t, init.items[0].v);
    if (init.items.length === 1 && init.items[0]?.v.k === 'str' && t.of.k === 'int') return this.initLength(t, init.items[0].v);
    let n = 0;
    this.eachInit({ ...t, n: 1 << 28 }, init, 0, (off, type) => {
      n = Math.max(n, Math.floor((off + Math.max(1, sizeOf(type)) - 1) / sizeOf(t.of)) + 1);
    }, (i) => { n = Math.max(n, i + 1); });
    return n;
  }

  /** Los bytes de una cadena de C. */
  private bytesOf(s: string): number[] {
    const out: number[] = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\\') {
        i++;
        const c = s[i] ?? '';
        out.push(c === 'n' ? 10 : c === 't' ? 9 : c === '0' ? 0 : c.charCodeAt(0));
      } else out.push(s.charCodeAt(i) & 0xff);
    }
    out.push(0);
    return out;
  }

  /** La dirección de una cadena; las iguales comparten sitio. */
  private stringAddr(s: string): number {
    let a = this.strings.get(s);
    if (a === undefined) {
      a = this.allocBytes(Uint8Array.from(this.bytesOf(s)), 1);
      this.strings.set(s, a);
    }
    return a;
  }

  /** Recorre un inicializador: `leaf` recibe cada valor simple con su sitio. */
  private eachInit(
    type: CType, init: Init, off: number,
    leaf: (off: number, t: CType, e: Expr, bit?: { shift: number; width: number }) => void,
    index: (i: number) => void = () => undefined,
  ): void {
    const scalar = (t: CType): boolean => t.k !== 'array' && t.k !== 'struct';
    if (init.k !== 'list') {
      if (type.k === 'array' && init.k === 'comp') {
        this.eachInit(type, init.init, off, leaf);
        return;
      }
      leaf(off, type, init);
      return;
    }
    if (scalar(type)) {
      const first = init.items[0];
      if (first) this.eachInit(type, first.v, off, leaf);
      return;
    }
    if (type.k === 'array' && init.items.length === 1 && init.items[0]?.des.length === 0 && (init.items[0].v.k === 'res' || (init.items[0].v.k === 'str' && type.of.k === 'int'))) {
      leaf(off, type, init.items[0].v);
      return;
    }
    // Un cursor sobre los elementos, que baja a los agregados cuando faltan llaves.
    const list = init as InitList;
    let k = 0;
    const slots = (t: CType): number => (t.k === 'array' ? t.n : t.k === 'struct' ? (t.union ? Math.min(1, t.members.length) : this.fields(t).length) : 1);
    const place = (t: CType, i: number): { t: CType; off: number; bit?: Member['bit'] } => {
      if (t.k === 'array') return { t: t.of, off: i * sizeOf(t.of) };
      const m = this.fields(t as StructType)[i] as Member;
      return { t: m.type, off: m.off, bit: m.bit };
    };
    const fill = (t: CType, base: number, nested: boolean): void => {
      let i = 0;
      while (k < list.items.length) {
        const item = list.items[k] as InitList['items'][number];
        if (item.des.length > 0) {
          if (nested) return;
          const des = item.des;
          const go = (tt: CType, b: number, d: number): void => {
            const x = des[d];
            if (!x) {
              this.eachInit(tt, item.v, b, leaf);
              return;
            }
            if ('f' in x) {
              const m = this.member(tt, x.f);
              if (d === des.length - 1 && m.bit) leaf(b + m.off, m.type, item.v as Expr, m.bit);
              else go(m.type, b + m.off, d + 1);
              if (d === 0) i = this.fieldAfter(tt as StructType, x.f);
            } else {
              const el = (tt as { of: CType }).of;
              for (let n = x.from; n <= x.to; n++) go(el, b + n * sizeOf(el), d + 1);
              if (d === 0) {
                i = x.to + 1;
                index(x.to);
              }
            }
          };
          go(t, base, 0);
          k++;
          continue;
        }
        if (i >= slots(t)) {
          if (!nested) k = list.items.length;
          return;
        }
        const p = place(t, i);
        if (!nested && t.k === 'array') index(i);
        i++;
        if (item.v.k === 'list' || scalar(p.t) || (p.t.k === 'array' && (item.v.k === 'str' || item.v.k === 'res')) || (p.t.k === 'struct' && this.typeOf(item.v as Expr).k === 'struct')) {
          if (p.bit) leaf(base + p.off, p.t, item.v as Expr, p.bit);
          else this.eachInit(p.t, item.v, base + p.off, leaf);
          k++;
        } else fill(p.t, base + p.off, true);
      }
    };
    fill(type, off, false);
  }

  /** Campos que se rellenan por orden (los de una unión anónima cuentan como uno). */
  private fields(t: StructType): Member[] {
    const out: Member[] = [];
    let skipTo = 0;
    for (const m of t.members) {
      if (skipTo > 0) {
        skipTo--;
        continue;
      }
      out.push(m);
      if (m.name === '' && m.type.k === 'struct') skipTo = m.type.members.filter((x) => x.name).length;
    }
    return out;
  }
  /** El campo que sigue a otro en un `struct`. */
  private fieldAfter(t: StructType, name: string): number {
    const fs = this.fields(t);
    return fs.findIndex((m) => m.name === name || (m.name === '' && m.type.k === 'struct' && m.type.members.some((x) => x.name === name))) + 1;
  }

  /** Escribe en memoria el valor inicial de una variable. */
  private writeInit(type: CType, init: Init, at: number, name: string): void {
    try {
      this.eachInit(type, init, at, (off, t, e, bit) => this.writeConst(off, t, e, bit));
    } catch (err) {
      throw new Error(`${name}: ${(err as Error).message}`);
    }
  }

  /** Escribe en memoria una constante, quizá solo unos bits. */
  private writeConst(off: number, t: CType, e: Expr, bit?: { shift: number; width: number }): void {
    const img = new DataView(this.image.buffer);
    if (t.k === 'array') {
      if (e.k === 'str') this.image.set(this.bytesOf(e.v).slice(0, t.n), off);
      else if (e.k === 'res') {
        const r = this.resource(e.args);
        this.image.set(r.subarray(0, sizeOf(t)), off);
        this.resources.set(off, r.length);
      } else throw new Error('array raro');
      return;
    }
    if (t.k === 'struct') {
      if (e.k === 'comp') {
        this.writeInit(t, e.init, off, t.tag);
        return;
      }
      const v = this.val(e);
      const from = Number(v.c);
      if (!Number.isInteger(from)) throw new Error('struct que no es constante');
      this.settle();
      this.image.copyWithin(off, from, from + sizeOf(t));
      return;
    }
    const v = this.conv(this.val(e), t);
    if (v.v === undefined) throw new Error(`no es constante: ${v.c}`);
    if (bit) {
      const size = sizeOf(t);
      const old = size === 1 ? img.getUint8(off) : size === 2 ? img.getUint16(off, true) : img.getUint32(off, true);
      const mask = (bit.width === 32 ? 0xffffffff : (1 << bit.width) - 1) >>> 0;
      const next = ((old & ~((mask << bit.shift) >>> 0)) | (((v.v & mask) >>> 0) << bit.shift)) >>> 0;
      if (size === 1) img.setUint8(off, next);
      else if (size === 2) img.setUint16(off, next, true);
      else img.setUint32(off, next, true);
      return;
    }
    if (t.k === 'float') {
      if (t.size === 4) img.setFloat32(off, v.v, true);
      else img.setFloat64(off, v.v, true);
      return;
    }
    const size = sizeOf(t);
    if (size === 1) img.setUint8(off, v.v);
    else if (size === 2) img.setUint16(off, v.v, true);
    else img.setUint32(off, v.v >>> 0, true);
  }

  /** Genera todo lo pendiente. */
  settle(): void {
    while (this.queue.length > 0) (this.queue.pop() as () => void)();
  }

  // ---------------------------------------------------------------- expresiones

  /** El campo de un `struct`. Falla si no existe. */
  private member(t: CType, name: string): Member {
    if (t.k !== 'struct') throw new Error(`.${name} de algo que no es un struct (${t.k})`);
    const m = t.members.find((x) => x.name === name);
    if (!m) throw new Error(`${t.tag} no tiene .${name}`);
    return m;
  }

  /** El código de un valor como número. */
  private num(v: Val): string { return v.v !== undefined ? this.literal(v.v) : v.b ? `(${v.c}?1:0)` : v.c; }
  /** Un número escrito en código. */
  private literal(v: number): string { return v < 0 || Object.is(v, -0) ? `(${v})` : String(v); }
  /** El código de un valor como condición. */
  private cond(v: Val): string { return v.v !== undefined ? (v.v ? 'true' : 'false') : v.c; }
  /** Un valor constante de ese tipo. */
  private of(v: number, t: CType): Val {
    const w = wrap(v, t);
    return { c: String(w), t, v: w };
  }

  /** Un valor convertido a otro tipo. */
  private conv(x: Val, to: CType): Val {
    if (to.k === 'void' || to.k === 'struct' || to.k === 'array' || to.k === 'func') return { c: x.c, t: to };
    const from = x.t;
    if (x.v !== undefined) return this.of(x.v, to);
    if (x.b) return to.k === 'int' && to.bool ? { c: this.num(x), t: to } : { c: this.num(x), t: to };
    if (from.k === 'float' && to.k === 'float') return to.size < from.size ? { c: `Math.fround(${x.c})`, t: to } : { c: x.c, t: to };
    if (from.k === 'float' && to.k === 'int' && !to.bool && to.size < 8) return { c: to.size === 4 && to.signed ? `(${x.c}|0)` : wrapCode(`(${x.c}|0)`, to), t: to };
    if (from.k === 'int' && to.k === 'float') return { c: x.c, t: to };
    if (fits(from, to)) return { c: x.c, t: to };
    if (from.k === 'int' && to.k === 'int' && from.size === 8 && to.size === 4) return { c: wrapCode(x.c, to), t: to };
    if (from.k === 'int' && to.k === 'int' && to.size === 8) return { c: x.c, t: to };
    return { c: wrapCode(x.c, to), t: to };
  }

  /** Array → puntero a su primer elemento; función → su número. */
  private decay(x: Val): Val {
    if (x.t.k === 'array') return { ...x, t: { k: 'ptr', to: x.t.of } };
    return x;
  }

  /** El nombre de una variable temporal nueva. */
  private temp(): string {
    if (!this.fn) return 't0';
    return `$${this.fn.temps++}`;
  }

  /** Dónde se guarda lo que nombra una expresión. */
  private place(e: Expr): Place {
    if (e.k === 'id') {
      const s = e.s;
      if (s.kind === 'local') {
        if (s.taken || s.type.k === 'struct' || s.type.k === 'array') return { k: 'mem', a: { b: 'fp', o: this.localOff(s) }, t: s.type };
        return { k: 'js', name: s.js, t: s.type };
      }
      if (s.kind === 'var') return { k: 'mem', a: { b: '', o: this.varAddr(s) }, t: s.type };
      throw new Error(`${e.n} no es una variable`);
    }
    if (e.k === 'un' && e.op === '*') {
      const p = this.pointer(e.e);
      if (p.t.k === 'func') return { k: 'mem', a: p.a, t: p.t };
      return { k: 'mem', a: p.a, t: p.t };
    }
    if (e.k === 'mem') {
      const p = this.place(e.e);
      if (p.k !== 'mem') throw new Error(`.${e.n} de una variable suelta`);
      const m = this.member(p.t, e.n);
      return { k: 'mem', a: { b: p.a.b, o: p.a.o + m.off }, t: m.type, ...(m.bit ? { bit: m.bit } : {}) };
    }
    if (e.k === 'comp') {
      if (!this.fn) {
        const at = this.reserve(sizeOf(e.t), Math.max(4, alignOf(e.t)), true);
        this.queue.push(() => this.writeInit(e.t, e.init, at, 'literal'));
        return { k: 'mem', a: { b: '', o: at }, t: e.t };
      }
      const off = this.stack(sizeOf(e.t), alignOf(e.t));
      const code = this.localInit(e.t, e.init, off);
      const t = this.temp();
      return { k: 'mem', a: { b: `(${code.map((c) => `${c},`).join('')}${t}=fp+${off})`, o: 0 }, t: e.t };
    }
    if (e.k === 'str') return { k: 'mem', a: { b: '', o: this.stringAddr(e.v) }, t: { k: 'array', of: U8, n: this.bytesOf(e.v).length } };
    // Un struct como valor (devuelto por una función, elegido con ?:…).
    const v = this.val(e);
    if (v.t.k === 'struct') return { k: 'mem', a: v.v !== undefined ? { b: '', o: v.v } : { b: `(${v.c})`, o: 0 }, t: v.t };
    throw new Error(`No se puede asignar a ${e.k}`);
  }

  /** Dirección a la que apunta una expresión, y el tipo de lo que hay. */
  private pointer(e: Expr): { a: Addr; t: CType } {
    if (e.k === 'bin' && (e.op === '+' || e.op === '-')) {
      const ta = this.typeOf(e.a);
      const tb = this.typeOf(e.b);
      const aPtr = ta.k === 'ptr' || ta.k === 'array';
      const bPtr = tb.k === 'ptr' || tb.k === 'array';
      if (aPtr !== bPtr) {
        const p = this.pointer(aPtr ? e.a : e.b);
        const i = this.val(aPtr ? e.b : e.a);
        const size = p.t.k === 'void' || p.t.k === 'func' ? 1 : sizeOf(p.t);
        if (i.v !== undefined) return { a: { b: p.a.b, o: p.a.o + (e.op === '+' ? i.v : -i.v) * size }, t: p.t };
        const ic = this.num(i);
        const scaled = size === 1 ? ic : (size & (size - 1)) === 0 ? `(${ic}<<${Math.log2(size)})` : `Math.imul(${ic},${size})`;
        const b = p.a.b === '' ? (e.op === '+' ? scaled : `(-${scaled})`) : `(${p.a.b}${e.op}${scaled})`;
        return { a: { b, o: p.a.o }, t: p.t };
      }
    }
    if (e.k === 'un' && e.op === '&') {
      if (e.e.k === 'id' && e.e.s.kind === 'func') return { a: { b: '', o: this.funcId(e.e.s) }, t: e.e.s.type };
      const p = this.place(e.e);
      if (p.k !== 'mem') throw new Error('& de una variable suelta');
      return { a: p.a, t: p.t };
    }
    const v = this.val(e);
    if (v.t.k === 'func') return { a: { b: '', o: v.v ?? 0 }, t: v.t };
    const t = v.t.k === 'ptr' ? v.t.to : v.t.k === 'array' ? v.t.of : null;
    if (!t) throw new Error(`* de algo que no es un puntero (${v.t.k})`);
    return { a: v.v !== undefined ? { b: '', o: v.v } : { b: v.c, o: 0 }, t };
  }

  /** Lee lo que hay en un sitio. */
  private load(p: Place): Val {
    if (p.k === 'js') return { c: p.name, t: p.t };
    if (p.t.k === 'array' || p.t.k === 'struct') return p.a.b === '' ? { c: String(p.a.o), t: p.t, v: p.a.o } : { c: addrCode(p.a), t: p.t };
    if (p.t.k === 'func') return p.a.b === '' ? { c: String(p.a.o), t: p.t, v: p.a.o } : { c: addrCode(p.a), t: p.t };
    const c = access(p.a, p.t);
    if (p.bit) {
      const { shift, width } = p.bit;
      const signed = p.t.k === 'int' && p.t.signed;
      if (signed) return { c: `(${c}<<${32 - shift - width}>>${32 - width})`, t: S32 };
      if (width === 32) return { c, t: U32 };
      const mask = 2 ** width - 1;
      const t: CType = width <= 8 ? U8 : S32;
      return { c: shift === 0 ? `(${c}&${mask})` : `(${c}>>>${shift}&${mask})`, t };
    }
    return { c, t: p.t };
  }

  /** Guarda un valor (ya convertido). */
  private store(p: Place, v: string): string {
    if (p.k === 'js') return `${p.name}=${v}`;
    if (p.t.k === 'struct') return `copy(${addrCode(p.a)},${v},${sizeOf(p.t)})`;
    const c = access(p.a, p.t);
    if (p.bit) {
      const mask = (p.bit.width === 32 ? 0xffffffff : 2 ** p.bit.width - 1) >>> 0;
      return `${c}=${c}&${~((mask << p.bit.shift) >>> 0)}|(${v}&${mask | 0})<<${p.bit.shift}`;
    }
    return `${c}=${v}`;
  }

  /** El mismo sitio con su dirección calculada una sola vez. */
  private once(p: Place): { pre: string; p: Place } {
    if (p.k === 'js' || p.a.b === '' || /^[\w$]+$/.test(p.a.b)) return { pre: '', p };
    const t = this.temp();
    return { pre: `${t}=${p.a.b},`, p: { ...p, a: { b: t, o: p.a.o } } };
  }

  /** Compila una asignación. `used`: si hace falta su valor. */
  private assign(e: Expr & { k: 'asg' }, used: boolean): Val {
    const place = this.place(e.a);
    const target: CType = place.t;
    if (!e.op) {
      const raw = this.val(e.b);
      if (target.k === 'struct') return { c: this.store(place, raw.c), t: target };
      const v = this.conv(this.decay(raw), target);
      if (!used || (v.v !== undefined && !(place.k === 'mem' && place.bit))) return { c: `(${this.store(place, this.num(v))})`, t: target };
      if (place.k === 'js') return { c: `(${this.store(place, this.num(v))})`, t: target };
      const t = this.temp();
      return { c: `(${t}=${this.num(v)},${this.store(place, t)},${t})`, t: target };
    }
    const { pre, p } = this.once(place);
    const cur = this.load(p);
    const next = this.conv(this.binary(e.op, cur, this.val(e.b), p.t), target);
    if (!used || p.k === 'js') return { c: `(${pre}${this.store(p, this.num(next))})`, t: target };
    const t = this.temp();
    return { c: `(${pre}${t}=${this.num(next)},${this.store(p, t)},${t})`, t: target };
  }

  /** Compila `++` o `--`. `used`: si hace falta su valor. */
  private increment(e: Expr & { k: 'inc' }, used: boolean): Val {
    const { pre, p } = this.once(this.place(e.e));
    const cur = this.load(p);
    const next = this.conv(this.binary(e.op === '++' ? '+' : '-', cur, { c: '1', t: S32, v: 1 }, p.t), p.t);
    if (!used) return { c: `(${pre}${this.store(p, this.num(next))})`, t: p.t };
    if (!e.post) {
      if (p.k === 'js') return { c: `(${this.store(p, this.num(next))})`, t: p.t };
      const t = this.temp();
      return { c: `(${pre}${t}=${this.num(next)},${this.store(p, t)},${t})`, t: p.t };
    }
    const t = this.temp();
    const from: Val = { c: t, t: cur.t };
    const after = this.conv(this.binary(e.op === '++' ? '+' : '-', from, { c: '1', t: S32, v: 1 }, p.t), p.t);
    return { c: `(${pre}${t}=${cur.c},${this.store(p, this.num(after))},${t})`, t: cur.t };
  }

  /** Operación entre dos valores ya calculados. */
  private binary(op: string, a0: Val, b0: Val, _target?: CType): Val {
    const a = this.decay(a0);
    const b = this.decay(b0);
    if (a.t.k === 'ptr' || b.t.k === 'ptr') {
      if (op === '+' || op === '-') {
        if (a.t.k === 'ptr' && b.t.k === 'ptr') {
          const size = Math.max(1, sizeOf(a.t.to));
          if (a.v !== undefined && b.v !== undefined) return this.of((a.v - b.v) / size, S32);
          return { c: `((${this.num(a)}-${this.num(b)})/${size}|0)`, t: S32 };
        }
        const p = a.t.k === 'ptr' ? a : b;
        const i = a.t.k === 'ptr' ? b : a;
        const to = (p.t as { to: CType }).to;
        const size = to.k === 'void' || to.k === 'func' ? 1 : sizeOf(to);
        if (p.v !== undefined && i.v !== undefined) return this.of(p.v + (op === '+' ? i.v : -i.v) * size, p.t);
        return { c: `(${this.num(p)}${op}${size === 1 ? this.num(i) : i.v !== undefined ? this.literal(i.v * size) : `Math.imul(${this.num(i)},${size})`}|0)`, t: p.t };
      }
      const x = a.t.k === 'ptr' ? a : { ...a, ...(a.v !== undefined ? { v: a.v >>> 0 } : {}) };
      const y = b.t.k === 'ptr' ? b : { ...b, ...(b.v !== undefined ? { v: b.v >>> 0 } : {}) };
      return this.compute(op, x, y, U32);
    }
    if (op === '<<' || op === '>>') return this.compute(op, this.conv(a, promote(a.t)), this.conv(b, S32), promote(a.t));
    const t = common(a.t, b.t);
    return this.compute(op, this.conv(a, t), this.conv(b, t), t);
  }

  /** Compila una operación entre dos valores. */
  private compute(op: string, a: Val, b: Val, t: CType): Val {
    const cmp = ['==', '!=', '<', '>', '<=', '>='].includes(op);
    if (a.v !== undefined && b.v !== undefined) {
      const x = a.v;
      const y = b.v;
      const big = t.k === 'float' || (t.k === 'int' && t.size === 8);
      switch (op) {
        case '==': return this.of(Number(x === y), S32);
        case '!=': return this.of(Number(x !== y), S32);
        case '<': return this.of(Number(x < y), S32);
        case '>': return this.of(Number(x > y), S32);
        case '<=': return this.of(Number(x <= y), S32);
        case '>=': return this.of(Number(x >= y), S32);
        case '+': return this.of(x + y, t);
        case '-': return this.of(x - y, t);
        case '*': return this.of(big ? x * y : Math.imul(x, y), t);
        case '/': return this.of(t.k === 'float' ? x / y : y === 0 ? 0 : Math.trunc(x / y), t);
        case '%': return this.of(y === 0 ? 0 : x % y, t);
        case '&': return this.of(big ? Number(BigInt(x) & BigInt(y)) : x & y, t);
        case '|': return this.of(big ? Number(BigInt(x) | BigInt(y)) : x | y, t);
        case '^': return this.of(big ? Number(BigInt(x) ^ BigInt(y)) : x ^ y, t);
        case '<<': return this.of(big ? x * 2 ** y : y > 31 ? 0 : x << y, t);
        case '>>': return this.of(big ? Math.floor(x / 2 ** y) : t.k === 'int' && !t.signed ? (y > 31 ? 0 : x >>> y) : x >> y, t);
        default: throw new Error(`operador ${op}`);
      }
    }
    const x = this.num(a);
    const y = this.num(b);
    if (cmp) return { c: `(${x}${op === '==' ? '===' : op === '!=' ? '!==' : op}${y})`, t: S32, b: true };
    if (t.k === 'float') return { c: t.size === 4 ? `Math.fround(${x}${op}${y})` : `(${x}${op}${y})`, t };
    const signed = t.k === 'int' && t.signed;
    if (t.k === 'int' && t.size === 8) {
      if ('+-*'.includes(op)) return { c: `(${x}${op}${y})`, t };
      if (op === '/') return { c: `Math.trunc(${x}/${y})`, t };
      if (op === '%') return { c: `(${x}%${y})`, t };
      if (op === '>>') return { c: `Math.floor(${x}/2**${y})`, t };
      if (op === '<<') return { c: `(${x}*2**${y})`, t };
      return { c: `Number(BigInt(${x})${op}BigInt(${y}))`, t };
    }
    const end = signed ? '|0' : '>>>0';
    switch (op) {
      case '+': case '-': return { c: `(${x}${op}${y}${end})`, t };
      case '*': return { c: signed ? `Math.imul(${x},${y})` : `(Math.imul(${x},${y})>>>0)`, t };
      case '/': return { c: `(${x}/${y}${end})`, t };
      case '%': return { c: `(${x}%${y}${end})`, t };
      case '&': case '|': case '^': return { c: signed ? `(${x}${op}${y})` : `((${x}${op}${y})>>>0)`, t };
      case '<<': return { c: signed ? `(${x}<<${y})` : `(${x}<<${y}>>>0)`, t };
      case '>>': return { c: signed ? `(${x}>>${y})` : `(${x}>>>${y})`, t };
      default: throw new Error(`operador ${op}`);
    }
  }

  /** Genera el valor de una expresión. `dry`: solo interesa el tipo. */
  private val(e: Expr, dry = false, used = true): Val {
    switch (e.k) {
      case 'num': return { c: String(e.v), t: e.t, v: e.v };
      case 'str': case 'comp': {
        const p = this.place(e);
        return this.load(p);
      }
      case 'id': {
        const s = e.s;
        if (s.kind === 'enum') return { c: String(s.v), t: S32, v: s.v };
        if (s.kind === 'func') {
          if (dry) return { c: '0', t: s.type, v: 0 };
          const id = this.funcId(s);
          return { c: String(id), t: s.type, v: id };
        }
        if (dry && s.kind === 'var') {
          if (s.type.k === 'array' && s.type.n < 0 && s.defined) this.varAddr(s);
          return { c: '0', t: s.type };
        }
        return this.load(this.place(e));
      }
      case 'mem': {
        if (dry) {
          const m = this.member(this.typeOf(e.e), e.n);
          return { c: '0', t: m.bit ? (m.type.k === 'int' && !m.type.signed && m.bit.width === 32 ? U32 : S32) : m.type };
        }
        return this.load(this.place(e));
      }
      case 'un': return this.unary(e, dry);
      case 'inc': return dry ? { c: '0', t: this.typeOf(e.e) } : this.increment(e, used);
      case 'asg': return dry ? { c: '0', t: this.typeOf(e.a) } : this.assign(e, used);
      case 'cast': {
        const x = this.decay(this.val(e.e, dry));
        return this.conv(x, e.t);
      }
      case 'sizeof': {
        const t = e.t ?? this.typeOf(e.e as Expr);
        return { c: String(sizeOf(t)), t: U32, v: sizeOf(t) };
      }
      case 'cond': {
        const c = this.val(e.c, dry);
        if (c.v !== undefined) return this.val(c.v ? e.a : e.b, dry, used);
        const a = this.decay(this.val(e.a, dry));
        const b = this.decay(this.val(e.b, dry));
        const t = a.t.k === 'void' || b.t.k === 'void' ? VOID : a.t.k === 'struct' ? a.t : a.t.k === 'ptr' && !(a.t.to.k === 'void' && b.t.k === 'ptr') ? a.t : b.t.k === 'ptr' ? b.t : a.t.k === 'func' ? a.t : common(a.t, b.t);
        return { c: `(${this.cond(c)}?${this.num(this.conv(a, t))}:${this.num(this.conv(b, t))})`, t };
      }
      case 'bin': return this.binaryExpr(e, dry);
      case 'call': return this.call(e, dry);
      case 'stmts': {
        const last = e.body[e.body.length - 1];
        if (dry) return { c: '0', t: last?.k === 'expr' ? this.typeOf(last.e) : VOID };
        const code: string[] = [];
        for (const s of e.body.slice(0, -1)) this.stmt(s, code);
        if (last?.k === 'expr') {
          const v = this.decay(this.val(last.e));
          return { c: `(()=>{${code.join('')}return ${this.num(v)};})()`, t: v.t };
        }
        if (last) this.stmt(last, code);
        return { c: `(()=>{${code.join('')}})()`, t: VOID };
      }
      case 'res': throw new Error('gráfico fuera de un array');
      default: throw new Error('expresión desconocida');
    }
  }

  /** Compila una operación de un solo valor. `dry`: solo para saber el tipo. */
  private unary(e: Expr & { k: 'un' }, dry: boolean): Val {
    if (e.op === '*') {
      if (dry) {
        const t = this.typeOf(e.e);
        return { c: '0', t: t.k === 'ptr' ? t.to : t.k === 'array' ? t.of : t };
      }
      return this.load(this.place(e));
    }
    if (e.op === '&') {
      if (dry) return { c: '0', t: { k: 'ptr', to: this.typeOf(e.e) } };
      const p = this.pointer(e);
      const t: CType = { k: 'ptr', to: p.t };
      return p.a.b === '' ? { c: String(p.a.o), t, v: p.a.o } : { c: addrCode(p.a), t };
    }
    const x = this.decay(this.val(e.e, dry));
    if (e.op === '!') return x.v !== undefined ? this.of(Number(!x.v), S32) : { c: `!${x.b || /^[\w$]+$/.test(x.c) ? x.c : `(${x.c})`}`, t: S32, b: true };
    const t = promote(x.t);
    const v = this.conv(x, t);
    if (e.op === '+') return v;
    if (v.v !== undefined) return this.of(e.op === '-' ? -v.v : ~v.v, t);
    if (t.k === 'float' || (t.k === 'int' && t.size === 8)) return { c: `(-${this.num(v)})`, t };
    return { c: t.k === 'int' && t.signed ? (e.op === '-' ? `(-${this.num(v)}|0)` : `(~${this.num(v)})`) : `(${e.op}${this.num(v)}>>>0)`, t };
  }

  /** Compila una expresión con dos lados. `dry`: solo para saber el tipo. */
  private binaryExpr(e: Expr & { k: 'bin' }, dry: boolean): Val {
    if (e.op === ',') {
      const a = this.val(e.a, dry, false);
      const b = this.val(e.b, dry);
      return a.v !== undefined ? b : { c: `(${a.c},${this.num(b)})`, t: b.t };
    }
    if (e.op === '&&' || e.op === '||') {
      const a = this.decay(this.val(e.a, dry));
      if (a.v !== undefined && (e.op === '&&') === !a.v) return this.of(a.v ? 1 : 0, S32);
      const b = this.decay(this.val(e.b, dry));
      if (a.v !== undefined) return b.v !== undefined ? this.of(b.v ? 1 : 0, S32) : { c: `!!${/^[\w$]+$/.test(b.c) ? b.c : `(${b.c})`}`, t: S32, b: true };
      if (b.v !== undefined && !!b.v === (e.op === '&&')) return { c: `!!(${a.c})`, t: S32, b: true };
      return { c: `!!(${this.cond(a)}${e.op}${this.cond(b)})`, t: S32, b: true };
    }
    if (!dry && (e.op === '+' || e.op === '-')) {
      const ta = this.typeOf(e.a);
      const tb = this.typeOf(e.b);
      const aPtr = ta.k === 'ptr' || ta.k === 'array';
      const bPtr = tb.k === 'ptr' || tb.k === 'array';
      if (aPtr !== bPtr) {
        const p = this.pointer(e);
        const t: CType = { k: 'ptr', to: p.t };
        return p.a.b === '' ? { c: String(p.a.o), t, v: p.a.o } : { c: addrCode(p.a), t };
      }
    }
    return this.binary(e.op, this.val(e.a, dry), this.val(e.b, dry));
  }

  /** Compila una llamada. `dry`: solo para saber el tipo. */
  private call(e: Expr & { k: 'call' }, dry: boolean): Val {
    let f: string;
    let type: FuncType;
    let direct: GlobalFunc | null = null;
    if (e.f.k === 'id' && e.f.s.kind === 'func') {
      direct = e.f.s;
      type = direct.type;
    } else {
      const t = this.typeOf(e.f);
      const ft = t.k === 'ptr' ? t.to : t;
      if (ft.k !== 'func') throw new Error('se llama a algo que no es una función');
      type = ft;
    }
    if (dry) return { c: '0', t: type.ret };
    if (direct) f = this.use(direct);
    else {
      const v = this.val(e.f);
      f = `F[${v.c}]`;
    }
    const args = e.args.map((a, i) => {
      const p = type.params[i];
      const v = this.decay(this.val(a));
      return this.num(p ? this.conv(v, p.type) : v);
    });
    return { c: `${f}(${args.join(',')})`, t: type.ret };
  }

  // ---------------------------------------------------------------- funciones

  /** Reserva sitio en la pila de la función. */
  private stack(size: number, align: number): number {
    const fn = this.fn as NonNullable<typeof this.fn>;
    const at = Math.ceil(fn.frame / Math.max(4, align)) * Math.max(4, align);
    fn.frame = at + size;
    return at;
  }
  /** El sitio en la pila de una variable local que lo necesita. */
  private localOff(v: LocalVar): number {
    if (v.off < 0) v.off = this.stack(sizeOf(v.type), alignOf(v.type));
    return v.off;
  }

  /** El código que da su valor inicial a una variable local. */
  private localInit(t: CType, init: Init, off: number): string[] {
    const code: string[] = [];
    const base: Addr = { b: 'fp', o: 0 };
    if (init.k !== 'list' && t.k === 'struct') return [`copy(fp+${off},${this.val(init).c},${sizeOf(t)})`];
    if (init.k === 'list' || t.k === 'array') code.push(`zero(fp+${off},${sizeOf(t)})`);
    this.eachInit(t, init, off, (at, lt, e, bit) => {
      if (lt.k === 'array') {
        if (e.k !== 'str') throw new Error('array local raro');
        const from = this.stringAddr(e.v);
        code.push(`copy(fp+${at},${from},${Math.min(sizeOf(lt), this.bytesOf(e.v).length)})`);
        return;
      }
      const raw = this.val(e);
      const v = lt.k === 'struct' ? raw : this.conv(this.decay(raw), lt);
      if (v.v === 0 && init.k === 'list' && lt.k !== 'struct') return;
      code.push(this.store({ k: 'mem', a: { b: base.b, o: at }, t: lt, ...(bit ? { bit } : {}) }, this.num(v)));
    });
    return code;
  }

  /** Compila el cuerpo de una función a JavaScript. */
  private genFunction(f: GlobalFunc): void {
    const saved = this.fn;
    try {
      const parser = new Parser(this, f.body ?? [], f.scope ?? this.shared);
      const { params, body } = parser.body(f.type.params);
      this.fn = { name: f.name, ret: f.type.ret, temps: 0, frame: 0, labels: new Set(), retAddr: f.type.ret.k === 'struct' ? this.reserve(sizeOf(f.type.ret), 4, false) : 0 };
      const code: string[] = [];
      const head: string[] = [];
      for (const p of params) {
        if (p.type.k === 'struct') head.push(`copy(fp+${this.localOff(p)},${p.js},${sizeOf(p.type)});`);
        else if (p.taken) head.push(`${this.store({ k: 'mem', a: { b: 'fp', o: this.localOff(p) }, t: p.type }, p.js)};`);
      }
      const names: string[] = [];
      this.localNames = names;
      for (const s of body) this.stmt(s, code);
      const fn = this.fn;
      for (let i = 0; i < fn.temps; i++) names.push(`$${i}`);
      const frame = Math.ceil(fn.frame / 4) * 4;
      let text = code.join('\n');
      text = frame > 0 ? text.replace(/\u0001/g, `SP=fp+${frame};`) : text.replace(/\u0001/g, '');
      const enter = frame > 0 ? `const fp=SP-=${frame};` : '';
      this.sources.set(f.name, f.body?.[0]?.at ?? '');
      this.out.push(`function ${f.js}(${params.map((p) => p.js).join(',')}){${enter}${names.length > 0 ? `let ${names.join(',')};` : ''}${head.join('')}\n${text}${frame > 0 ? `\nSP=fp+${frame};` : ''}\n}`);
    } catch (err) {
      throw new Error(`En ${f.name}(): ${(err as Error).message}`);
    } finally {
      this.fn = saved;
    }
  }
  private localNames: string[] = [];

  /** Compila una sentencia. */
  private stmt(s: Stmt, out: string[]): void {
    const nested = (x: Stmt): string => {
      const list: string[] = [];
      this.stmt(x, list);
      return `{${list.join('\n')}}`;
    };
    switch (s.k) {
      case 'expr': {
        const v = this.val(s.e, false, false);
        if (v.v === undefined) out.push(`${v.c};`);
        return;
      }
      case 'decl': {
        const v = s.s;
        const inMemory = v.taken || v.type.k === 'struct' || v.type.k === 'array';
        if (!inMemory) this.localNames.push(v.js);
        if (inMemory && (v.type.k === 'struct' || v.type.k === 'array')) {
          const off = this.localOff(v);
          if (s.init) out.push(`${this.localInit(v.type, s.init, off).join(';')};`);
          return;
        }
        if (!s.init) return;
        const e = s.init.k === 'list' ? (s.init.items[0]?.v as Expr | undefined) : s.init;
        const x = e ? this.conv(this.decay(this.val(e)), v.type) : this.of(0, v.type);
        out.push(`${this.store(inMemory ? { k: 'mem', a: { b: 'fp', o: this.localOff(v) }, t: v.type } : { k: 'js', name: v.js, t: v.type }, this.num(x))};`);
        return;
      }
      case 'if': {
        const c = this.decay(this.val(s.c));
        if (c.v !== undefined) {
          const live = c.v ? s.a : s.b;
          if (live) out.push(nested(live));
          return;
        }
        out.push(`if(${this.cond(c)})${nested(s.a)}${s.b ? `else ${nested(s.b)}` : ''}`);
        return;
      }
      case 'while': {
        const c = this.decay(this.val(s.c));
        if (c.v === 0) return;
        out.push(`while(${this.cond(c)})${nested(s.body)}`);
        return;
      }
      case 'do': {
        const c = this.decay(this.val(s.c));
        out.push(`do${nested(s.body)}while(${this.cond(c)});`);
        return;
      }
      case 'for': {
        if (s.init) this.stmt(s.init, out);
        const c = s.c ? this.cond(this.decay(this.val(s.c))) : '';
        const step = s.step ? this.val(s.step, false, false).c : '';
        out.push(`for(;${c};${step})${nested(s.body)}`);
        return;
      }
      case 'switch': {
        const v = this.decay(this.val(s.e));
        const list: string[] = [];
        for (const x of s.body.k === 'block' ? s.body.body : [s.body]) this.stmt(x, list);
        out.push(`switch(${this.num(this.conv(v, promote(v.t)))}){${list.join('\n')}}`);
        return;
      }
      case 'case':
        for (let i = s.from; i <= s.to; i++) out.push(`case ${i}:`);
        return;
      case 'default': out.push('default:'); return;
      case 'block': {
        const list: string[] = [];
        for (const x of s.body) this.stmt(x, list);
        out.push(`{${list.join('\n')}}`);
        return;
      }
      case 'return': {
        const fn = this.fn as NonNullable<typeof this.fn>;
        if (!s.e) {
          out.push('\u0001return;');
          return;
        }
        const raw = this.decay(this.val(s.e));
        if (fn.ret.k === 'void') {
          out.push(`${raw.c};\u0001return;`);
          return;
        }
        if (fn.ret.k === 'struct') {
          out.push(`copy(${fn.retAddr},${raw.c},${sizeOf(fn.ret)});\u0001return ${fn.retAddr};`);
          return;
        }
        const v = this.conv(raw, fn.ret);
        out.push(v.v !== undefined ? `\u0001return ${this.num(v)};` : `{const r=${this.num(v)};\u0001return r;}`);
        return;
      }
      case 'break': case 'continue': out.push(`${s.k};`); return;
      case 'empty': case 'label': return;
      case 'goto': throw new Error('goto sin implementar');
      default: throw new Error('sentencia desconocida');
    }
  }

  // ---------------------------------------------------------------- salida

  /** Pide una función por su nombre (raíz) y devuelve su nombre en JS. */
  root(name: string): string {
    const f = this.funcs.get(name);
    if (!f) throw new Error(`No existe la función ${name}`);
    return this.use(f);
  }
  /** La función con ese nombre. */
  func(name: string): GlobalFunc | undefined { return this.funcs.get(name); }

  /** Dirección de una variable por su nombre. */
  address(name: string): number {
    const v = this.vars.get(name);
    if (!v) {
      const a = this.symbolAddr.get(name);
      if (a === undefined) throw new Error(`No existe la variable ${name}`);
      return a;
    }
    const a = this.varAddr(v);
    if (a === 0) throw new Error(`${name} no tiene definición`);
    return a;
  }
  /** La variable con ese nombre. */
  variable(name: string): GlobalVar | undefined { return this.vars.get(name); }

  /** El JS de todas las funciones generadas y la tabla de punteros a función. */
  code(): { functions: string; table: string } {
    this.settle();
    return { functions: this.out.join('\n'), table: `[${this.table.join(',')}]` };
  }

  /** Evalúa una expresión del ensamblador (constantes de C y etiquetas). */
  evaluate(toks: readonly Tok[]): number { return this.constant(Parser.expression(this, toks, this.shared)); }
}
export { isInt, isPtr, S16 };
