import { afterEach, describe, expect, it } from 'vitest';
import { go, kantoStage, openMenu, pick, pocket, sees } from './kanto';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const MACHINES = [{ itemId: 'tm_dragon_claw', quantity: 2 }, { itemId: 'tm_focus_punch', quantity: 1 }, { itemId: 'hm_cut', quantity: 1 }];
const BERRIES = ['cheri_berry', 'chesto_berry', 'pecha_berry', 'rawst_berry', 'aspear_berry', 'leppa_berry', 'oran_berry', 'persim_berry'].map((itemId, i) => ({ itemId, quantity: i * 3 + 1 }));
const held = (): string | null => s.app.session.requirePlayer().data.party[0]?.heldItemId ?? null;
const count = (pocket: 'tm_hm' | 'berries', id: string): number => s.app.session.requirePlayer().data.inventory[pocket].find((x) => String(x.itemId) === id)?.quantity ?? 0;
const closed = (): Promise<void> => s.until('se cierra', () => !s.phaser.scene.isActive('MenuScene'));

describe('el Tubo MT-MO', () => {
  it('se da solo, enseña las MO delante y sus datos, y se puede dar una MT', async () => {
    s = await kantoStage({ tm_hm: MACHINES });
    expect(s.app.session.requirePlayer().data.inventory.key_items.map((i) => String(i.itemId))).toEqual(['tm_case']);
    await openMenu(s, 'BAG', 'CLOSE BAG');
    await pocket(s, 'KEY ITEMS');
    await pick(s, 'TM Case', 'OPEN');
    await pick(s, 'OPEN', 'TM CASE');
    const names = s.texts();
    expect(names.indexOf('Cut')).toBeLessThan(names.indexOf('Focus Punch'));
    expect(names.indexOf('Focus Punch')).toBeLessThan(names.indexOf('Dragon Claw'));
    // Una MO no se puede dar.
    await pick(s, 'Cut', 'is selected');
    await pick(s, 'GIVE', 'be held');
    await go(s, ['a']);
    await pick(s, 'Dragon Claw', 'is selected');
    await pick(s, 'GIVE', 'Give to which');
    await go(s, ['a'], 'was given');
    expect([held(), count('tm_hm', 'tm_dragon_claw')]).toEqual(['tm_dragon_claw', 1]);
    await go(s, ['a'], 'TM CASE');
    // Lo que lleva se cambia por otra.
    await pick(s, 'Focus Punch', 'is selected');
    await pick(s, 'GIVE', 'Give to which');
    await go(s, ['a'], 'already holding');
    await go(s, ['a'], 'switch');
    await pick(s, 'YES', 'was taken and');
    expect(held()).toBe('tm_focus_punch');
    await go(s, ['a'], 'TM CASE');
    // La última fila lo cierra.
    await pick(s, 'CLOSE', 'CLOSE BAG');
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('una MT se enseña eligiendo a quién; abierto con SELECT, SELECT también lo cierra', async () => {
    s = await kantoStage({ tm_hm: MACHINES }, { registeredItem: 'tm_case' });
    await go(s, ['select'], 'TM CASE');
    await go(s, ['a'], 'is selected');
    await pick(s, 'USE', 'Teach which');
    await go(s, ['b'], 'TM CASE');
    await go(s, ['a'], 'is selected');
    await pick(s, 'EXIT');
    await go(s, ['select']);
    await closed();
    expect(s.errors).toEqual([]);
  });
});

describe('el Saco Bayas', () => {
  it('se tiran bayas y se usan', async () => {
    s = await kantoStage({ berries: BERRIES }, { registeredItem: 'berry_pouch' });
    await go(s, ['select'], 'BERRY POUCH');
    await pick(s, 'Chesto Berry', 'is selected');
    await pick(s, 'TOSS', 'Toss out how many');
    // Con B no se tira nada.
    await go(s, ['b']);
    await go(s, ['a'], 'is selected');
    await pick(s, 'TOSS', 'Toss out how many');
    await go(s, ['up', 'a'], 'Throw away 2');
    await pick(s, 'NO');
    expect(count('berries', 'chesto_berry')).toBe(4);
    await go(s, ['a'], 'is selected');
    await pick(s, 'TOSS', 'Toss out how many');
    await go(s, ['up', 'a'], 'Throw away 2');
    await pick(s, 'YES', 'Threw away 2');
    await go(s, ['a']);
    await s.until('se han tirado', () => count('berries', 'chesto_berry') === 2);
    // De una sola no se pregunta cuántas.
    await pick(s, 'Cheri Berry', 'is selected');
    await pick(s, 'TOSS', 'Throw away 1');
    await pick(s, 'YES', 'Threw away 1');
    await go(s, ['a']);
    await s.until('se ha tirado', () => count('berries', 'cheri_berry') === 0);
    // Una Baya Atania con todos despiertos no haría nada.
    await go(s, ['a'], 'is selected');
    await pick(s, 'USE', 'Use on which');
    await go(s, ['a'], 'have any effect');
    await go(s, ['a', 'b'], 'BERRY POUCH');
    // Al mantener abajo la lista corre sola hasta el final.
    s.pad.press('down');
    await s.run(120);
    s.pad.release('down');
    await sees(s, 'will be\nput away');
    await go(s, ['b']);
    await closed();
    expect(s.errors).toEqual([]);
  });

  it('desde el equipo se da una baya, y al cancelar vuelve el menú del mismo Pokémon', async () => {
    s = await kantoStage({ berries: BERRIES });
    await openMenu(s, 'POKéMON', 'Choose a POKéMON');
    await go(s, ['a'], 'Do what with this');
    await pick(s, 'ITEM', 'Do what with an item');
    await pick(s, 'GIVE', 'CLOSE BAG');
    await go(s, ['b'], 'Do what with this');
    await pick(s, 'ITEM', 'Do what with an item');
    await pick(s, 'CANCEL', 'Do what with this');
    await pick(s, 'ITEM', 'Do what with an item');
    await pick(s, 'GIVE', 'CLOSE BAG');
    await pocket(s, 'KEY ITEMS');
    await pick(s, 'Berry Pouch', 'BERRY POUCH');
    await pick(s, 'Chesto Berry', 'was given');
    expect([held(), count('berries', 'chesto_berry')]).toEqual(['chesto_berry', 3]);
    await go(s, ['a'], 'Choose a POKéMON');
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('en la tienda se venden abriendo el saco', async () => {
    s = await kantoStage({ berries: BERRIES }, {}, { at: ['PewterCity_Mart_Frlg', 3, 3, 'left'] });
    await go(s, ['a'], 'Welcome');
    await go(s, ['a', 'a'], 'SELL');
    await pick(s, 'SELL', 'CLOSE BAG');
    await pocket(s, 'KEY ITEMS');
    await pick(s, 'Berry Pouch', 'BERRY POUCH');
    const { money } = s.app.session.requirePlayer().data;
    await pick(s, 'Chesto Berry', 'How many');
    await go(s, ['up', 'a'], 'Would that');
    await go(s, ['a', 'a']);
    await s.until('se han vendido', () => count('berries', 'chesto_berry') === 2);
    expect(s.app.session.requirePlayer().data.money).toBeGreaterThan(money);
    await go(s, ['a', 'b'], 'CLOSE BAG');
    await go(s, ['b'], 'anything else');
    expect(s.errors).toEqual([]);
  });

  it('en combate se elige una baya para usarla', async () => {
    s = await kantoStage({ berries: BERRIES });
    const battle = (s.app.scripts as unknown as { startBattle(e: unknown): Promise<unknown> }).startBattle({ slot: { speciesId: 'pidgey', minLevel: 60, maxLevel: 60, rate: 20 }, level: 60, method: 'land' });
    void battle;
    await sees(s, 'What will');
    await go(s, ['right', 'a'], 'CLOSE BAG');
    await pocket(s, 'KEY ITEMS');
    await pick(s, 'Berry Pouch', 'OPEN');
    await pick(s, 'OPEN', 'BERRY POUCH');
    await pick(s, 'Oran Berry', 'is selected');
    expect(s.texts()).not.toContain('GIVE');
    await pick(s, 'USE', 'Use on which');
    await go(s, ['b'], 'What will');
    expect(count('berries', 'oran_berry')).toBe(19);
    expect(s.errors).toEqual([]);
  });
});
