import type { MetatileRemap, MetatileSet } from '@pokejs/core';

const MAP_OFFSET = 7;

/** Cuerpo de una función C (de la llave de apertura a su cierre). */
export const functionBody = (c: string, name: string): string | null => {
  const start = new RegExp(`\\bvoid\\s+${name}\\s*\\(void\\)\\s*\\{`).exec(c);
  if (!start) return null;
  let depth = 0;
  for (let i = start.index + start[0].length - 1; i < c.length; i++) {
    if (c[i] === '{') depth++;
    else if (c[i] === '}' && --depth === 0) return c.slice(start.index + start[0].length, i);
  }
  return null;
};

/** Coordenadas de un array static const struct UCoords8 (sin MAP_OFFSET). */
export const parseCoords = (c: string, name: string): { x: number; y: number }[] => {
  const block = new RegExp(`${name}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(c)?.[1] ?? '';
  return [...block.matchAll(/\{\s*(\d+)\s*\+\s*MAP_OFFSET\s*,\s*(\d+)\s*\+\s*MAP_OFFSET\s*\}/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
};

/**
 * Specials de field_specials.c que recorren una zona y cambian cada casilla según su
 * metatile (switch (MapGridGetMetatileIdAt(x, y)) { case A: MapGridSetMetatileIdAt(x, y, B); }),
 * pulsan un interruptor de una lista (i == gSpecialVar_0x8004) o ponen toda una lista.
 */
export const parseMetatileRemap = (c: string, name: string, metatile: (label: string) => number): MetatileRemap | null => {
  const body = functionBody(c, name);
  if (!body) return null;
  const set = (expr: string): MetatileSet => ({ metatile: metatile(expr.replace(/\|\s*MAPGRID_IMPASSABLE/, '').trim()), impassable: /MAPGRID_IMPASSABLE/.test(expr) });
  const result: { -readonly [K in keyof MetatileRemap]: MetatileRemap[K] } = {};
  const ys = /for\s*\(\s*y\s*=\s*(\d+)\s*\+\s*MAP_OFFSET;\s*y\s*<\s*(\d+)\s*\+\s*MAP_OFFSET/.exec(body);
  const xs = /for\s*\(\s*x\s*=\s*(\d+)\s*\+\s*MAP_OFFSET;\s*x\s*<\s*(\d+)\s*\+\s*MAP_OFFSET/.exec(body);
  if (ys && xs) {
    result.area = { x0: Number(xs[1]), y0: Number(ys[1]), x1: Number(xs[2]), y1: Number(ys[2]) };
    const rules: NonNullable<MetatileRemap['rules']> extends readonly (infer R)[] ? R[] : never = [];
    const sw = body.slice(body.indexOf('switch (MapGridGetMetatileIdAt(x, y))'));
    // Bloques: uno o varios "case X:" seguidos de sentencias hasta "break;".
    for (const block of sw.matchAll(/((?:case\s+\w+\s*:\s*)+)([\s\S]*?)break;/g)) {
      const froms = [...(block[1] ?? '').matchAll(/case\s+(\w+)/g)].map((m) => metatile(m[1] ?? ''));
      const stmts = block[2] ?? '';
      const cond = /if\s*\(\s*MapGridGetMetatileIdAt\(x,\s*y\s*-\s*1\)\s*==\s*(\w+)\s*\)\s*MapGridSetMetatileIdAt\(x,\s*y,\s*([^;]+)\);\s*else\s*MapGridSetMetatileIdAt\(x,\s*y,\s*([^;]+)\);/.exec(stmts);
      const plain = /MapGridSetMetatileIdAt\(x,\s*y,\s*([^;]+)\);/.exec(stmts);
      for (const from of froms) {
        if (cond) rules.push({ from, ifAbove: metatile(cond[1] ?? ''), to: set(cond[2] ?? ''), elseTo: set(cond[3] ?? '') });
        else if (plain) rules.push({ from, to: set((plain[1] ?? '').replace(/\)$/, '')) });
      }
    }
    result.rules = rules;
  }
  // for (i…) { if (i == gSpecialVar_0x8004) Set(coords[i], A) else Set(coords[i], B) }
  const select = /(\w+)\[i\]\.x,\s*\1\[i\]\.y,\s*(\w+)\);\s*else\s*MapGridSetMetatileIdAt\(\1\[i\]\.x,\s*\1\[i\]\.y,\s*(\w+)\)/.exec(body);
  if (select && /i\s*==\s*gSpecialVar_0x8004/.test(body)) {
    result.select = { variable: 'VAR_0x8004', coords: parseCoords(c, select[1] ?? ''), selected: metatile(select[2] ?? ''), other: metatile(select[3] ?? '') };
  }
  // const struct UCoords8 *switchCoords = sX; … MapGridSetMetatileIdAt(switchCoords->x, switchCoords->y, A)
  const all = /=\s*(s\w+);[\s\S]*?MapGridSetMetatileIdAt\(\w+->x,\s*\w+->y,\s*(\w+)\)/.exec(body);
  if (all) result.fixed = { coords: parseCoords(c, all[1] ?? ''), set: { metatile: metatile(all[2] ?? ''), impassable: false } };
  void MAP_OFFSET;
  return result;
};
