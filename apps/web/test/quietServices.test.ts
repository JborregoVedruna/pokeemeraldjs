import type { FrontierState } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, startGame, type Game, type Spot } from './harness';
import { orders, type Order } from './orders';

/** Lo que se queda guardado y se mira más tarde: la tele, el cuentacuentos, el apostador del Frente y las llamadas. */
const player = (g: Game) => g.app.session.requirePlayer();
const patch = (g: Game, change: Record<string, unknown>): void => { g.app.session.player = player(g).with(change as never); };
const spot = (mapId: string, x: number, y: number, facing: Spot['facing'] = 'up'): Spot => ({ mapId, position: { x, y }, facing });
const read = async (g: Game, list: Order[], from = 'VAR_RESULT'): Promise<number> => {
  await orders(g, ...list, ['copyvar', 'VAR_PRUEBA', from]);
  return player(g).getVar('VAR_PRUEBA');
};

describe('la tele', () => {
  it('con un programa guardado, las del mapa se encienden; vista la del brote, empieza', async () => {
    const { tv } = await data.getGameConfig();
    const game = await startGame('09-mauville');
    const outbreak = { kind: 'mass_outbreak', active: true, data: { outbreakIndex: 1, daysLeft: 0 } };
    const state = { tv: { shows: [outbreak] }, flags: [...player(game).data.flags, tv.startFlag!] };
    await game.moveTo('09-mauville', spot('MauvilleCity_PokemonCenter_2F', 7, 6), state);
    expect(await read(game, [['specialvar', 'VAR_RESULT', 'GetRandomActiveShowIdx']])).toBe(0);
    await orders(game, ['setvar', 'VAR_0x8004', 0], ['special', 'DoTVShow'], ['closemessage']);
    expect(player(game).data.tv).toMatchObject({ outbreak: { daysLeft: tv.outbreaks![0]!.duration }, shows: [{ active: false }] });
    // Ya vista, no queda ninguna: 255.
    expect(await read(game, [['specialvar', 'VAR_RESULT', 'GetRandomActiveShowIdx']])).toBe(0xff);
    // Una que no existe no dice nada.
    game.said.length = 0;
    await orders(game, ['setvar', 'VAR_0x8004', 7], ['special', 'DoTVShow']);
    expect(game.said).toEqual([]);
  });

  it('mamá en casa; fuera, uno de los dos, y siempre el mismo mientras se está allí', async () => {
    const { tv } = await data.getGameConfig();
    const game = await startGame('09-mauville');
    const who = (value: number) => read(game, [['setvar', tv.momOrDadVar, value], ['special', 'GetMomOrDadStringForTVMessage']], tv.momOrDadVar);
    expect([await who(1), await who(2), await who(3), await who(4)]).toEqual([1, 2, 2, 1]);
    expect([1, 2]).toContain(await who(0));
  });

  it('las pantallas se encienden y se apagan donde las hay', async () => {
    const game = await startGame('09-mauville');
    await game.moveTo('09-mauville', spot('LittlerootTown_BrendansHouse_1F', 5, 5));
    const from = game.calls.length;
    await orders(game, ['special', 'TurnOnTVScreen'], ['special', 'TurnOffTVScreen']);
    expect(game.calls.slice(from).filter((c) => c === 'setMetatiles')).toHaveLength(2);
  });

  it('los premios de la lotería y el club de fans se apuntan una sola vez', async () => {
    const game = await startGame('09-mauville');
    patch(game, { tv: {}, easyChat: { ...player(game).data.easyChat, profile: [513, 514, 515, 516] } });
    const report: Order[] = [['setvar', 'VAR_0x8004', 3], ['setvar', 'VAR_0x8005', 'ITEM_MASTER_BALL'], ['special', 'TryPutLotteryWinnerReportOnAir'], ['special', 'TryPutTrainerFanClubOnAir']];
    await orders(game, ...report, ...report);
    expect(player(game).data.tv!.shows).toMatchObject([{ kind: 'lotto_winner', active: false, data: { whichPrize: 1, item: 'master_ball' } }, { kind: 'trainer_fan_club', active: false, data: { words: '513,514' } }]);
    expect(await read(game, [['specialvar', 'VAR_RESULT', 'ShouldHideFanClubInterviewer']])).toBe(1);
    expect(await read(game, [['specialvar', 'VAR_RESULT', 'IsGabbyAndTyShowOnTheAir']])).toBe(0);
    patch(game, { interviewers: { ...player(game).data.interviewers, onAir: true } });
    expect(await read(game, [['specialvar', 'VAR_RESULT', 'IsGabbyAndTyShowOnTheAir']])).toBe(1);
  });
});

describe('el cuentacuentos', () => {
  it('apunta una hazaña, la pone al día si ha crecido y, sin hueco, cambia la elegida', async () => {
    const { rotatingNpc } = await data.getGameConfig();
    const [first, second] = rotatingNpc.stories;
    const game = await startGame('09-mauville', { choose: async () => 0 });
    const stats = (value: number): Record<string, number> => ({ ...player(game).data.stats, [first!.stat]: value });
    const tale = { stat: first!.stat, value: 5, trainer: 'ANA' };
    patch(game, { stats: stats(5), rotatingNpc: { kind: 'storyteller', tales: [tale], recorded: false } });
    await orders(game, ['special', 'StorytellerStoryListMenu']);
    const update = () => read(game, [['specialvar', 'VAR_RESULT', 'StorytellerUpdateStat']]);
    expect(await update()).toBe(0);
    patch(game, { stats: stats(9) });
    expect(await update()).toBe(1);
    expect(player(game).data.rotatingNpc!.tales).toEqual([{ stat: first!.stat, value: 9, trainer: player(game).data.name }]);
    expect(second).toBeDefined();
    // Con todas las historias por debajo de su mínimo no hay ninguna que apuntar.
    patch(game, { stats: {}, rotatingNpc: { kind: 'storyteller', tales: [], recorded: false } });
    expect(await read(game, [['specialvar', 'VAR_RESULT', 'Script_StorytellerInitializeRandomStat']])).toBe(0);
    // Y con la lista llena, la nueva sustituye a la elegida.
    const full = rotatingNpc.stories.slice(1, 1 + rotatingNpc.storytellerTales).map((s) => ({ stat: s.stat, value: 1, trainer: 'ANA' }));
    patch(game, { stats: { [first!.stat]: 9999 }, rotatingNpc: { kind: 'storyteller', tales: full, recorded: false } });
    expect(await read(game, [['specialvar', 'VAR_RESULT', 'Script_StorytellerInitializeRandomStat']])).toBe(1);
    const { tales } = player(game).data.rotatingNpc!;
    expect(tales).toHaveLength(full.length);
    expect(tales![0]).toMatchObject({ stat: first!.stat, value: 9999 });
  });
});

describe('el Frente Batalla', () => {
  it('el apostador se entera de si se ganó o se perdió el reto por el que apostó', async () => {
    const { frontier } = await data.getGameConfig();
    const { gambler } = frontier!.lounges!;
    const bet = gambler.challenges[0]!;
    const game = await startGame('23k-battle-pyramid');
    const after = async (status: number, facility: string = bet.facility): Promise<number> => {
      const p = player(game);
      const numbers: Record<string, number> = { [gambler.stateVar]: gambler.states.placedBet, [gambler.setVar]: 0, [frontier!.facilityVar!]: frontier!.facilities!.indexOf(facility), [frontier!.battleModeVar!]: frontier!.modes![bet.mode]! };
      patch(game, { vars: { ...p.data.vars, ...numbers }, frontier: { ...p.data.frontier, challengeStatus: status } });
      await orders(game, ['setvar', 'VAR_0x8004', frontier!.functions!['getStatus']!], ['special', 'CallFrontierUtilFunc']);
      return player(game).getVar(gambler.stateVar);
    };
    const { won, lost } = frontier!.challengeStatus as { won: number; lost: number };
    expect([await after(won), await after(lost)]).toEqual([gambler.states.won, gambler.states.lost]);
    // Otro reto no cuenta.
    expect(await after(won, 'pike')).toBe(gambler.states.placedBet);
  });

  it('al acabar, lo que ha cambiado en los elegidos vuelve al equipo entero, en su sitio', async () => {
    const { frontier } = await data.getGameConfig();
    const game = await startGame('23k-battle-pyramid');
    const whole = player(game).data.party;
    const call = (name: string, arg = 0) => orders(game, ['setvar', 'VAR_0x8004', frontier!.functions![name]!], ['setvar', 'VAR_0x8005', arg], ['special', 'CallFrontierUtilFunc']);
    patch(game, { frontier: { ...player(game).data.frontier, savedParty: null, selectedPartyMons: [3, 1, 2] } });
    await call('setPartyOrder', 2);
    expect(player(game).data.party.map((m) => m.uid)).toEqual([whole[2]!.uid, whole[0]!.uid]);
    patch(game, { party: player(game).data.party.map((m, i) => (i === 0 ? { ...m, currentHp: 1 } : m)) });
    await call('saveParty');
    const { party, frontier: state } = player(game).data as { party: typeof whole; frontier: FrontierState };
    expect([party.map((m) => m.uid), party[2]!.currentHp, state.savedParty]).toEqual([whole.map((m) => m.uid), 1, null]);
  });
});

describe('las llamadas del POKéNAV', () => {
  it('un entrenador vencido pide la revancha: donde está, si ya la quería; desde otra ruta, a veces', async () => {
    const config = await data.getGameConfig();
    const entry = config.rematch!.entries[0]!;
    const first = entry.trainers[0]!;
    const game = await startGame('09-mauville');
    const flags = [...new Set([...player(game).data.flags, ...config.flags.badges, `FLAG_DEFEATED_${first}`])];
    // Solo él vencido: el sorteo le toca siempre.
    const only = flags.filter((f) => !config.rematch!.entries.slice(1).some((e) => f === `FLAG_DEFEATED_${e.trainers[0]}`));
    await game.moveTo('09-mauville', spot('Route119', 10, 10), { flags: only, rematch: undefined });
    const away = await game.app.pokenav.call(`trainer:${first}`);
    expect(away.newRematch).toBe(true);
    expect(away.pages.join(' ').length).toBeGreaterThan(10);
    expect((player(game).data as unknown as { rematch: { wants: Record<string, number> } }).rematch.wants[first]).toBe(1);
    // En su ruta, ya lo quiere: lo recuerda, sin pedirla otra vez.
    const { rematch } = player(game).data as unknown as { rematch: object };
    await game.moveTo('09-mauville', spot(entry.mapId!, 10, 10), { flags: only, rematch });
    const here = await game.app.pokenav.call(`trainer:${first}`);
    expect(here.newRematch).toBe(false);
    expect(here.pages).not.toEqual(away.pages);
    // Bajo techo no hay cobertura.
    await game.moveTo('09-mauville', spot('MauvilleCity_PokemonCenter_1F', 7, 6));
    expect((await game.app.pokenav.call(`trainer:${first}`)).pages).toHaveLength(1);
  });

  it('el mapa del POKéNAV sabe dónde se está', async () => {
    const game = await startGame('09-mauville');
    const [map] = await game.app.pokenav.regionMaps();
    expect(map).toBeDefined();
  });
});
