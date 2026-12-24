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

/** Escribe un fichero binario y crea su carpeta si no existe. */
export const writeBinary = (file: string, data: Uint8Array): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
};
