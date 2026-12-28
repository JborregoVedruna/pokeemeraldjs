import { describe, expect, it } from 'vitest';
import { startGame, type Game } from './harness';
import { orders } from './orders';

const player = (g: Game) => g.app.session.requirePlayer();
const set = (g: Game, vars: Record<string, number>): void => { for (const [k, v] of Object.entries(vars)) g.app.session.player = player(g).setVar(k, v); };
const vars = (g: Game, ...names: string[]): number[] => names.map((n) => player(g).getVar(n));
/** Llama a un `special` y devuelve lo que deja en VAR_RESULT. */
const ask = async (g: Game, name: string): Promise<number> => {
  set(g, { VAR_PRUEBA: 9999 });
  await orders(g, ['specialvar', 'VAR_RESULT', name], ['copyvar', 'VAR_PRUEBA', 'VAR_RESULT']);
  return player(g).getVar('VAR_PRUEBA');
};
const fans = (bits: number): number => [...(bits >>> 8).toString(2)].filter((b) => b === '1').length;

describe('el Club de Fans', () => {
  const COUNTER = 'VAR_FANCLUB_FAN_COUNTER';
  it('cada suceso suma y al llegar a 20 se gana un fan, hasta tres', async () => {
    const game = await startGame('04-rustboro');
    const event = (which: number) => orders(game, ['setvar', 'VAR_0x8004', which], ['special', 'Script_TryGainNewFanFromCounter']);
    // Cerrado, nada.
    await event(0);
    expect(vars(game, COUNTER)).toEqual([0]);
    set(game, { VAR_LILYCOVE_FAN_CLUB_STATE: 2 });
    for (let i = 0; i < 9; i++) await event(0);
    expect(vars(game, COUNTER)).toEqual([18]);
    await event(1);
    expect(vars(game, COUNTER)).toEqual([19]);
    await event(1);
    // El primero, y el contador a cero.
    expect([fans(player(game).getVar(COUNTER)), player(game).getVar(COUNTER) & 127]).toEqual([1, 0]);
    for (let i = 0; i < 60; i++) await event(2);
    expect([fans(player(game).getVar(COUNTER)), player(game).getVar(COUNTER) & 127]).toEqual([3, 20]);
  });

  it('con cinco o más, se van cada 12 horas de juego; con menos, se quedan', async () => {
    const at = async (bits: number, hours: number): Promise<number[]> => {
      const game = await startGame('04-rustboro');
      game.app.session.player = player(game).with({ playTimeMs: hours * 3_600_000 });
      set(game, { [COUNTER]: bits << 8, VAR_FANCLUB_LOSE_FAN_TIMER: 0 });
      await orders(game, ['special', 'TryLoseFansFromPlayTime']);
      return [fans(player(game).getVar(COUNTER)), player(game).getVar('VAR_FANCLUB_LOSE_FAN_TIMER')];
    };
    expect(await at(0xff, 11)).toEqual([8, 0]);
    expect(await at(0xff, 25)).toEqual([6, 24]);
    // Al bajar de cinco, el reloj se pone al día y no se va nadie más.
    expect(await at(0xff, 200)).toEqual([4, 200]);
    expect(await at(0b111, 200)).toEqual([3, 200]);
  });
});

describe('el S.S. Tidal', () => {
  it('por el ojo de buey se cruza el mar entero y se vuelve al camarote', async () => {
    const game = await startGame('04-rustboro', { porthole: async (_view, step) => { while (!(await step())); } });
    await game.moveTo('04-rustboro', { mapId: 'SSTidalRooms', position: { x: 5, y: 5 }, facing: 'up' });
    set(game, { VAR_SS_TIDAL_STATE: 2, VAR_CRUISE_STEP_COUNT: 0 });
    await orders(game, ['special', 'SetSSTidalFlag'], ['special', 'LookThroughPorthole']);
    // Al llegar cambia el estado del viaje.
    expect(vars(game, 'VAR_SS_TIDAL_STATE', 'VAR_CRUISE_STEP_COUNT')).toEqual([9, 205]);
    expect(player(game).hasFlag('FLAG_HIDE_MAP_NAME_POPUP')).toBe(false);
    expect(player(game).data.location).toMatchObject({ mapId: 'SSTidalRooms', position: { x: 5, y: 5 } });
  });
});

describe('repelentes y cebos', () => {
  it('se ofrecen los que hay y el elegido pone sus pasos', async () => {
    const game = await startGame('04-rustboro', { choose: async () => 1 });
    const carry = (items: string[]) => { game.app.session.player = player(game).with({ inventory: { ...player(game).data.inventory, items: items.map((itemId) => ({ itemId, quantity: 1 })) } } as never); };
    carry([]);
    expect([await ask(game, 'GetNumberSprayStrength'), await ask(game, 'GetSprayId')]).toEqual([0, 0]);
    carry(['repel', 'max_repel']);
    expect(await ask(game, 'GetNumberSprayStrength')).toBe(2);
    expect(await ask(game, 'GetSprayId')).toBe(await ask(game, 'GetLastUsedSprayType'));
    await orders(game, ['special', 'DrawSprayMenu'], ['special', 'HandleSprayMenuChoice']);
    expect(player(game).data.repelStepsLeft).toBe(250);
  });
});

describe('el reto del Camino Bici', () => {
  it('se cuentan el tiempo y los choques, y solo se guarda el mejor', async () => {
    const game = await startGame('04-rustboro');
    expect(await ask(game, 'GetRecordedCyclingRoadResults')).toBe(0);
    const ride = async (seconds: number, collisions: number): Promise<number> => {
      await orders(game, ['special', 'Special_BeginCyclingRoadChallenge']);
      const { cyclingChallenge } = game.app.session;
      game.app.session.cyclingChallenge = { startMs: cyclingChallenge!.startMs - seconds * 1000, collisions };
      await orders(game, ['special', 'FinishCyclingRoadChallenge'], ['copyvar', 'VAR_PRUEBA', 'VAR_RESULT']);
      return player(game).getVar('VAR_PRUEBA');
    };
    // Cinco puntos por no chocar y tres por 18 segundos.
    expect(await ride(18, 0)).toBe(8);
    const record = vars(game, 'VAR_CYCLING_ROAD_RECORD_TIME_L', 'VAR_CYCLING_ROAD_RECORD_COLLISIONS');
    expect([Math.round(record[0]! / 60), record[1]]).toEqual([18, 0]);
    expect(await ride(200, 150)).toBe(0);
    expect(vars(game, 'VAR_CYCLING_ROAD_RECORD_TIME_L', 'VAR_CYCLING_ROAD_RECORD_COLLISIONS')).toEqual(record);
    expect([await ride(9, 5), await ride(14, 12), await ride(30, 50), await ride(50, 2)]).toEqual([8, 6, 3, 5]);
    expect(await ask(game, 'GetRecordedCyclingRoadResults')).toBe(1);
    // A medias, al volver a la ruta se anula.
    set(game, { VAR_CYCLING_CHALLENGE_STATE: 2 });
    await orders(game, ['special', 'UpdateCyclingRoadState']);
    expect([vars(game, 'VAR_CYCLING_CHALLENGE_STATE')[0], game.app.session.cyclingChallenge]).toEqual([0, null]);
  });
});

describe('el tiempo anormal', () => {
  it.each([['Route101', 0, 0], ['TerraCave_End', 1, 1]] as const)('a los mil pasos, en %s', async (mapId, location, ends) => {
    const game = await startGame('04-rustboro');
    await game.moveTo('04-rustboro', { mapId, position: mapId === 'Route101' ? { x: 10, y: 10 } : { x: 17, y: 20 }, facing: 'down' });
    set(game, { VAR_ABNORMAL_WEATHER_LOCATION: 1, VAR_ABNORMAL_WEATHER_STEP_COUNTER: 5 });
    const scripts = game.app.scripts as unknown as { afterStep(speed: number): Promise<void> };
    await scripts.afterStep(0);
    expect(vars(game, 'VAR_ABNORMAL_WEATHER_STEP_COUNTER')).toEqual([6]);
    set(game, { VAR_ABNORMAL_WEATHER_STEP_COUNTER: 999 });
    await scripts.afterStep(0);
    expect(vars(game, 'VAR_ABNORMAL_WEATHER_STEP_COUNTER', 'VAR_ABNORMAL_WEATHER_LOCATION', 'VAR_SHOULD_END_ABNORMAL_WEATHER')).toEqual([0, location, ends]);
  });
});
