import { describe, expect, it } from 'vitest';
import { TilePosition, type MoveId, type PokemonData } from '@pokejs/core';
import { data, dataWith, hasKanto, KANTO, kantoSaveNames, startGame, type Game, type Spot } from './harness';
import { orders, type Order } from './orders';

/** Más rincones de los guiones: la Villa y el Domo por sus órdenes, los reporteros, la bici, la mochila del campo y el PC lleno. */
const player = (g: Game) => g.app.session.requirePlayer();
const patch = (g: Game, change: Record<string, unknown>): void => { g.app.session.player = player(g).with(change as never); };
const spot = (mapId: string, x: number, y: number, facing: Spot['facing'] = 'up'): Spot => ({ mapId, position: { x, y }, facing });
const read = async (g: Game, list: readonly Order[], from = 'VAR_RESULT'): Promise<number> => {
  await orders(g, ...list, ['copyvar', 'VAR_PRUEBA', from]);
  return player(g).getVar('VAR_PRUEBA');
};
/** Le enseña ese movimiento al primero del equipo. */
const teach = (g: Game, moveId: string): void => {
  const [first, ...rest] = player(g).data.party;
  patch(g, { party: [{ ...first!, moves: [{ moveId: moveId as MoveId, pp: 5 }, ...first!.moves.slice(1)] } as PokemonData, ...rest] });
};

describe('la Villa del Entrenador', () => {
  it('perder, ganar, guardar y el reloj', async () => {
    const { trainerHill } = await data.getGameConfig();
    const f = trainerHill!.functions as unknown as Record<string, number>;
    const game = await startGame('22p-trainer-hill');
    const call = (name: string, arg = 0) => read(game, [['setvar', 'VAR_0x8004', f[name]!], ['setvar', 'VAR_0x8005', arg], ['special', 'CallTrainerHillFunction']]);
    await call('setMode', 1);
    await call('start');
    expect(await call('getWon')).toBe(1);
    await call('setLost');
    expect(await call('getWon')).toBe(0);
    // Que se perdió se dice una vez.
    expect([await call('getChallengeStatus'), await call('getChallengeStatus')]).toEqual([trainerHill!.statusLost, trainerHill!.statusNormal]);
    await call('setGameSaved');
    expect(await call('getGameSaved')).toBe(1);
    await call('clearGameSaved');
    expect([await call('getGameSaved'), await call('getInEreaderMode')]).toEqual([0, 0]);
    // Un minuto, dos segundos y medio de reloj: minutos, segundos y centésimas.
    const hill = (game.app.scripts as unknown as { trainerHill: { call(c: unknown, fn: number, arg: number): Promise<{ strVars?: Record<number, string> }> } }).trainerHill;
    patch(game, { trainerHill: { ...player(game).data.trainerHill, timer: 3750, runningSince: null, spokeToOwner: true } });
    expect(Object.values((await hill.call(trainerHill, f['getChallengeTime']!, 0)).strVars!)).toEqual([' 1', ' 2', '50']);
    // Una orden que no está no cambia nada.
    await orders(game, ['setvar', 'VAR_0x8004', 99], ['special', 'CallTrainerHillFunction']);
    expect(await call('getWon')).toBe(1);
  });
});

describe('el Domo de Batalla', () => {
  it('la racha sube, el récord la sigue y el rival trae a los suyos', async () => {
    const { frontier } = await data.getGameConfig();
    const f = frontier!.dome!.functions as unknown as Record<string, number>;
    const game = await startGame('23j-battle-dome');
    const call = (name: string, a = 0, b = 0) => read(game, [['setvar', 'VAR_0x8004', f[name]!], ['setvar', 'VAR_0x8005', a], ['setvar', 'VAR_0x8006', b], ['special', 'CallBattleDomeFunction']]);
    patch(game, { party: player(game).data.party.slice(0, 3) });
    await orders(game, ['setvar', frontier!.facilityVar!, frontier!.facilities!.indexOf('dome')], ['setvar', frontier!.battleModeVar!, 0]);
    for (const name of ['init', 'initTrainers', 'setTrainers']) await call(name);
    const before = Object.values(player(game).data.frontier!.streaks).reduce((a, b) => a + b, 0);
    await call('incrementStreak');
    const now = player(game).data.frontier!;
    expect(Object.values(now.streaks).reduce((a, b) => a + b, 0)).toBe(before + 1);
    expect(Math.max(...Object.values(now.records))).toBeGreaterThanOrEqual(1);
    await call('setOpponentId');
    await call('initOpponentParty');
    const { tower } = game.app.scripts as unknown as { tower: { fixedParty: { keys: string[] } | null } };
    expect(tower.fixedParty!.keys).toHaveLength(2);
    expect(tower.fixedParty!.keys.every((k) => k.length > 0)).toBe(true);
  });
});

describe('los reporteros', () => {
  it('recuerdan la palabra una sola vez', async () => {
    const game = await startGame('18-route118');
    const quote = () => read(game, [['specialvar', 'VAR_RESULT', 'GabbyAndTyGetLastQuote']]);
    expect(await quote()).toBe(0);
    const words = (await data.getEasyChat!())!;
    expect(words).toBeTruthy();
    patch(game, { interviewers: { battleNum: 1, mon1: null, mon2: null, lastMove: null, current: {}, aired: { damaged: true }, onAir: false, mapSec: null, quote: (1 << 9) | 1 } });
    expect([await quote(), await quote()]).toEqual([1, 0]);
    const trivia = async (aired: Record<string, boolean>) => { patch(game, { interviewers: { ...player(game).data.interviewers, aired } }); return read(game, [['specialvar', 'VAR_RESULT', 'GabbyAndTyGetLastBattleTrivia']]); };
    // Sin un rasguño, con una Ball tirada, con curas y sin nada que contar.
    expect([await trivia({}), await trivia({ damaged: true, threwBall: true }), await trivia({ damaged: true, healed: true }), await trivia({ damaged: true })]).toEqual([1, 2, 3, 0]);
  });
});

describe('en el mapa', () => {
  it('la bici se coge y se deja, y en la cuesta no se puede dejar', async () => {
    const game = await startGame('18-route118');
    const ride = async () => [(await game.app.scripts.useBike('mach')).ok, player(game).data.movementMode];
    expect([await ride(), await ride()]).toEqual([[true, 'mach_bike'], [true, 'walk']]);
  });

  it.skipIf(!hasKanto)('en el Camino de Bicis no se baja', async () => {
    const game = await startGame(kantoSaveNames[8]!, {}, 7, {}, KANTO);
    patch(game, { movementMode: 'mach_bike', flags: [...player(game).data.flags, 'FLAG_SYS_CYCLING_ROAD'] });
    expect([(await game.app.scripts.useBike('mach')).ok, player(game).data.movementMode]).toEqual([false, 'mach_bike']);
  });

  it('Golpe Roca parte la roca de delante, y sin roca no hace nada', async () => {
    const game = await startGame('26g-field-moves');
    teach(game, 'rock_smash');
    expect((await game.app.scripts.useFieldMove(0, 'FIELD_MOVE_ROCK_SMASH')).ok).toBe(false);
    const { flags } = player(game).data;
    await game.moveTo('26g-field-moves', spot('GraniteCave_B2F', 5, 15), { flags });
    teach(game, 'rock_smash');
    expect(game.app.session.objects.has(3)).toBe(true);
    expect((await game.app.scripts.useFieldMove(0, 'FIELD_MOVE_ROCK_SMASH')).ok).toBe(true);
    expect(player(game).hasFlag('FLAG_TEMP_11')).toBe(true);
  });

  it('Dulce Aroma en la hierba saca a alguien; donde no hay, lo dice', async () => {
    const game = await startGame('15c-route117-grass');
    teach(game, 'sweet_scent');
    const map = game.app.session.requireMap();
    // La hierba más cercana al jugador.
    const at = player(game).position;
    const grass = Array.from({ length: map.data.width * map.data.height }, (_, i) => ({ x: i % map.data.width, y: Math.floor(i / map.data.width) }))
      .filter((p) => map.tileAt(TilePosition.of(p.x, p.y)).behavior === 'tall_grass')
      .sort((a, b) => Math.abs(a.x - at.x) + Math.abs(a.y - at.y) - Math.abs(b.x - at.x) - Math.abs(b.y - at.y))[0]!;
    await game.moveTo('15c-route117-grass', spot(map.id, grass.x, grass.y));
    teach(game, 'sweet_scent');
    await game.app.scripts.useFieldMove(0, 'FIELD_MOVE_SWEET_SCENT');
    expect(game.events.some((e) => e.type === 'battle.started')).toBe(true);
  });
});

describe('con el equipo y las cajas llenos', () => {
  it('no cabe el Pokémon regalado y el guion lo sabe', async () => {
    const game = await startGame('03-petalburg');
    const one = player(game).data.party[0]!;
    let n = 0;
    const copy = (): PokemonData => ({ ...one, uid: `copia-${n++}` as never });
    patch(game, { party: Array.from({ length: 6 }, copy) });
    // Con sitio en el PC, va allí.
    expect(await read(game, [['givemon', 'SPECIES_ZIGZAGOON', 5]])).toBe(1);
    const boxes = Array.from({ length: 14 }, () => Array.from({ length: 30 }, copy));
    patch(game, { boxes });
    expect(await read(game, [['givemon', 'SPECIES_ZIGZAGOON', 5]])).toBe(2);
    expect(player(game).data.party).toHaveLength(6);
  });
});

describe('la llamada sin su ventana', () => {
  it('se lee en el cuadro de siempre', async () => {
    const game = await startGame('09-mauville', { without: ['showMatchCall'] });
    const { labels } = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, { kind: string }> }> }).load();
    const text = Object.keys(labels).find((k) => labels[k]!.kind === 'text' && /MatchCall|PokenavCall/.test(k))!;
    await orders(game, ['pokenavcall', text]);
    // Todas las páginas, en el cuadro de mensajes.
    expect([game.said.length > 0, game.said.every((page) => page.length > 0)]).toEqual([true, true]);
    expect([game.calls.includes('showMessage'), game.calls.includes('showMatchCall')]).toEqual([true, false]);
  });
});

describe.skipIf(!hasKanto)('la tragaperras de líneas', () => {
  it('las fichas de la partida son las que quedan, y se cuentan las tiradas', async () => {
    const { gameCorner } = await dataWith({}, KANTO).getGameConfig();
    const game = await startGame(kantoSaveNames[8]!, { playLineSlots: async (g: unknown) => { Object.assign(g as object, { coins: 321, spins: 4, jackpots: 1 }); } } as never, 7, {}, KANTO);
    patch(game, { coins: 100 });
    await orders(game, ['playslotmachine', 0]);
    expect(player(game).data.coins).toBe(321);
    expect([player(game).data.stats?.[gameCorner!.jackpotStat] ?? 0, player(game).getVar(gameCorner!.dailySlotsVar!)]).toEqual([1, 4]);
  });
});
