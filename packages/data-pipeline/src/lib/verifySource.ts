import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SOURCE_PATHS, type SourcePathKey } from '../config';

export interface SourceCheck {
  readonly key: SourcePathKey;
  readonly path: string;
  readonly exists: boolean;
}

/** Comprueba que el repositorio de pokeemerald-expansion tiene la estructura esperada. */
export const verifySource = (sourceRoot: string): readonly SourceCheck[] =>
  (Object.keys(SOURCE_PATHS) as SourcePathKey[]).map((key) => {
    const path = join(sourceRoot, SOURCE_PATHS[key]);
    return { key, path, exists: existsSync(path) };
  });
