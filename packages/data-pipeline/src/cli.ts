import { mkdirSync } from 'node:fs';
import { EXTRACTORS } from './extractors';
import { SOURCE_ROOT, SOURCE_VERSION, WEB_PUBLIC_ASSETS, WEB_PUBLIC_DATA } from './config';
import { createState } from './lib/Extractor';
import { SourceContext } from './lib/SourceContext';
import { verifySource } from './lib/verifySource';

const log = (message: string): void => {
  process.stdout.write(`${message}\n`);
};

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
  mkdirSync(WEB_PUBLIC_DATA, { recursive: true });
  mkdirSync(WEB_PUBLIC_ASSETS, { recursive: true });
  const ctx = { source: new SourceContext(SOURCE_ROOT, SOURCE_VERSION), dataDir: WEB_PUBLIC_DATA, assetsDir: WEB_PUBLIC_ASSETS, state: createState(), log };

  if (SOURCE_VERSION !== 'emerald') log(`  como ${SOURCE_VERSION} -> ${WEB_PUBLIC_DATA}`);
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
  log(`\nListo (${warningCount} avisos).`);
  return 0;
};

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    process.exit(1);
  },
);
