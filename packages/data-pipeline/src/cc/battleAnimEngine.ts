import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Assembler } from './assembler';
import { Compiler } from './compiler';
import { ResourceLoader } from './resources';

/** Dónde queda cada cosa en la memoria (los registros, paletas, sprites y vídeo del GBA, más juntos). */
export const MEMORY = { io: 0x1000, palette: 0x2000, oam: 0x3000, vram: 0x10000, stack: 0x38000, rw: 0x40000, ro: 0x200000 } as const;

/** Lo que el juego necesita saber del motor compilado (assets/battle_anims/engine.json). */
export interface EngineMeta {
  readonly memory: typeof MEMORY & { readonly rwEnd: number; readonly roEnd: number };
  /** Número de cada movimiento, animación general, estado y especial. */
  readonly moves: Readonly<Record<string, number>>;
  readonly general: Readonly<Record<string, number>>;
  readonly status: Readonly<Record<string, number>>;
  readonly special: Readonly<Record<string, number>>;
  readonly species: Readonly<Record<string, number>>;
  readonly environments: Readonly<Record<string, number>>;
  readonly terrains: Readonly<Record<string, number>>;
  readonly types: Readonly<Record<string, number>>;
  readonly targets: Readonly<Record<string, number>>;
  readonly weather: Readonly<Record<string, number>>;
  readonly items: Readonly<Record<string, number>>;
  /** STAT_* y STAT_ANIM_* (el cambio de características). */
  readonly stats: Readonly<Record<string, number>>;
  readonly songs: Readonly<Record<number, string>>;
  /** Tamaño de cada gráfico, por dirección (para «descomprimirlo»). */
  readonly resources: readonly (readonly [number, number])[];
  /** Funciones que pone el motor. */
  readonly host: readonly string[];
}

export interface Engine {
  readonly code: string;
  readonly image: Uint8Array;
  readonly meta: EngineMeta;
  readonly compiler: Compiler;
}

/** Ficheros del original que participan, además de los battle_anim*.c. */
const UNITS = ['sprite.c', 'task.c', 'palette.c', 'bg.c', 'gpu_regs.c', 'trig.c', 'scanline_effect.c', 'battle_bg.c', 'battle_gfx_sfx_util.c', 'graphics.c', 'battle_main.c', 'battle_util.c', 'battle_util2.c', 'malloc.c', 'math_util.c',
  'dma3_manager.c', 'main.c', 'battle_intro.c', 'pokeball.c', 'item_icon.c', 'util.c', 'contest.c', 'battle_controllers.c', 'pokemon.c', 'move.c', 'item.c', 'random.c', 'sound.c', 'decompress.c', 'data.c', 'battle_environment.c', 'battle_scripting.c', 'field_weather.c', 'field_weather_effect.c'];

const PRELUDE = `typedef unsigned char uint8_t; typedef unsigned short uint16_t; typedef unsigned int uint32_t; typedef unsigned long long uint64_t;
typedef signed char int8_t; typedef short int16_t; typedef int int32_t; typedef long long int64_t;
typedef unsigned int size_t; typedef unsigned int uintptr_t; typedef int intptr_t; typedef int ptrdiff_t; typedef _Bool bool; typedef int va_list;`;

/** Se lo queda el motor: descomprimir, copiar memoria y sonar. */
const HOSTED = ['DecompressDataWithHeaderWram', 'DecompressDataWithHeaderVram', 'malloc_and_decompress', 'CpuSet', 'CpuFastSet', 'PlaySE', 'PlaySE12WithPanning', 'PlaySE1WithPanning', 'PlaySE2WithPanning', 'SE12PanpotControl',
  'IsSEPlaying', 'IsCryPlaying', 'IsCryPlayingOrClearCrySongs', 'StopCryAndClearCrySongs', 'IsBGMPlaying', 'RtcCalcLocalTime', 'SoftReset'];

const DEFINES = ['MODERN 1', 'EMERALD 1', 'TESTING 0', 'RELEASE 1', 'NDEBUG 1', '_(...) {0}', '__(...) {0}', 'COMPOUND_STRING(...) ((const u8*)0)', 'NULL ((void*)0)', 'true 1', 'false 0', 'UINT8_MAX 255', 'UINT32_MAX 0xffffffffu', '__FILE__ 0', '__LINE__ 0',
  // Memoria del GBA, en su sitio nuevo.
  `REG_BASE ${MEMORY.io}`, `PLTT ${MEMORY.palette}`, `OAM ${MEMORY.oam}`, `VRAM ${MEMORY.vram}`,
  'DmaSetUnchecked(n, src, dest, control) HostDma(n, src, dest, control)', 'DmaStop(n) HostDmaStop(n)', 'BLOCK_CROSS_JUMP',
  // Los avisos de depuración no hacen nada.
  'assertf(c, ...) if (!(c))', 'fatalAssertf(c, ...) ((void)0)', 'errorf(...) ((void)0)', 'DebugPrintf(...) ((void)0)'];

/** Roots del pegamento (cc/glue/battleAnims.c). */
const ROOTS = ['HostInit', 'HostNewLook', 'HostCommander', 'HostSpecies', 'HostBattler', 'HostContestant', 'HostContestTarget', 'HostMove', 'HostLaunch', 'HostFrame', 'HostVBlank', 'HostVisible', 'HostSpriteX', 'HostSpriteY', 'HostTasks', 'HostTime', 'HostForm', 'Alloc_'];

/**
 * Compila el motor de las animaciones de combate del original: los scripts (data/battle_anim_scripts.s), los
 * battle_anim*.c y lo que usan (sprites, tareas, paletas, fondos), con el pegamento de cc/glue/battleAnims.c.
 */
export const buildBattleAnimEngine = (root: string): Engine => {
  const resources = new ResourceLoader(root);
  const c = new Compiler({ root, includeDirs: ['include', 'src', '.'], resource: (args) => resources.load(args), hosted: new Set(HOSTED), blank: new Set(), rwBase: MEMORY.rw, roBase: MEMORY.ro });
  for (const d of DEFINES) c.pp.define(d);
  c.prelude(PRELUDE);
  c.unit(relative(root, join(dirname(fileURLToPath(import.meta.url)), 'glue/battleAnims.c')));
  const files = [...readdirSync(join(root, 'src')).filter((f) => /^battle_anim.*\.c$/.test(f)).sort(), ...UNITS];
  for (const f of files) if (existsSync(join(root, 'src', f))) c.unit(`src/${f}`);
  const asm = new Assembler(c, root);
  asm.file('asm/macros/battle_anim_script.inc');
  asm.file('data/battle_anim_scripts.s');
  asm.finish();
  const roots = ROOTS.map((r) => `${r}:${c.root(r)}`);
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
  const table1 = (prefix: string, omit?: RegExp): Record<string, number> => {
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
  for (const prefix of ['SE_', 'MUS_']) for (const [name, n] of Object.entries(table1(prefix))) songs[n] ??= `${prefix.toLowerCase()}${name}`;
  return {
    code,
    image: c.image.slice(MEMORY.rw, c.roEnd),
    compiler: c,
    meta: {
      memory: { ...MEMORY, rwEnd: c.rwEnd, roEnd: c.roEnd },
      moves: table1('MOVE_', /^MOVE_(TARGET|EFFECT|LIMITATION|RESULT)/), general: table1('B_ANIM_', /^B_ANIM_STATUS_/), status: table1('B_ANIM_STATUS_'), special: {},
      species: table1('SPECIES_', /^SPECIES_(FLAG|GFX|SHINY)/), environments: table1('BATTLE_ENVIRONMENT_'), terrains: table1('B_TERRAIN_'), types: table1('TYPE_'), targets: table1('TARGET_'), weather: table1('B_WEATHER_'), items: table1('ITEM_', /^ITEM_(USE|FIELD|TYPE|B_USE)/),
      stats: table1('STAT_'),
      songs,
      resources: [...c.resources].sort((a, b) => a[0] - b[0]),
      host: hosts,
    },
  };
};
