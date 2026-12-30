import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SOURCE_PATHS } from '../src/config';
import type { ExtractDirs } from '../src/extract';
import type { ExtractContext, Extractor } from '../src/lib/Extractor';

/** La orden de extraer, con un decompilado vacío y extractores inventados: qué mira antes de empezar, qué cuenta y qué reparte. */
const fake = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('../src/extractors', () => ({ EXTRACTORS: fake.list }));
const { extract } = await import('../src/extract');

/** Un extractor que escribe un fichero y cuenta lo que se le diga. */
const extractor = (name: string, change: { file?: string; outputs?: string[]; warnings?: string[]; games?: string[] } = {}): Extractor => ({
  name,
  ...(change.games ? { games: change.games } : {}),
  run: async (ctx: ExtractContext) => {
    if (change.file) writeFileSync(join(ctx.dataDir, change.file), '{}');
    return { name, count: 3, outputs: change.outputs ?? [], warnings: change.warnings ?? [] };
  },
}) as unknown as Extractor;

let root = '';
let dirs: ExtractDirs;
let said: string[] = [];
const log = (message: string): void => void said.push(message);
/** Crea un fichero vacío y sus carpetas. */
const touch = (path: string, body = ''): void => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, body); };

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pokejs-extract-'));
  said = [];
  fake.list.length = 0;
  dirs = { out: join(root, 'out'), engine: join(root, 'engine'), game: join(root, 'game'), source: join(root, 'source'), original: null };
  // Las que no llevan extensión son carpetas.
  for (const path of Object.values(SOURCE_PATHS)) if (/\.\w+$/.test(path)) touch(join(dirs.source, path)); else mkdirSync(join(dirs.source, path), { recursive: true });
  for (const path of ['include/constants/pokemon.h']) touch(join(dirs.source, path));
  // De la configuración se lee la carpeta entera.
  mkdirSync(join(dirs.source, 'include/config'), { recursive: true });
});
afterEach(() => { rmSync(root, { recursive: true, force: true }); vi.unstubAllEnvs(); });

describe('antes de empezar', () => {
  it('si al decompilado le falta algo, dice qué y no toca nada', async () => {
    rmSync(join(dirs.source, SOURCE_PATHS.movesInfo));
    touch(join(dirs.out, 'data/viejo.json'));
    expect(await extract([], log, dirs)).toBe(1);
    expect(said.join('\n')).toMatch(/FALTA movesInfo[\s\S]*1 rutas no encontradas/);
    expect(existsSync(join(dirs.out, 'data/viejo.json'))).toBe(true);
  });

  it('si hace falta el del juego original y no está, lo dice', async () => {
    expect(await extract([], log, { ...dirs, original: join(root, 'nada') })).toBe(1);
    expect(said.at(-1)).toContain('POKEFIRERED_PATH');
  });

  it('con --verify solo mira', async () => {
    fake.list.push(extractor('uno', { file: 'uno.json' }));
    expect(await extract(['--verify'], log, dirs)).toBe(0);
    expect([said.at(-1), existsSync(dirs.out)]).toEqual([`  ${Object.keys(SOURCE_PATHS).length} rutas OK`, false]);
  });
});

describe('al extraer', () => {
  it('empieza de cero, cuenta lo de cada uno y reparte los ficheros', async () => {
    touch(join(dirs.out, 'data/viejo.json'));
    fake.list.push(
      extractor('uno', { file: 'uno.json', outputs: Array.from({ length: 8 }, (_, i) => `f${i}`), warnings: ['algo raro'] }),
      extractor('de-otro', { file: 'otro.json', games: ['firered'] }),
    );
    expect(await extract([], log, dirs)).toBe(0);
    const text = said.join('\n');
    expect(text).toMatch(/\[uno\] 3 elementos/);
    expect(text).toContain('… y 2 ficheros más');
    expect(text).toContain('aviso: algo raro');
    expect(text).toContain('Listo (1 avisos).');
    // El de otro juego no se ejecuta, y lo de la vez anterior ya no está.
    expect([text.includes('de-otro'), existsSync(join(dirs.out, 'data/viejo.json'))]).toEqual([false, false]);
    expect([dirs.engine, dirs.game].some((d) => existsSync(join(d, 'data/uno.json')))).toBe(true);
  });

  it('con --only, solo los que se dicen, sobre lo que ya había', async () => {
    touch(join(dirs.out, 'data/viejo.json'), '1');
    fake.list.push(extractor('uno', { file: 'uno.json' }), extractor('dos', { file: 'dos.json' }));
    expect(await extract(['--only=dos'], log, { ...dirs, original: dirs.source })).toBe(0);
    expect(['uno', 'dos'].map((n) => existsSync(join(dirs.out, `data/${n}.json`)))).toEqual([false, true]);
    expect(readFileSync(join(dirs.out, 'data/viejo.json'), 'utf8')).toBe('1');
  });
});
