import { existsSync as exists, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** Los extractores cuando al decompilado le falta un fichero: lo dicen y siguen con lo demás. Necesita el decompilado (al medir la cobertura o con POKEJS_EXTRACT=1). */
const hidden = vi.hoisted(() => ({ is: (_path: string): boolean => false }));
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const hides = (path: unknown): boolean => typeof path === 'string' && hidden.is(path.replace(/\\/g, '/'));
  return {
    ...real,
    existsSync: (path: string) => !hides(path) && real.existsSync(path),
    readFileSync: (...args: Parameters<typeof real.readFileSync>) => {
      if (hides(args[0])) throw Object.assign(new Error(`ENOENT: ${String(args[0])}`), { code: 'ENOENT' });
      return real.readFileSync(...args);
    },
  };
});
const { SOURCE_ROOT } = await import('../src/config');
const { EXTRACTORS } = await import('../src/extractors');
const { createState } = await import('../src/lib/Extractor');
const { SourceContext } = await import('../src/lib/SourceContext');

const asked = process.env['POKEJS_EXTRACT'] === '1' || process.argv.includes('--coverage');
describe.skipIf(!asked || !exists(join(SOURCE_ROOT, 'src')))('si falta un fichero', () => {
  const out = mkdtempSync(join(tmpdir(), 'pokejs-missing-'));
  afterAll(() => rmSync(out, { recursive: true, force: true }));
  beforeEach(() => { hidden.is = () => false; });

  it.each([
    ['berries', /\/berry_trees\/cheri\.png$/, /Sin sprite de árbol para .*CHERI/],
    ['ui', /\/graphics\/fonts\/latin_normal\.png$/, /Sin fuente/],
    ['weather', /\/graphics\/weather\/rain\.png$/, /Falta graphics\/weather\/rain/],
    ['pokemonStorage', /\/wallpapers\/forest\/tilemap\.bin$/, /Sin fondo forest/],
    ['battleInterface', /\/backgrounds\/misty_terrain\.png$/, /Sin el fondo del campo misty/],
    ['gameConfig', /\/reel_symbols\/3\.png$/, /Falta el símbolo 3/],
    ['gameConfig', /\/slot_machine\/reel_symbols$/, /No están los símbolos/],
    ['gameConfig', /\/graphics\/roulette\/ball\.png$/, /ball\.png/],
    ['mail', /\/graphics\/mail\/orange\/tiles\.png$/, /Sin gráficos de la carta/],
  ] as const)('%s lo dice y sigue', async (name, file, warning) => {
    const extractor = EXTRACTORS.find((e) => e.name === name)!;
    const run = async () => extractor.run({ source: new SourceContext(SOURCE_ROOT, 'emerald'), original: null, dataDir: join(out, name, 'data'), assetsDir: join(out, name, 'assets'), state: createState(), log: () => {} });
    const whole = await run();
    let seen = 0;
    hidden.is = (path) => { const it = file.test(path); if (it) seen++; return it; };
    const partial = await run();
    // Se ha pedido el fichero, y el aviso es de más respecto a la extracción entera.
    expect(seen).toBeGreaterThan(0);
    const extra = partial.warnings.filter((w) => !whole.warnings.includes(w));
    expect(extra).toEqual([expect.stringMatching(warning)]);
  }, 120_000);

  it('una canción, una muestra o un grito que faltan no paran el sonido', async () => {
    const extractor = EXTRACTORS.find((e) => e.name === 'audio')!;
    const dataDir = join(out, 'audio/data');
    const assetsDir = join(out, 'audio/assets');
    mkdirSync(join(dataDir, 'maps'), { recursive: true });
    writeFileSync(join(dataDir, 'maps/Uno.json'), JSON.stringify({ music: 'MUS_PETALBURG' }));
    /** Extrae el sonido con esas especies: los avisos y el banco que queda. */
    const run = async (...species: string[]) => {
      const state = createState();
      for (const id of species) state.exportedSpecies.add(id);
      const { warnings } = await extractor.run({ source: new SourceContext(SOURCE_ROOT, 'emerald'), original: null, dataDir, assetsDir, state, log: () => {} });
      return { warnings, bank: JSON.parse(readFileSync(join(assetsDir, 'audio/bank.json'), 'utf8')) as { songs: string[]; cries: string[]; samples: Record<string, unknown> } };
    };
    const whole = await run('mudkip');
    expect([whole.bank.songs.includes('mus_petalburg'), whole.bank.cries.includes('mudkip')]).toEqual([true, true]);
    // Sin decir especies, se quedan los gritos que ya había.
    expect((await run()).bank.cries).toEqual(whole.bank.cries);
    // La primera muestra que usa alguna canción, y la canción del mapa.
    const sample = Object.keys(whole.bank.samples)[0]!;
    hidden.is = (path) => /mus_petalburg\.mid$/.test(path) || /\/direct_sound_samples\/(?!cries\/)[^/]+\.wav$/.test(path);
    const partial = await run('mudkip', 'nadie');
    expect(partial.warnings).toEqual(expect.arrayContaining([expect.stringContaining('mus_petalburg'), `Muestra sin WAV: ${sample}`, 'nadie: sin grito']));
    expect([partial.bank.songs.includes('mus_petalburg'), partial.bank.cries.includes('mudkip'), partial.bank.songs.length]).toEqual([false, true, whole.bank.songs.length - 1]);
  }, 180_000);
});
