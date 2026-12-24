import { mkdirSync, rmSync } from 'node:fs';
import { EXTRACTORS } from './extractors';
import { ENGINE_PUBLIC, GAME_PUBLIC, OUT_ASSETS, OUT_DATA, OUT_DIR, SOURCE_ROOT, SOURCE_VERSION, isHandMade } from './config';
import { distribute } from './lib/distribute';
import { createState } from './lib/Extractor';
import { SourceContext } from './lib/SourceContext';
import { verifySource } from './lib/verifySource';

/** Escribe una línea en la consola. */
const log = (message: string): void => {
  process.stdout.write(`${message}\n`);
};

/** Extrae los datos, todos o solo los de `--only=`. Devuelve el código de salida. */
const main = async (): Promise<number> => {
  log(`pokeemerald-expansion: ${SOURCE_ROOT}`);
  const checks = verifySource(SOURCE_ROOT);
  const missing = checks.filter((c) => !c.exists);
  for (const c of missing) log(`  FALTA ${c.key.padEnd(18)} ${c.path}`);
  if (missing.length > 0) {
    log(`\n${missing.length} rutas no encontradas. Revisa POKEEMERALD_PATH.`);
    return 1;
  }
  if (process.argv.includes('--verify')) {
    log(`  ${checks.length} rutas OK`);
    return 0;
  }

  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
  // Entero, desde cero: así se ve lo que ya no sale.
  if (!only && process.env['PIPELINE_RESUME'] !== '1') rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DATA, { recursive: true });
  mkdirSync(OUT_ASSETS, { recursive: true });
  const ctx = { source: new SourceContext(SOURCE_ROOT, SOURCE_VERSION), dataDir: OUT_DATA, assetsDir: OUT_ASSETS, state: createState(), log };

  if (SOURCE_VERSION !== 'emerald') log(`  como ${SOURCE_VERSION} -> ${OUT_DATA}`);
  let warningCount = 0;
  for (const extractor of EXTRACTORS) {
    if (only && !only.includes(extractor.name)) continue;
    const started = Date.now();
    const report = await extractor.run(ctx);
    log(`\n[${report.name}] ${report.count} elementos en ${Date.now() - started} ms`);
    for (const o of report.outputs.slice(0, 6)) log(`  -> ${o}`);
    if (report.outputs.length > 6) log(`  … y ${report.outputs.length - 6} ficheros más`);
    for (const w of report.warnings) log(`  aviso: ${w}`);
    warningCount += report.warnings.length;
  }
  const shared = distribute({ from: OUT_DIR, engine: ENGINE_PUBLIC, game: GAME_PUBLIC, reference: SOURCE_VERSION === 'emerald', complete: !only, own: isHandMade });
  for (const w of shared.warnings) log(`  aviso: ${w}`);
  log(`\nRepartido entre el motor y ${GAME_PUBLIC}: ${shared.written} ficheros cambiados y ${shared.removed} borrados.`);
  log(`Listo (${warningCount} avisos).`);
  return 0;
};

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    process.exit(1);
  },
);
