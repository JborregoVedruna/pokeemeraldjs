import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Assembler } from '../src/cc/assembler';
import { Compiler } from '../src/cc/compiler';
import { evalExpr } from '../src/lib/c/preprocessor';
import { expandFunctionMacros } from '../src/lib/c/macros';

const TYPES = 'typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef signed char s8; typedef short s16; typedef int s32; typedef unsigned long long u64; typedef long long s64; typedef float f32; typedef double f64;\n';
/** Un compilador vacío. */
const fresh = (root = '.'): Compiler => new Compiler({ root, includeDirs: [], resource: () => new Uint8Array([1, 2, 3, 4]), hosted: new Set(), blank: new Set(), rwBase: 0x1000, roBase: 0x8000 });
/** Compila un trozo de C y ejecuta su `f`. */
const run = (source: string, ...args: number[]): number => {
  const c = fresh();
  c.prelude(TYPES + source);
  return call(c, ...args);
};
/** Ejecuta la `f` de lo ya compilado. */
const call = (c: Compiler, ...args: number[]): number => {
  const js = c.root('f');
  const { functions, table } = c.code();
  const make = new Function('memory', 'H', `const U8=new Uint8Array(memory),S8=new Int8Array(memory),U16=new Uint16Array(memory),S16=new Int16Array(memory),U32=new Uint32Array(memory),S32=new Int32Array(memory),F32=new Float32Array(memory),F64=new Float64Array(memory);
let SP=0x7000;const copy=(d,s,n)=>{U8.copyWithin(d,s,s+n);return d;};const zero=(d,n)=>{U8.fill(0,d,d+n);};${functions}\nconst F=${table};return ${js};`) as (m: ArrayBufferLike, h: object) => (...a: number[]) => number;
  return make(c.image.slice(0, 0x10000).buffer, {})(...args);
};
const dir = mkdtempSync(join(tmpdir(), 'pokejs-cc-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
/** Compila un fichero entero, con su preprocesador, y ejecuta su `f`. */
const unit = (source: string): number => {
  writeFileSync(join(dir, 'u.c'), source);
  const c = fresh(dir);
  c.prelude(TYPES);
  c.unit('u.c');
  return call(c);
};

describe('rincones de C', () => {
  it('operaciones de 64 bits, al compilar y al ejecutar', () => {
    const op = (sign: string, a: number, b: number): number => run(`s32 f(s32 a, s32 b) { u64 x = a, y = b; return (s32)(x ${sign} y); }`, a, b);
    expect([op('+', 7, 2), op('-', 7, 2), op('*', 7, 2), op('/', 7, 2), op('%', 7, 2), op('<<', 7, 2), op('>>', 7, 2), op('&', 7, 2), op('|', 5, 2), op('^', 7, 2)]).toEqual([9, 5, 14, 3, 1, 28, 1, 2, 7, 5]);
    expect(run('s32 f(void) { return (s32)((0x100000000ULL | 6ULL) >> 1 & 0xffULL) + (s32)(12ULL ^ 10ULL) + (6 ^ 3) + (3 != 4); }')).toBe(3 + 6 + 5 + 1);
  });

  it('literales compuestos, un struct dentro de otro y lo que devuelve una función', () => {
    const types = 'struct A { s32 x; s32 y; }; struct B { struct A a; s32 z; };';
    expect(run(`${types} s32 f(void) { struct A *p = &(struct A){ 3, 4 }; return p->x * 10 + p->y; }`)).toBe(34);
    expect(run(`${types} const struct B g = { .a = (struct A){ 5, 6 }, .z = 7 }; s32 f(void) { return g.a.x * 100 + g.a.y * 10 + g.z; }`)).toBe(567);
    expect(run(`${types} const s16 *const t = (const s16[]){ 9, 8, 7 }; s32 f(void) { return t[2]; }`)).toBe(7);
    expect(run(`${types} const s32 t[3] = (const s32[3]){ 1, 2, 3 }; s32 f(void) { return t[1]; }`)).toBe(2);
    expect(run(`${types} const struct B g = { .a.y = 4, .z = 2 }; s32 f(void) { return g.a.y * 10 + g.z; }`)).toBe(42);
    expect(run(`${types} struct A make(s32 v) { struct A a = { v, v + 1 }; return a; } struct A again(s32 v) { return make(v); } s32 f(void) { return again(4).y; }`)).toBe(5);
    expect(run(`${types} s32 f(s32 n) { struct A a = { 1, 2 }, b = { 3, 4 }; struct A c = n ? a : b; return c.y; }`, 0)).toBe(4);
    // El estilo viejo de GCC, `campo: valor`.
    expect(run(`${types} const struct A g = { y: 6, x: 2 }; s32 f(void) { return g.x * 10 + g.y; }`)).toBe(26);
  });

  it('campos anónimos, huecos de bits, alineación y uniones sin nombre', () => {
    expect(run('struct S { u8 a:3; u8 :0; u8 b:2; union { u8 c; s8 d; }; u8 e; }; const struct S g = { 1, 2, { 255 }, 9 }; s32 f(void) { return g.a + g.b * 10 + g.d * 100 + g.e * 1000 + sizeof(struct S) * 100000; }')).toBe(1 + 20 - 100 + 9000 + 400000);
    expect(run('struct S { u8 a; _Static_assert(1, "bien"); u8 b __attribute__((aligned(4))); } __attribute__((aligned(8))); s32 f(void) { return sizeof(struct S); }')).toBe(8);
    expect(run('s32 f(void) { s32 a = 5; typeof(a) b = 2; __typeof__(u8) c = 300; return a + b + c; }')).toBe(5 + 2 + 44);
  });

  it('cadenas con escapes, también dentro de una función, y decimales', () => {
    expect(run('const char t[] = "a\\n\\t\\0\\\\"; s32 f(void) { return t[1] * 10000 + t[2] * 100 + t[3] + t[4] + sizeof(t) * 1000000; }')).toBe(6000000 + 100000 + 900 + 92);
    expect(run('s32 f(void) { char t[4] = "hi"; return t[0] + t[1] + t[2]; }')).toBe(104 + 105);
    expect(run('const f32 a = 1.5f; const f64 b = 2.25; s32 f(void) { return (s32)((a + b) * 4); }')).toBe(15);
    expect(run('s32 f(void) { s32 r = 1; ({ r += 4; }); return r; }')).toBe(5);
  });

  it('lo que no sabe hacer lo dice, con su sitio', () => {
    expect(() => run('s32 f(void) { goto fuera; fuera: return 1; }')).toThrow(/f\(\).*goto/);
    expect(() => run('s32 v; const s32 t = v; s32 f(void) { return t; }')).toThrow(/t: no es constante/);
    expect(() => unit('#if 1\n#error roto\n#endif\n')).toThrow(/#error en .*roto/);
    expect(() => run('s32 f(void) { 3 = 4; return 0; }')).toThrow(/asignar/);
  });

  it('direcciones y variables, por su nombre', () => {
    const c = fresh();
    c.prelude(`${TYPES} s32 suya = 4; extern s32 ajena; s32 f(void) { return suya; }`);
    expect(c.address('suya')).toBeGreaterThan(0);
    expect(c.variable('suya')).toBeTruthy();
    expect(c.variable('otra')).toBeUndefined();
    expect(c.func('f')).toBeTruthy();
    expect(() => c.address('otra')).toThrow(/otra/);
    expect(() => c.address('ajena')).toThrow(/ajena no tiene definición/);
    c.defineSymbol('otra', 0x1234);
    expect(c.address('otra')).toBe(0x1234);
  });

  it('condiciones del preprocesador: ?:, signos, letras y operadores', () => {
    const chosen = (condition: string): number => unit(`#if ${condition}\ns32 f(void) { return 1; }\n#else\ns32 f(void) { return 0; }\n#endif`);
    expect(['1 ? 0 : 1', '0 ? 0 : 1', "'a' == 97", "'\\n' == 10", '~0 == -1', '+3 - 2', '!NADA', '(7 ^ 5) == 2', '7 % 4 == 3', '1 << 3 == 8'].map(chosen)).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  });
});

describe('el ensamblador de los guiones de animación', () => {
  /** Ensambla unas líneas y devuelve los bytes desde una etiqueta. */
  const assemble = (text: string, label: string, count: number): number[] => {
    writeFileSync(join(dir, 'a.inc'), text);
    const c = fresh();
    c.prelude(TYPES);
    const a = new Assembler(c, dir);
    a.file('a.inc');
    const at = a.finish().get(label)!;
    return [...c.image.slice(at, at + count)];
  };
  it('condiciones encadenadas, alineación y palabras', () => {
    const chain = (n: number): string => `Uno:\n.byte 9\n.align 2\n.if ${n} == 1\n.byte 1\n.elseif ${n} == 2\n.byte 2\n.elseif ${n} == 2\n.byte 3\n.else\n.byte 4\n.endif\n.balign 4\n.2byte 0x102\n`;
    expect(assemble(chain(1), 'Uno', 10)).toEqual([9, 0, 0, 0, 1, 0, 0, 0, 2, 1]);
    expect(assemble(chain(2), 'Uno', 5)).toEqual([9, 0, 0, 0, 2]);
    expect(assemble(chain(3), 'Uno', 5)).toEqual([9, 0, 0, 0, 4]);
  });
  it('lo que está mal escrito se dice con su fichero', () => {
    expect(() => assemble('Uno:\n.4byte 1 +\n', 'Uno', 4)).toThrow(/a\.inc: 1 \+/);
  });
});

describe('macros y expresiones de los datos', () => {
  it('cada operador, los signos y lo que está mal escrito', () => {
    const none = new Map<string, string>();
    expect(['5 ^ 1', '6 & 3', '16 >> 2', '7 % 4', '+4', '~5', '1 << 4', '-(2)'].map((e) => evalExpr(e, none as never))).toEqual([4, 2, 4, 3, 4, -6, 16, -2]);
    expect(() => evalExpr('* 3', none as never)).toThrow(/Operador inesperado/);
  });
  it('un # hace una cadena; una coma o un paréntesis dentro de comillas no cuentan; sin cerrar, se queda igual', () => {
    const macros = new Map([['M', { params: ['a', 'b'], body: 'x(#a, b)' }], ['R', { params: ['a'], body: 'R(a a)' }]]);
    expect(expandFunctionMacros('M(uno, "d,o)s")', macros)).toBe('x("uno", "d,o)s")');
    expect(expandFunctionMacros('M(uno, "dos', macros)).toBe('M(uno, "dos');
    expect(expandFunctionMacros('M(uno, dos', macros)).toBe('M(uno, dos');
    // Una que se llama a sí misma no se expande sin fin.
    expect(expandFunctionMacros('R(1)', macros, 2)).toBe('R(1 1 1 1)');
  });
});
