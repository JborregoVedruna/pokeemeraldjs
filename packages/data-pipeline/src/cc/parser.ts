import type { Tok } from './lexer';
import { charValue, parseInteger } from './preprocessor';
import {
  BOOL, F32, F64, S16, S32, S64, S8, Scope, U16, U32, U64, U8, VOID, alignOf, sizeOf,
  type CType, type Designator, type Expr, type GlobalFunc, type GlobalVar, type Init, type LocalVar, type Member, type Stmt, type StructType, type Sym,
} from './types';

/** Lo que el analizador necesita del compilador. */
export interface ParserHost {
  constant(e: Expr): number;
  typeOf(e: Expr): CType;
  /** Cuántos elementos tiene un array sin tamaño según su inicializador. */
  initLength(t: CType, init: Init): number;
  /** Un nombre global que este fichero no declara (los scripts en ensamblador). */
  lookup(name: string): Sym | undefined;
  linkVar(name: string, type: CType, isStatic: boolean, scope: Scope): GlobalVar;
  linkFunc(name: string, type: CType, isStatic: boolean, scope: Scope): GlobalFunc;
}

const TYPE_WORDS = new Set(['void', 'char', 'short', 'int', 'long', 'float', 'double', 'signed', 'unsigned', '_Bool', 'struct', 'union', 'enum', 'const', 'volatile', 'static', 'extern', 'inline', '__inline', '__inline__', 'register', 'typedef', '__attribute__', 'typeof', '__typeof__', 'auto', 'restrict', '__extension__', '_Noreturn', '__signed__']);
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '|=', '^=']);
const PREC: Readonly<Record<string, number>> = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
/** En el ensamblador de GNU los operadores de bits atan más que la suma, y los desplazamientos como el producto. */
export const GAS_PREC: Readonly<Record<string, number>> = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 3, '>': 3, '<=': 3, '>=': 3, '+': 4, '-': 4, '|': 5, '^': 5, '&': 5, '<<': 6, '>>': 6, '*': 6, '/': 6, '%': 6 };

interface Spec { readonly type: CType; readonly storage: string; readonly align: number; /** Con sección propia (EWRAM_DATA…): es una variable, aunque tenga valor inicial. */ readonly section?: boolean }
interface Attr { packed: boolean; align: number; section?: boolean }
const END: Tok = { t: 'p', v: '', nl: false, sp: false };
let anonymous = 0;

/** Lee C ya preprocesado y lo deja en árboles para el compilador. */
export class Parser {
  private i = 0;
  private locals = 0;
  scope: Scope;

  constructor(private readonly host: ParserHost, private toks: readonly Tok[], scope: Scope, private readonly prec = PREC) {
    this.scope = scope;
  }

  /** La palabra de ahora. */
  private get tok(): Tok { return this.toks[this.i] ?? END; }
  /** La palabra que viene después. */
  private peek(n = 1): Tok { return this.toks[this.i + n] ?? END; }
  /** ¿Es esa la palabra de ahora? */
  private is(v: string): boolean { const t = this.tok; return t.v === v && t.t !== 's'; }
  /** Se salta esa palabra, si es la de ahora. Devuelve si lo era. */
  private eat(v: string): boolean {
    if (!this.is(v)) return false;
    this.i++;
    return true;
  }
  /** Se salta esa palabra; falla si no es la de ahora. */
  private need(v: string): void {
    if (!this.eat(v)) this.fail(`se esperaba ${v}`);
  }
  /** Falla enseñando el código de alrededor. */
  private fail(msg: string): never {
    const near = this.toks.slice(Math.max(0, this.i - 8), this.i + 6).map((t) => t.v).join(' ');
    throw new Error(`${this.tok.at ?? this.toks[this.i - 1]?.at ?? '?'}: ${msg} cerca de «${near}»`);
  }
  /** ¿Se ha leído todo? */
  get done(): boolean { return this.i >= this.toks.length; }

  // ---------------------------------------------------------------- tipos

  /** ¿Empieza ahí un tipo? */
  private isType(t: Tok = this.tok): boolean {
    return t.t === 'i' && (TYPE_WORDS.has(t.v) || this.scope.find(t.v)?.kind === 'type');
  }

  /** Lee un `__attribute__` (packed, aligned). */
  private attribute(a: Attr): void {
    // __attribute__((packed, aligned(4)))
    this.need('__attribute__');
    this.need('(');
    let depth = 1;
    while (depth > 0) {
      const t = this.tok;
      if (t.v === '(') depth++;
      else if (t.v === ')') depth--;
      else if (t.v === 'section') a.section = true;
      else if (/^(__)?packed(__)?$/.test(t.v)) a.packed = true;
      else if (/^(__)?aligned(__)?$/.test(t.v) && this.peek().v === '(') {
        this.i += 2;
        a.align = this.host.constant(this.ternary());
        this.need(')');
        continue;
      }
      this.i++;
      if (this.done) this.fail('atributo sin cerrar');
    }
  }

  /** Lee lo que va delante del nombre: `static`, `const`, el tipo… */
  private specifiers(): Spec {
    let storage = '';
    let base: CType | null = null;
    let words = '';
    const a: Attr = { packed: false, align: 0 };
    for (;;) {
      const t = this.tok;
      if (t.t !== 'i') break;
      if (t.v === 'static' || t.v === 'extern' || t.v === 'typedef') {
        if (storage !== 'static') storage = t.v;
        this.i++;
      } else if (['const', 'volatile', 'inline', '__inline', '__inline__', 'register', 'auto', 'restrict', '__extension__', '_Noreturn'].includes(t.v)) this.i++;
      else if (t.v === '__attribute__') this.attribute(a);
      else if (t.v === 'struct' || t.v === 'union') base = this.structType(t.v === 'union');
      else if (t.v === 'enum') base = this.enumType();
      else if (t.v === 'typeof' || t.v === '__typeof__') {
        this.i++;
        this.need('(');
        base = this.isType() ? this.typeName() : this.host.typeOf(this.expr());
        this.need(')');
      } else if (TYPE_WORDS.has(t.v)) {
        words += ` ${t.v.replace(/_/g, '')}`;
        this.i++;
      } else if (!base && !words) {
        const s = this.scope.find(t.v);
        if (s?.kind !== 'type') break;
        base = s.type;
        this.i++;
      } else break;
    }
    if (!base) {
      if (!words) this.fail('se esperaba un tipo');
      const unsigned = words.includes('unsigned');
      if (words.includes('void')) base = VOID;
      else if (words.includes('float')) base = F32;
      else if (words.includes('double')) base = F64;
      else if (words.includes('Bool')) base = BOOL;
      else if (words.includes('char')) base = words.includes(' signed') ? S8 : U8;
      else if (words.includes('short')) base = unsigned ? U16 : S16;
      else if (/long.*long/.test(words)) base = unsigned ? U64 : S64;
      else base = unsigned ? U32 : S32;
    }
    return { type: base, storage, align: a.align, ...(a.section ? { section: true } : {}) };
  }

  /** Lee un `enum` y apunta sus valores. */
  private enumType(): CType {
    this.i++;
    const a: Attr = { packed: false, align: 0 };
    while (this.is('__attribute__')) this.attribute(a);
    let tag = '';
    if (this.tok.t === 'i') tag = (this.toks[this.i++] as Tok).v;
    while (this.is('__attribute__')) this.attribute(a);
    if (!this.is('{')) return this.scope.tag(tag) ?? U32;
    this.i++;
    let v = -1;
    let min = 0;
    let max = 0;
    while (!this.eat('}')) {
      const name = this.tok.v;
      this.i++;
      while (this.is('__attribute__')) this.attribute({ packed: false, align: 0 });
      v = this.eat('=') ? this.host.constant(this.ternary()) : v + 1;
      this.scope.ids.set(name, { kind: 'enum', v });
      min = Math.min(min, v);
      max = Math.max(max, v);
      this.eat(',');
    }
    while (this.is('__attribute__')) this.attribute(a);
    let type: CType = min < 0 ? S32 : U32;
    if (a.packed) type = min < 0 ? (min >= -128 && max < 128 ? S8 : min >= -32768 && max < 32768 ? S16 : S32) : max < 256 ? U8 : max < 65536 ? U16 : U32;
    if (tag) this.scope.tags.set(tag, type);
    return type;
  }

  /** Lee un `struct` o un `union`. */
  private structType(isUnion: boolean): CType {
    this.i++;
    const a: Attr = { packed: false, align: 0 };
    while (this.is('__attribute__')) this.attribute(a);
    let tag = '';
    if (this.tok.t === 'i') tag = (this.toks[this.i++] as Tok).v;
    while (this.is('__attribute__')) this.attribute(a);
    const make = (): StructType => ({ k: 'struct', tag: tag || `anon${anonymous++}`, union: isUnion, members: [], size: 0, align: 1, done: false });
    if (!this.is('{')) {
      const old = this.scope.tag(tag);
      if (old) return old;
      const fresh = make();
      this.scope.tags.set(tag, fresh);
      return fresh;
    }
    this.i++;
    const known = tag ? this.scope.tags.get(tag) : undefined;
    const st = known?.k === 'struct' && !known.done ? known : make();
    if (tag) this.scope.tags.set(tag, st);
    const fields: { name: string; type: CType; bits: number; align: number }[] = [];
    while (!this.eat('}')) {
      if (this.eat(';')) continue;
      if (this.is('_Static_assert')) {
        this.skipParens();
        continue;
      }
      const spec = this.specifiers();
      if (this.is(';')) {
        // Struct o unión anónima: sus campos son de fuera.
        if (spec.type.k === 'struct') fields.push({ name: '', type: spec.type, bits: -1, align: spec.align });
        this.i++;
        continue;
      }
      do {
        if (this.eat(':')) {
          fields.push({ name: '', type: spec.type, bits: this.host.constant(this.ternary()), align: 0 });
          continue;
        }
        const d = this.declarator(spec.type);
        const bits = this.eat(':') ? this.host.constant(this.ternary()) : -1;
        const fa: Attr = { packed: false, align: spec.align };
        while (this.is('__attribute__')) this.attribute(fa);
        fields.push({ name: d.name, type: d.type, bits, align: Math.max(fa.align, d.align) });
      } while (this.eat(','));
      this.need(';');
    }
    while (this.is('__attribute__')) this.attribute(a);
    // Reparto en memoria, como lo hace GCC.
    let bit = 0;
    let align = 1;
    const members: Member[] = [];
    for (const f of fields) {
      const size = sizeOf(f.type);
      const al = a.packed ? Math.max(1, f.align) : Math.max(alignOf(f.type), f.align);
      const at = isUnion ? 0 : bit;
      if (f.bits >= 0) {
        const unit = size * 8;
        let pos = at;
        if (f.bits === 0) {
          bit = Math.ceil(pos / unit) * unit;
          continue;
        }
        if (!a.packed && Math.floor(pos / unit) !== Math.floor((pos + f.bits - 1) / unit)) pos = Math.ceil(pos / unit) * unit;
        // Se lee con la unidad alineada más pequeña que lo contiene.
        let u = 8;
        while (u < 32 && Math.floor(pos / u) !== Math.floor((pos + f.bits - 1) / u)) u *= 2;
        const off = Math.floor(pos / u) * (u / 8);
        const signed = f.type.k === 'int' && f.type.signed;
        const type: CType = { k: 'int', size: (u / 8) as 1 | 2 | 4, signed };
        if (f.name) {
          members.push({ name: f.name, type, off, bit: { shift: pos - off * 8, width: f.bits } });
          align = Math.max(align, a.packed ? 1 : al);
        }
        bit = isUnion ? Math.max(bit, f.bits) : pos + f.bits;
        continue;
      }
      const off = Math.ceil(at / 8 / al) * al;
      align = Math.max(align, al);
      if (f.name) members.push({ name: f.name, type: f.type, off });
      else if (f.type.k === 'struct') {
        members.push({ name: '', type: f.type, off });
        for (const m of f.type.members) if (m.name) members.push({ ...m, off: m.off + off, name: m.name });
      }
      bit = isUnion ? Math.max(bit, size * 8) : (off + size) * 8;
    }
    align = Math.max(align, a.align);
    st.members = members;
    st.align = align;
    st.size = Math.ceil(Math.ceil(bit / 8) / align) * align;
    st.done = true;
    return st;
  }

  /** Se salta todo hasta cerrar el próximo paréntesis. */
  private skipParens(): void {
    while (!this.is('(')) this.i++;
    let depth = 0;
    do {
      if (this.is('(')) depth++;
      else if (this.is(')')) depth--;
      this.i++;
    } while (depth > 0);
    this.eat(';');
  }

  /** Lee un tipo sin nombre (el de un `sizeof` o una conversión). */
  typeName(): CType {
    const spec = this.specifiers();
    return this.declarator(spec.type).type;
  }

  /** Declarador: `*x`, `x[3]`, `(*f)(int)`… */
  private declarator(base: CType): { name: string; type: CType; align: number } {
    const a: Attr = { packed: false, align: 0 };
    let type = base;
    for (;;) {
      if (this.eat('*')) type = { k: 'ptr', to: type };
      else if (this.is('const') || this.is('volatile') || this.is('restrict')) this.i++;
      else if (this.is('__attribute__')) this.attribute(a);
      else break;
    }
    let name = '';
    let inner: number | null = null;
    if (this.is('(') && (['*', '('].includes(this.peek().v) || (this.peek().t === 'i' && !this.isType(this.peek())))) {
      // Paréntesis de agrupación: se lee luego, cuando se sepa lo de fuera.
      inner = this.i + 1;
      let depth = 0;
      do {
        if (this.is('(')) depth++;
        else if (this.is(')')) depth--;
        this.i++;
      } while (depth > 0);
    } else if (this.tok.t === 'i' && !TYPE_WORDS.has(this.tok.v)) {
      name = this.tok.v;
      this.i++;
    }
    while (this.is('__attribute__')) this.attribute(a);
    type = this.suffixes(type);
    while (this.is('__attribute__')) this.attribute(a);
    if (inner !== null) {
      const save = this.i;
      this.i = inner;
      const d = this.declarator(type);
      this.i = save;
      return { ...d, align: Math.max(d.align, a.align) };
    }
    return { name, type, align: a.align };
  }

  /** Lee los corchetes y los parámetros que siguen al nombre. */
  private suffixes(type: CType): CType {
    if (this.eat('[')) {
      while (this.is('static') || this.is('const')) this.i++;
      let n = -1;
      if (!this.is(']')) n = this.host.constant(this.expr());
      this.need(']');
      return { k: 'array', of: this.suffixes(type), n };
    }
    if (this.eat('(')) {
      const params: { name: string; type: CType }[] = [];
      while (!this.eat(')')) {
        if (this.eat('...')) continue;
        if (!this.isType()) this.fail('parámetro sin tipo');
        const spec = this.specifiers();
        const d = this.declarator(spec.type);
        let t = d.type;
        if (t.k === 'array') t = { k: 'ptr', to: t.of };
        else if (t.k === 'func') t = { k: 'ptr', to: t };
        if (t.k !== 'void') params.push({ name: d.name, type: t });
        this.eat(',');
      }
      return { k: 'func', ret: this.suffixes(type), params };
    }
    return type;
  }

  // ---------------------------------------------------------------- nivel de fichero

  /** Una declaración de fichero. Los cuerpos y los inicializadores se guardan sin leer. */
  external(): void {
    if (this.eat(';')) return;
    if (this.is('_Static_assert') || this.is('asm') || this.is('__asm__')) {
      this.skipParens();
      return;
    }
    const spec = this.specifiers();
    if (this.eat(';')) return;
    let first = true;
    do {
      const d = this.declarator(spec.type);
      while (this.is('__attribute__')) this.attribute({ packed: false, align: 0 });
      if (this.is('asm') || this.is('__asm__')) this.skipAsm();
      if (spec.storage === 'typedef') {
        this.scope.ids.set(d.name, { kind: 'type', type: d.type });
        continue;
      }
      if (d.type.k === 'func') {
        const f = this.host.linkFunc(d.name, d.type, spec.storage === 'static', this.scope);
        if (first && this.is('{')) {
          // La primera definición manda: el pegamento sustituye funciones del original.
          if (f.body && spec.storage !== 'static') {
            this.braces();
            return;
          }
          f.type = d.type;
          f.body = this.braces();
          f.scope = this.scope;
          return;
        }
        continue;
      }
      const v = this.host.linkVar(d.name, d.type, spec.storage === 'static', this.scope);
      v.align = Math.max(v.align, spec.align, d.align);
      if (spec.section) v.ro = false;
      else if (spec.storage !== 'extern' && this.is('=')) v.ro = true;
      if (spec.storage !== 'extern' || this.is('=')) {
        const again = v.defined && !spec.storage && v.scope !== this.scope;
        if (!again) {
          v.defined = true;
          v.scope = this.scope;
        }
        if (this.eat('=')) {
          const init = this.initTokens();
          if (!again) v.init = init;
        }
      }
      first = false;
    } while (this.eat(','));
    this.need(';');
  }

  /** Se salta un `asm`. */
  private skipAsm(): void {
    this.i++;
    this.skipParens();
  }

  /** Lo que hay entre llaves, sin leerlo todavía. */
  private braces(): Tok[] {
    const from = this.i;
    let depth = 0;
    do {
      const t = this.tok;
      if (t.t === 'p') depth += t.v === '{' ? 1 : t.v === '}' ? -1 : 0;
      this.i++;
      if (this.i > this.toks.length) this.fail('llave sin cerrar');
    } while (depth > 0);
    return this.toks.slice(from, this.i);
  }

  /** El valor inicial de una variable, sin leerlo todavía. */
  private initTokens(): Tok[] {
    const from = this.i;
    let depth = 0;
    for (;;) {
      const t = this.tok;
      if (t === END) break;
      if (t.t === 'p') {
        if (depth === 0 && (t.v === ',' || t.v === ';')) break;
        depth += '({['.includes(t.v) ? 1 : ')}]'.includes(t.v) ? -1 : 0;
      }
      this.i++;
    }
    return this.toks.slice(from, this.i);
  }

  // ---------------------------------------------------------------- expresiones

  /** Lee un valor inicial, con llaves o sin ellas. */
  init(): Init {
    if (!this.eat('{')) return this.assign();
    const items: { des: Designator[]; v: Init }[] = [];
    while (!this.eat('}')) {
      const des: Designator[] = [];
      for (;;) {
        if (this.is('.') && this.peek().t === 'i') {
          des.push({ f: this.peek().v });
          this.i += 2;
        } else if (this.eat('[')) {
          const from = this.host.constant(this.ternary());
          const to = this.eat('...') ? this.host.constant(this.ternary()) : from;
          this.need(']');
          des.push({ from, to });
        } else break;
      }
      if (des.length > 0) this.eat('=');
      else if (this.tok.t === 'i' && this.peek().v === ':') {
        des.push({ f: this.tok.v });
        this.i += 2;
      }
      items.push({ des, v: this.init() });
      if (!this.is('}')) this.need(',');
    }
    return { k: 'list', items };
  }

  /** Lee una expresión, con comas. */
  expr(): Expr {
    let e = this.assign();
    while (this.eat(',')) e = { k: 'bin', op: ',', a: e, b: this.assign() };
    return e;
  }

  /** Lee una asignación. */
  assign(): Expr {
    const a = this.ternary();
    if (this.tok.t === 'p' && ASSIGN.has(this.tok.v)) {
      const op = this.tok.v.slice(0, -1);
      this.i++;
      return { k: 'asg', op, a, b: this.assign() };
    }
    return a;
  }

  /** Lee un `a ? b : c`. */
  ternary(): Expr {
    const c = this.binary(1);
    if (!this.eat('?')) return c;
    const a = this.is(':') ? c : this.expr();
    this.need(':');
    return { k: 'cond', c, a, b: this.ternary() };
  }

  /** Lee operaciones entre dos con esa prioridad o más. */
  private binary(min: number): Expr {
    let a = this.unary();
    for (;;) {
      const t = this.tok;
      const p = t.t === 'p' ? this.prec[t.v] : undefined;
      if (p === undefined || p < min) return a;
      this.i++;
      a = { k: 'bin', op: t.v, a, b: this.binary(p + 1) };
    }
  }

  /** Lee una operación de un solo valor, una conversión o un `sizeof`. */
  private unary(): Expr {
    const t = this.tok;
    if (t.t === 'p') {
      if (t.v === '++' || t.v === '--') {
        this.i++;
        return { k: 'inc', op: t.v, post: false, e: this.unary() };
      }
      if ('+-!~*&'.includes(t.v)) {
        this.i++;
        const e = this.unary();
        if (t.v === '&') this.take(e);
        return { k: 'un', op: t.v, e };
      }
      if (t.v === '(' && this.isType(this.peek())) {
        this.i++;
        const type = this.typeName();
        this.need(')');
        if (this.is('{')) return this.postfix(this.compound(type));
        return { k: 'cast', t: type, e: this.unary() };
      }
    }
    if (t.t === 'i') {
      if (t.v === 'sizeof' || t.v === '_Alignof' || t.v === '__alignof__') {
        this.i++;
        let out: Expr;
        if (this.is('(') && this.isType(this.peek())) {
          this.i++;
          const type = this.typeName();
          this.need(')');
          out = this.is('{') ? { k: 'sizeof', t: null, e: this.postfix(this.compound(type)) } : { k: 'sizeof', t: type, e: null };
        } else out = { k: 'sizeof', t: null, e: this.unary() };
        return t.v === 'sizeof' ? out : { k: 'num', v: 4, t: U32 };
      }
    }
    return this.postfix(this.primary());
  }

  /** Lee un literal compuesto (`(struct X){…}`). */
  private compound(type: CType): Expr {
    const init = this.init();
    const t = type.k === 'array' && type.n < 0 ? { ...type, n: this.host.initLength(type, init) } : type;
    return { k: 'comp', t, init };
  }

  /** `&x`: la variable tiene que vivir en memoria. */
  private take(e: Expr): void {
    let x = e;
    while (x.k === 'mem') x = x.e;
    if (x.k === 'id' && x.s.kind === 'local') x.s.taken = true;
  }

  /** Lee lo que sigue a un valor: índices, campos y llamadas. */
  private postfix(base: Expr): Expr {
    let e = base;
    for (;;) {
      if (this.eat('[')) {
        const i = this.expr();
        this.need(']');
        e = { k: 'un', op: '*', e: { k: 'bin', op: '+', a: e, b: i } };
      } else if (this.eat('.')) {
        e = { k: 'mem', e, n: this.tok.v };
        this.i++;
      } else if (this.eat('->')) {
        e = { k: 'mem', e: { k: 'un', op: '*', e }, n: this.tok.v };
        this.i++;
      } else if (this.eat('(')) {
        const args: Expr[] = [];
        while (!this.eat(')')) {
          args.push(this.assign());
          if (!this.is(')')) this.need(',');
        }
        e = { k: 'call', f: e, args };
      } else if (this.is('++') || this.is('--')) {
        e = { k: 'inc', op: this.tok.v as '++' | '--', post: true, e };
        this.i++;
      } else return e;
    }
  }

  /** Lee un número, un texto, un nombre o un paréntesis. */
  private primary(): Expr {
    const t = this.tok;
    this.i++;
    if (t.t === 'n') {
      if (/^[\d.]+(e[-+]?\d+)?f?$/i.test(t.v) && /[.eEfF]/.test(t.v) && !/^0x/i.test(t.v)) return { k: 'num', v: parseFloat(t.v), t: /f$/i.test(t.v) ? F32 : F64 };
      const v = parseInteger(t.v);
      if (Number.isNaN(v)) this.fail(`número raro ${t.v}`);
      const ll = /ll/i.test(t.v);
      return { k: 'num', v, t: ll ? (/u/i.test(t.v) ? U64 : S64) : /u/i.test(t.v) || v > 0x7fffffff ? U32 : S32 };
    }
    if (t.t === 'c') return { k: 'num', v: charValue(t.v), t: S32 };
    if (t.t === 's') {
      let v = t.v.slice(1, -1);
      while (this.tok.t === 's') v += (this.toks[this.i++] as Tok).v.slice(1, -1);
      return { k: 'str', v };
    }
    if (t.v === '(') {
      if (this.is('{')) {
        const body = this.block();
        this.need(')');
        return { k: 'stmts', body };
      }
      const e = this.expr();
      this.need(')');
      return e;
    }
    if (t.t !== 'i') this.fail(`expresión rara (${t.v})`);
    if (/^INC(GFX|BIN)_/.test(t.v) && this.is('(')) {
      this.i++;
      const args: string[] = [];
      while (!this.eat(')')) {
        if (this.tok.t === 's') args.push(this.tok.v.slice(1, -1));
        this.i++;
      }
      return { k: 'res', args };
    }
    // (__builtin_types_compatible_p de InitWindows: aquí siempre se le pasan listas, no punteros.)
    if (t.v === '__builtin_constant_p' || t.v === '__builtin_types_compatible_p') {
      this.i--;
      this.skipParensOnly();
      return { k: 'num', v: 0, t: S32 };
    }
    const s = this.scope.find(t.v) ?? this.host.lookup(t.v);
    if (s) return { k: 'id', s, n: t.v };
    // Función sin declarar (o nombre del ensamblador).
    if (this.is('(')) return { k: 'id', s: this.host.linkFunc(t.v, { k: 'func', ret: S32, params: [] }, false, this.scope), n: t.v };
    return { k: 'id', s: this.host.linkVar(t.v, { k: 'array', of: U8, n: 0 }, false, this.scope), n: t.v };
  }

  /** Se salta un paréntesis entero. */
  private skipParensOnly(): void {
    this.i++;
    let depth = 0;
    do {
      if (this.is('(')) depth++;
      else if (this.is(')')) depth--;
      this.i++;
    } while (depth > 0);
  }

  // ---------------------------------------------------------------- sentencias

  /** Apunta una variable local. */
  local(name: string, type: CType): LocalVar {
    const v: LocalVar = { kind: 'local', js: `${name}$${this.locals++}`, type, taken: false, off: -1 };
    this.scope.ids.set(name, v);
    return v;
  }

  /** Lee un bloque entre llaves, con sus propias variables. */
  block(): Stmt[] {
    this.need('{');
    const outer = this.scope;
    this.scope = new Scope(outer);
    const out: Stmt[] = [];
    while (!this.eat('}')) this.statement(out);
    this.scope = outer;
    return out;
  }

  /** Lee una sola sentencia. */
  private single(): Stmt {
    const out: Stmt[] = [];
    this.statement(out);
    return out.length === 1 ? (out[0] as Stmt) : { k: 'block', body: out };
  }

  /** Lee una sentencia (if, for, switch…). */
  private statement(out: Stmt[]): void {
    // Atributos de C23 (`[[fallthrough]];`): solo hablan con el compilador.
    if (this.is('[') && this.peek().v === '[') {
      while (!this.is(']') || this.peek().v !== ']') this.i++;
      this.i += 2;
      this.eat(';');
      return;
    }
    const t = this.tok;
    if (t.t === 'i') {
      if (this.peek().v === ':' && !['default', 'case'].includes(t.v) && this.peek(2).v !== ':') {
        this.i += 2;
        out.push({ k: 'label', l: t.v });
        return;
      }
      switch (t.v) {
        case 'if': {
          this.i++;
          this.need('(');
          const c = this.expr();
          this.need(')');
          const a = this.single();
          const b = this.eat('else') ? this.single() : null;
          out.push({ k: 'if', c, a, b });
          return;
        }
        case 'while': {
          this.i++;
          this.need('(');
          const c = this.expr();
          this.need(')');
          out.push({ k: 'while', c, body: this.single() });
          return;
        }
        case 'do': {
          this.i++;
          const body = this.single();
          this.need('while');
          this.need('(');
          const c = this.expr();
          this.need(')');
          this.need(';');
          out.push({ k: 'do', c, body });
          return;
        }
        case 'for': {
          this.i++;
          this.need('(');
          const outer = this.scope;
          this.scope = new Scope(outer);
          let init: Stmt | null = null;
          if (!this.eat(';')) {
            const list: Stmt[] = [];
            this.statement(list);
            init = list.length === 1 ? (list[0] as Stmt) : { k: 'block', body: list };
          }
          const c = this.is(';') ? null : this.expr();
          this.need(';');
          const step = this.is(')') ? null : this.expr();
          this.need(')');
          const body = this.single();
          this.scope = outer;
          out.push({ k: 'for', init, c, step, body });
          return;
        }
        case 'switch': {
          this.i++;
          this.need('(');
          const e = this.expr();
          this.need(')');
          out.push({ k: 'switch', e, body: this.single() });
          return;
        }
        case 'case': {
          this.i++;
          const from = this.host.constant(this.ternary());
          const to = this.eat('...') ? this.host.constant(this.ternary()) : from;
          this.need(':');
          out.push({ k: 'case', from, to });
          return;
        }
        case 'default':
          this.i++;
          this.need(':');
          out.push({ k: 'default' });
          return;
        case 'break': case 'continue':
          this.i++;
          this.need(';');
          out.push({ k: t.v });
          return;
        case 'goto':
          out.push({ k: 'goto', l: this.peek().v });
          this.i += 2;
          this.need(';');
          return;
        case 'return': {
          this.i++;
          const e = this.is(';') ? null : this.expr();
          this.need(';');
          out.push({ k: 'return', e });
          return;
        }
        case 'asm': case '__asm__': case '_Static_assert':
          this.skipParens();
          return;
        default:
      }
      if (this.isType()) {
        this.declaration(out);
        return;
      }
    }
    if (this.is('{')) {
      out.push({ k: 'block', body: this.block() });
      return;
    }
    if (this.eat(';')) {
      out.push({ k: 'empty' });
      return;
    }
    const e = this.expr();
    this.need(';');
    out.push({ k: 'expr', e });
  }

  /** Lee una declaración de variables. */
  private declaration(out: Stmt[]): void {
    const spec = this.specifiers();
    if (this.eat(';')) return;
    do {
      const d = this.declarator(spec.type);
      while (this.is('__attribute__')) this.attribute({ packed: false, align: 0 });
      if (spec.storage === 'typedef') this.scope.ids.set(d.name, { kind: 'type', type: d.type });
      else if (d.type.k === 'func') this.scope.ids.set(d.name, this.host.linkFunc(d.name, d.type, false, this.scope));
      else if (spec.storage === 'extern') this.scope.ids.set(d.name, this.host.linkVar(d.name, d.type, false, this.scope));
      else if (spec.storage === 'static') {
        const v = this.host.linkVar(d.name, d.type, true, this.scope);
        v.defined = true;
        v.scope = this.scope;
        v.align = Math.max(spec.align, d.align);
        v.ro = !spec.section && this.is('=');
        if (this.eat('=')) v.init = this.initTokens();
        this.scope.ids.set(d.name, v);
      } else {
        const has = this.is('=');
        let type = d.type;
        if (has) {
          this.i++;
          // El nombre ya vale dentro de su inicializador (x = sizeof(x)).
          const v = type.k === 'array' && type.n < 0 ? null : this.local(d.name, type);
          const init = this.init();
          if (type.k === 'array' && type.n < 0) type = { ...type, n: this.host.initLength(type, init) };
          out.push({ k: 'decl', s: v ?? this.local(d.name, type), init });
        } else out.push({ k: 'decl', s: this.local(d.name, type), init: null });
      }
    } while (this.eat(','));
    this.need(';');
  }

  /** Cuerpo de una función, con sus parámetros como variables. */
  body(params: readonly { readonly name: string; readonly type: CType }[]): { params: LocalVar[]; body: Stmt[] } {
    this.scope = new Scope(this.scope);
    const ps = params.map((p, i) => this.local(p.name || `p${i}`, p.type));
    return { params: ps, body: this.block() };
  }

  /** Una expresión suelta entera (ensamblador). */
  static expression(host: ParserHost, toks: readonly Tok[], scope: Scope): Expr {
    const p = new Parser(host, toks, scope, GAS_PREC);
    const e = p.ternary();
    if (!p.done) p.fail('sobra algo');
    return e;
  }
}
export type { Sym };
