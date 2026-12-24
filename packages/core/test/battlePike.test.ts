import { describe, expect, it } from 'vitest';
import gameConfig from '../../../packages/pokeemerald/public/data/game_config.json';
import { BattleTowerService, EMPTY_FRONTIER, GameSession, type GameConfig, type IDataRepositoryPort } from '../src';
import { PikeService } from '../src/application/frontier/PikeService';
import { makePlayer, makePokemon } from './helpers';

// FASE 23, tanda 9: el Pike Batalla (battle_pike.c).

const frontier = (gameConfig as unknown as GameConfig).frontier!;
const pk = frontier.pike!;
const f = pk.functions;
const repo = { getFrontier: async () => null } as unknown as IDataRepositoryPort;

const setup = (rolls: number[] = []) => {
  const session = new GameSession();
  const party = [makePokemon('squirtle', 50), makePokemon('bulbasaur', 50), makePokemon('charmander', 50)];
  session.player = makePlayer({ x: 1, y: 1 }, 'down', party).with({ frontier: { ...EMPTY_FRONTIER, battleNum: 1 } });
  let i = 0;
  const random = { nextInt: (m: number) => (i < rolls.length ? rolls[i++]! : 0) % Math.max(1, m) } as never;
  const tower = new BattleTowerService(session, repo, random);
  return { session, pike: new PikeService(session, random, tower) };
};
const helpers = { isTyped: (sp: string, t: string) => (sp === 'charmander' && t === 'fire') || (sp === 'bulbasaur' && t === 'poison'), maxPp: (m: { pp: number }) => Math.max(m.pp, 10) };
const call = (pike: PikeService, fn: number, temps: Record<string, number> = {}) => pike.call(frontier, { VAR_0x8004: fn, ...temps }, helpers);

describe('Pike Batalla: datos', () => {
  it('las pistas de cada sala y las curas antes de la Reina vienen de battle_pike.c', () => {
    expect(pk.roomCount).toBe(14);
    expect(pk.roomTypeHints[pk.rooms['brain']!]).toBe(4);
    expect(pk.roomTypeHints[pk.rooms['npc']!]).toBe(pk.roomTypeHints[pk.rooms['doubleBattle']!]);
    expect(pk.healBeforeQueen).toHaveLength(6);
    expect(pk.wildMons.lvl50).toHaveLength(4);
    expect(pk.encounters[0]?.species).toContain('dusclops');
    expect(pk.npcs.length).toBeGreaterThan(0);
  });
});

describe('Pike Batalla: CallBattlePikeFunction', () => {
  it('la sala de la puerta de la pista es la que dijo la dama; las otras no comparten pista con ella', async () => {
    const { pike } = setup([0, 5]);
    // SET_HINT_ROOM: puerta (roll 0) y tipo (roll 5 = salvajes).
    await call(pike, f['setHintRoom']!);
    expect((await call(pike, f['getHintRoomId']!)).temps?.['VAR_RESULT']).toBe(0);
    expect((await call(pike, f['getRoomTypeHint']!)).temps?.['VAR_RESULT']).toBe(pk.roomTypeHints[5]);
    await call(pike, f['setRoomType']!, { VAR_0x8007: 0 });
    expect((await call(pike, f['getRoomType']!)).temps?.['VAR_RESULT']).toBe(5);
    for (let r = 0; r < 10; r++) {
      const { pike: other } = setup([0, 5, r]);
      await call(other, f['setHintRoom']!);
      await call(other, f['setRoomType']!, { VAR_0x8007: 1 });
      const room = (await call(other, f['getRoomType']!)).temps?.['VAR_RESULT'] ?? -1;
      expect(pk.roomTypeHints[room]).not.toBe(pk.roomTypeHints[5]);
    }
  });

  it('sin curas (pike_nohealing) no salen las salas de curar', async () => {
    for (let r = 0; r < 10; r++) {
      const { pike } = setup([1, 0, r]);
      await call(pike, f['setHealRoomsDisabled']!, { VAR_0x8005: 1 });
      await call(pike, f['setHintRoom']!);
      const hinted = (await call(pike, f['getRoomTypeHint']!)).temps?.['VAR_RESULT'];
      expect(hinted).toBeDefined();
      await call(pike, f['setRoomType']!, { VAR_0x8007: 2 });
      const room = (await call(pike, f['getRoomType']!)).temps?.['VAR_RESULT'];
      expect([pk.rooms['healFull'], pk.rooms['healPart']]).not.toContain(room);
    }
  });

  it('curar uno o dos y comprobar si el equipo está entero', async () => {
    const { session, pike } = setup([1]);
    session.player = session.requirePlayer().with({ party: session.requirePlayer().data.party.map((m) => ({ ...m, currentHp: 1 })) });
    expect((await call(pike, f['isPartyFullHealth']!)).temps?.['VAR_RESULT']).toBe(0);
    const out = await call(pike, f['healOneTwoMons']!);
    expect(out.temps?.['VAR_RESULT']).toBe(2);
    expect(session.requirePlayer().data.party.filter((m) => m.currentHp === m.stats.hp)).toHaveLength(2);
  });

  it('la sala del estado: el estado no cae en quien su tipo lo impide (veneno a Bulbasaur, quemadura a Charmander)', async () => {
    const { session, pike } = setup();
    // Sala 1: un solo Pokémon. Se fuerza la sala del estado como pista en la puerta elegida.
    session.player = session.requirePlayer().with({ frontier: { ...session.requirePlayer().data.frontier!, battleNum: 12, extra: { pikeHintIndex: 0, pikeHintType: pk.rooms['status'] } } });
    await call(pike, f['setRoomType']!, { VAR_0x8007: 0 });
    const status = (await call(pike, f['getRoomStatus']!)).temps?.['VAR_RESULT'];
    const party = session.requirePlayer().data.party;
    expect(party.some((m) => m.status.kind !== 'none')).toBe(true);
    if (status === pk.statuses['toxic']) expect(party[1]?.status.kind).toBe('none');
    if (status === pk.statuses['burn']) expect(party[2]?.status.kind).toBe('none');
    const mon = (await call(pike, f['getRoomStatusMon']!)).temps?.['VAR_RESULT'];
    if (status === pk.statuses['freeze']) expect(mon).toBe(pk.statusMons['dusclops']);
  });

  it('la sala final llega pasada la 14 y los objetos equipados vuelven al acabar', async () => {
    const { session, pike } = setup();
    session.player = session.requirePlayer().with({
      party: session.requirePlayer().data.party.map((m, i) => ({ ...m, heldItemId: i === 0 ? 'leftovers' : null })),
      frontier: { ...session.requirePlayer().data.frontier!, battleNum: 15, selectedPartyMons: [1, 2, 3] },
    });
    expect((await call(pike, f['isFinalRoom']!)).temps?.['VAR_RESULT']).toBe(1);
    await call(pike, f['saveHeldItems']!);
    session.player = session.requirePlayer().with({ party: session.requirePlayer().data.party.map((m) => ({ ...m, heldItemId: null })) });
    await call(pike, f['resetHeldItems']!);
    expect(session.requirePlayer().data.party[0]?.heldItemId).toBe('leftovers');
  });

  it('el salvaje de la sala: nivel 50 menos su diferencia y sus movimientos', () => {
    const { pike } = setup();
    const w = pike.wildMon(frontier, 'seviper', () => false);
    expect(w?.species).toBe('seviper');
    expect(w?.level).toBe(50 - (pk.wildMons.lvl50[0]?.[0]?.levelDelta ?? 0));
    expect(w?.moves).toEqual(pk.wildMons.lvl50[0]?.[0]?.moves);
    expect(pike.wildMon(frontier, 'seviper', () => true)).toBeNull();
  });
});
