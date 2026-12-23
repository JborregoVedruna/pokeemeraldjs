import { describe, expect, it } from 'vitest';
import { Compiler } from '../src/cc/compiler';
import { lex } from '../src/cc/lexer';

/** Compila un trozo de C y devuelve una función suya. */
const run = (source: string, name: string, ...args: number[]): number => {
  const c = new Compiler({ root: '.', includeDirs: [], resource: () => new Uint8Array(), hosted: new Set(), blank: new Set(), rwBase: 0x1000, roBase: 0x8000 });
  c.pp.define('ABS(x) ((x) < 0 ? -(x) : (x))');
  c.pp.define('CAT(a, b) a ## b');
  c.pp.define('FIRST(a, ...) a __VA_OPT__(+ __VA_ARGS__)');
  for (const d of ['PARENS ()', 'E1(...) __VA_ARGS__', 'EVAL(...) E1(E1(E1(__VA_ARGS__)))', 'EACH_(m, a, ...) m(a) __VA_OPT__(EACH_P PARENS (m, __VA_ARGS__))', 'EACH_P() EACH_', 'ADD(a) a +']) c.pp.define(d);
  c.prelude(`typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef signed char s8; typedef short s16; typedef int s32;\n${source}`);
  const js = c.root(name);
  const { functions, table } = c.code();
  const memory = c.image.slice(0, 0x10000).buffer;
  const make = new Function('memory', 'H', `const U8=new Uint8Array(memory),S8=new Int8Array(memory),U16=new Uint16Array(memory),S16=new Int16Array(memory),U32=new Uint32Array(memory),S32=new Int32Array(memory),F32=new Float32Array(memory),F64=new Float64Array(memory);
let SP=0x7000;const copy=(d,s,n)=>{U8.copyWithin(d,s,s+n);return d;};const zero=(d,n)=>{U8.fill(0,d,d+n);};${functions}\nconst F=${table};return ${js};`) as (m: ArrayBufferLike, h: object) => (...a: number[]) => number;
  return make(memory, {})(...args);
};

describe('compilador de C a JavaScript (cc/)', () => {
  it('aritmética con los tamaños de C', () => {
    expect(run('u8 f(u8 a) { a += 10; return a; }', 'f', 250)).toBe(4);
    expect(run('s16 f(s32 a) { return a; }', 'f', 40000)).toBe(40000 - 65536);
    expect(run('u32 f(u32 a, u32 b) { return a * b; }', 'f', 0xffffffff, 2)).toBe(0xfffffffe);
    expect(run('s32 f(s32 a, s32 b) { return a / b + a % b; }', 'f', -7, 2)).toBe(-4);
    expect(run('s32 f(void) { u32 a = 1; s32 b = -1; return b < a; }', 'f')).toBe(0);
    expect(run('s32 f(s8 x) { return x >> 1; }', 'f', -4)).toBe(-2);
  });

  it('structs, campos de bits, uniones y punteros', () => {
    const types = 'struct P { u8 a:3; u8 b:5; s16 v[4]; union { u32 w; u8 c[4]; } u; }; struct P g;';
    expect(run(`${types} s32 f(void) { struct P *p = &g; p->a = 9; p->b = 31; p->v[2] = -5; p->u.w = 0x01020304; return p->a + p->b + p->v[2] + p->u.c[3]; }`, 'f')).toBe(1 + 31 - 5 + 1);
    expect(run(`${types} s32 f(void) { return sizeof(struct P); }`, 'f')).toBe(16);
    expect(run('s32 f(void) { s16 a[4] = {1, 2, 3}; s16 *p = a; p++; *p++ += 5; return p - a + a[1] + a[3]; }', 'f')).toBe(9);
    // Un puntero a función partido en dos s16, como guarda el original los callbacks.
    expect(run('typedef s32 (*Fn)(s32); s32 twice(s32 x) { return x * 2; } s32 f(void) { s16 d[2]; Fn g = twice; d[0] = (u32)g; d[1] = (u32)g >> 16; g = (Fn)((u16)d[0] | (d[1] << 16)); return g(21); }', 'f')).toBe(42);
  });

  it('datos fijos con designadores, switch con caída y bucles', () => {
    expect(run('enum { A, B = 4, C }; const u16 t[] = { [C] = 7, 8, [A] = 1 }; s32 f(void) { return t[5] + t[6] * 10 + t[0] * 100 + sizeof(t) / sizeof(t[0]) * 1000; }', 'f')).toBe(7187);
    expect(run('s32 f(s32 n) { s32 r = 0; switch (n) { case 1: r++; case 2: r += 10; break; default: r = 99; } return r; }', 'f', 1)).toBe(11);
    expect(run('s32 f(void) { s32 i, n = 0; for (i = 0; i < 10; i++) { if (i == 3) continue; if (i == 6) break; n += i; } do { n--; } while (n > 5); return n; }', 'f')).toBe(5);
  });

  it('preprocesador: ##, __VA_OPT__ y macros dentro de macros', () => {
    expect(run('s32 f(void) { s32 xy = 5; return CAT(x, y) + ABS(-3) + FIRST(1) + FIRST(2, 3); }', 'f')).toBe(14);
    // RECURSIVELY(R_FOR_EACH(…)) de metaprogram.h: cada pasada vuelve a expandir lo que la anterior dejó a medias.
    expect(run('s32 f(void) { return EVAL(EACH_(ADD, 1, 20, 300)) 0; }', 'f')).toBe(321);
    expect(run('s32 f(s32 n) { switch (n) { case 1: n = 5; [[fallthrough]]; case 2: return n + 1; } return 0; }', 'f', 1)).toBe(6);
    expect(lex('a /* b */ + "c;" // d', 'x').map((t) => t.v)).toEqual(['a', '+', '"c;"']);
  });
});
