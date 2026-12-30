import { afterEach, describe, expect, it, vi } from 'vitest';
import { Doors } from '../../../packages/core/src/application/world/Doors';
import { startGame } from './harness';
import { orders } from './orders';

/** Las puertas que mueven los guiones (opendoor, closedoor, setdooropen, setdoorclosed, waitdooranim y warpdoor). */
afterEach(() => vi.restoreAllMocks());

describe('puertas de los guiones', () => {
  it('se mueven donde dicen, y solo suenan al abrirse o cerrarse', async () => {
    const move = vi.spyOn(Doors.prototype, 'move');
    const wait = vi.spyOn(Doors.prototype, 'wait');
    const game = await startGame('01-littleroot');
    await orders(game, ['opendoor', 14, 8], ['waitdooranim'], ['closedoor', 14, 8], ['setdooropen', 5, 8], ['setdoorclosed', 5, 8]);
    expect(move.mock.calls).toEqual([[14, 8, 'open', true], [14, 8, 'close', true], [5, 8, 'opened', false], [5, 8, 'closed', false]]);
    expect(wait).toHaveBeenCalledTimes(1);
  });

  it('en el pasillo por parejas, con su flag, la del compañero va a la vez y sin sonar', async () => {
    const move = vi.spyOn(Doors.prototype, 'move');
    const game = await startGame('23-battle-frontier');
    // El pasillo, al entrar, sigue solo hasta la sala de combate: aquí basta con estar en él.
    const player = game.app.session.requirePlayer();
    game.app.session.player = player.moveTo('BattleFrontier_BattleTowerMultiCorridor' as never, player.position, 'up');
    await orders(game, ['setflag', 'FLAG_ENABLE_MULTI_CORRIDOR_DOOR'], ['setvar', 'VAR_0x8004', 14], ['setvar', 'VAR_0x8005', 1], ['opendoor', 1, 1], ['clearflag', 'FLAG_ENABLE_MULTI_CORRIDOR_DOOR'], ['closedoor', 1, 1]);
    expect(move.mock.calls).toEqual([[1, 1, 'open', true], [14, 1, 'open', false], [1, 1, 'close', true]]);
  });

  it('warpdoor entra por la que hay delante antes de irse', async () => {
    const enter = vi.spyOn(Doors.prototype, 'enter');
    const game = await startGame('01-littleroot');
    await orders(game, ['warp', 'LittlerootTown', 14, 9], ['warpdoor', 'LittlerootTown_MaysHouse_1F', 2, 7]);
    expect(enter.mock.calls.map(([map, x, y]) => [map.id, x, y])).toEqual([['LittlerootTown', 14, 8]]);
    expect(String(game.app.session.currentMap!.id)).toBe('LittlerootTown_MaysHouse_1F');
  });
});
