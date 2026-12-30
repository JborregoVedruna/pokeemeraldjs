import { SeededRandom } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { badTexts, startGame, type Answers, type Game } from './harness';
import { orders } from './orders';

const SAVE = '23-battle-frontier';
/** Contesta al azar a todos los menús y, pasado un rato, sale de todos. */
const anyMenu = (random: SeededRandom, limit: number): Answers => {
  let left = limit;
  const pick = (n: number): number => (left-- <= 0 ? -1 : random.nextInt(n + 1) - 1);
  return {
    showMessage: async () => random.nextInt(4) > 0,
    choose: async (_p, options) => pick(options.length),
    chooseFromList: async ({ rows }) => { const i = pick(rows.length); return rows[i]?.disabled ? -1 : i; },
    chooseQuantity: async ({ max }) => random.nextInt(max + 1),
    askText: async () => ['', '  ', 'CAJITA'][random.nextInt(3)]!,
  };
};
/** Cuántos Pokémon y cuántos de cada objeto tiene, esté donde esté. */
const belongings = (game: Game): { mons: number; items: Record<string, number> } => {
  const { party, boxes, pcItems, mailbox, inventory } = game.app.session.requirePlayer().data as never as { party: { heldItemId?: string }[]; boxes?: ({ heldItemId?: string } | null)[][]; pcItems?: { itemId: string; quantity: number }[]; mailbox?: { itemId: string }[]; inventory: Record<string, { itemId: string; quantity: number }[]> };
  const mons = [...party, ...(boxes ?? []).flat()].filter((m) => m !== null);
  const items: Record<string, number> = {};
  const add = (id: string | undefined | null, n = 1): void => { if (id) items[id] = (items[id] ?? 0) + n; };
  mons.forEach((m) => add(m.heldItemId));
  [...(pcItems ?? []), ...Object.values(inventory).filter(Array.isArray).flat()].forEach((s) => add(s.itemId, s.quantity));
  mailbox?.forEach((m) => add(m.itemId));
  return { mons: mons.length, items };
};
const letter = (itemId: string) => ({ itemId, words: Array.from({ length: 9 }, () => 512), author: 'ANA', authorId: 1, species: 'mudkip' });

describe('el PC con sus menús', () => {
  it('al azar: no se pierde ni aparece nada que no se haya soltado o tirado', async () => {
    let released = 0;
    let tossed = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const random = new SeededRandom(seed);
      const game = await startGame(SAVE, anyMenu(random, 250), seed);
      const player = game.app.session.requirePlayer();
      const [first] = player.data.party;
      const boxes = [Array.from({ length: 30 }, (_, i) => ({ ...first!, uid: `caja-${i}`, heldItemId: i % 3 ? null : 'oran_berry' })), [{ ...first!, uid: 'otra', heldItemId: 'potion' }]];
      game.app.session.player = player.with({ boxes, pcItems: [{ itemId: 'potion', quantity: 5 }, { itemId: 'rare_candy', quantity: 1 }], mailbox: [letter('orange_mail'), letter('harbor_mail')], walda: { unlocked: seed % 2 === 0 } } as never);
      const before = belongings(game);
      for (const special of ['ShowPokemonStorageSystemPC', 'PlayerPC', 'BedroomPC']) await orders(game, ['special', special]);
      const after = belongings(game);
      expect(badTexts(game.said)).toEqual([]);
      // Solo se va lo que se suelta (y se despide) y lo que se tira.
      const freed = game.said.filter((s) => /Bye-bye/i.test(s)).length;
      expect([seed, after.mons]).toEqual([seed, before.mons - freed]);
      const thrown = game.said.some((s) => /thrown away|tossed|Threw away/i.test(s));
      for (const id of new Set([...Object.keys(before.items), ...Object.keys(after.items)])) {
        const [was, is] = [before.items[id] ?? 0, after.items[id] ?? 0];
        expect([seed, id, is > was]).toEqual([seed, id, false]);
        if (is < was && !freed) expect([seed, id, thrown]).toEqual([seed, id, true]);
      }
      released += freed;
      if (thrown) tossed++;
    }
    expect([released > 0, tossed > 0]).toEqual([true, true]);
  }, 120_000);
});

describe('la guardería', () => {
  const at = async (answers: Answers = {}, patch: object = {}): Promise<Game> => {
    const game = await startGame('11b-route117-daycare', answers);
    const [mon] = game.app.session.requirePlayer().data.party;
    const pair = ['male', 'female'].map((gender, i) => ({ ...mon!, uid: `pareja-${i}`, speciesId: 'mudkip', gender, personality: i ? 0 : 255, level: 20, nickname: i ? 'ELLA' : undefined, isEgg: false }));
    game.app.session.player = game.app.session.requirePlayer().with({ party: [mon!, ...pair], daycare: undefined, ...patch } as never);
    return game;
  };
  const vars = async (game: Game, ...list: Parameters<typeof orders>[1][]): Promise<number> => {
    await orders(game, ...list, ['copyvar', 'VAR_PRUEBA', 'VAR_RESULT']);
    return game.app.session.requirePlayer().getVar('VAR_PRUEBA');
  };

  it('dejar a los dos, ver cuánto suben y cuestan, y recogerlos', async () => {
    const game = await at({ choose: async () => 1 });
    expect(await vars(game, ['specialvar', 'VAR_RESULT', 'GetDaycareState'])).toBe(0);
    for (const index of [1, 1]) await orders(game, ['setvar', 'VAR_0x8004', index], ['special', 'StoreSelectedPokemonInDaycare']);
    expect(game.app.session.requirePlayer().data.party).toHaveLength(1);
    expect(await vars(game, ['specialvar', 'VAR_RESULT', 'GetDaycareState'])).toBe(3);
    const { daycare } = game.app.session.requirePlayer().data;
    game.app.session.player = game.app.session.requirePlayer().with({ daycare: { ...daycare!, slots: daycare!.slots.map((s) => ({ ...s, steps: 5000 })) } });
    const gained = await vars(game, ['setvar', 'VAR_0x8004', 0], ['specialvar', 'VAR_RESULT', 'GetNumLevelsGainedFromDaycare']);
    expect(gained).toBeGreaterThan(0);
    await orders(game, ['setvar', 'VAR_0x8004', 0], ['special', 'GetDaycareCostAndPrepareString'], ['copyvar', 'VAR_PRUEBA', 'VAR_0x8005']);
    expect(game.app.session.requirePlayer().getVar('VAR_PRUEBA')).toBe(100 + 100 * gained);
    expect(await vars(game, ['special', 'ShowDaycareLevelMenu'])).toBe(1);
    expect(await vars(game, ['special', 'CheckDaycareMonReceivedMail'])).toBe(0);
    await orders(game, ['special', 'GetDaycareMonNicknames']);
    for (let i = 0; i < 2; i++) expect(await vars(game, ['setvar', 'VAR_0x8004', 0], ['specialvar', 'VAR_RESULT', 'TakePokemonFromDaycare'])).toBeGreaterThan(0);
    expect(game.app.session.requirePlayer().data.party.slice(1).map((p) => p.level)).toEqual([20 + gained, 20 + gained]);
    // Ya no queda nadie.
    expect(await vars(game, ['setvar', 'VAR_0x8004', 0], ['specialvar', 'VAR_RESULT', 'TakePokemonFromDaycare'])).toBe(0);
  });

  it('con pareja y andando aparece un huevo: se rechaza o se lleva, y al andar se abre y se le pone nombre', async () => {
    const game = await at({ showMessage: async () => true, askText: async () => 'BICHO' });
    for (const index of [1, 1]) await orders(game, ['setvar', 'VAR_0x8004', index], ['special', 'StoreSelectedPokemonInDaycare']);
    await orders(game, ['special', 'SetDaycareCompatibilityString']);
    const service = (game.app.scripts as unknown as { daycare: { step(): Promise<{ hatchIndex: number | null }> } }).daycare;
    const flag = 'FLAG_PENDING_DAYCARE_EGG';
    const layEgg = async (): Promise<void> => {
      for (let i = 0; i < 256 * 60 && !game.app.session.requirePlayer().hasFlag(flag); i++) await service.step();
      expect(game.app.session.requirePlayer().hasFlag(flag)).toBe(true);
    };
    await layEgg();
    await orders(game, ['special', 'RejectEggFromDayCare']);
    expect([game.app.session.requirePlayer().hasFlag(flag), game.app.session.requirePlayer().data.party.length]).toEqual([false, 1]);
    await layEgg();
    await orders(game, ['special', 'GiveEggFromDaycare']);
    expect(game.app.session.requirePlayer().data.party[1]).toMatchObject({ speciesId: 'mudkip', isEgg: true, level: 1 });
    let hatched: number | null = null;
    for (let i = 0; i < 256 * 60 && hatched === null; i++) hatched = (await service.step()).hatchIndex;
    expect(hatched).toBe(1);
    await orders(game, ['setvar', 'VAR_0x8004', 1], ['special', 'EggHatch']);
    expect(game.app.session.requirePlayer().data.party[1]).toMatchObject({ speciesId: 'mudkip', isEgg: false, nickname: 'BICHO' });
    expect(game.calls).toContain('playEggHatch');
  });

  it('con el PC se puede dejar uno de una caja', async () => {
    const game = await at();
    const [mon] = game.app.session.requirePlayer().data.party;
    game.app.session.player = game.app.session.requirePlayer().with({ boxes: [[null, { ...mon!, uid: 'de-la-caja' }]] } as never);
    await orders(game, ['setvar', 'VAR_0x8004', 255], ['setvar', 'VAR_MON_BOX_ID', 0], ['setvar', 'VAR_MON_BOX_POS', 1], ['special', 'GetSelectedMonNicknameAndSpecies'], ['special', 'StoreSelectedPokemonInDaycare']);
    const { boxes, daycare } = game.app.session.requirePlayer().data;
    expect([boxes?.[0]?.filter(Boolean).length ?? 0, daycare?.slots.map((s) => s.mon.uid)]).toEqual([0, ['de-la-caja']]);
  });
});

it('la pantalla de las cajas no se abre para sacar con el equipo lleno ni para dejar al último', async () => {
  /** Elige esa opción del menú y sale: cuántas veces se ha abierto la pantalla, y qué se ha dicho. */
  const choose = async (option: number, size: number): Promise<{ opened: number; said: string[] }> => {
    let opened = 0;
    const answers = [option, -1];
    const game = await startGame(SAVE, { choose: async () => answers.shift() ?? -1, runPokemonStorage: async () => { opened++; } });
    const player = game.app.session.requirePlayer();
    const [first] = player.data.party;
    game.app.session.player = player.with({ party: Array.from({ length: size }, (_, i) => ({ ...first!, uid: `mio-${i}` as never })) });
    await orders(game, ['special', 'ShowPokemonStorageSystemPC']);
    return { opened, said: game.said };
  };
  // Las opciones: mover, dejar, sacar y mover objetos.
  const full = await choose(2, 6);
  const alone = await choose(1, 1);
  expect([full.opened, alone.opened]).toEqual([0, 0]);
  expect([full.said.join(' '), alone.said.join(' ')]).toEqual([expect.stringMatching(/party.*full/i), expect.stringMatching(/last|just one|only/i)]);
  expect([(await choose(2, 5)).opened, (await choose(1, 2)).opened, (await choose(0, 6)).opened, (await choose(3, 1)).opened]).toEqual([1, 1, 1, 1]);
});
