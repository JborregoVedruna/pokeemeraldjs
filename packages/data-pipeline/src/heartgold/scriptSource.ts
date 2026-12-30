/** Lee los guiones de HeartGold (scr_seq/*.s): órdenes, movimientos y la tabla de lo que hace cada mapa al entrar. */
import { withBothVersions } from './bothVersions';
import type { HeartGoldSource } from './source';

const DIR = 'files/fielddata/script/scr_seq';

/** Una orden con sus argumentos, sin traducir. */
export interface RawCommand {
  readonly op: string;
  readonly args: readonly string[];
}

/** Un trozo de guion o de movimiento, desde su marca hasta la siguiente. */
export interface RawBlock {
  readonly name: string;
  readonly commands: readonly RawCommand[];
}

/** Un fichero de guiones. */
export interface RawBank {
  /** El nombre corto con el que se citan sus guiones: `T20`, o `0141` en los comunes. */
  readonly code: string;
  readonly number: string;
  readonly blocks: readonly RawBlock[];
}

/** Lo que hace un mapa al entrar (`*_hdr.s`), con los guiones sin resolver. */
export interface RawHeader {
  readonly onTransition: string | null;
  readonly onResume: string | null;
  readonly onLoad: string | null;
  readonly onFrame: readonly { readonly variable: string; readonly value: string; readonly script: string }[];
}

/** Parte los argumentos por las comas de fuera de los paréntesis. */
export const splitArgs = (text: string): string[] => {
  const out: string[] = [];
  let [depth, current] = [0, ''];
  for (const c of text) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) {
      out.push(current.trim());
      current = '';
    } else current += c;
  }
  if (current.trim()) out.push(current.trim());
  return out;
};

/** Lo que no son órdenes: directivas del ensamblador y las tablas. */
const NOISE = /^(\.|#|ScrDef)/;

/** Las banderas sin nombre de las que se borran cada día (de 0xAA0 a 0xB5F), con el nombre por el que las reconoce el motor. */
export const dailyNames = (text: string): string => text.replace(/\bFLAG_UNK_((?:A[A-F]|B[0-5])[0-9A-F])\b/g, 'FLAG_DAILY_$1');

/** Los trozos de un fichero, en orden. */
export const parseBlocks = (text: string): RawBlock[] => {
  const blocks: { name: string; commands: RawCommand[] }[] = [];
  // Alguno pone nombres propios a las variables (`#define FARFETCHD_X_COORD VAR_TEMP_x4000`).
  const aliases = new Map([...text.matchAll(/^#define[ \t]+(\w+)[ \t]+(\w+)/gm)].map((m) => [m[1] ?? '', m[2] ?? ''] as const));
  for (const raw of text.split('\n')) {
    const line = dailyNames(raw.replace(/\/\/.*$|@.*$/, '').trim());
    if (!line) continue;
    const label = /^(\w+):$/.exec(line)?.[1];
    if (label) {
      blocks.push({ name: label, commands: [] });
      continue;
    }
    if (NOISE.test(line)) continue;
    const m = /^(\w+)\s*(.*)$/.exec(line);
    if (m) blocks.at(-1)?.commands.push({ op: m[1] ?? '', args: splitArgs(m[2] ?? '').map((arg) => aliases.get(arg) ?? arg) });
  }
  return blocks;
};

/** Todos los ficheros de guiones, por su número (`0842`). */
export const readBanks = (source: HeartGoldSource): ReadonlyMap<string, RawBank> => new Map(
  source.list(DIR).flatMap((file) => {
    const m = /^scr_seq_(\d{4})(?:_(\w+))?\.s$/.exec(file);
    if (!m || m[2]?.endsWith('hdr')) return [];
    const number = m[1] ?? '';
    return [[number, { code: m[2] ?? number, number, blocks: parseBlocks(withBothVersions(m[2] ?? number, source.text(`${DIR}/${file}`))) }] as const];
  }),
);

/** Lo que hace cada mapa al entrar, por el número de su fichero. */
export const readMapHeaders = (source: HeartGoldSource): ReadonlyMap<string, RawHeader> => new Map(
  source.list(DIR).flatMap((file) => {
    const number = /^scr_seq_(\d{4})_\w*hdr\.s$/.exec(file)?.[1];
    if (!number) return [];
    const text = source.text(`${DIR}/${file}`);
    const entry = (name: string): string | null => new RegExp(`InitScriptEntry_${name}\\s+([^,\n]+)`).exec(text)?.[1]?.trim() ?? null;
    const onFrame = [...text.matchAll(/InitScriptGoToIfEqual\s+(.+)/g)].map((m) => {
      const [variable = '', value = '', script = ''] = splitArgs(m[1] ?? '');
      return { variable, value, script };
    });
    return [[number, { onTransition: entry('OnTransition'), onResume: entry('OnResume'), onLoad: entry('OnLoad'), onFrame }] as const];
  }),
);
