import { describe, expect, it } from 'vitest';
import { badTexts, hasJohto, JOHTO, startGame, type Answers } from './harness';

const SAVE = 'johto/05-gym-bugsy';

describe.skipIf(!hasJohto)('los ahorros que guarda mamá', () => {
  /** La partida en ese sitio, con las variables, el dinero y las respuestas que se digan. */
  const start = async (mapId: string, vars: Record<string, number>, { flags = [] as string[], money = 5000, answers = {} as Answers } = {}) => {
    const game = await startGame(SAVE, answers, 7, {}, JOHTO);
    await game.moveTo(SAVE, { mapId, position: { x: 6, y: 8 }, facing: 'up' });
    let player = game.app.session.requirePlayer().with({ money });
    for (const [name, value] of Object.entries(vars)) player = player.setVar(name, value);
    game.app.session.player = ['FLAG_GOT_POKEGEAR', ...flags].reduce((p, f) => p.setFlag(f), player);
    game.said.length = 0;
    return game;
  };
  /** El jugador de esa partida. */
  const requirePlayer = (g: Awaited<ReturnType<typeof start>>) => g.app.session.requirePlayer();

  it('de un premio guarda la cuarta parte y lo dice', async () => {
    const game = await start('NewBark', {}, { flags: ['FLAG_SYS_MOMS_SAVINGS'] });
    (await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> }).load()).labels['Prueba'] = { kind: 'script', commands: [{ op: 'trainerbattle_no_intro', args: ['TRAINER_YOUNGSTER_JOEY', ''] }, { op: 'end', args: [] }] };
    await game.app.scripts.run('Prueba', null);
    // Se juega el combate.
    await game.send({ type: 'world.tick' } as never);
    const won = game.events.flatMap((e) => (e.type === 'battle.message' && e.key.startsWith('money_won') ? [e] : []));
    expect(won.map((e) => e.key)).toEqual(['money_won_saved']);
    const prize = Number(won[0]!.params!['amount']);
    const saved = requirePlayer(game).getVar('VAR_MOM_SAVINGS');
    expect([saved, requirePlayer(game).data.money]).toEqual([Math.floor(prize / 4), 5000 + prize - Math.floor(prize / 4)]);
  });

  it('en casa se mete, se saca y se deja; sin nada que mover, lo explica', async () => {
    const boxes: unknown[] = [];
    /** Elige esa opción del menú y esa cantidad, y dice lo que queda. */
    const visit = async (option: number, amount: number, saved: number, money = 5000) => {
      const game = await start('NewBarkPlayerHouse1F', { VAR_MOM_SAVINGS: saved }, {
        money, flags: ['FLAG_TALKED_TO_MOM_AFTER_NAMING_RIVAL'],
        answers: { choose: async () => option, chooseAmount: async (max) => Math.min(max, amount), showSavings: async (view) => void boxes.push(view) },
      });
      await game.app.scripts.run('Script_T20R0201_At0205', null);
      expect(badTexts(game.said)).toEqual([]);
      return [requirePlayer(game).data.money, requirePlayer(game).getVar('VAR_MOM_SAVINGS'), game.said.at(-1)!.split('\n')[0]];
    };
    expect(await visit(0, 300, 1000)).toEqual([5300, 700, expect.any(String)]);
    expect(boxes).toEqual([{ saved: 1000, held: 5000 }, null]);
    expect(await visit(1, 300, 1000)).toEqual([4700, 1300, expect.any(String)]);
    expect(await visit(1, 0, 1000)).toEqual([5000, 1000, 'Just do what you can.']);
    expect(await visit(0, 300, 0)).toEqual([5000, 0, 'Oh!']);
    expect(await visit(0, 300, 1000, 999_999)).toEqual([999_999, 1000, 'You have so much money already.']);
    expect(await visit(1, 300, 999_999)).toEqual([5000, 999_999, 'I have saved so much.']);
  });

  it('mamá llama cuando compra algo, y el repartidor lo da en la tienda', async () => {
    const game = await start('CherrygrovePokemart', { VAR_MOM_GIFT_1: 1, VAR_MOM_GIFT_2: 10 }, { flags: ['FLAG_PHONE_CALL_TRIGGER_MOM_BOUGHT_SOMETHING'] });
    expect(await game.app.scripts.phoneStep()).toBe(false);
    game.wait(11);
    expect(await game.app.scripts.phoneStep()).toBe(true);
    expect(requirePlayer(game).hasFlag('FLAG_PHONE_CALL_TRIGGER_MOM_BOUGHT_SOMETHING')).toBe(false);
    // Al entrar está quien reparte.
    await game.app.scripts.run('Script_0144_000', null);
    expect(requirePlayer(game).hasFlag('FLAG_HIDE_MOM_GIFT_DELIVERYMAN')).toBe(false);
    const has = (item: string): number => requirePlayer(game).inventory.quantityOf(item as never);
    const before = [has('super_potion'), has('occa_berry')];
    for (let i = 0; i < 3; i++) await game.app.scripts.run('Script_0144_002', null);
    expect([has('super_potion'), has('occa_berry')]).toEqual([before[0]! + 1, before[1]! + 5]);
    expect(badTexts(game.said)).toEqual([]);
    await game.app.scripts.run('Script_0144_000', null);
    expect(requirePlayer(game).hasFlag('FLAG_HIDE_MOM_GIFT_DELIVERYMAN')).toBe(true);
  });

  it('por teléfono, con cinco sin recoger, solo lo recuerda', async () => {
    const game = await start('NewBark', Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`VAR_MOM_GIFT_${n}`, 1])), { flags: ['FLAG_GAVE_RIVAL_NAME_TO_OFFICER', 'FLAG_TALKED_TO_MOM_AFTER_NAMING_RIVAL'] });
    await game.app.phone.call('MOTHER');
    expect(badTexts(game.said)).toEqual([]);
    expect(requirePlayer(game).hasFlag('FLAG_SYS_MOMS_SAVINGS')).toBe(false);
  });
});
