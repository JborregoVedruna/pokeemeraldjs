import type { Tok } from './lexer';

export interface IntType { readonly k: 'int'; readonly size: 1 | 2 | 4 | 8; readonly signed: boolean; readonly bool?: boolean }
export interface FloatType { readonly k: 'float'; readonly size: 4 | 8 }
export interface VoidType { readonly k: 'void' }
export interface PtrType { readonly k: 'ptr'; readonly to: CType }
export interface ArrayType { readonly k: 'array'; readonly of: CType; readonly n: number }
export interface FuncType { readonly k: 'func'; readonly ret: CType; readonly params: readonly { readonly name: string; readonly type: CType }[] }
export interface Member { readonly name: string; readonly type: CType; readonly off: number; readonly bit?: { readonly shift: number; readonly width: number } }
export interface StructType { readonly k: 'struct'; readonly tag: string; readonly union: boolean; members: Member[]; size: number; align: number; done: boolean }
export type CType = IntType | FloatType | VoidType | PtrType | ArrayType | FuncType | StructType;

export const S8: IntType = { k: 'int', size: 1, signed: true };
export const U8: IntType = { k: 'int', size: 1, signed: false };
export const S16: IntType = { k: 'int', size: 2, signed: true };
export const U16: IntType = { k: 'int', size: 2, signed: false };
export const S32: IntType = { k: 'int', size: 4, signed: true };
export const U32: IntType = { k: 'int', size: 4, signed: false };
export const S64: IntType = { k: 'int', size: 8, signed: true };
export const U64: IntType = { k: 'int', size: 8, signed: false };
export const BOOL: IntType = { k: 'int', size: 1, signed: false, bool: true };
export const F32: FloatType = { k: 'float', size: 4 };
export const F64: FloatType = { k: 'float', size: 8 };
export const VOID: VoidType = { k: 'void' };

/** Los bytes que ocupa un tipo. */
export const sizeOf = (t: CType): number => {
  switch (t.k) {
    case 'int': case 'float': return t.size;
    case 'ptr': return 4;
    case 'array': return Math.max(0, t.n) * sizeOf(t.of);
    case 'struct':
      if (!t.done) throw new Error(`struct ${t.tag} incompleta`);
      return t.size;
    default: return 1;
  }
};
/** A cuántos bytes se alinea un tipo. */
export const alignOf = (t: CType): number => (t.k === 'array' ? alignOf(t.of) : t.k === 'struct' ? t.align : t.k === 'int' || t.k === 'float' ? t.size : t.k === 'ptr' ? 4 : 1);

/** Un nombre del programa. */
export type Sym =
  | { readonly kind: 'type'; readonly type: CType }
  | { readonly kind: 'enum'; readonly v: number }
  | GlobalVar
  | GlobalFunc
  | LocalVar;

export interface GlobalVar { readonly kind: 'var'; readonly name: string; type: CType; init: Tok[] | null; defined: boolean; scope: Scope | null; addr: number; ro: boolean; align: number }
export interface GlobalFunc { readonly kind: 'func'; readonly name: string; readonly js: string; type: FuncType; body: Tok[] | null; scope: Scope | null; id: number; queued: boolean }
export interface LocalVar { readonly kind: 'local'; readonly js: string; readonly type: CType; taken: boolean; off: number }

/** Los nombres y los tipos que se ven en un sitio del código. */
export class Scope {
  readonly ids = new Map<string, Sym>();
  readonly tags = new Map<string, CType>();
  constructor(readonly parent: Scope | null) {}
  /** Lo que significa un nombre, buscando hacia fuera. */
  find(name: string): Sym | undefined {
    for (let s: Scope | null = this; s; s = s.parent) {
      const x = s.ids.get(name);
      if (x) return x;
    }
    return undefined;
  }
  /** El `struct`, `union` o `enum` con ese nombre, buscando hacia fuera. */
  tag(name: string): CType | undefined {
    for (let s: Scope | null = this; s; s = s.parent) {
      const x = s.tags.get(name);
      if (x) return x;
    }
    return undefined;
  }
}

export type Expr =
  | { readonly k: 'num'; readonly v: number; readonly t: CType }
  | { readonly k: 'str'; readonly v: string }
  | { readonly k: 'id'; readonly s: Sym; readonly n: string }
  | { readonly k: 'un'; readonly op: string; readonly e: Expr }
  | { readonly k: 'inc'; readonly op: '++' | '--'; readonly post: boolean; readonly e: Expr }
  | { readonly k: 'bin'; readonly op: string; readonly a: Expr; readonly b: Expr }
  | { readonly k: 'asg'; readonly op: string; readonly a: Expr; readonly b: Expr }
  | { readonly k: 'cond'; readonly c: Expr; readonly a: Expr; readonly b: Expr }
  | { readonly k: 'call'; readonly f: Expr; readonly args: readonly Expr[] }
  | { readonly k: 'mem'; readonly e: Expr; readonly n: string }
  | { readonly k: 'cast'; readonly t: CType; readonly e: Expr }
  | { readonly k: 'comp'; readonly t: CType; readonly init: Init }
  | { readonly k: 'sizeof'; readonly t: CType | null; readonly e: Expr | null }
  | { readonly k: 'stmts'; readonly body: readonly Stmt[] }
  | { readonly k: 'res'; readonly args: readonly string[] };

export type Designator = { readonly f: string } | { readonly from: number; readonly to: number };
export type Init = Expr | InitList;
export interface InitList { readonly k: 'list'; readonly items: readonly { readonly des: readonly Designator[]; readonly v: Init }[] }

export type Stmt =
  | { readonly k: 'expr'; readonly e: Expr }
  | { readonly k: 'decl'; readonly s: LocalVar; readonly init: Init | null }
  | { readonly k: 'if'; readonly c: Expr; readonly a: Stmt; readonly b: Stmt | null }
  | { readonly k: 'for'; readonly init: Stmt | null; readonly c: Expr | null; readonly step: Expr | null; readonly body: Stmt }
  | { readonly k: 'while'; readonly c: Expr; readonly body: Stmt }
  | { readonly k: 'do'; readonly c: Expr; readonly body: Stmt }
  | { readonly k: 'switch'; readonly e: Expr; readonly body: Stmt }
  | { readonly k: 'case'; readonly from: number; readonly to: number }
  | { readonly k: 'default' }
  | { readonly k: 'block'; readonly body: readonly Stmt[] }
  | { readonly k: 'return'; readonly e: Expr | null }
  | { readonly k: 'break' } | { readonly k: 'continue' } | { readonly k: 'empty' }
  | { readonly k: 'goto'; readonly l: string } | { readonly k: 'label'; readonly l: string };
