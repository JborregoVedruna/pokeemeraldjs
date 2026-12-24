import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ENGINE_PUBLIC, FIRERED_ROOT, GAME_PUBLIC, OUT_DIR, SOURCE_ROOT, SOURCE_VERSION, isHandMade } from './config';
import { EXTRACTORS } from './extractors';
import { distribute } from './lib/distribute';
import { createState } from './lib/Extractor';
import { OriginalSource } from './lib/OriginalSource';
import { SourceContext } from './lib/SourceContext';
import { verifySource } from './lib/verifySource';

/** De dónde se lee y dónde se escribe. */
export interface ExtractDirs {
  readonly out: string;
  readonly engine: string;
  readonly game: string;
  readonly source: string;
  /** El decompilado del juego original, si hace falta. */
  readonly original: string | null;
}

/** Las carpetas de siempre, según el juego que se extrae. */
const DEFAULT_DIRS: ExtractDirs = { out: OUT_DIR, engine: ENGINE_PUBLIC, game: GAME_PUBLIC, source: SOURCE_ROOT, original: SOURCE_VERSION === 'firered' ? FIRERED_ROOT : null };

/**
 * Extrae los datos y los reparte. Con `--only=a,b`, solo los de esos extractores; con `--verify`, solo mira que el decompilado esté entero.
 * @returns El código de salida.
 */
export const extract = async (args: readonly string[], log: (message: string) => void, dirs: ExtractDirs = DEFAULT_DIRS): Promise<number> => {
  log(`pokeemerald-expansion: ${dirs.source}`);
  const checks = verifySource(dirs.source);
  const missing = checks.filter((c) => !c.exists);
  for (const c of missing) log(`  FALTA ${c.key.padEnd(18)} ${c.path}`);
  if (missing.length > 0) {
    log(`\n${missing.length} rutas no encontradas. Revisa POKEEMERALD_PATH.`);
    return 1;
  }
  if (dirs.original !== null && !existsSync(join(dirs.original, 'src'))) {
    log(`\nNo está el decompilado de Rojo Fuego (pret/pokefirered) en ${dirs.original}. Revisa POKEFIRERED_PATH.`);
    return 1;
  }
  if (args.includes('--verify')) {
    log(`  ${checks.length} rutas OK`);
    return 0;
  }

  const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',');
  // Entero, desde cero: así se ve lo que ya no sale.
  if (!only && process.env['PIPELINE_RESUME'] !== '1') rmSync(dirs.out, { recursive: true, force: true });
  const [dataDir, assetsDir] = [join(dirs.out, 'data'), join(dirs.out, 'assets')];
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(assetsDir, { recursive: true });
  const ctx = { source: new SourceContext(dirs.source, SOURCE_VERSION), original: dirs.original === null ? null : new OriginalSource(dirs.original), dataDir, assetsDir, state: createState(), log };

  if (SOURCE_VERSION !== 'emerald') log(`  como ${SOURCE_VERSION} -> ${dataDir}`);
  let warningCount = 0;
  for (const extractor of EXTRACTORS) {
    if ((only && !only.includes(extractor.name)) || (extractor.games && !extractor.games.includes(SOURCE_VERSION))) continue;
    const started = Date.now();
    const report = await extractor.run(ctx);
    log(`\n[${report.name}] ${report.count} elementos en ${Date.now() - started} ms`);
    for (const o of report.outputs.slice(0, 6)) log(`  -> ${o}`);
    if (report.outputs.length > 6) log(`  … y ${report.outputs.length - 6} ficheros más`);
    for (const w of report.warnings) log(`  aviso: ${w}`);
    warningCount += report.warnings.length;
  }
  const shared = distribute({ from: dirs.out, engine: dirs.engine, game: dirs.game, reference: SOURCE_VERSION === 'emerald', complete: !only, own: isHandMade });
  for (const w of shared.warnings) log(`  aviso: ${w}`);
  log(`\nRepartido entre el motor y ${dirs.game}: ${shared.written} ficheros cambiados y ${shared.removed} borrados.`);
  log(`Listo (${warningCount} avisos).`);
  return 0;
};
