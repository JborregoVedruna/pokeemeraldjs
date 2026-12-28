import { afterEach, expect, it, vi } from 'vitest';
import { sheetOf } from '../../src/heartgold/characters';

const extractHeartGold = vi.hoisted(() => vi.fn((_args: readonly string[], log: (m: string) => void) => (log('hola'), 1)));
vi.mock('../../src/heartgold/extract', () => ({ extractHeartGold }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it('la orden lee los argumentos, escribe en la consola y acaba con su código', async () => {
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  vi.stubEnv('POKEHEARTGOLD_PATH', '/otro/heartgold');
  await import('../../src/heartgold/cli');
  expect(exit).toHaveBeenCalledWith(1);
  expect(write).toHaveBeenCalledWith('hola\n');
  const dirs = extractHeartGold.mock.calls[0]?.[2 as never] as unknown as Record<string, string>;
  expect(dirs['source']!.replace(/\\/g, '/')).toMatch(/otro\/heartgold$/);
  expect(dirs['game']!.replace(/\\/g, '/')).toMatch(/packages\/pokeheartgold\/public$/);
});

it('una hoja sin fotogramas no se puede hacer', () => {
  expect(() => sheetOf([], 3, 0)).toThrow('sin fotogramas');
});
