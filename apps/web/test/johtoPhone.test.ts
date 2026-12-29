import { afterEach, describe, expect, it } from 'vitest';
import { trainerFlag } from '@pokejs/core';
import { badTexts, hasJohto, JOHTO, startGame, startTime } from './harness';

const SAVE = 'johto/05-gym-bugsy';
const { at: usual } = startTime;
const SPOT = { mapId: 'NewBark', position: { x: 10, y: 14 }, facing: 'down' } as const;

describe.skipIf(!hasJohto)('el teléfono del Pokégear', () => {
  afterEach(() => void (startTime.at = usual));
  /** La partida, con esas banderas de más y en ese mapa. */
  const start = async (flags: readonly string[] = [], patch: Record<string, unknown> = {}) => {
    const game = await startGame(SAVE, {}, 7, {}, JOHTO);
    await game.moveTo(SAVE, SPOT);
    const player = game.app.session.requirePlayer();
    game.app.session.player = ['FLAG_GOT_POKEGEAR', ...flags].reduce((p, f) => p.setFlag(f), player.with(patch));
    game.said.length = 0;
    return game;
  };

  it('se llama a todos, a cualquier hora, y todos contestan algo con sentido', async () => {
    for (const hour of [8, 13, 22]) {
      startTime.at = new Date(2026, 11, 28, hour).getTime();
      const game = await start();
      const { phone } = await game.app.queries.gameConfig();
      expect(phone!.contacts.length).toBeGreaterThan(70);
      for (const contact of phone!.contacts) {
        game.said.length = 0;
        expect(await game.app.phone.call(contact.id), contact.id).toBeNull();
        expect(game.said.length, contact.id).toBeGreaterThan(2);
        expect(badTexts(game.said), contact.id).toEqual([]);
        expect(game.said.at(-1), contact.id).toMatch(/^Click!/);
        // Y cuando es él quien llama.
        game.said.length = 0;
        await game.app.scripts.run(contact.script, null);
        expect(badTexts(game.said), contact.id).toEqual([]);
      }
    }
  });

  it('en la agenda salen los apuntados con su oficio y su sitio', async () => {
    const game = await start(['FLAG_PHONE_CONTACT_JOEY']);
    expect((await game.app.phone.list()).find((c) => c.id === 'JOEY')).toEqual({ id: 'JOEY', name: 'JOEY', job: 'YOUNGSTER', place: 'ROUTE 30' });
  });

  it('la tienda de bicis llama tras mil veinticuatro pasos en bici, una vez', async () => {
    const game = await start(['FLAG_PHONE_CONTACT_BIKE_SHOP']);
    game.app.session.player = game.app.session.requirePlayer().setVar('VAR_PHONE_BIKE_STEPS', 1024);
    expect([await game.app.scripts.phoneStep(), await game.app.scripts.phoneStep()]).toEqual([true, false]);
    expect(game.app.session.requirePlayer().hasFlag('FLAG_SYS_GOT_BIKE_SHOP_CALL')).toBe(true);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('Bill avisa, una vez, de que no cabe nada más', async () => {
    const base = await start();
    const mon = base.app.session.requirePlayer().data.party[0];
    const game = await start(['FLAG_PHONE_CONTACT_BILL'], { boxes: Array.from({ length: 14 }, () => Array.from({ length: 30 }, () => mon)) });
    expect([await game.app.scripts.phoneStep(), await game.app.scripts.phoneStep()]).toEqual([true, false]);
  });

  it('Oak llama por cada cincuenta capturados, cuando toca', async () => {
    const game = await start(['FLAG_PHONE_CONTACT_PROF__OAK']);
    const { app } = game;
    const player = app.session.requirePlayer();
    app.session.player = player.with({ pokedex: { ...player.data.pokedex, caught: Array.from({ length: 60 }, (_, i) => `n${i}`) as never[] } });
    // No corre prisa: espera a que pasen los diez minutos.
    expect(await app.scripts.phoneStep()).toBe(false);
    game.wait(11);
    expect(await app.scripts.phoneStep()).toBe(true);
    expect(app.session.requirePlayer().hasFlag('FLAG_UNK_989')).toBe(true);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('Joey queda para una revancha, combate, y guarda su regalo hasta darlo', async () => {
    const game = await start();
    await game.moveTo(SAVE, { mapId: 'Route30', position: { x: 8, y: 44 }, facing: 'right' });
    const flags = ['FLAG_PHONE_CONTACT_JOEY', 'FLAG_PHONE_SEEKING_JOEY', trainerFlag('TRAINER_YOUNGSTER_JOEY')];
    game.app.session.player = flags.reduce((p, f) => p.setFlag(f), game.app.session.requirePlayer());
    await game.send({ type: 'player.interact' });
    const player = game.app.session.requirePlayer();
    expect(game.events.some((e) => e.type.startsWith('battle.'))).toBe(true);
    expect(player.hasFlag('FLAG_PHONE_SEEKING_JOEY')).toBe(false);
    expect(player.getVar('VAR_PHONE_GIFT_JOEY')).toBe(0);
    expect(player.inventory.quantityOf('hp_up' as never)).toBeGreaterThan(0);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('en una cueva sin cobertura no se puede llamar', async () => {
    const game = await start();
    const { phone } = await game.app.queries.gameConfig();
    await game.moveTo(SAVE, { ...SPOT, mapId: phone!.noOutgoing[0]!, position: { x: 1, y: 1 } });
    game.app.session.player = game.app.session.requirePlayer().setFlag('FLAG_GOT_POKEGEAR');
    expect(await game.app.phone.call('JOEY')).toContain('out');
  });
});
