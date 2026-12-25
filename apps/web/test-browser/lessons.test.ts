import { afterEach, describe, expect, it } from 'vitest';
import { go, kantoStage, pick, sees } from './kanto';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const CASE = [{ itemId: 'tm_focus_punch', quantity: 1 }];
const own = (): unknown => {
  const { inventory, registeredItem, party } = s.app.session.requirePlayer().data;
  return { inventory, registeredItem, party };
};
const battling = (): boolean => s.phaser.scene.isActive('BattleScene');

/** Enciende el televisor con SELECT. */
const turnOn = async (inventory: Readonly<Record<string, readonly { itemId: string; quantity: number }[]>> = {}): Promise<void> => {
  s = await kantoStage({ ...inventory, key_items: [{ itemId: 'teachy_tv', quantity: 1 }] }, { registeredItem: 'teachy_tv' });
  await go(s, ['select'], 'Teach me how to battle.');
};

/** Pulsa A cada poco, para ir leyendo, hasta que pase algo. */
const readUntil = async (what: string, test: () => boolean, max = 900): Promise<void> => {
  for (let i = 0; i < max && !test(); i++) {
    await s.press('a');
    await s.run(12);
  }
  await s.until(what, test, 1);
};
const listed = (): boolean => s.texts().includes('Teach me how to battle.') || s.texts().includes('What are status problems?');

describe('el Poké Tele', () => {
  it('sin el Tubo MT-MO, cuatro lecciones; con SELECT también se apaga', async () => {
    await turnOn();
    expect(s.texts()).toContain('CANCEL');
    expect(s.texts()).not.toContain('Teach me about TMs.');
    await go(s, ['select']);
    await s.until('se apaga', () => !s.phaser.scene.isActive('MenuScene'));
    expect(s.errors).toEqual([]);
  });

  it('la primera: el presentador entra, se mete en la hierba, lucha él solo y se despide; el jugador se queda como estaba', async () => {
    await turnOn({ tm_hm: CASE });
    const before = own();
    await pick(s, 'Teach me how to battle.');
    await sees(s, 'Hey, all you');
    await readUntil('empieza el combate', battling);
    // La mochila y el equipo son los de quien enseña mientras dura.
    expect(s.app.session.requirePlayer().data.name).toBe('POKé DUDE');
    await readUntil('se acaba el combate', () => !battling());
    expect(own()).toEqual(before);
    await sees(s, 'Well,');
    await readUntil('vuelve la lista', listed);
    await go(s, ['b']);
    await s.until('se apaga', () => !s.phaser.scene.isActive('MenuScene'));
    expect(own()).toEqual(before);
    expect(s.errors).toEqual([]);
  });

  it('usa objetos y cambia de Pokémon con la mochila y el equipo a la vista; con B se deja y vuelve a la lista', async () => {
    await turnOn({ tm_hm: CASE });
    await pick(s, 'What are status problems?');
    await readUntil('abre la mochila', () => s.texts().includes('Antidote'));
    await readUntil('usa el antídoto', () => s.texts().some((t) => t.startsWith('The POKé DUDE used')));
    await go(s, ['b']);
    await s.until('vuelve la lista', () => !battling() && listed());
    await s.run(40);
    await pick(s, 'What are type matchups?');
    await readUntil('abre el equipo', () => s.texts().includes('Butterfree') && s.texts().some((t) => t.includes('Choose')));
    // Con el equipo abierto, B también lo deja.
    await go(s, ['b']);
    await s.until('vuelve la lista', () => !battling() && listed());
    expect(s.errors).toEqual([]);
  });

  it('enseña el Tubo MT-MO y a registrar un objeto con una mochila prestada', async () => {
    await turnOn({ tm_hm: CASE });
    const before = own();
    await pick(s, 'Teach me about TMs.');
    await readUntil('abre la mochila', () => s.texts().includes('CLOSE BAG'));
    await sees(s, 'TM CASE');
    expect(s.texts()).toContain('Flamethrower');
    await readUntil('lo explica y acaba', () => s.texts().some((t) => t.startsWith('Wow, I talked')));
    await readUntil('vuelve la lista', listed);
    await s.run(40);
    await pick(s, 'How do I register an item?');
    await readUntil('abre la mochila', () => s.texts().includes('CLOSE BAG'));
    await s.until('lo registra', () => s.app.session.requirePlayer().data.registeredItem === 'teachy_tv', 2000);
    await s.until('cierra la mochila y sigue', () => s.texts().some((t) => t.startsWith('And now')), 2000);
    await go(s, ['b']);
    await s.until('vuelve la lista', listed);
    expect(own()).toEqual(before);
    expect(s.errors).toEqual([]);
  });
});
