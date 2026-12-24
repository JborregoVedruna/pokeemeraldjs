import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Assembler } from './assembler';
import { Compiler } from './compiler';
import { ResourceLoader } from './resources';

/** Dónde queda cada cosa en la memoria (los registros, paletas, sprites y vídeo del GBA, más juntos). */
export const MEMORY = { io: 0x1000, palette: 0x2000, oam: 0x3000, vram: 0x10000, stack: 0x38000, rw: 0x40000, ro: 0x200000 } as const;

/** Lo que hace falta saber de cualquier motor compilado para ponerlo en marcha (GbaMachine). */
export interface MachineMeta {
  readonly memory: typeof MEMORY & { readonly rwEnd: number; readonly roEnd: number };
  readonly songs: Readonly<Record<number, string>>;
  readonly species: Readonly<Record<string, number>>;
  /** Tamaño de cada gráfico, por dirección (para «descomprimirlo»). */
  readonly resources: readonly (readonly [number, number])[];
  /** Funciones que pone el motor. */
  readonly host: readonly string[];
}

/** Qué se compila: el pegamento (cc/glue), los ficheros de src/, los scripts en ensamblador y las funciones que se llaman desde fuera. */
export interface EngineSpec {
  readonly glue: string;
  readonly units: readonly string[];
  readonly roots: readonly string[];
  readonly scripts?: readonly string[];
  readonly hosted?: readonly string[];
  readonly defines?: readonly string[];
  /** Código C con tablas que se sacan de los datos (un fichero más). */
  readonly generated?: string;
}

export interface CompiledEngine {
  readonly code: string;
  readonly image: Uint8Array;
  readonly meta: MachineMeta;
  readonly compiler: Compiler;
  /** Los números de una familia de constantes (enum y #define), sin su prefijo. */
  readonly constants: (prefix: string, omit?: RegExp) => Record<string, number>;
}

const PRELUDE = `typedef unsigned char uint8_t; typedef unsigned short uint16_t; typedef unsigned int uint32_t; typedef unsigned long long uint64_t;
typedef signed char int8_t; typedef short int16_t; typedef int int32_t; typedef long long int64_t;
typedef unsigned int size_t; typedef unsigned int uintptr_t; typedef int intptr_t; typedef int ptrdiff_t; typedef _Bool bool; typedef int va_list;`;

/** Se lo queda el motor: descomprimir, copiar memoria y sonar. */
const HOSTED = ['DecompressDataWithHeaderWram', 'DecompressDataWithHeaderVram', 'malloc_and_decompress', 'CpuSet', 'CpuFastSet', 'PlaySE', 'PlaySE12WithPanning', 'PlaySE1WithPanning', 'PlaySE2WithPanning', 'SE12PanpotControl',
  'IsSEPlaying', 'IsCryPlaying', 'IsCryPlayingOrClearCrySongs', 'StopCryAndClearCrySongs', 'IsBGMPlaying', 'RtcCalcLocalTime', 'SoftReset'];

const DEFINES = ['MODERN 1', 'TESTING 0', 'RELEASE 1', 'NDEBUG 1', '_(...) {0}', '__(...) {0}', 'COMPOUND_STRING(...) ((const u8*)0)', 'NULL ((void*)0)', 'true 1', 'false 0', 'UINT8_MAX 255', 'UINT32_MAX 0xffffffffu', '__FILE__ 0', '__LINE__ 0',
  // Memoria del GBA, en su sitio nuevo.
  `REG_BASE ${MEMORY.io}`, `PLTT ${MEMORY.palette}`, `OAM ${MEMORY.oam}`, `VRAM ${MEMORY.vram}`,
  'DmaSetUnchecked(n, src, dest, control) HostDma(n, src, dest, control)', 'DmaStop(n) HostDmaStop(n)', 'BLOCK_CROSS_JUMP',
  // Los avisos de depuración no hacen nada.
  'assertf(c, ...) if (!(c))', 'fatalAssertf(c, ...) ((void)0)', 'errorf(...) ((void)0)', 'DebugPrintf(...) ((void)0)'];


/** Compila un trozo del original (sus .c, tal cual) a JavaScript, con lo que falta puesto por su pegamento. */
export const buildEngine = (root: string, spec: EngineSpec): CompiledEngine => {
  const resources = new ResourceLoader(root);
  const c = new Compiler({ root, includeDirs: ['include', 'src', '.'], resource: (args) => resources.load(args), hosted: new Set([...HOSTED, ...(spec.hosted ?? [])]), blank: new Set(), rwBase: MEMORY.rw, roBase: MEMORY.ro });
  for (const d of [...DEFINES, ...(spec.defines ?? ['EMERALD 1'])]) c.pp.define(d);
  c.prelude(PRELUDE);
  c.unit(relative(root, join(dirname(fileURLToPath(import.meta.url)), 'glue', spec.glue)));
  if (spec.generated) {
    const dir = mkdtempSync(join(tmpdir(), 'pokejs-'));
    const file = join(dir, 'generated.c');
    writeFileSync(file, spec.generated);
    c.unit(relative(root, file));
    rmSync(dir, { recursive: true, force: true });
  }
  for (const f of spec.units) if (existsSync(join(root, 'src', f))) c.unit(`src/${f}`);
  if (spec.scripts) {
    const asm = new Assembler(c, root);
    for (const f of spec.scripts) asm.file(f);
    asm.finish();
  }
  const roots = spec.roots.map((r) => `${r}:${c.root(r)}`);
  const { functions, table } = c.code();
  const hosts = [...c.externFuncs].sort();
  const code = `"use strict";
const U8=new Uint8Array(memory),S8=new Int8Array(memory),U16=new Uint16Array(memory),S16=new Int16Array(memory),U32=new Uint32Array(memory),S32=new Int32Array(memory),F32=new Float32Array(memory),F64=new Float64Array(memory);
let SP=${MEMORY.rw - 16};
const copy=(d,s,n)=>{U8.copyWithin(d,s,s+n);return d;};
const zero=(d,n)=>{U8.fill(0,d,d+n);};
${functions}
const F=${table};
return {${roots.join(',')},call:(i,...a)=>F[i](...a),reset:()=>{SP=${MEMORY.rw - 16};}};`;
  const constants = (prefix: string, omit?: RegExp): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const [name, s] of c.shared.ids) if (s.kind === 'enum' && name.startsWith(prefix) && !(omit?.test(name))) out[name.slice(prefix.length).toLowerCase()] = s.v;
    for (const [name, m] of c.pp.macros) {
      if (!name.startsWith(prefix) || m.params || m.body.length === 0 || omit?.test(name)) continue;
      try {
        out[name.slice(prefix.length).toLowerCase()] = c.evaluate(c.pp.expand(m.body));
      } catch {
        // No es un número.
      }
    }
    return out;
  };
  const songs: Record<number, string> = {};
  for (const prefix of ['SE_', 'MUS_']) for (const [name, n] of Object.entries(constants(prefix))) songs[n] ??= `${prefix.toLowerCase()}${name}`;
  return {
    code, image: c.image.slice(MEMORY.rw, c.roEnd), compiler: c, constants,
    meta: { memory: { ...MEMORY, rwEnd: c.rwEnd, roEnd: c.roEnd }, songs, species: constants('SPECIES_', /^SPECIES_(FLAG|GFX|SHINY)/), resources: [...c.resources].sort((a, b) => a[0] - b[0]), host: hosts },
  };
};
