/** Utilidades para leer inicializadores designados de C ([KEY] = { .campo = valor, ... }). */

const OPEN: Record<string, string> = { '(': ')', '{': '}', '[': ']' };
const CLOSE = new Set([')', '}', ']']);

/** Recorre el texto respetando cadenas y anidamiento; llama a fn con cada carácter a profundidad 0. */
const scan = (text: string, fn: (ch: string, index: number, depth: number) => boolean | void): void => {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? '';
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (OPEN[ch]) depth++;
    else if (CLOSE.has(ch)) depth--;
    if (fn(ch, i, depth) === true) return;
  }
};

/** Índice del cierre que corresponde a la apertura en `start`. */
export const matchBracket = (text: string, start: number): number => {
  const open = text[start] ?? '';
  const close = OPEN[open];
  if (!close) throw new SyntaxError(`No hay apertura en ${start}`);
  let found = -1;
  scan(text.slice(start), (ch, i, depth) => {
    if (depth === 0 && ch === close) {
      found = start + i;
      return true;
    }
    return undefined;
  });
  if (found < 0) throw new SyntaxError(`Llave sin cerrar en ${start}`);
  return found;
};

/** Divide por un separador ignorando lo que esté dentro de (), {}, [] o cadenas. */
export const splitTopLevel = (text: string, separator = ','): string[] => {
  const parts: string[] = [];
  let last = 0;
  scan(text, (ch, i, depth) => {
    if (depth === 0 && ch === separator) {
      parts.push(text.slice(last, i));
      last = i + 1;
    }
  });
  parts.push(text.slice(last));
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
};

export interface DesignatedEntry {
  readonly key: string;
  readonly body: string;
}

/** Encuentra todas las entradas `[CLAVE] = { ... }` del texto. */
export const designatedEntries = (text: string, keyPattern = '[A-Z][A-Z0-9_]*'): DesignatedEntry[] => {
  const re = new RegExp(`\\[(${keyPattern})\\]\\s*=\\s*\\{`, 'g');
  const out: DesignatedEntry[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const open = m.index + m[0].length - 1;
    const close = matchBracket(text, open);
    out.push({ key: m[1] ?? '', body: text.slice(open + 1, close) });
    re.lastIndex = close + 1;
  }
  return out;
};

/**
 * Convierte el cuerpo de un struct en un mapa campo -> expresión.
 * Ignora macros sueltas sin punto (SHADOW(...), FOOTPRINT(...)) que preceden a un campo.
 */
export const parseFields = (body: string): Map<string, string> => {
  const fields = new Map<string, string>();
  for (const part of splitTopLevel(body)) {
    let start = -1;
    scan(part, (ch, i, depth) => {
      // Campos con nombre (.x = …) y anidados (.argument.twoTurnAttack = …, con la clave "argument.twoTurnAttack").
      if (depth === 0 && ch === '.' && /^\.\s*[A-Za-z_][\w.]*\s*=/.test(part.slice(i))) {
        start = i;
        return true;
      }
      return undefined;
    });
    if (start < 0) continue;
    const m = /^\.\s*([A-Za-z_][\w.]*)\s*=\s*([\s\S]*)$/.exec(part.slice(start));
    if (m?.[1]) fields.set(m[1], (m[2] ?? '').trim());
  }
  return fields;
};

/** Contenido de la primera llamada NAME( ... ) o null. */
export const macroArgs = (expr: string, name: string): string[] | null => {
  const m = new RegExp(`^\\s*${name}\\s*\\(`).exec(expr);
  if (!m) return null;
  const open = m[0].length - 1;
  const close = matchBracket(expr, open);
  return splitTopLevel(expr.slice(open + 1, close));
};

/** Elementos de un inicializador { a, b, c }. */
export const braceList = (expr: string): string[] => {
  const t = expr.trim();
  if (!t.startsWith('{')) return [t];
  return splitTopLevel(t.slice(1, matchBracket(t, 0)));
};

/** Concatena todos los literales "..." (como hace el compilador con cadenas adyacentes). */
export const stringLiterals = (expr: string): string => {
  const parts: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(expr))) parts.push(m[1] ?? '');
  return parts
    .join('')
    .replace(/\\n/g, '\n')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
};

/** Posiciones de ? y : de nivel superior de un ternario, o null. */
export const splitTernary = (expr: string): [string, string, string] | null => {
  let q = -1;
  let c = -1;
  let nested = 0;
  scan(expr, (ch, i, depth) => {
    if (depth !== 0) return undefined;
    if (ch === '?') {
      if (q < 0) q = i;
      else nested++;
    } else if (ch === ':' && q >= 0) {
      if (nested === 0) {
        c = i;
        return true;
      }
      nested--;
    }
    return undefined;
  });
  if (q < 0 || c < 0) return null;
  return [expr.slice(0, q).trim(), expr.slice(q + 1, c).trim(), expr.slice(c + 1).trim()];
};

/** Quita paréntesis exteriores redundantes. */
export const unwrapParens = (expr: string): string => {
  let t = expr.trim();
  while (t.startsWith('(') && matchBracket(t, 0) === t.length - 1) t = t.slice(1, -1).trim();
  return t;
};
