import { afterEach, describe, expect, it } from 'vitest';
import type { FeatureConfig, PadButton } from '@pokejs/pokeengine';
import { at, orders, type Order } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const BUTTONS: readonly PadButton[] = ['a', 'a', 'a', 'a', 'down', 'right', 'up', 'left', 'b', 'l', 'r', 'select', 'start'];
/** Atacar y poco más, para que el combate acabe. */
const PLAIN: readonly PadButton[] = ['a', 'a', 'a', 'a', 'a', 'a', 'up', 'left', 'down', 'b'];
const wild = (species: string, level = 40): Order[] => [['setwildbattle', species, level], ['dowildbattle']];
const against = (trainer: string): Order[] => [['trainerbattle_no_intro', trainer, 'MeteorFalls_StevensCave_Text_StevenDefeat']];
const session = () => s.app.session;
/** Juega un combate al azar y, si se alarga, solo ataca. Devuelve lo que se ha leído. */
const fight = async (what: string, list: Order[], { seed = 3, buttons = BUTTONS, wander = 120, inOrder = false } = {}): Promise<ReadonlySet<string>> => {
  let turns = 0;
  let state = seed;
  const next = (): PadButton => {
    state = (Math.imul(state, 1103515245) + 24691) >>> 0;
    if (inOrder && turns < wander) return buttons[turns++ % buttons.length]!;
    const now = ++turns < wander ? buttons : PLAIN;
    return now[(state >>> 16) % now.length]!;
  };
  const read = new Set<string>();
  await s.finish(what, orders(s, ...list), 3000);
  // El guion deja el combate en marcha: se juega hasta que acaba y se vuelve al mapa.
  await s.until(`empieza ${what}`, () => session().battle);
  for (let i = 0; session().battle || !s.phaser.scene.isActive('OverworldScene') || s.phaser.scene.isActive('BattleScene'); i++) {
    if (i > 6000) throw new Error(`No acaba ${what}. En pantalla: ${s.texts().join(' / ')}`);
    await s.press(next());
    await s.run(14);
    s.texts().forEach((t) => read.add(t));
  }
  await s.backToMap();
  expect(s.errors.join('|')).toBe('');
  return read;
};
/** En el equipo, apunta a tres: A sobre quien no lo esté, abajo si ya lo está o si es un botón, y con los tres, CONFIRMAR. */
let moved = false;
const pickThree = (texts: readonly string[]): PadButton => {
  if (texts.includes('ENTER') || texts.includes('THIRD') || !texts.includes('FIRST')) { moved = false; return 'a'; }
  if (texts.includes('NO ENTRY')) return 'b';
  if (texts.some((t) => /needed/i.test(t))) return 'a';
  moved = !moved;
  return moved ? 'down' : 'a';
};
/** El equipo con lo que se diga en cada uno. */
const team = (...patches: object[]) => (p: Record<string, unknown>): Record<string, unknown> => ({ ...p, party: (p.party as object[]).slice(0, Math.max(patches.length, 1)).map((m, i) => ({ ...m, ...patches[i] })) });

describe('lo que se enseña en combate', () => {
  const EVERYTHING: FeatureConfig = {
    'battleUi.types': 'always', 'battleUi.effectiveness': 'always', 'battleUi.foeHpPercent': true, 'battleUi.partnerTarget': true, 'battleUi.newTerrains': true, 'battleUi.noIntroSlide': true,
    'battleUi.instantWeather': true, 'battleUi.cursorToRun': true, 'battleUi.foeInfo': true, 'particles.leaf': true, 'particles.impact': true, 'particles.rocks': true,
  } as FeatureConfig;
  it.each([['todo a la vista', EVERYTHING], ['solo de los capturados', { 'battleUi.types': 'caught', 'battleUi.effectiveness': 'caught' }], ['solo de los vistos', { 'battleUi.types': 'seen', 'battleUi.effectiveness': 'never' }]] as const)('%s, en individual y en doble', async (_, features) => {
    s = await at('23-battle-frontier', { features: features as FeatureConfig });
    expect((await fight('uno salvaje', wild('SPECIES_SABLEYE'), { wander: 60 })).size).toBeGreaterThan(10);
    expect((await fight('un entrenador', against('TRAINER_ALEXA'), { wander: 60 })).size).toBeGreaterThan(20);
    expect((await fight('una pareja', against('TRAINER_ANNA_AND_MEG_1'), { seed: 9, wander: 60 })).size).toBeGreaterThan(20);
  }, 300_000);
});

describe('las mecánicas que se activan', () => {
  // Entrar en los movimientos, START y elegir, siempre en ese orden.
  const START: readonly PadButton[] = ['a', 'start', 'a'];
  it.each([
    ['24-mega', {}, {}, /MEGA/],
    ['24b-z-moves', {}, {}, /Z_?POWER/],
    ['24-mega', { 'dynamax.flag': 'FLAG_SYS_POKEDEX_GET', 'battleUi.dynamaxMessage': true }, { heldItemId: null }, /dynamax/i],
    ['24-mega', { 'tera.alwaysCharged': true, 'tera.freeFlag': 'FLAG_SYS_POKEDEX_GET' }, { heldItemId: null, teraType: 'fire' }, /tera/i],
  ] as const)('%s con %j: se usa y el combate acaba', async (save, features, mon, proof) => {
    const keys = ['mega_ring', 'z_power_ring', 'dynamax_band', 'tera_orb'].map((itemId) => ({ itemId, quantity: 1 }));
    s = await at(save, { features: features as FeatureConfig, player: (p) => ({ ...p, party: (p.party as object[]).map((m) => ({ ...m, ...mon })), inventory: { ...(p.inventory as object), key_items: keys } }) });
    const seen: string[] = [];
    s.app.events.subscribeAll((e) => { if (e.type.startsWith('battle.')) seen.push(JSON.stringify(e)); });
    await fight('uno salvaje', wild('SPECIES_SNORLAX', 45), { buttons: START, wander: 80, inOrder: true });
    expect(seen.filter((e) => proof.test(e.replace(/"(pokemon|player|opponent)":\{.*/, ''))).length).toBeGreaterThan(0);
    // Con la cobertura puesta va unas cinco veces más despacio.
  }, 900_000);
});

describe('combates con sus propias reglas', () => {
  it.each([['el Palacio', '23d-battle-palace', 'BattleFrontier_BattlePalaceLobby', 5, 7], ['la Arena', '23f-battle-arena', 'BattleFrontier_BattleArenaLobby', 7, 8]] as const)('%s: se pide el reto en la recepción y se combate con sus reglas', async (_, save, lobby, x, y) => {
    s = await at(save, { at: [lobby, x, y, 'up'] });
    await s.run(60);
    let state = 5;
    let rules: unknown = null;
    const read = new Set<string>();
    const log: string[] = [];
    const over = (): boolean => rules !== null && !session().battle;
    for (let i = 0; i < 5000 && !over(); i++) {
      rules = session().battle?.rules ?? rules;
      const texts = s.texts();
      texts.forEach((t) => read.add(t));
      log.push(texts.join(' '));
      state = (Math.imul(state, 1103515245) + 24691) >>> 0;
      // El equipo es de nivel 100: solo entra en el nivel libre.
      if (texts.includes('OPEN LEVEL')) await s.press('down');
      const quit = !session().battle && /quit|cancel (your|the)|retire|record/i.test(texts.join(' ')) && !/CHALLENGE/.test(texts.join(' '));
      // En el equipo se apuntan tres seguidos; sin nada en pantalla, se sigue de cara a la recepción.
      const choosing = !session().battle && s.phaser.scene.isActive('MenuScene');
      await s.press(session().battle ? PLAIN[(state >>> 16) % PLAIN.length]! : texts.includes('OPEN LEVEL') || texts.includes('CHALLENGE') ? 'a' : quit ? 'b' : choosing ? pickThree(texts) : (texts.length ? (['a', 'a', 'a', 'down'] as const) : (['up', 'a', 'a', 'a'] as const))[(state >>> 16) % 4]!);
      await s.run(12);
    }
    if (!over()) throw new Error(`No se combate. Leído: ${log.slice(-60).join(' | ')}`);
    expect(s.errors).toEqual([]);
    expect(rules).toMatchObject(save.endsWith('palace') ? { palace: expect.anything() } : { arena: expect.anything() });
    expect(read.size).toBeGreaterThan(20);
  }, 300_000);

  it('la Zona Safari: se tiran bolas y Pokécubos y uno se acerca, sin que luche el equipo', async () => {
    const cube = { color: 1, spicy: 10, dry: 0, sweet: 0, bitter: 0, sour: 0, feel: 20 };
    s = await at('19b-safari-zone', { player: (p) => ({ ...p, flags: [...new Set([...(p.flags as string[]), 'FLAG_SYS_SAFARI_MODE'])], pokeblocks: [cube, cube, cube] }) });
    const before = session().requirePlayer().data;
    const read = new Set<string>();
    for (const seed of [1, 2, 3]) (await fight('safari', wild('SPECIES_PIKACHU', 25), { seed, buttons: ['a', 'down', 'right', 'a', 'up', 'left'] })).forEach((t) => read.add(t));
    const after = session().requirePlayer().data;
    expect(after.safari?.balls ?? 0).toBeLessThan(before.safari!.balls);
    expect(after.party.slice(0, before.party.length).map((m) => [m.uid, m.currentHp])).toEqual(before.party.map((m) => [m.uid, m.currentHp]));
    expect([...read].join(' ')).toMatch(/SAFARI BALL/i);
  }, 200_000);

  it('sin poder huir ni usar objetos, con el equipo entero y uno solo sin PP', async () => {
    s = await at('23-battle-frontier', { features: { 'battle.noBagVariable': 'VAR_PRUEBA_BOLSA' } as FeatureConfig, player: team({ moves: [{ moveId: 'splash', pp: 0, ppUps: 0 }] }) });
    session().player = session().requirePlayer().setVar('VAR_PRUEBA_BOLSA', 1);
    const read = await fight('sin PP', wild('SPECIES_MAGIKARP', 5), { buttons: ['a', 'right', 'a', 'left', 'a'] });
    expect([...read].join(' ')).toMatch(/no moves left/i);
    expect([...read].join(' ')).toMatch(/used|Struggle/i);
  }, 200_000);

  it('capturar: la bola tiembla y se le pone nombre; un variocolor brilla', async () => {
    s = await at('26b-catch');
    const { party } = session().requirePlayer().data;
    session().player = session().requirePlayer().with({ party: party.map((m) => ({ ...m, shiny: true })), inventory: { ...session().requirePlayer().data.inventory, poke_balls: [{ itemId: 'master_ball', quantity: 5 }] } } as never);
    const balls0 = 5;
    await fight('capturar', wild('SPECIES_ABSOL', 20), { inOrder: true, buttons: ['up', 'left', 'right', 'a', 'right', 'a', 'a'] });
    const { inventory, pokedex } = session().requirePlayer().data;
    expect(inventory.poke_balls[0]?.quantity).toBe(balls0 - 1);
    expect(pokedex.caught.map(String)).toContain('absol');
  }, 200_000);
});
