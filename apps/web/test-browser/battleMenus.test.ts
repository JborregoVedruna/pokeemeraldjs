import { afterEach, describe, expect, it } from 'vitest';
import type { FeatureConfig, PadButton, PokemonData } from '@pokejs/pokeengine';
import { pick, pocket, sees } from './kanto';
import { at, orders, type Order } from './play';
import type { Stage, StageOptions } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const session = () => s.app.session;
const battle = () => session().battle!;
const mine = (i = 0): PokemonData => battle().sides.player.party[i]!;
const tap = async (...buttons: PadButton[]): Promise<void> => { for (const b of buttons) { await s.press(b); await s.run(16); } };
const slots = (...ids: string[]) => ids.map((moveId) => ({ moveId, pp: 10, ppUps: 0 }));
/** Una partida con ese equipo y esa bolsa. */
const team = (patches: object[], inventory: object = {}, options: Omit<StageOptions, 'player' | 'save'> = {}, save = '23-battle-frontier') => at(save, {
  ...options, player: (p) => ({ ...p, party: (p.party as object[]).slice(0, patches.length).map((m, i) => ({ ...m, heldItemId: null, ...patches[i] })), inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [], ...inventory } }),
});
/** Empieza el combate y pasa los mensajes hasta que se elige qué hacer. */
const begin = async (...list: Order[]): Promise<void> => {
  await s.finish('empezar', orders(s, ...list), 3000);
  await s.until('empieza el combate', () => session().battle);
  await toMenu();
};
// LUCHAR, MOCHILA… son un dibujo: se reconoce por la pregunta.
const menuShown = (): boolean => s.texts().some((t) => /^What will/.test(t));
const toMenu = async (): Promise<void> => {
  for (let i = 0; i < 700 && !menuShown(); i++) { await s.press('b'); await s.run(10); }
  expect(menuShown(), s.texts().join(' / ')).toBe(true);
  await s.run(20);
};
/** Lleva el cursor de las acciones arriba a la izquierda y de ahí adonde se diga. */
const action = (...buttons: PadButton[]): Promise<void> => tap('up', 'left', ...buttons, 'a');
const wild = (species: string, level: number): Order[] => [['setwildbattle', species, level], ['dowildbattle']];

describe('los menús del combate', () => {
  it('dos movimientos se cambian de sitio con SELECT (B_MOVE_REARRANGEMENT_IN_BATTLE)', async () => {
    s = await team([{ moves: slots('tackle', 'splash', 'growl', 'leer') }], {}, { features: { 'rules.moveRearrangementInBattle': 3 } as FeatureConfig });
    await begin(...wild('SPECIES_MAGIKARP', 5));
    await action();
    await tap('up', 'left', 'select', 'right', 'select');
    await s.run(30);
    expect(mine().moves.map((m) => String(m.moveId))).toEqual(['splash', 'tackle', 'growl', 'leer']);
    expect(s.errors).toEqual([]);
  });

  it('con un objeto de elección solo se repite el mismo, y se dice', async () => {
    s = await team([{ level: 20, heldItemId: 'choice_band', moves: slots('growl', 'splash') }]);
    await begin(...wild('SPECIES_MAGIKARP', 60));
    await action();
    await tap('up', 'left', 'a');
    await toMenu();
    await action();
    await tap('left', 'right', 'a');
    await sees(s, 'Choice Band');
    expect(mine().moves[1]!.pp).toBe(10);
  });

  it('un Éter pregunta a qué movimiento, y lo que no haría nada lo dice', async () => {
    s = await team([{ moves: [{ moveId: 'tackle', pp: 1, ppUps: 0 }, { moveId: 'splash', pp: 40, ppUps: 0 }] }], { items: [{ itemId: 'ether', quantity: 2 }] });
    await begin(...wild('SPECIES_MAGIKARP', 5));
    const ether = async (...choose: PadButton[]): Promise<void> => {
      await action('right');
      await s.run(60);
      await pocket(s, 'ITEMS');
      await pick(s, 'Ether');
      await pick(s, 'USE');
      await s.run(60);
      await tap('a');
      await s.run(60);
      await tap(...choose, 'a');
    };
    await ether('up', 'left', 'right');
    await sees(s, 'effect');
    expect(mine().moves[1]!.pp).toBe(40);
    // Se dice y se vuelve a la mochila.
    await tap('a');
    await s.run(60);
    await pick(s, 'Ether');
    await pick(s, 'USE');
    await s.run(60);
    await tap('a');
    await s.run(60);
    await tap('up', 'left', 'a');
    await toMenu();
    expect(mine().moves[0]!.pp).toBe(11);
  });

  it('en dobles un Ataque X se le puede dar al compañero, pero no al del banquillo', async () => {
    s = await team([{ moves: slots('splash') }, { moves: slots('splash') }, { moves: slots('splash') }], { items: [{ itemId: 'x_attack', quantity: 3 }] });
    await begin(['setwildbattle', 'SPECIES_MAGIKARP', 5, 'ITEM_NONE', 'SPECIES_MAGIKARP', 5, 'ITEM_NONE'], ['dowildbattle']);
    const give = async (down: number): Promise<void> => {
      await action('right');
      await s.run(60);
      await pick(s, 'X Attack');
      await pick(s, 'USE');
      await s.run(60);
      for (let i = 0; i < down; i++) await tap('down');
      await tap('a');
      await s.run(60);
    };
    await give(2);
    await sees(s, 'effect');
    await tap('a', 'b', 'b');
    await toMenu();
    await give(1);
    // Y el otro no hace nada.
    await toMenu();
    await action();
    await tap('a');
    await tap('a');
    await toMenu();
    expect(battle().sides.player.active[1]!.stages.attack).toBeGreaterThan(0);
  });

  it('Sustituto cambia el dibujo y Cambio de Banda cambia de sitio a los dos', async () => {
    s = await team([{ level: 80, moves: slots('substitute', 'ally_switch') }, { level: 80, moves: slots('splash') }]);
    await begin(['setwildbattle', 'SPECIES_MAGIKARP', 5, 'ITEM_NONE', 'SPECIES_MAGIKARP', 5, 'ITEM_NONE'], ['dowildbattle']);
    const names = (): string[] => battle().sides.player.active.map((a) => String(a!.pokemonUid));
    const before = names();
    const textures = (): string[] => s.phaser.scene.getScene('BattleScene')!.children.list.map((o) => (o as unknown as { texture?: { key: string } }).texture?.key ?? '');
    await action();
    await tap('up', 'left', 'a');
    await s.run(30);
    await toMenu();
    await action();
    await tap('a', 'a');
    await toMenu();
    expect(battle().sides.player.active[0]!.volatiles.concat(Object.keys(battle().sides.player.active[0]!.vol ?? {}) as never)).toContain('substitute');
    expect(textures()).toContain('battle:substitute_back');
    await action();
    await tap('left', 'right', 'a');
    await s.run(30);
    await toMenu();
    await action();
    await tap('a', 'a');
    await toMenu();
    expect(names()).toEqual([...before].reverse());
    expect(s.errors).toEqual([]);
  });

  it('después de ganar a uno salvaje aún se le puede capturar (B_CATCHING_AFTER_BATTLE)', async () => {
    s = await team([{ level: 100, moves: slots('tackle') }], { poke_balls: [{ itemId: 'master_ball', quantity: 1 }] }, { features: { 'battle.catchAfterWinFlag': 'FLAG_SYS_POKEDEX_GET' } as FeatureConfig });
    await begin(...wild('SPECIES_ZIGZAGOON', 3));
    await action();
    await tap('a');
    for (let i = 0; i < 300 && !s.texts().some((t) => /catch/i.test(t)); i++) { await s.press('b'); await s.run(10); }
    await s.run(40);
    await tap('up', 'a');
    await s.run(60);
    await pick(s, 'Master Ball');
    await pick(s, 'USE');
    for (let i = 0; i < 400 && session().battle; i++) { await s.press('b'); await s.run(14); }
    await s.backToMap();
    const { party, inventory } = session().requirePlayer().data;
    expect(party.map((m) => String(m.speciesId))).toContain('zigzagoon');
    expect(inventory.poke_balls).toEqual([]);
  });

  it('contra un entrenador, huir es rendirse: primero no y luego sí', async () => {
    s = await team([{ level: 50, moves: slots('splash') }]);
    await begin(['trainerbattle_no_intro', 'TRAINER_ALEXA', 'MeteorFalls_StevensCave_Text_StevenDefeat']);
    // El SÍ / NO es un dibujo: se espera a que la pregunta esté entera.
    const ask = async (): Promise<void> => {
      await action('right', 'down');
      for (let i = 0; i < 40 && !/losing/.test(s.texts().join(' ')); i++) { await s.run(40); if (!/losing/.test(s.texts().join(' '))) await s.press('a'); }
      expect(s.texts().join(' ')).toMatch(/losing/);
      await s.run(120);
    };
    await ask();
    await tap('b');
    await toMenu();
    expect(battle().outcome ?? null).toBeNull();
    await ask();
    await tap('up', 'a');
    for (let i = 0; i < 400 && session().battle; i++) { await s.press('b'); await s.run(14); }
    expect(session().battle).toBeNull();
  });

  it('en la Zona Safari se lanza el Pokécubo elegido', async () => {
    const cube = { color: 1, spicy: 10, dry: 0, sweet: 0, bitter: 0, sour: 0, feel: 20 };
    s = await at('19b-safari-zone', { player: (p) => ({ ...p, flags: [...new Set([...(p.flags as string[]), 'FLAG_SYS_SAFARI_MODE'])], pokeblocks: [cube, cube] }) });
    await begin(...wild('SPECIES_PIKACHU', 25));
    await action('right');
    await s.run(90);
    await tap('a');
    await pick(s, 'USE');
    await s.run(200);
    expect(session().requirePlayer().data.pokeblocks).toHaveLength(1);
    expect(s.errors).toEqual([]);
  });

  /** Lanza esa bola desde la mochila y espera a que se vuelva a elegir. */
  const hurl = async (name: string): Promise<void> => {
    await action('right');
    await s.run(60);
    await pocket(s, 'POKé BALLS');
    await pick(s, name);
    await pick(s, 'USE');
    await s.run(30);
  };

  it('cada bola se abre con lo suyo; la de un entrenador no se deja', async () => {
    const balls = { great_ball: 'Great Ball', ultra_ball: 'Ultra Ball', dive_ball: 'Dive Ball', timer_ball: 'Timer Ball', nest_ball: 'Nest Ball', repeat_ball: 'Repeat Ball', luxury_ball: 'Luxury Ball', premier_ball: 'Premier Ball', dusk_ball: 'Dusk Ball', quick_ball: 'Quick Ball', heal_ball: 'Heal Ball', net_ball: 'Net Ball' };
    s = await team([{ level: 100, moves: slots('splash') }], { poke_balls: Object.keys(balls).map((itemId) => ({ itemId, quantity: 2 })) });
    // Uno que casi nunca se deja (índice de captura 3) y que no hace nada.
    await begin(...wild('SPECIES_MEWTWO', 2));
    for (const [id, name] of Object.entries(balls)) {
      if (!session().battle) break;
      const left = (): number => session().requirePlayer().data.inventory.poke_balls.find((b) => b.itemId === id)?.quantity ?? 0;
      await hurl(name);
      for (let i = 0; i < 700 && session().battle && !menuShown(); i++) { await s.press('b'); await s.run(10); }
      await s.run(20);
      expect([id, left()]).toEqual([id, 1]);
    }
    if (session().battle) { await action('right', 'down'); for (let i = 0; i < 400 && session().battle; i++) { await s.press('b'); await s.run(10); } }
    await s.backToMap();
    await begin(['trainerbattle_no_intro', 'TRAINER_ALEXA', 'MeteorFalls_StevensCave_Text_StevenDefeat']);
    await hurl('Ultra Ball');
    const read = new Set<string>();
    for (let i = 0; i < 60 && !/thief/i.test([...read].join(' ')); i++) { await s.run(12); s.texts().forEach((x) => read.add(x)); }
    expect([...read].join(' ')).toMatch(/thief/i);
    expect(s.errors).toEqual([]);
  }, 300_000);

  it('la última bola, con R: se cambia con las flechas, se deja con B y se lanza al soltar', async () => {
    s = await team([{ level: 100, moves: slots('splash') }], { poke_balls: [{ itemId: 'great_ball', quantity: 1 }, { itemId: 'ultra_ball', quantity: 1 }] });
    await begin(...wild('SPECIES_MEWTWO', 2));
    const left = (): number => session().requirePlayer().data.inventory.poke_balls.reduce((n, b) => n + b.quantity, 0);
    await s.run(60);
    // Con las flechas se cambia de bola, y al soltar no se lanza.
    s.pad.press('r');
    await s.run(10);
    await tap('down', 'up', 'down');
    s.pad.release('r');
    await s.run(30);
    expect(left()).toBe(2);
    s.pad.press('r');
    await s.run(10);
    await tap('b');
    s.pad.release('r');
    await s.run(30);
    expect(left()).toBe(2);
    s.pad.press('r');
    await s.run(10);
    s.pad.release('r');
    await s.run(60);
    for (let i = 0; i < 700 && session().battle && !menuShown(); i++) { await s.press('b'); await s.run(10); }
    expect(left()).toBe(1);
    expect(s.errors).toEqual([]);
  });

  it('Plegaria Vital: se elige a un debilitado, y vuelve con media vida', async () => {
    s = await team([{ level: 100, moves: slots('revival_blessing') }, { level: 100, moves: slots('splash') }, { level: 100, currentHp: 0, moves: slots('splash') }]);
    await begin(...wild('SPECIES_MAGIKARP', 5));
    await action();
    await tap('a');
    // A uno en pie no se le puede dar.
    await s.until('el equipo', () => s.phaser.scene.isActive('MenuScene'), 3000);
    await s.run(90);
    await tap('a', 'down', 'a', 'down', 'a');
    await toMenu();
    expect(mine(2).currentHp).toBeGreaterThan(0);
    expect(mine(1).currentHp).toBeGreaterThan(0);
    expect(s.errors).toEqual([]);
  });
});
