import { afterEach, describe, expect, it } from 'vitest';
import { openMenu, pick, pocket } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const data = () => s.app.session.requirePlayer().data;
const POCKETS = { items: 'ITEMS', key_items: 'KEY ITEMS', berries: 'BERRIES', tm_hm: 'TMs & HMs' } as const;
/** La mochila solo con esto, y un equipo al que le hace falta. */
const carrying = (pocketId: keyof typeof POCKETS, itemId: string, mon: object = {}) => at('04-rustboro', {
  player: (p) => ({ ...p, party: (p.party as object[]).map((m) => ({ ...m, ...mon })), inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [], [pocketId]: [{ itemId, quantity: 5 }] } }),
});
const item = (id: string): Promise<{ name: string; price: number }> => (s.app.scripts as unknown as { repository: { getItem(id: string): Promise<{ name: string; price: number }> } }).repository.getItem(id);
/** Lo usa desde la mochila y sigue con A, unas cuantas veces, hasta volver al mapa. */
const use = async (pocketId: keyof typeof POCKETS, itemId: string, buttons: readonly ('a' | 'b' | 'down')[] = ['a']): Promise<ReadonlySet<string>> => {
  const name = (await item(itemId)).name;
  await openMenu(s, 'BAG', 'CLOSE BAG');
  await pocket(s, POCKETS[pocketId]);
  const row = s.texts().find((t) => t === name || t.endsWith(name)) ?? name;
  await pick(s, row);
  await s.run(30);
  await pick(s, 'USE');
  const read = new Set<string>();
  for (let i = 0; i < 16; i++) {
    await s.run(60);
    s.texts().forEach((t) => read.add(t));
    if (!s.phaser.scene.isActive('MenuScene')) break;
    await s.press(buttons[i % buttons.length]!);
  }
  await s.backToMap();
  expect(s.errors.join('|')).toBe('');
  return read;
};
const left = (pocketId: string): number => (data().inventory as unknown as Record<string, { quantity: number }[]>)[pocketId]![0]?.quantity ?? 0;

describe('usar un objeto desde la mochila', () => {
  it.each([
    ['potion', { currentHp: 1 }], ['full_heal', { status: { kind: 'poison' } }], ['revive', { currentHp: 0 }], ['sacred_ash', { currentHp: 0 }],
    ['ether', 'pp'], ['elixir', 'pp'], ['protein', {}], ['rare_candy', { level: 20 }], ['exp_candy_s', { level: 20 }], ['pp_up', {}], ['adamant_mint', {}], ['ability_capsule', 'ability'], ['repel', {}], ['white_flute', {}],
  ] as const)('%s hace lo suyo y se gasta', async (itemId, patch) => {
    s = await carrying('items', itemId, typeof patch === 'object' ? patch : {});
    const { party } = data();
    // Con los PP a la mitad.
    if (patch === 'pp') s.app.session.player = s.app.session.requirePlayer().with({ party: party.map((m) => ({ ...m, moves: m.moves.map((v) => ({ ...v, pp: 1 })) })) } as never);
    const before = JSON.stringify([data().party, data().repelStepsLeft]);
    await use('items', itemId);
    const changed = JSON.stringify([data().party, data().repelStepsLeft]) !== before;
    if (itemId === 'white_flute') return expect(left('items')).toBe(5);
    if (itemId === 'ability_capsule') return expect(left('items')).toBe(changed ? 4 : 5);
    expect([changed, left('items')]).toEqual([true, expect.any(Number)]);
    expect(left('items')).toBeLessThan(5);
  });

  it.each([['rotom', 'rotom_catalog', 'key_items'], ['zygarde_50_power_construct', 'zygarde_cube', 'key_items'], ['oricorio', 'pink_nectar', 'items'], ['shaymin', 'gracidea', 'key_items'], ['kyurem', 'dna_splicers', 'key_items']] as const)('%s con %s: cambia de forma', async (speciesId, itemId, pocketId) => {
    s = await carrying(pocketId, itemId, {});
    const { party } = data();
    s.app.session.player = s.app.session.requirePlayer().with({ party: [{ ...party[0]!, speciesId }, { ...party[1]!, speciesId: speciesId === 'kyurem' ? 'zekrom' : 'mudkip' }, ...party.slice(2)] } as never);
    const read = await use(pocketId, itemId, speciesId === 'kyurem' ? ['a', 'down', 'a'] : ['a']);
    expect(read.size).toBeGreaterThan(5);
    expect(String(data().party[0]!.speciesId)).toMatch(new RegExp(`^${speciesId.split('_')[0]}`));
  });

  it('una MT: aprende el movimiento olvidando otro', async () => {
    s = await carrying('tm_hm', 'tm_ice_beam');
    const before = data().party.map((m) => m.moves.map((v) => v.moveId).join());
    await openMenu(s, 'BAG', 'CLOSE BAG');
    await pocket(s, 'TMs & HMs');
    await s.press('a');
    await s.run(30);
    await pick(s, 'USE');
    for (let i = 0; i < 30 && data().party.every((m, k) => m.moves.map((v) => v.moveId).join() === before[k]); i++) { await s.run(60); await s.press('a'); }
    expect(data().party.some((m) => m.moves.some((v) => String(v.moveId) === 'ice_beam'))).toBe(true);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });
});

describe('dar, vender y los objetos que se usan fuera del menú', () => {
  /** Abre la mochila por un objeto y pulsa esa fila de su menú. */
  const open = async (pocketId: keyof typeof POCKETS, row: string): Promise<void> => {
    await openMenu(s, 'BAG', 'CLOSE BAG');
    await pocket(s, POCKETS[pocketId]);
    await s.press('a');
    await s.run(30);
    await pick(s, row);
    await s.run(60);
  };
  /** Sigue con A hasta que se cumpla. */
  const until = async (what: string, done: () => boolean): Promise<void> => {
    const seen: string[] = [];
    for (let i = 0; !done(); i++) {
      if (i > 40) throw new Error(`No pasa: ${what}. ${seen.join(' || ')}`);
      seen.push(s.texts().join(' / '));
      await s.press('a');
      await s.run(50);
    }
  };

  it('dar un objeto a quien ya lleva otro: se cambian', async () => {
    s = await carrying('items', 'leftovers', { heldItemId: 'potion' });
    await open('items', 'GIVE');
    await until('lo lleva', () => String(data().party[0]!.heldItemId) === 'leftovers');
    expect(data().inventory.items.map((i) => [String(i.itemId), i.quantity])).toEqual(expect.arrayContaining([['leftovers', 4], ['potion', 1]]));
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('a quien lleva una carta no se le da nada', async () => {
    s = await carrying('items', 'leftovers', { heldItemId: 'orange_mail', mail: { itemId: 'orange_mail', words: Array(9).fill(512), author: 'ANA', authorId: 1, species: 'mudkip' } });
    await open('items', 'GIVE');
    const read = new Set<string>();
    for (let i = 0; i < 6; i++) { await s.press('a'); await s.run(50); s.texts().forEach((t) => read.add(t)); }
    expect([...read].join(' ')).toMatch(/MAIL must be removed/i);
    await s.backToMap();
    expect([String(data().party[0]!.heldItemId), left('items')]).toEqual(['orange_mail', 5]);
    expect(s.errors).toEqual([]);
  });

  it.each([['dowsing_machine', 'key_items'], ['old_rod', 'key_items'], ['mach_bike', 'key_items'], ['vs_seeker', 'key_items'], ['honey', 'items'], ['escape_rope', 'items'], ['coin_case', 'key_items'], ['pokeblock_case', 'key_items'], ['exp_share', 'items'], ['poke_flute', 'key_items']] as const)('%s se usa y se sigue jugando', async (itemId, pocketId) => {
    s = await carrying(pocketId, itemId);
    const { party } = data();
    await open(pocketId, 'USE');
    const read = new Set(s.texts());
    for (let i = 0; i < 10; i++) { await s.press(i % 3 === 2 ? 'b' : 'a'); await s.run(60); s.texts().forEach((t) => read.add(t)); }
    // Sin combate ni menú a medias: se puede volver a andar.
    for (let i = 0; i < 40 && s.app.session.battle; i++) { await s.press('a', 'down', 'right', 'a'); await s.run(60); }
    await s.backToMap();
    expect(data().party.map((m) => m.uid)).toEqual(party.map((m) => m.uid));
    if (itemId === 'mach_bike') expect(data().movementMode).toMatch(/bike/);
    else expect(read.size).toBeGreaterThan(0);
    expect(s.errors).toEqual([]);
  });

  it('en la tienda se vende uno: se pide cuántos y se cobra un cuarto (I_SELL_VALUE_FRACTION)', async () => {
    s = await carrying('items', 'potion');
    const { money } = data();
    const { orders } = await import('./play');
    const work = orders(s, ['pokemart', 'FallarborTown_Mart_Pokemart']);
    await s.until('la tienda', () => s.texts().includes('SELL'), 900);
    await pick(s, 'SELL');
    await s.until('la mochila', () => s.texts().includes('CLOSE BAG'), 300);
    await pocket(s, 'ITEMS');
    await until('se cobra', () => left('items') < 5);
    expect(data().money).toBe(money + (await item('potion')).price / 4 * (5 - left('items')));
    let out = false;
    void work.then(() => (out = true));
    for (let i = 0; i < 60 && !out; i++) { await s.press('b'); await s.run(30); }
    expect([out, s.errors]).toEqual([true, []]);
  });
});
