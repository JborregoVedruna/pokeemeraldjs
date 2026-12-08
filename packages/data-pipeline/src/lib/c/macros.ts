import { stripComments } from './preprocessor';

/** Macro con parámetros: `#define NOMBRE(a, b) cuerpo`. */
export interface FunctionMacro {
  readonly params: readonly string[];
  readonly body: string;
}

/** Lee las #define con parámetros de un fichero (las continuaciones con \ ya unidas). */
export const collectFunctionMacros = (raw: string): Map<string, FunctionMacro> => {
  const macros = new Map<string, FunctionMacro>();
  const text = stripComments(raw).replace(/\\\r?\n/g, ' ');
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*#\s*define\s+([A-Za-z_]\w*)\(([^)]*)\)\s*(.*)$/.exec(line);
    if (!m?.[1]) continue;
    macros.set(m[1], { params: (m[2] ?? '').split(',').map((p) => p.trim()).filter(Boolean), body: (m[3] ?? '').trim() });
  }
  return macros;
};

/** Argumentos de una llamada `NOMBRE(` que empieza en `open` (el paréntesis); devuelve también el cierre. */
const callArgs = (text: string, open: number): { args: string[]; end: number } | null => {
  let depth = 0;
  let start = open + 1;
  const args: string[] = [];
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      i = text.indexOf('"', i + 1);
      if (i < 0) return null;
      continue;
    }
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) {
        args.push(text.slice(start, i).trim());
        return { args: args.length === 1 && args[0] === '' ? [] : args, end: i + 1 };
      }
    } else if (ch === ',' && depth === 1) {
      args.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  return null;
};

/** Sustituye los parámetros en el cuerpo, con `#param` (cadena) y `a ## b` (pegado de tokens). */
const substitute = (macro: FunctionMacro, args: readonly string[]): string => {
  let body = macro.body;
  macro.params.forEach((param, i) => {
    const value = args[i] ?? '';
    body = body.replace(new RegExp(`(^|[^\\w#])#\\s*${param}\\b`, 'g'), (_, pre: string) => `${pre}"${value}"`);
    body = body.replace(new RegExp(`\\b${param}\\b`, 'g'), value);
  });
  return body.replace(/\s*##\s*/g, '');
};

/**
 * Expande en `text` las macros con parámetros dadas (también las que aparecen dentro de otras),
 * como hace el preprocesador de C con las entradas `[SPECIES_X] = MACRO(args)`.
 */
export const expandFunctionMacros = (text: string, macros: ReadonlyMap<string, FunctionMacro>, maxPasses = 8): string => {
  if (macros.size === 0) return text;
  const names = [...macros.keys()].sort((a, b) => b.length - a.length).join('|');
  const re = new RegExp(`\\b(${names})\\s*\\(`, 'g');
  let current = text;
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    let out = '';
    let last = 0;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(current))) {
      const macro = macros.get(m[1] ?? '');
      const call = macro ? callArgs(current, m.index + m[0].length - 1) : null;
      if (!macro || !call) continue;
      out += current.slice(last, m.index) + substitute(macro, call.args);
      last = call.end;
      re.lastIndex = call.end;
      changed = true;
    }
    if (!changed) return current;
    current = out + current.slice(last);
  }
  return current;
};

/** `[SPECIES_X] = MACRO,` con una macro sin parámetros cuyo valor es un struct `{ … }`: se sustituye. */
export const expandObjectEntries = (text: string, defines: ReadonlyMap<string, string>): string =>
  text.replace(/(\]\s*=\s*)([A-Z_][A-Z0-9_]*)(\s*,)/g, (all, pre: string, name: string, post: string) => {
    const value = defines.get(name)?.trim();
    return value?.startsWith('{') ? `${pre}${value}${post}` : all;
  });
