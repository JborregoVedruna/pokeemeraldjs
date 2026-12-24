import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Lee un fichero de texto del decompilado. */
export const readText = (root: string, relative: string): string => readFileSync(join(root, relative), 'utf8');
/** Lee un fichero binario del decompilado. */
export const readBinary = (root: string, relative: string): Buffer => readFileSync(join(root, relative));

/** Escribe un JSON y crea su carpeta si no existe. */
export const writeJson = (file: string, data: unknown): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
};

/** Un JSON con un salto de línea por elemento solo hasta cierta profundidad: para las listas largas de números. */
export const compactJson = (data: unknown, depth: number, indent = ''): string => {
  if (depth === 0 || typeof data !== 'object' || data === null) return JSON.stringify(data);
  const inner = `${indent}  `;
  const items = Array.isArray(data)
    ? data.map((v) => `${inner}${compactJson(v, depth - 1, inner)}`)
    : Object.entries(data).filter(([, v]) => v !== undefined).map(([k, v]) => `${inner}${JSON.stringify(k)}: ${compactJson(v, depth - 1, inner)}`);
  const [open, close] = Array.isArray(data) ? ['[', ']'] : ['{', '}'];
  return items.length === 0 ? `${open}${close}` : `${open}\n${items.join(',\n')}\n${indent}${close}`;
};

/** Escribe un JSON de listas largas, un elemento por línea hasta esa profundidad. */
export const writeCompactJson = (file: string, data: unknown, depth: number): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${compactJson(data, depth)}\n`, 'utf8');
};

/** Escribe un fichero binario y crea su carpeta si no existe. */
export const writeBinary = (file: string, data: Uint8Array): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
};
