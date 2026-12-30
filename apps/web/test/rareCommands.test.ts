import type { BattleAction, FeatureConfig, PokemonData } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { startGame, type Answers, type Game, type Spot } from './harness';
import { orders } from './orders';

/** Órdenes y finales de combate poco corrientes: la inercia de la bici, el Repelente que se acaba, lo que se recoge al ganar, el cambio por el capturado… */
const player = (g: Game) => g.app.session.requirePlayer();
const patch = (g: Game, data: Record<string, unknown>): void => { g.app.session.player = player(g).with(data as never); };
const spot = (mapId: string, x: number, y: number, facing: Spot['facing'] = 'up'): Spot => ({ mapId, position: { x, y }, facing });
const count = (g: Game, id: string): number => player(g).inventory.quantityOf(id as never);
/** Cambia al primero del equipo. */
const lead = (g: Game, data: Partial<PokemonData> | Record<string, unknown>): void => patch(g, { party: player(g).data.party.map((m, i) => (i === 0 ? { ...m, ...data } : m)) });

const BATTLE = [['setwildbattle', 'SPECIES_ZIGZAGOON', 3], ['dowildbattle']] as const;
/** Un salvaje de guion, jugado hasta el final. */
const battle = async (g: Game, ...list: Parameters<typeof orders>[1][]): Promise<void> => {
  await orders(g, ...(list.length ? list : BATTLE));
  await g.send({ type: 'world.tick' });
};

describe('andando', () => {
  it('sin pulsar nada, la bici de carreras sigue rodando y frena', async () => {
    const game = await startGame('09-mauville');
    await game.moveTo('09-mauville', spot('Route110', 12, 16, 'left'), { movementMode: 'mach_bike' });
    await game.walk('left', 'left');
    const before = game.at();
    game.app.session.bikeSpeed = 2;
    game.wait(1);
    await game.send({ type: 'world.tick' });
    expect(game.at()).not.toBe(before);
    expect(game.app.session.bikeSpeed).toBe(1);
  });

  it('en el paso en que se acaba el Repelente, se avisa', async () => {
    const game = await startGame('26b-catch');
    patch(game, { repelStepsLeft: 1 });
    game.said.length = 0;
    await game.walk('down', 'left', 'left', 'left');
    expect(player(game).data.repelStepsLeft).toBe(0);
    expect(game.said.join(' ')).toMatch(/REPEL|repellent/i);
  });

  it('en la ruta del brote sale su Pokémon, con sus movimientos', async () => {
    const battles: string[] = [];
    const game = await startGame('22s-outbreak', { showBattle: async (state) => { const m = state.sides.opponent.party[0]!; battles.push(`${String(m.speciesId)} ${m.level} ${m.moves.map((x) => String(x.moveId)).join()}`); } });
    const map = game.app.session.effectiveMap();
    const w = map.data.width;
    const grass = map.data.tiles.findIndex((t, i) => /grass/.test(t.behavior) && t.collision === 0 && /grass/.test(map.data.tiles[i + 1]?.behavior ?? '') && map.data.tiles[i + 1]?.collision === 0);
    expect(grass).toBeGreaterThan(0);
    const at = { x: grass % w, y: Math.floor(grass / w) };
    await game.moveTo('22s-outbreak', spot('Route102', at.x, at.y));
    for (let i = 0; i < 80 && battles.length < 3; i++) await game.goTo1(at.x + (player(game).position.x === at.x ? 1 : 0), at.y);
    expect(battles).toContain('seedot 3 bide,harden,leech_seed');
  });
});

describe('órdenes sueltas', () => {
  it('setwildbattle con dos: un combate doble con los dos en su orden, cada uno con su nivel y su objeto', async () => {
    const met: string[] = [];
    const game = await startGame('23-battle-frontier', { showBattle: async (state) => { met.push(state.format, ...state.sides.opponent.party.map((m) => `${String(m.speciesId)} ${m.level} ${String(m.heldItemId)}`)); } });
    await orders(game, ['setwildbattle', 'SPECIES_MAGIKARP', 5, 'ITEM_ORAN_BERRY', 'SPECIES_ZIGZAGOON', 7, 'ITEM_POTION'], ['dowildbattle']);
    expect(met).toEqual(['double', 'magikarp 5 oran_berry', 'zigzagoon 7 potion']);
  });

  it('sin combate no se cambian los movimientos de sitio; en él, con las reglas de antes, sí', async () => {
    const game = await startGame('26b-catch', {}, 7, { 'rules.moveRearrangementInBattle': 3 });
    const swap = async (b: number): Promise<boolean> => (await game.app.commands.dispatch({ type: 'battle.swap_moves', slot: 0, a: 0, b })).ok;
    const moves = (): string[] => game.app.session.battle!.sides.player.party[0]!.moves.map((m) => String(m.moveId));
    expect(await swap(1)).toBe(false);
    // Empieza el combate, sin jugarlo.
    await orders(game, ...BATTLE);
    const [first, second] = moves();
    expect([await swap(1), await swap(9)]).toEqual([true, false]);
    expect(moves().slice(0, 2)).toEqual([second, first]);
  });

  it('el movimiento de un cambio de forma se aprende en el hueco libre o en el que se olvide', async () => {
    const game = await startGame('24c-field-forms');
    const form = (forgetMoveIndex?: number) => game.send({ type: 'party.form_move', ...(forgetMoveIndex === undefined ? {} : { forgetMoveIndex }) } as never);
    const pend = (i: number, moveId: string): void => { game.app.session.pendingFormMove = { uid: player(game).data.party[i]!.uid, moveId: moveId as never }; };
    const moves = (i: number): string[] => player(game).data.party[i]!.moves.map((m) => String(m.moveId));
    expect(await form()).toBe(false);
    expect(await game.app.queries.pendingFormMove()).toBeNull();
    pend(1, 'fusion_flare');
    expect(await game.app.queries.pendingFormMove()).toBe('fusion_flare');
    expect(await form()).toBe(true);
    expect(moves(1)).toEqual(['blue_flare', 'crunch', 'fusion_flare']);
    // Con cuatro, hay que decir cuál se olvida.
    pend(0, 'ice_burn');
    expect(await form()).toBe(false);
    pend(0, 'ice_burn');
    expect(await form(1)).toBe(true);
    expect(moves(0)).toEqual(['glaciate', 'ice_burn', 'slash', 'dragon_pulse']);
    // El que ya sabe no se ofrece.
    pend(0, 'ice_burn');
    expect(await game.app.queries.pendingFormMove()).toBeNull();
  });
});

describe('al acabar un combate', () => {
  it('se recoge el dinero de Día de Pago, y los que tienen Recogida encuentran algo', async () => {
    const game = await startGame('26b-catch');
    patch(game, { money: 100, party: player(game).data.party.map((m, i) => ({ ...m, heldItemId: null, abilityId: i % 2 ? 'pickup' : 'honey_gather', ...(i === 0 ? { moves: [{ moveId: 'pay_day', pp: 20, ppUps: 0 }] } : {}) })) });
    for (let i = 0; i < 25; i++) await battle(game);
    expect(player(game).data.money).toBeGreaterThan(100);
    const held = player(game).data.party.map((m) => String(m.heldItemId));
    expect(held.filter((_h, i) => i % 2 === 0)).toContain('honey');
    expect(held.filter((h, i) => i % 2 === 1 && h !== 'null').length).toBeGreaterThan(0);
  });

  it('lo robado a un salvaje va a la mochila', async () => {
    const game = await startGame('26b-catch');
    lead(game, { heldItemId: null, moves: [{ moveId: 'thief', pp: 25, ppUps: 0 }], abilityId: 'overgrow' });
    const before = count(game, 'oran_berry');
    await battle(game, ['setwildbattle', 'SPECIES_ZIGZAGOON', 3, 'ITEM_ORAN_BERRY'], ['dowildbattle']);
    expect(count(game, 'oran_berry')).toBe(before + 1);
  });

  it('con el equipo lleno, el capturado puede entrar por otro', async () => {
    const throws = (): BattleAction[] => [{ kind: 'item', actor: { side: 'player', slot: 0 }, itemId: 'master_ball' as never, targetPartyIndex: null }];
    let locked: readonly number[] = [];
    const answers: Answers = { turn: throws, battleAsk: async () => true, battleChooseForBox: async (_party, blocked) => { locked = blocked; return 4; } };
    const features: FeatureConfig = { 'rules.catchSwapIntoParty': 7 };
    const game = await startGame('26b-catch', answers, 7, features);
    const { data } = player(game);
    patch(game, { inventory: { ...data.inventory, balls: [{ itemId: 'master_ball', quantity: 1 }] } });
    expect(data.party).toHaveLength(6);
    await battle(game);
    expect(player(game).data.party.map((m) => String(m.speciesId))).toEqual(['sceptile', 'mightyena', 'swampert', 'gardevoir', 'zigzagoon', 'manectric']);
    // El que sabe una MO no se puede dejar.
    expect(locked).toContain(2);
    expect(JSON.stringify(player(game).data.boxes)).toContain('skarmory');
  });

  it('Plegaria Vital levanta a uno debilitado', async () => {
    let prayed = false;
    const game = await startGame('26b-catch', { battleChooseFainted: async () => 1, turn: () => {
      if (prayed) return null;
      prayed = true;
      return [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'player', slot: 0 } }];
    } });
    patch(game, { party: player(game).data.party.map((m, i) => (i === 0 ? { ...m, moves: [{ moveId: 'revival_blessing', pp: 1, ppUps: 0 }, { moveId: 'giga_drain', pp: 10, ppUps: 0 }] } : i === 1 ? { ...m, currentHp: 0 } : m)) });
    await battle(game);
    const mon = player(game).data.party[1]!;
    expect(mon.currentHp).toBe(Math.floor(mon.stats.hp / 2));
    expect(game.said.join(' ')).toContain('was revived and is ready to fight again!');
  });

  it('en el Safari, el Pokécubo lanzado sale del estuche', async () => {
    let thrown = 0;
    const game = await startGame('19b-safari-zone', {
      turn: () => (thrown++ === 0
        ? [{ kind: 'safari_pokeblock', actor: { side: 'player', slot: 0 }, pokeblockIndex: 0 } as never]
        : [{ kind: 'run', actor: { side: 'player', slot: 0 } }]),
    });
    const block = { color: 1, spicy: 20, dry: 0, sweet: 0, bitter: 0, sour: 0, feel: 10 };
    patch(game, { pokeblocks: [block, { ...block, color: 2 }] });
    const map = game.app.session.effectiveMap();
    const w = map.data.width;
    const grass = map.data.tiles.findIndex((t, i) => /grass/.test(t.behavior) && t.collision === 0 && /grass/.test(map.data.tiles[i + 1]?.behavior ?? '') && map.data.tiles[i + 1]?.collision === 0);
    const at = { x: grass % w, y: Math.floor(grass / w) };
    patch(game, { location: { ...player(game).data.location, position: at } });
    for (let i = 0; i < 200 && thrown === 0; i++) await game.goTo1(at.x + (player(game).position.x === at.x ? 1 : 0), at.y);
    expect(player(game).data.pokeblocks).toEqual([{ ...block, color: 2 }]);
  });
});

describe('el personaje que acompaña, desde los guiones', () => {
  const NPC: FeatureConfig = { 'followerNpc.enabled': true, 'followerNpc.showAfterLeaving': true, 'followerNpc.faceOnDoorExit': true };
  const COMPANION = 253;
  const who = (g: Game) => g.app.session.objects.get(COMPANION);

  it('se crea, se mira con el jugador, cambia de pareja y se esconde tras él', async () => {
    const game = await startGame('01-littleroot', {}, 7, NPC);
    await game.moveTo('01-littleroot', spot('LittlerootTown', 10, 12, 'right'), { movementMode: 'mach_bike' });
    await orders(game, ['createfollowernpc', 'OBJ_EVENT_GFX_STEVEN', 0, 0, 0]);
    expect([player(game).data.npcFollower?.graphicsId, player(game).data.movementMode]).toEqual(['steven', 'walk']);
    // Otro no cabe.
    await orders(game, ['createfollowernpc', 'OBJ_EVENT_GFX_MAN_1', 0, 0, 0]);
    expect(player(game).data.npcFollower?.graphicsId).toBe('steven');
    await game.walk('right', 'right');
    expect(who(game)).toMatchObject({ visible: true, x: 11, y: 12 });
    await orders(game, ['facefollowernpc']);
    expect([player(game).facing, who(game)?.facing]).toEqual(['left', 'right']);
    await orders(game, ['changefollowerbattler', 'PARTNER_STEVEN']);
    expect(player(game).data.npcFollower?.partner).toBe('PARTNER_STEVEN');
    await orders(game, ['hidefollowernpc', 0]);
    expect(who(game)?.visible).toBe(false);
  });

  it('al salir por una puerta, sale detrás y el jugador lo mira; al volar, aparece al lado', async () => {
    const game = await startGame('01-littleroot', {}, 7, NPC);
    const inside = game.app.session.requireMap().data.warps[0]!;
    await game.moveTo('01-littleroot', spot('LittlerootTown', inside.at.x, inside.at.y + 1, 'up'));
    await orders(game, ['createfollowernpc', 'OBJ_EVENT_GFX_STEVEN', 0, 0, 0]);
    await game.walk('up');
    const house = game.at();
    expect(house).not.toMatch(/^LittlerootTown /);
    await game.walk('down', 'down');
    expect(game.at()).toMatch(/^LittlerootTown /);
    await game.walk('down');
    expect(who(game)?.visible).toBe(true);
    const flyer = game.app.scripts as unknown as { escapeWarp(point: unknown, config: unknown, effect: string): Promise<void>; gameConfig(): Promise<unknown> };
    await flyer.escapeWarp({ mapId: 'LittlerootTown', x: 10, y: 12 }, await flyer.gameConfig(), 'fly');
    expect(who(game)?.visible).toBe(true);
    expect(Math.abs(who(game)!.x - 10) + Math.abs(who(game)!.y - 12)).toBe(1);
  });
});
