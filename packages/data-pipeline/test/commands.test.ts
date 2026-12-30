import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Las órdenes de consola: escriben lo que se les dice y acaban con su código. */
const extract = vi.hoisted(() => vi.fn());
const validateData = vi.hoisted(() => vi.fn());
vi.mock('../src/extract', () => ({ extract }));
vi.mock('../src/lib/validateData', () => ({ validateData }));

let out = '';
let failed = '';
let codes: unknown[] = [];
beforeEach(() => {
  [out, failed, codes] = ['', '', []];
  vi.resetModules();
  vi.spyOn(process, 'exit').mockImplementation(((code: unknown) => void codes.push(code)) as never);
  vi.spyOn(process.stdout, 'write').mockImplementation(((text: string) => { out += text; return true; }) as never);
  vi.spyOn(process.stderr, 'write').mockImplementation(((text: string) => { failed += text; return true; }) as never);
});
afterEach(() => vi.restoreAllMocks());

it('extraer: su código, o 1 con el fallo si revienta', async () => {
  extract.mockImplementationOnce(async (_args: unknown, log: (m: string) => void) => (log('hola'), 0));
  await import('../src/cli');
  await vi.waitFor(() => expect(codes).toEqual([0]));
  expect(out).toBe('hola\n');
  // Un error con su pila, uno sin ella y algo que no es un error.
  for (const [thrown, text] of [[new Error('se rompe'), 'se rompe'], [Object.assign(new Error('sin pila'), { stack: undefined }), 'sin pila'], ['a pelo', 'a pelo']] as const) {
    codes = [];
    vi.resetModules();
    extract.mockRejectedValueOnce(thrown);
    await import('../src/cli');
    await vi.waitFor(() => expect(codes).toEqual([1]));
    expect(failed).toContain(text);
  }
});

it('validar: OK y 0, o la lista de errores y 1', async () => {
  validateData.mockReturnValueOnce({ errors: [], summary: '3 mapas' });
  await import('../src/validate');
  expect([codes, out]).toEqual([[0], 'OK: 3 mapas.\n']);
  vi.resetModules();
  validateData.mockReturnValueOnce({ errors: ['falta algo'], summary: '' });
  await import('../src/validate');
  expect([codes, failed]).toEqual([[0, 1], '1 errores:\n  - falta algo\n']);
});
