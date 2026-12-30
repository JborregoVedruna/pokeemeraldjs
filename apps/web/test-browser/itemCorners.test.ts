import { afterEach, describe, expect, it } from 'vitest';
import type { DomeTreeView, FeatureConfig, IRendererPort, PadButton } from '@pokejs/pokeengine';
import { kantoStage, openMenu, pick, pocket, sees } from './kanto';
import { at } from './play';
import { startStage, type Stage, type StageOptions } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const data = () => s.app.session.requirePlayer().data;
const screen = (): Required<IRendererPort> => (s.app.scripts as unknown as { presenter: Required<IRendererPort> }).presenter;
const tap = async (...buttons: PadButton[]): Promise<void> => { for (const b of buttons) { await s.press(b); await s.run(20); } };
const bag = (more: object) => ({ items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [], ...more });
/** Una partida con esa bolsa y ese primero del equipo. */
const carrying = (inventory: object, mon: object = {}, options: StageOptions = {}) => at('04-rustboro', {
  ...options, player: (p) => ({ ...p, party: (p.party as object[]).slice(0, 2).map((m, i) => (i === 0 ? { ...m, ...mon } : m)), inventory: bag(inventory) }),
});
/** Elige un objeto de la mochila y qué hacer con él. */
const choose = async (from: string, name: string, action: string): Promise<void> => {
  await openMenu(s, 'BAG');
  await s.run(90);
  await pocket(s, from);
  await pick(s, name);
  await s.run(20);
  await pick(s, action);
  await s.run(60);
};
/** Pulsa A hasta que se lee algo, o un número de veces; dice todo lo leído. */
const read = async (until: RegExp, times = 14): Promise<string> => {
  const seen = new Set<string>();
  for (let i = 0; i < times; i++) {
    s.texts().forEach((t) => seen.add(t));
    if (until.test([...seen].join(' '))) break;
    await tap('a');
    await s.run(40);
  }
  return [...seen].join(' ');
};

describe('las cartas', () => {
  const mail = { itemId: 'orange_mail', words: Array(9).fill(512), author: 'ANA', authorId: 1, species: 'mudkip' };
  it('usada desde la mochila se ve el papel en blanco, y dada a uno se escribe', async () => {
    s = await carrying({ items: [{ itemId: 'orange_mail', quantity: 2 }] }, { heldItemId: null });
    await choose('ITEMS', 'Orange Mail', 'CHECK');
    await s.run(60);
    await tap('a');
    await s.run(60);
    expect(data().inventory.items[0]!.quantity).toBe(2);
    await s.backToMap();
    await choose('ITEMS', 'Orange Mail', 'GIVE');
    await tap('a');
    await s.run(120);
    // Una palabra; abajo del todo están BORRAR y ACEPTAR.
    await tap('a', 'a', 'a', ...Array<PadButton>(6).fill('down'));
    // La carta no tiene título (EASY_CHAT_TYPE_MAIL).
    expect(s.texts()).not.toContain('PROFILE');
    await tap('a');
    await s.run(60);
    expect(data().party[0]!.mail?.itemId).toBe('orange_mail');
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('en el equipo se lee, y al quitarla va al PC o se pierde el mensaje', async () => {
    s = await carrying({}, { heldItemId: 'orange_mail', mail });
    const menu = async (row: string): Promise<void> => { await tap('a'); await pick(s, 'MAIL'); await pick(s, row); await s.run(60); };
    await openMenu(s, 'POKéMON');
    await s.run(90);
    await menu('READ');
    await tap('a');
    await s.run(60);
    // Al salir de leer sigue el menú de ese Pokémon.
    if (!s.texts().includes('Choose a POKéMON.')) await tap('b');
    // No al PC, y no se pierde el mensaje.
    await menu('TAKE');
    await sees(s, 'YES');
    await tap('b');
    await s.run(40);
    await sees(s, 'YES');
    await tap('b');
    await s.run(40);
    expect(data().party[0]!.mail).toBeTruthy();
    if (!s.texts().includes('Choose a POKéMON.')) await tap('b');
    // Al PC.
    await menu('TAKE');
    await sees(s, 'YES');
    await tap('a');
    await s.run(60);
    expect([data().party[0]!.heldItemId ?? null, data().party[0]!.mail ?? null]).toEqual([null, null]);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });
});

describe('objetos con su aviso', () => {
  it.each([
    ['baja el esfuerzo y sube la amistad', { friendship: 100, evs: { hp: 60, attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0 } }, 100],
    ['sin esfuerzo, solo la amistad', { friendship: 100, evs: { hp: 0, attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0 } }, 100],
    ['con la amistad al máximo, solo el esfuerzo', { friendship: 255, evs: { hp: 60, attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0 } }, 255],
  ])('una Baya Grana: %s', async (_, mon, before) => {
    s = await carrying({ berries: [{ itemId: 'pomeg_berry', quantity: 3 }] }, mon);
    await choose('BERRIES', '{NO}21{CLEAR 3}Pomeg Berry', 'USE');
    const text = await read(/friendly|adores/i);
    expect(text).toMatch(/friendly|adores/i);
    expect(data().party[0]!.friendship).toBeGreaterThanOrEqual(before);
    expect(data().party[0]!.evs.hp).toBeLessThan(60);
    await s.backToMap();
  });

  it('el Repartir Experiencia de objeto clave se enciende y se apaga', async () => {
    s = await carrying({ key_items: [{ itemId: 'exp_share', quantity: 1 }] }, {}, { features: { 'expShare.keyItem': true, 'expShare.teamFlag': 'FLAG_PRUEBA_REPARTO' } as FeatureConfig });
    const on = (): boolean => s.app.session.requirePlayer().hasFlag('FLAG_PRUEBA_REPARTO');
    expect(on()).toBe(false);
    await choose('KEY ITEMS', 'Exp. Share', 'USE');
    await s.run(60);
    expect(on()).toBe(true);
    await tap('a');
    await pick(s, 'Exp. Share');
    await s.run(20);
    await pick(s, 'USE');
    await s.run(60);
    expect(on()).toBe(false);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('la Poké Flauta despierta al que duerme', async () => {
    s = await kantoStage({ key_items: [{ itemId: 'poke_flute', quantity: 1 }] });
    const p = s.app.session.requirePlayer();
    s.app.session.player = p.with({ party: p.data.party.map((m, i) => (i === 0 ? { ...m, status: { kind: 'sleep', turns: 3 } } : m)) } as never);
    await choose('KEY ITEMS', 'Poké Flute', 'USE');
    const text = await read(/awakened|woke/i);
    expect(text).toMatch(/awakened|woke/i);
    expect(data().party[0]!.status.kind).toBe('none');
    // Otra vez: nadie duerme.
    await s.backToMap();
    await choose('KEY ITEMS', 'Poké Flute', 'USE');
    expect(await read(/catchy/i)).toMatch(/catchy/i);
    await s.backToMap();
  });
});

describe('la ficha', () => {
  it('un huevo, según lo que le falte y de dónde sea', async () => {
    s = await at('04-rustboro', { player: (p) => ({ ...p, party: [0, 1, 2, 3].map((i) => ({ ...(p.party as object[])[0], uid: `h${i}`, isEgg: i > 0, friendship: [0, 3, 8, 60][i], ...(i === 3 ? { originalTrainer: { name: 'ANA', id: 7 } } : {}) })) }) });
    await openMenu(s, 'POKéMON');
    await s.run(90);
    await tap('down', 'a');
    await pick(s, 'SUMMARY');
    await s.run(90);
    const pages: string[] = [];
    for (let i = 0; i < 3; i++) { pages.push(s.texts().join(' ')); await tap('down'); await s.run(40); }
    expect(new Set(pages).size).toBe(3);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });

  it('olvidar: una MO no se puede, y se elige otro dando la vuelta', async () => {
    s = await at('04-rustboro');
    const mon = { ...data().party[0]!, moves: ['surf', 'tackle', 'growl'].map((moveId) => ({ moveId, pp: 5, ppUps: 0 })) } as never;
    const forget = screen().chooseMoveToForget({ mon, moveId: 'leer' as never, unforgettable: ['surf'] });
    await s.run(120);
    // Desde donde esté, se llega a la MO y se avisa; se vuelve con A, con una flecha y con B.
    for (let i = 0; i < 5 && !s.texts().some((t) => /HM moves/i.test(t)); i++) await tap('a', 'down');
    await tap('a');
    await tap('start', 'left', 'right');
    await tap('up', 'down', 'down', 'a');
    expect([0, 1, 2, 3, 4]).toContain(await s.finish('elige', forget));
    expect(s.errors).toEqual([]);
  });
});

describe('el menú principal', () => {
  it('B vuelve a la portada; EVENTS enseña los eventos apagados, A los enciende y CONTINUE entra en la partida con ellos', async () => {
    const press = async (what: string, button: PadButton, test: () => boolean): Promise<void> => { for (let i = 0; i < 1500 && !test(); i++) { await s.press(button); await s.run(12); } expect([what, test()]).toEqual([what, true]); };
    const has = (t: string): boolean => s.texts().some((x) => x.includes(t));
    localStorage.removeItem('pokejs.events');
    s = await at('04-rustboro');
    await s.finish('guardar', s.app.commands.dispatch({ type: 'game.save', slot: 'ranura-1' }));
    s.destroy();
    s = await startStage({});
    await press('el menú', 'start', () => has('CONTINUE'));
    await s.run(60);
    await tap('b');
    await s.run(200);
    await press('otra vez el menú', 'start', () => has('CONTINUE'));
    await s.run(60);
    // Los cuatro botones caben en la pantalla.
    expect(s.texts()).toEqual(expect.arrayContaining(['NEW GAME', 'EVENTS', 'OPTION']));
    expect(Math.max(...s.labels().map((l) => l.y))).toBeLessThan(160 - 16);
    await tap('down', 'down', 'a');
    await s.run(60);
    const count = (t: string): number => s.texts().filter((x) => x === t).length;
    expect([has('EON TICKET'), count('ON'), count('OFF')]).toEqual([true, 0, 6]);
    // A enciende el primero y dice dónde está; B cierra el aviso y otra B la lista.
    await tap('a');
    await s.run(60);
    expect(has('deliveryman')).toBe(true);
    for (let i = 0; i < 6 && has('deliveryman'); i++) await tap('a');
    expect([count('ON'), count('OFF')]).toEqual([1, 5]);
    await tap('b');
    await press('de vuelta', 'up', () => has('CONTINUE'));
    await s.run(60);
    await tap('up', 'up', 'a');
    await s.until('se juega', () => s.phaser.scene.isActive('OverworldScene') && !s.phaser.scene.isActive('MenuScene'), 3000);
    expect(data().name).toBeTruthy();
    expect([...s.app.session.activeEvents]).toEqual(['eon_ticket']);
    localStorage.removeItem('pokejs.events');
    expect(s.errors).toEqual([]);
  });
});

describe('la ficha de entrenador de Kanto', () => {
  it('con sus fotos, sus pegatinas y sus marcas', async () => {
    s = await kantoStage({}, {});
    const vars = { VAR_TRAINER_CARD_MON_ICON_1: 25, VAR_TRAINER_CARD_MON_ICON_2: 412, VAR_TRAINER_CARD_MON_ICON_3: 6, VAR_TRAINER_CARD_MON_ICON_TINT_IDX: 2, VAR_HOF_BRAG_STATE: 2, VAR_EGG_BRAG_STATE: 1 };
    let p = s.app.session.requirePlayer();
    for (const [name, value] of Object.entries(vars)) p = p.setVar(name, value);
    s.app.session.player = p.incrementStat('pokemon_trades');
    await openMenu(s, data().name);
    await s.run(120);
    await tap('a');
    await s.run(120);
    expect(s.texts().join(' ')).toMatch(/TRADES/i);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });
});

describe('el cuadro del Domo', () => {
  it('la ficha de un combate y los eliminados en gris', async () => {
    s = await at('23j-battle-dome');
    const trainers = Array.from({ length: 16 }, (_, i) => ({ name: `T${i}`, sprite: null, species: ['mudkip', 'ralts', 'zubat'], player: i === 0, out: false, title: 'SWIFT', potential: 'gText_ChoosePokemon', style: 'gText_ChoosePokemon', stats: 'gText_ChoosePokemon' }));
    const base = { trainers, matches: Array.from({ length: 15 }, (_, i) => ({ title: `Match ${i}`, result: 'gText_ChoosePokemon', vars: {}, trainers: [i, (i + 1) % 16] })), lines: [], namePositions: trainers.map((_, i) => [i % 2, i]), pokeballCoords: Array.from({ length: 31 }, (_, i) => [16 + (i % 8) * 24, 24 + Math.floor(i / 8) * 24]), opponent: 0 };
    const show = (view: object): Promise<void> => (screen() as unknown as { showDomeTree(view: DomeTreeView): Promise<void> }).showDomeTree(view as never);
    const looking = show({ ...base, mode: 'tree' });
    await s.run(120);
    const seen = new Set<string>();
    // Del botón de salir a los participantes y, más abajo, a los combates.
    await tap('left', 'down');
    for (const b of ['down', 'left', 'left', 'up'] as const) { await tap(b, 'a'); s.texts().forEach((t) => seen.add(t)); await tap('b'); }
    await tap('b');
    await s.finish('se cierra', looking);
    expect([...seen].join(' ')).toMatch(/Match \d/);
    const still = show({ ...base, mode: 'static', revealOut: [0, 3], revealLines: [] });
    await s.run(200);
    await tap('a');
    await s.finish('se cierra', still);
    expect(s.errors).toEqual([]);
  });
});
