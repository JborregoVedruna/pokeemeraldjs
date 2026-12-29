import { describe, expect, it } from 'vitest';
import type { AreaBoardController, AreaObjectsController, MapMachine, SafariAreasState } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame } from './harness';

const MAP = 'SafariZoneEntranceExterior';
/** Una Zona Safari sin objetos, con esos lotes. */
const areas = (extra: Partial<SafariAreasState> = {}): SafariAreasState => ({ areas: [0, 7, 1, 5, 3, 6].map((area) => ({ area, objects: [] })), days: Array.from({ length: 12 }, () => 0), waiting: 0, lots: 4, since: 0, news: [], ...extra });
/** Una partida dentro de la Zona Safari, en esa casilla; `pick` elige de la lista y `board` hace algo en el tablero. */
const inside = async ({ pick, board, x = 16, y = 16, facing = 'up', patch = {}, state = areas() as SafariAreasState | null }: { pick?: (list: AreaObjectsController) => number | null; board?: (b: AreaBoardController) => void; x?: number; y?: number; facing?: 'up' | 'down' | 'left' | 'right'; patch?: Record<string, unknown>; state?: SafariAreasState | null } = {}) => {
  const drawn: (readonly MapMachine[])[] = [];
  const game = await startGame('johto/19-elite-four', {
    openAreaObjects: async (list: AreaObjectsController) => pick?.(list) ?? null, openAreaBoard: async (b: AreaBoardController) => board?.(b), refreshMachines: async (machines: readonly MapMachine[]) => void drawn.push(machines),
  } as never, 1, {}, JOHTO);
  const flags = [...game.app.session.requirePlayer().data.flags, 'FLAG_SYS_SAFARI_MODE'];
  await game.moveTo('johto/19-elite-four', { mapId: MAP, position: { x, y }, facing }, { flags, safari: { balls: 30, steps: 0, caught: 0, pokeblocksUsed: 0 }, ...(state ? { safariAreas: state } : {}), ...patch });
  const player = () => game.app.session.requirePlayer();
  return { game, drawn, player, safari: game.app.scripts.safariAreas, own: () => player().data.safariAreas! };
};

describe.runIf(hasJohto)('la Zona Safari a gusto del jugador', () => {
  it('cada hueco tiene su zona, y al pasar de una a otra cambian los Pokémon', async () => {
    const { game, player } = await inside({ x: 30, y: 16 });
    const seen = () => JSON.stringify(game.app.session.currentMap!.data.encounters);
    const first = seen();
    expect(game.app.session.currentMap!.data.encounters.length).toBeGreaterThan(0);
    // En el mapa se cambia de hueco por la casilla 32.
    for (const x of [31, 32]) {
      game.app.session.player = player().with({ location: { ...player().data.location, position: { x, y: 16 } } });
      await game.app.scripts.safariAreas.afterStep();
    }
    expect(seen()).not.toBe(first);
    // Andar dentro no gasta pasos.
    expect(player().data.safari).toMatchObject({ balls: 30, steps: 0 });
  });

  it('la primera vez toca un conjunto al azar; en otro mapa no hace nada', async () => {
    const { own, game, safari } = await inside({ state: null });
    expect([own().areas.length, own().lots]).toEqual([6, 0]);
    // Sin objetos que poner, delante no se ofrece nada.
    expect(await safari.script()).toBeNull();
    await game.moveTo('johto/06-goldenrod', { mapId: 'Goldenrod', position: { x: 10, y: 10 }, facing: 'up' });
    expect([await safari.script(), await safari.check(), await safari.decorate(), (await safari.inFront()).id]).toEqual([null, 3, 255, 255]);
    await safari.remove(0);
    await safari.afterStep();
    await safari.leave();
    await safari.phone();
    await safari.pass(1);
    expect(game.app.session.requirePlayer().data.safariAreas).toBeUndefined();
  });

  it('se pone un objeto, estorba, atrae y se quita', async () => {
    let seen: AreaObjectsController | null = null;
    const { game, own, drawn, safari, player } = await inside({ pick: (list) => { seen = list; return 3; } });
    await game.app.scripts.run((await safari.script())!, null);
    expect(seen).toMatchObject({ left: 30 });
    const object = (id: number) => seen!.objects.find((o) => o.id === id);
    expect([object(3)?.name, object(3)?.problem, object(10)?.problem]).toEqual(['Tree', null, 'land']);
    expect(own().areas[0]!.objects).toEqual([{ id: 3, x: 16, y: 15 }]);
    expect(drawn.at(-1)).toHaveLength(1);
    expect(await safari.inFront()).toEqual({ id: 3, index: 0 });
    await game.walk('up');
    expect(player().position.toJSON()).toEqual({ x: 16, y: 16 });
    await game.app.scripts.run((await safari.script())!, null);
    expect([own().areas[0]!.objects, drawn.at(-1)]).toEqual([[], []]);
    expect(game.said.join(' ')).toMatch(/Tree/);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('no se pone lo que no cabe, ni más de treinta', async () => {
    const full = areas({ areas: areas().areas.map((a, i) => (i === 0 ? { ...a, objects: Array.from({ length: 30 }, (_, n) => ({ id: 0, x: n, y: 0 })) } : a)) });
    const problems: (string | null)[] = [];
    const { safari, own } = await inside({ state: full, pick: (list) => { problems.push(...list.objects.map((o) => o.problem)); return 0; } });
    expect([await safari.check(), await safari.decorate(), new Set(problems)]).toEqual([1, 255, new Set(['full'])]);
    expect(own().areas[0]!.objects).toHaveLength(30);
  });

  it('en el agua, lo que va en el agua', async () => {
    const at = { x: 0, y: 0 };
    const { game } = await inside();
    // Una casilla con agua en las de delante, en el Humedal (el cuarto hueco).
    const { blocks } = game.app.session.currentMap!.data;
    const ground = blocks!.blocks[5]!.ground;
    const wet = (x: number, y: number): boolean => /[A-Z]/.test(ground[y * 32 + x] ?? '.');
    const all = Array.from({ length: 32 * 32 }, (_, i) => [i % 32, Math.floor(i / 32)] as const);
    const [wx, wy] = all.find(([x, y]) => x < 30 && [0, 1].every((dx) => [0, -1, -2].every((dy) => wet(x + dx, y + dy))))!;
    Object.assign(at, { x: blocks!.spots[3]!.x + wx, y: blocks!.spots[3]!.y + wy });
    const list: AreaObjectsController[] = [];
    const swim = (state: SafariAreasState) => inside({ ...at, state, patch: { movementMode: 'surf' }, pick: (l) => { list.push(l); return 10; } });
    const { safari, own } = await swim(areas());
    expect([await safari.check(), await safari.decorate()]).toEqual([0, 10]);
    expect(list[0]!.objects.find((o) => o.id === 0)?.problem).toBe('water');
    expect(own().areas[3]!.objects).toHaveLength(1);
    // Ya no hay sitio delante; y sin el lote de lo del agua, nada que poner.
    expect(await safari.check()).toBe(3);
    expect(await (await swim(areas({ lots: 0 }))).safari.check()).toBe(2);
  });

  it('el tablero cambia las zonas y sus nombres; si no se toca, no pasa nada', async () => {
    const steps: ((b: AreaBoardController) => void)[] = [
      (b) => {
        expect([b.kinds[0], b.kinds.length, b.areas(), b.counts(0)]).toEqual(['Plains', 12, [0, 7, 1, 5, 3, 6], [0, 0, 0, 0, 0]]);
        b.put(0, 0);
      },
      (b) => {
        b.put(0, 11);
        b.swap(0, 1);
      },
    ];
    const { safari, own, player } = await inside({ board: (b) => steps.shift()!(b) });
    await safari.customize();
    expect(player().hasFlag('FLAG_UNK_99D')).toBe(false);
    await safari.customize();
    expect([player().hasFlag('FLAG_UNK_99D'), own().areas.map((a) => a.area)]).toEqual([true, [7, 11, 1, 5, 3, 6]]);
    // Sin objetos que poner no se cuentan.
    const none = await inside({ state: areas({ lots: 0 }), board: (b) => expect(b.counts(0)).toBeNull() });
    await none.safari.customize();
  });

  it('los días pasan al salir, y el guarda avisa de lo nuevo', async () => {
    const trees = areas({ areas: areas().areas.map((a) => ({ ...a, objects: Array.from({ length: 29 }, (_, n) => ({ id: n % 9, x: n, y: 0 })) })) });
    const { safari, own, player, game } = await inside({ state: trees });
    await safari.pass(60);
    expect([own().waiting, own().days[0]]).toEqual([60, 0]);
    await safari.leave();
    expect([own().waiting, own().days[0], own().days[2], own().news.length > 0]).toEqual([0, 60, 0, true]);
    await safari.phone();
    const flag = [...player().data.flags].find((f) => f.includes('BAOBA_NEWS'))!;
    expect(flag).toBeDefined();
    const before = game.said.length;
    await game.app.scripts.run('Script_Phone_BAOBA_News', null);
    expect(game.said.slice(before).join(' ')).toContain('slight change');
    // Con unas pocas, dice cuáles.
    game.app.session.player = player().with({ safariAreas: { ...own(), news: [0, 7] } });
    await game.app.scripts.run('Script_Phone_BAOBA_News', null);
    expect(game.said.slice(before).join(' ')).toMatch(/Plains and the\s+Swamp/);
    expect([own().news, player().hasFlag(flag), badTexts(game.said)]).toEqual([[], false, []]);
    // Fuera de la zona, los días cuentan en el momento.
    game.app.session.player = player().clearFlag('FLAG_SYS_SAFARI_MODE');
    await safari.pass(5);
    expect(own().days[0]).toBe(65);
  });

  it('el guarda llama con sus pruebas y sus objetos', async () => {
    const { safari, own, player, game } = await inside({ state: areas({ lots: 0 }) });
    game.app.session.player = player().setVar('VAR_UNK_4057', 3);
    game.wait(181);
    await safari.phone();
    await safari.phone();
    expect(player().hasFlag('FLAG_PHONE_BAOBA_TEST') || [...player().data.flags].some((f) => /BAOBA_TEST/.test(f))).toBe(true);
    for (const [call, story, lots] of [['Test', 4, 0], ['First', 7, 1], ['More', 7, 2], ['Last', 7, 3], ['All', 7, 4]] as const) {
      await game.app.scripts.run(`Script_Phone_BAOBA_${call}`, null);
      expect([call, player().getVar('VAR_UNK_4057'), own().lots]).toEqual([call, story, lots]);
    }
    expect(badTexts(game.said)).toEqual([]);
  });

  it('la prueba pide el Pokémon capturado en la zona por el jugador', async () => {
    const { safari, player, game } = await inside();
    const mon = player().data.party[0]!;
    const party = (extra: object) => { game.app.session.player = player().with({ party: [{ ...mon, speciesId: 'geodude', isEgg: false, originalTrainer: { ...mon.originalTrainer, id: player().data.trainerId }, met: { ...mon.met, level: 15, mapSection: 'MAPSEC_SAFARI_ZONE' }, ...extra } as never] }); };
    party({});
    expect([await safari.passed(0), await safari.passed(1)]).toEqual([true, false]);
    for (const extra of [{ isEgg: true }, { met: { level: 15, mapSection: 'MAPSEC_ROUTE_29' } }, { met: { level: 1, mapSection: 'MAPSEC_SAFARI_ZONE' } }, { met: undefined }]) {
      party(extra);
      expect(await safari.passed(0)).toBe(false);
    }
  });
});
