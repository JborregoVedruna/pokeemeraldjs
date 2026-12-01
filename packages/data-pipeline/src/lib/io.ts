import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const readText = (root: string, relative: string): string => readFileSync(join(root, relative), 'utf8');
export const readBinary = (root: string, relative: string): Buffer => readFileSync(join(root, relative));

export const writeJson = (file: string, data: unknown): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
};

export const writeBinary = (file: string, data: Uint8Array): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
};
