import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { SourceVersion } from '../src/config';

/**
 * Extraer de nuevo un juego da, byte a byte, lo que está guardado en el motor y en él. Necesita el decompilado y tarda unos minutos, así que solo
 * se hace al medir la cobertura (`npm run test:coverage`) o con POKEJS_EXTRACT=1.
 */
export const reproduces = async (version: SourceVersion): Promise<void> => {
  // Qué juego se lee se decide al cargar la configuración.
  process.env['POKEJS_SOURCE_VERSION'] = version;
  const { ENGINE_PUBLIC, FIRERED_ROOT, GAME_PUBLIC, INITIAL_SCOPE, SOURCE_ROOT } = await import('../src/config');
  const { EXTRACTORS } = await import('../src/extractors');
  const { createState } = await import('../src/lib/Extractor');
  const { OriginalSource } = await import('../src/lib/OriginalSource');
  const { SourceContext } = await import('../src/lib/SourceContext');
  const { CATALOG, filesIn } = await import('../src/lib/distribute');
  const { validateData } = await import('../src/lib/validateData');
  const asked = process.env['POKEJS_EXTRACT'] === '1' || process.argv.includes('--coverage');
  const original = version === 'firered' ? FIRERED_ROOT : null;
  const enabled = asked && existsSync(join(SOURCE_ROOT, 'src')) && (original === null || existsSync(join(original, 'src'))) && existsSync(join(GAME_PUBLIC, 'data/game_config.json'));

  describe.skipIf(!enabled)(`extraer ${version} da lo mismo que lo guardado`, () => {
    const out = enabled ? mkdtempSync(join(tmpdir(), 'pokejs-extract-')) : '';
    const context = enabled ? { source: new SourceContext(SOURCE_ROOT, version), original: original === null ? null : new OriginalSource(original), dataDir: join(out, 'data'), assetsDir: join(out, 'assets'), state: createState(), log: () => undefined } : null;
    const seen = new Set<string>();
    afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }); });

    it.each(EXTRACTORS.filter((e) => !e.games || e.games.includes(version)).map((e) => [e.name, e] as const))('%s', async (name, extractor) => {
      const report = await extractor.run(context!);
      expect(report.name).toBe(name);
      const different = filesIn(out).filter((path) => {
        if (seen.has(path)) return false;
        seen.add(path);
        const stored = [join(GAME_PUBLIC, path), join(ENGINE_PUBLIC, path)].find((f) => existsSync(f));
        return !stored || !readFileSync(stored).equals(readFileSync(join(out, path)));
      });
      expect(different).toEqual([]);
    }, 900_000);

    it('y lo extraído es coherente', () => {
      expect(CATALOG.every((file) => seen.has(file))).toBe(true);
      const { errors, summary } = validateData(join(out, 'data'), join(out, 'assets'), INITIAL_SCOPE.maps);
      expect(errors).toEqual([]);
      expect(summary).toContain('1025 especies');
    }, 120_000);
  });
};
