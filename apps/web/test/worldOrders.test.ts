import type { BattleState, Trainer } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { startGame, type Game } from './harness';
import { orders, type Order } from './orders';

/** Las órdenes de expansion sobre el mundo: la hora, el azar, las posiciones, los menús que monta el guion, las apariciones masivas y los combates en pareja. */
const player = (g: Game) => g.app.session.requirePlayer();
const SAVE = '23-battle-frontier';
/** Ejecuta las órdenes y lee después esas variables temporales. */
const read = async (g: Game, from: readonly string[], ...list: Order[]): Promise<number[]> => {
  await orders(g, ...list, ...from.map((name, i): Order => ['copyvar', `VAR_ROUTE10${i + 1}_STATE`, name]));
  return from.map((_, i) => player(g).getVar(`VAR_ROUTE10${i + 1}_STATE`));
};
/** Lo que contesta una orden en VAR_RESULT. */
const result = async (g: Game, ...order: Order): Promise<number> => (await read(g, ['VAR_RESULT'], order))[0]!;

describe('la hora y el azar', () => {
  it('gettime y gettimeofday, la del dispositivo', async () => {
    const game = await startGame(SAVE);
    const [hour, minute] = await read(game, ['VAR_0x8000', 'VAR_0x8001', 'VAR_0x8002'], ['gettime']);
    expect(hour! >= 0 && hour! < 24 && minute! < 60).toBe(true);
    expect((await read(game, ['VAR_0x8000'], ['gettimeofday']))[0]).toBeLessThan(4);
  });

  it('uno de una lista, un tanto por ciento, una especie y un objeto', async () => {
    const game = await startGame(SAVE);
    expect([5, 9]).toContain(await result(game, 'randomelement', 5, 9));
    expect([await result(game, 'randompercentage', 100), await result(game, 'randompercentage', 0)]).toEqual([1, 0]);
    // Lo que sale vale para otra orden: la especie, en createmon, y el objeto, en giveitem.
    await orders(game, ['getrandomspecies', 'VAR_TEMP_1', 'SPECIES_GENERATOR_NO_SUPERMONS'], ['createmon', 0, 0, 'VAR_TEMP_1', 7]);
    expect(player(game).data.party[0]!.level).toBe(7);
    const kinds = (): number => Object.values(player(game).data.inventory).reduce((sum, list) => sum + list.length, 0);
    const before = kinds() + player(game).data.party.length;
    await orders(game, ['getrandomitem', 'VAR_TEMP_2', 0], ['additem', 'VAR_TEMP_2', 1]);
    expect(kinds() + player(game).data.party.length).toBeGreaterThanOrEqual(before);
    expect(await read(game, ['VAR_TEMP_1', 'VAR_TEMP_2'], ['getrandomspecies', 'VAR_TEMP_1', 99, 400, 'arg2 = 20'], ['getrandomitem', 'VAR_TEMP_2', 99])).toEqual([0, 0]);
  });
});

describe('objetos, adornos y nombres', () => {
  it('al PC sin pasar por la bolsa, y fuera todos los que haya', async () => {
    const game = await startGame(SAVE);
    expect([await result(game, 'addpcitem', 'ITEM_POTION', 3), await result(game, 'addpcitem', 'ITEM_POTION'), await result(game, 'addpcitem', 'ITEM_POTION', 999), await result(game, 'addpcitem', 'ITEM_NADA')]).toEqual([1, 1, 0, 0]);
    expect(player(game).data.pcItems?.find((s) => String(s.itemId) === 'potion')?.quantity).toBeGreaterThanOrEqual(4);
    await orders(game, ['additem', 'ITEM_POKE_DOLL', 5]);
    expect([await result(game, 'removeallitem', 'ITEM_POKE_DOLL'), await result(game, 'removeallitem', 'ITEM_POKE_DOLL')]).toEqual([5, 0]);
  });

  it('un adorno se quita una vez por cada uno', async () => {
    const game = await startGame(SAVE);
    game.app.session.player = player(game).with({ decorations: ['mudkip_doll'] });
    expect([await result(game, 'removedecoration', 'DECOR_MUDKIP_DOLL'), await result(game, 'removedecoration', 'DECOR_MUDKIP_DOLL')]).toEqual([1, 0]);
  });

  it('el nombre y la clase de un entrenador, en un texto', async () => {
    const game = await startGame(SAVE);
    const labels = ((await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load())).labels;
    labels['Frase'] = { kind: 'text', text: '{STR_VAR_1} es {STR_VAR_2}$' };
    await orders(game, ['buffertrainername', 'STR_VAR_1', 'TRAINER_CALVIN_1'], ['buffertrainerclassname', 'STR_VAR_2', 'TRAINER_CALVIN_1'], ['msgbox', 'Frase', 'MSGBOX_DEFAULT']);
    delete labels['Frase'];
    expect(game.said.join('\n')).toMatch(/calvin es youngster/i);
  });
});

describe('dónde está cada uno', () => {
  it('de dónde sale, dónde está, quién ocupa una casilla y hacia dónde mira', async () => {
    const game = await startGame(SAVE);
    const [id, someone] = [...game.app.session.objects].find(([, one]) => one.visible)!;
    const home = someone.event.at;
    await orders(game, ['setobjectxy', id, home.x + 1, home.y]);
    expect(await read(game, ['VAR_TEMP_1', 'VAR_TEMP_2', 'VAR_TEMP_3', 'VAR_TEMP_4'], ['getobjecttemplatexy', id, 'VAR_TEMP_1', 'VAR_TEMP_2'], ['getobjectcurrentxy', id, 'CURRENT_POSITION', 'VAR_TEMP_3', 'VAR_TEMP_4']))
      .toEqual([home.x, home.y, home.x + 1, home.y]);
    // El que no está no contesta; el jugador no tiene plantilla.
    expect(await read(game, ['VAR_TEMP_1'], ['setvar', 'VAR_TEMP_1', 77], ['getobjecttemplatexy', 'LOCALID_PLAYER', 'VAR_TEMP_1', 'VAR_TEMP_2'], ['getobjectcurrentxy', 199, 'VAR_TEMP_1', 'VAR_TEMP_2'])).toEqual([77]);
    const { x, y } = player(game).position;
    expect([await result(game, 'checkobjectat', x, y), await result(game, 'checkobjectat', home.x + 1, home.y), await result(game, 'checkobjectat', 0, 0)]).toEqual([1, 1, 0]);
    game.app.session.player = player(game).moveTo(player(game).mapId, player(game).position, 'left');
    expect(await read(game, ['VAR_TEMP_1'], ['getobjectfacingdirection', 'LOCALID_PLAYER', 'VAR_TEMP_1'])).toEqual([3]);
  });

  it('un rectángulo de casillas se cambia de una vez', async () => {
    const game = await startGame(SAVE);
    await orders(game, ['setmetatileinrange', 2, 3, 3, 4, 5, 'TRUE'], ['setmetatileinrange', 6, 6, 6, 6, 1, 0, 4]);
    const tiles = game.app.session.tileOverrides;
    expect(['2,3', '3,3', '2,4', '3,4', '6,6', '4,4'].map((key) => tiles.get(key))).toEqual([
      { x: 2, y: 3, metatile: 5, impassable: true }, { x: 3, y: 3, metatile: 5, impassable: true }, { x: 2, y: 4, metatile: 5, impassable: true }, { x: 3, y: 4, metatile: 5, impassable: true },
      { x: 6, y: 6, metatile: 1, impassable: false, elevation: 4 }, undefined,
    ]);
  });

  it('el jugador se esconde y vuelve; y warpteleport lo lleva girando', async () => {
    const effects: string[] = [];
    const game = await startGame(SAVE, { playWarpEffect: async (effect: string, when: string) => void effects.push(`${effect} ${when}`) } as never);
    await orders(game, ['hideplayer'], ['waitmovementall']);
    expect(game.app.session.playerInvisible).toBe(true);
    await orders(game, ['showplayer']);
    expect(game.app.session.playerInvisible).toBe(false);
    await orders(game, ['warpteleport', 'LittlerootTown', 5, 9]);
    expect([String(player(game).mapId), effects[0]]).toEqual(['LittlerootTown', 'spin out']);
  });
});

describe('los menús que monta el guion', () => {
  /** La partida con lo que se elige; se apunta lo que sale en el menú. */
  const menus = async (answer: number) => {
    const shown: unknown[] = [];
    const game = await startGame(SAVE, { choose: async (_prompt, options, settings) => { shown.push([options, settings?.anchor, settings?.visible, settings?.cancellable, settings?.initial]); return answer; } });
    return { game, shown };
  };

  it('dynmultichoice, con las opciones en la misma orden', async () => {
    const { game, shown } = await menus(1);
    expect(await result(game, 'dynmultichoice', 2, 3, 'FALSE', 6, 1, 'DYN_MULTICHOICE_CB_NONE', 'Uno', 'Dos')).toBe(1);
    expect(shown).toEqual([[['Uno', 'Dos'], { left: 2, top: 3 }, undefined, true, 1]]);
  });

  it('con DYN_MULTICHOICE_CB_SHOW_*, el objeto o el Pokémon de la opción marcada', async () => {
    const seen: unknown[] = [];
    const game = await startGame('02-oldale', { choose: async (_prompt: string, _options: readonly string[], settings: { pictures?: unknown }) => { seen.push(settings.pictures); return 0; } } as never);
    await orders(game, ['dynmultipush', 'Poción', 'ITEM_POTION'], ['dynmultipush', 'Nada', 0], ['dynmultistack', 0, 0, 0, 6, 0, 0, 'DYN_MULTICHOICE_CB_SHOW_ITEM']);
    await orders(game, ['dynmultipush', 'Treecko', 'SPECIES_TREECKO'], ['dynmultistack', 0, 0, 0, 6, 0, 0, 2]);
    expect(seen).toEqual([[{ path: expect.stringMatching(/potion/), size: 24 }, null], [{ path: expect.stringMatching(/treecko/), size: 32 }]]);
  });
  it('dynmultistack, con lo que se ha ido apuntando: en su orden o por su número, y con lista larga', async () => {
    const { game, shown } = await menus(0);
    const push: Order[] = [['dynmultipush', 'Tres', 30], ['dynmultipush', 'Uno', 10], ['dynmultipush', 'Dos', 20]];
    expect(await read(game, ['VAR_RESULT'], ...push, ['dynmultistack', 0, 0, 'TRUE', 2, 'TRUE', 20, 'DYN_MULTICHOICE_CB_NONE'])).toEqual([10]);
    expect(shown).toEqual([[['Uno', 'Dos', 'Tres'], { left: 0, top: 0 }, 2, false, 1]]);
    // Ya está vacío: no sale nada. Las del ascensor antiguo tampoco hacen nada.
    await orders(game, ['dynmultistack', 0, 0, 0, 0xff, 0, 0, 0], ['addelevmenuitem', 1, 2, 3, 4], ['showelevmenu']);
    expect(shown.length).toBe(1);
  });
});

describe('las apariciones masivas', () => {
  const now = (g: Game) => player(g).data.tv?.outbreak;

  it('una de las del juego, sin pisar la que haya si no se dice', async () => {
    const game = await startGame(SAVE);
    await orders(game, ['clearactiveoutbreak'], ['editoutbreak', 'SPECIES_ABRA']);
    expect(await result(game, 'checkhasactiveoutbreak')).toBe(0);
    await orders(game, ['setstaticoutbreak', 0], ['setstaticoutbreak', 1]);
    expect([await result(game, 'checkhasactiveoutbreak'), now(game)?.mapId]).toEqual([1, 'Route102']);
    await orders(game, ['setstaticoutbreak', 'OUTBREAK_ID_ROUTE114', 'FALSE']);
    expect(now(game)?.mapId).toBe('Route114');
    await orders(game, ['setstaticoutbreak', 99, 0]);
    expect(now(game)?.mapId).toBe('Route114');
  });

  it('una entera, se retoca, se consulta y se acaba', async () => {
    const game = await startGame(SAVE);
    await orders(game, ['setdynamicoutbreak', 'SPECIES_ABRA', 9, 'MOVE_TACKLE', 'MOVE_NONE', 'MOVE_NONE', 'MOVE_NONE', 60, 4, 'Route101']);
    expect(now(game)).toMatchObject({ species: 'abra', level: 9, moves: ['tackle'], probability: 60, daysLeft: 4, mapId: 'Route101' });
    const fields = ['SPECIES', 'MOVE1', 'MOVE2', 'LEVEL', 'PROBABILITY', 'DAYS_LEFT', 'MAP', 'OTRA'];
    const values: number[] = [];
    for (const field of fields) values.push((await read(game, ['VAR_TEMP_1'], ['getmassoutbreakdata', 'VAR_TEMP_1', `OUTBREAK_DATA_${field}`]))[0]!);
    expect([values[0]! > 0, ...values.slice(3, 6)]).toEqual([true, 9, 60, 4]);
    expect(await read(game, ['VAR_TEMP_1'], ['getmassoutbreakdata', 'VAR_TEMP_1', 5])).toEqual([9]);
    await orders(game, ['editoutbreak', 'level = 12', 'move2 = MOVE_SURF', 'map = Route102']);
    expect(now(game)).toMatchObject({ species: 'abra', level: 12, moves: ['tackle', 'surf'], daysLeft: 4, mapId: 'Route102' });
    await orders(game, ['clearactiveoutbreak']);
    expect([await result(game, 'checkhasactiveoutbreak'), (await read(game, ['VAR_TEMP_1'], ['getmassoutbreakdata', 'VAR_TEMP_1', 99]))[0]]).toEqual([0, 0]);
  });

  it('startoutbreak parte de una del juego o la monta; sin especie, nada', async () => {
    const game = await startGame(SAVE);
    await orders(game, ['clearactiveoutbreak'], ['startoutbreak']);
    expect(await result(game, 'checkhasactiveoutbreak')).toBe(0);
    await orders(game, ['startoutbreak', 0, 'level = 30']);
    expect(now(game)).toMatchObject({ species: 'seedot', level: 30, mapId: 'Route102' });
    await orders(game, ['startoutbreak', 'species = SPECIES_ABRA', 'level = 5', 'probability = 50', 'daysLeft = 1', 'map = Route101']);
    expect(now(game)?.species).toBe('seedot');
    await orders(game, ['startoutbreak', 'noReplacement = FALSE', 'species = SPECIES_ABRA', 'level = 5', 'probability = 50', 'daysLeft = 1', 'map = Route101']);
    expect(now(game)).toMatchObject({ species: 'abra', mapId: 'Route101' });
  });
});

describe('guardar, el buscaobjetos y la foto del sitio', () => {
  it('forcesave guarda; stoporasdowsing apaga el buscaobjetos; mappreview enseña la foto solo si el sitio tiene', async () => {
    const seen: number[] = [];
    const game = await startGame(SAVE, { showMapPreview: async (view: { frames: number }) => void seen.push(view.frames) } as never);
    let saved = 0;
    game.app.scripts.saveGame = async () => void saved++;
    await orders(game, ['forcesave']);
    expect(saved).toBe(1);
    game.app.session.player = player(game).with({ dowsing: true });
    await orders(game, ['stoporasdowsing'], ['mappreview', 60]);
    expect([player(game).data.dowsing, seen]).toEqual([false, []]);
    const { regionMapSection } = game.app.session.requireMap().data;
    const config = await (game.app.scripts as unknown as { gameConfig(): Promise<{ mapPreviews?: unknown }> }).gameConfig();
    const before = config.mapPreviews;
    config.mapPreviews = [{ section: regionMapSection, style: 'cave', image: 'x.png', named: true }];
    await orders(game, ['mappreview', 60]);
    config.mapPreviews = before;
    expect(seen).toEqual([60]);
  });
});

describe('entrenadores que no ven al jugador (cant_see)', () => {
  /** Un entrenador que mira al jugador desde la casilla de al lado; ¿va a por él con ese guion? */
  const spotted = async (...guard: Order[]): Promise<boolean> => {
    let fights = 0;
    const game = await startGame(SAVE, { showBattle: async () => void fights++ });
    const scripts = game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }>; overworld: { findSpottingTrainers: unknown } };
    const { labels } = await scripts.load();
    labels['Vigia'] = { kind: 'script', commands: ([...guard, ['trainerbattle_no_intro', 'TRAINER_CALVIN_1', 'NULL'], ['end']] as Order[]).map(([op, ...args]) => ({ op, args })) };
    const [localId] = [...game.app.session.objects].find(([, one]) => one.visible)!;
    scripts.overworld.findSpottingTrainers = () => [{ trainer: { localId, trainerId: 'TRAINER_CALVIN_1', scriptId: 'Vigia' }, distance: 1, direction: 'down' }];
    await game.app.scripts.checkTrainerSight();
    delete labels['Vigia'];
    return fights > 0;
  };

  it('nunca, según una flag, un entrenador vencido o una variable', async () => {
    expect(await spotted()).toBe(true);
    expect(await spotted(['cant_see'])).toBe(false);
    expect(await spotted(['cant_see_if_set', 'FLAG_TEMP_1'])).toBe(true);
    expect(await spotted(['setflag', 'FLAG_TEMP_1'], ['cant_see_if_set', 'FLAG_TEMP_1'])).toBe(false);
    expect(await spotted(['cant_see_if_unset', 'FLAG_TEMP_1'])).toBe(false);
    expect(await spotted(['cant_see_if_trainerflag_set', 'TRAINER_NADIE'])).toBe(true);
    expect(await spotted(['cant_see_if_trainerflag_unset', 'TRAINER_NADIE'])).toBe(false);
    expect(await spotted(['cant_see_if_ge', 'VAR_TEMP_1', 1])).toBe(true);
    expect(await spotted(['cant_see_if_eq', 'VAR_TEMP_1', 0])).toBe(false);
    expect(await spotted(['compare', 'VAR_TEMP_1', 0], ['cant_see_if', 1])).toBe(false);
    expect(await spotted(['compare', 'VAR_TEMP_1', 0], ['cant_see_if', 9])).toBe(true);
  }, 60_000);

  it('hablándole no cuenta: el guion sigue', async () => {
    const game = await startGame(SAVE);
    expect(await read(game, ['VAR_TEMP_1'], ['cant_see'], ['setvar', 'VAR_TEMP_1', 8])).toEqual([8]);
  });
});

describe('combates en pareja y entre dos entrenadores', () => {
  /** La partida, con el estado con el que empieza cada combate. */
  const start = async () => {
    const begun: BattleState[] = [];
    return { begun, game: await startGame(SAVE, { showBattle: async (state: BattleState) => void begun.push(state) }) };
  };
  const names = (state: BattleState | undefined, side: 'player' | 'opponent'): number | undefined => state?.sides[side].party.length;

  it('por partes, contra dos o contra uno; con `fixed`, el equipo entero', async () => {
    const { game, begun } = await start();
    const size = player(game).data.party.filter((m) => !m.isEgg).length;
    await orders(game, ['setmultitrainerbattle', 'TRAINER_CALVIN_1', 'Pierde', 'TRAINER_RICK', 'Pierde', 'PARTNER_STEVEN'], ['multi_do_fixed', 'MULTI_BATTLE_2_VS_2']);
    expect([begun[0]?.kind, begun[0]?.format, names(begun[0], 'player')! > Math.min(3, size)]).toEqual(['trainer', 'double', true]);
  });

  it('las de un solo paso', async () => {
    for (const order of [
      ['multi_fixed_2_vs_2', 'TRAINER_CALVIN_1', 'NULL', 'TRAINER_RICK', 'NULL', 'PARTNER_STEVEN'], ['multi_fixed_2_vs_1', 'TRAINER_CALVIN_1', 'NULL', 'PARTNER_STEVEN'],
    ] as Order[]) {
      const { game, begun } = await start();
      await orders(game, order);
      expect(begun.map((state) => state.format)).toEqual(['double']);
    }
  });

  it('contra los salvajes que ha hecho createmon; sin ellos, no hay combate', async () => {
    const { game, begun } = await start();
    await orders(game, ['multi_wild', 'PARTNER_STEVEN']);
    expect(begun).toEqual([]);
    await orders(game, ['createmon', 1, 0, 'SPECIES_ABRA', 5], ['createmon', 1, 1, 'SPECIES_DITTO', 5], ['multi_fixed_wild', 'PARTNER_STEVEN']);
    expect([begun[0]?.kind, begun[0]?.format, names(begun[0], 'opponent')]).toEqual(['wild', 'double', 2]);
  });

  it('ai_vs_ai_battle: el jugador se queda con el equipo del primero', async () => {
    const { game, begun } = await start();
    const data = (game.app.scripts as unknown as { repository: { getTrainer(id: string): Promise<Trainer> } }).repository;
    const own = (await data.getTrainer('TRAINER_CALVIN_1')).party.map((m) => String(m.speciesId));
    await orders(game, ['ai_vs_ai_battle', 'TRAINER_CALVIN_1', 'TRAINER_RICK']);
    expect(player(game).data.party.map((m) => String(m.speciesId))).toEqual(own);
    expect(begun.length).toBe(1);
  });
});

