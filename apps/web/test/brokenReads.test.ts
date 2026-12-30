import { afterEach, describe, expect, it, vi } from 'vitest';
import { JOHTO, KANTO, badTexts, dataWith, johtoSaveNames, kantoSaveNames, saveNames, startGame, type Game } from './harness';

type Read = keyof ReturnType<typeof dataWith>;
/** Lo que se lee para completar algo (un nombre, un precio, una lista): si no se puede leer, el juego sigue sin ello. */
const TALKING = ['getItem', 'getMap', 'getEasyChat', 'getRegionMap', 'getDecorations', 'getBerries', 'getAllItems'] as const satisfies readonly Read[];
/** Y lo que solo piden las funciones especiales de los guiones. */
const SPECIALS = ['getItem', 'getMap', 'getEasyChat', 'getRegionMap', 'getDecorations', 'getAllItems', 'getMove', 'getHealLocations', 'getSpecies'] as const satisfies readonly Read[];
/** Las que no pueden hacer nada sin ese dato: enseñar el mapa, la minería, los movimientos que se recuerdan y crear un Pokémon. */
const NEEDS: Partial<Record<Read, readonly string[]>> = { getRegionMap: ['FieldShowRegionMap'], getAllItems: ['StartMining', 'TeachMoveRelearnerMove', 'Special_HasMoveToRelearn'], getSpecies: ['InitRoamer', 'ChooseStarter', 'CreateInGameTradePokemon', 'TeachMoveRelearnerMove', 'Special_HasMoveToRelearn'] };
/** Todas las partidas de prueba, con la carpeta de los datos de su juego. */
const SAVES = [...saveNames.map((name) => [name, ''] as const), ...kantoSaveNames.map((name) => [name, KANTO] as const), ...johtoSaveNames.map((name) => [name, JOHTO] as const)];

afterEach(() => vi.restoreAllMocks());

/** Con esa lectura rota, hace lo que se le diga en la partida: lo que se ha parado o se ha leído mal, y las veces que ha fallado. */
const breaking = async (read: Read, save: string, base: string, act: (g: Game, attempt: (what: string, work: () => Promise<unknown>) => Promise<void>) => Promise<void>) => {
  const g = await startGame(save, {}, 7, {}, base);
  const spy = vi.spyOn(dataWith({}, base), read).mockRejectedValue(new Error('no se puede leer') as never);
  const broken: string[] = [];
  await act(g, (what, work) => work().then(() => undefined, (e: unknown) => void broken.push(`${save} ${what}: ${e instanceof Error ? e.message : String(e)}`)));
  broken.push(...badTexts(g.said).map((text) => `${save}: ${JSON.stringify(text)}`));
  const failed = spy.mock.calls.length;
  spy.mockRestore();
  return { broken, failed };
};

describe('si un dato no se puede leer', () => {
  it.each(TALKING)('%s: se habla con todos los del mapa y no se para nada', async (read) => {
    const all: string[] = [];
    let times = 0;
    for (const [save, base] of SAVES) {
      const { broken, failed } = await breaking(read, save, base, async (g, attempt) => {
        // Cada personaje del mapa, con su guion.
        for (const [id, { event }] of [...g.app.session.objects]) if ('scriptId' in event && event.scriptId) await attempt(String(event.scriptId), () => g.app.scripts.run(String(event.scriptId), id));
      });
      all.push(...broken);
      times += failed;
    }
    // Se ha llegado a pedir: si no, no se habría probado nada.
    expect(times).toBeGreaterThan(0);
    expect(all).toEqual([]);
  }, 120_000);

  it.each(SPECIALS)('%s: ninguna función especial se para', async (read) => {
    const { broken, failed } = await breaking(read, '18d-lilycove', '', async (g, attempt) => {
      const { specials } = await g.app.queries.gameConfig();
      const { labels } = await (g.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load();
      const before = g.app.session.requirePlayer();
      for (const name of Object.keys(specials.actions)) {
        // Cada una desde el mismo punto de partida.
        g.app.session.player = before;
        g.app.session.mode = 'overworld';
        labels['Prueba'] = { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_0x8004', 0] }, { op: 'setvar', args: ['VAR_0x8005', 0] }, { op: 'special', args: [name] }, { op: 'end', args: [] }] };
        await attempt(name, () => g.app.scripts.run('Prueba'));
      }
      delete labels['Prueba'];
    });
    expect(failed).toBeGreaterThan(0);
    // «Reinicio» es de la propia prueba: lo que hace al acabarse el juego.
    expect(broken.filter((b) => !b.endsWith('GameClear: Reinicio') && !(NEEDS[read] ?? []).some((name) => b.includes(` ${name}: `)))).toEqual([]);
  }, 120_000);
});
