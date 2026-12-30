import type { GameCommand } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { startGame, type Answers, type Game } from './harness';

/** Lo que las pantallas le preguntan al juego, y las órdenes que no se pueden cumplir en ese momento. */
const player = (g: Game) => g.app.session.requirePlayer();
const patch = (g: Game, change: Record<string, unknown>): void => { g.app.session.player = player(g).with(change as never); };
/** Manda la orden y dice con qué error responde ('ok' si va bien). */
const code = async (g: Game, command: GameCommand): Promise<string> => { const r = await g.app.commands.dispatch(command); return r.ok ? 'ok' : r.error.code; };
const me = { side: 'player', slot: 0 } as const;

describe('las consultas', () => {
  it('textos, mapa, habilidades, vuelos y partidas', async () => {
    const g = await startGame('09-mauville');
    const q = g.app.queries;
    expect(Object.keys(await q.strings()).length).toBeGreaterThan(1000);
    expect(await q.namingScreen()).toBeTruthy();
    expect(Object.keys((await q.regionMap())!.sections).length).toBeGreaterThan(50);
    expect([(await q.ability('levitate'))?.name, await q.ability('no_existe')]).toEqual(['Levitate', null]);
    expect(q.player()).toEqual(player(g).toJSON());
    expect(q.pyramidBag()).toBeDefined();
    // El tiempo jugado corre con el reloj.
    const before = q.playTimeMs();
    g.wait(2);
    expect(Math.round((q.playTimeMs() - before) / 1000)).toBe(120);
    expect(await q.exportSave('nadie')).toBeNull();
    // La forma que espera a que se aprenda su movimiento.
    expect(await q.pendingFormMove()).toBeNull();
    const [first] = player(g).data.party;
    g.app.session.pendingFormMove = { uid: first!.uid, moveId: 'sacred_sword' } as never;
    expect(await q.pendingFormMove()).toBe('sacred_sword');
    g.app.session.pendingFormMove = { uid: first!.uid, moveId: first!.moves[0]!.moveId } as never;
    expect(await q.pendingFormMove()).toBeNull();
  });

  it('en combate, el tipo del movimiento y contra qué va', async () => {
    let asked: unknown = null;
    const holder: { g?: Game } = {};
    const answers: Answers = {
      turn: (state) => {
        const { queries } = holder.g!.app;
        const [move] = state.sides.player.party[0]!.moves;
        asked ??= [queries.moveAgainst(state, me, move!.moveId, { side: 'opponent', slot: 0 }), queries.moveAgainst(state, me, move!.moveId, null).against, queries.partnerPlan(state)];
        return [{ kind: 'run', actor: me }];
      },
    };
    const g = await startGame('15c-route117-grass', answers);
    holder.g = g;
    for (let i = 0; i < 200 && !asked; i++) await g.walk(i % 2 ? 'left' : 'right', i % 2 ? 'left' : 'right');
    const [against, nobody, plan] = asked as [{ type: string; against: string[] }, string[], unknown];
    expect([typeof against.type, against.against.length > 0, nobody]).toEqual(['string', true, []]);
    // En individual no hay compañero que decida.
    expect(plan ?? null).toBeNull();
  });
});

describe('las órdenes a destiempo', () => {
  it('fuera de combate no hay turnos, y en combate no se cambian objetos', async () => {
    const g = await startGame('04-rustboro');
    expect(await code(g, { type: 'battle.submit_actions', actions: [] })).toBe('battle.not_active');
    g.app.session.mode = 'battle';
    expect(await code(g, { type: 'item.use', itemId: 'potion' as never, targetUid: null })).toBe('item.use_battle_action');
    g.app.session.mode = 'overworld';
  });

  it('un movimiento de campo cierra el menú antes de usarse', async () => {
    const g = await startGame('04-rustboro');
    await g.app.commands.dispatch({ type: 'ui.open_menu', menu: 'party' } as never);
    expect(g.app.session.openMenu).toBe('party');
    await g.app.commands.dispatch({ type: 'party.field_move', partyIndex: 0, fieldMove: 'FIELD_MOVE_SURF' } as never);
    expect(g.app.session.openMenu).toBeNull();
    expect(g.events.some((e) => e.type === 'menu.closed')).toBe(true);
  });

  it('dar un objeto devuelve el que llevaba; si no cabe o no existe, no se toca nada', async () => {
    const g = await startGame('04-rustboro');
    const [first, ...rest] = player(g).data.party;
    const bag = (potions: number) => ({ ...player(g).data.inventory, items: [{ itemId: 'potion', quantity: potions }, { itemId: 'antidote', quantity: 1 }] });
    patch(g, { party: [{ ...first!, heldItemId: 'potion' }, ...rest], inventory: bag(1) });
    const give = (itemId: string, partyIndex = 0) => code(g, { type: 'party.give_item', partyIndex, itemId } as never);
    expect([await give('no_existe'), await give('antidote', 9)]).toEqual(['item.unknown', 'party.bad_index']);
    patch(g, { inventory: bag(999) });
    expect([await give('antidote'), player(g).data.party[0]!.heldItemId]).toEqual(['inventory.full', 'potion']);
    patch(g, { inventory: bag(1) });
    expect([await give('antidote'), player(g).data.party[0]!.heldItemId, player(g).inventory.quantityOf('potion' as never)]).toEqual(['ok', 'antidote', 2]);
  });
});
