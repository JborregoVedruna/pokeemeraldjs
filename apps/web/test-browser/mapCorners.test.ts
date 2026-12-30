import { afterEach, describe, expect, it } from 'vitest';
import type { FeatureConfig, IRendererPort, PadButton } from '@pokejs/pokeengine';
import { openMenu, pick, sees } from './kanto';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

/** Lo que el juego le pide a la pantalla. */
const screen = (): Required<IRendererPort> => (s.app.scripts as unknown as { presenter: Required<IRendererPort> }).presenter;
const data = () => s.app.session.requirePlayer().data;
const tap = async (...buttons: PadButton[]): Promise<void> => { for (const b of buttons) { await s.press(b); await s.run(16); } };
const pictures = (): string[] => (s.phaser.scene.getScene('OverworldScene')!.children.list as unknown as { texture?: { key: string }; displayTexture?: { key: string }; visible: boolean }[]).filter((o) => o.visible).map((o) => (o.displayTexture ?? o.texture)?.key ?? '');

describe('el tiempo en el mapa', () => {
  it.each([['snow', 'snow'], ['fog_diagonal', 'fog_diagonal'], ['sunny_clouds', 'cloud'], ['shade', ''], ['fog_horizontal', 'fog_horizontal'], ['sandstorm', 'sandstorm']])('%s: se pone, sigue al andar y se quita', async (weather, texture) => {
    s = await at('04-rustboro', { at: ['Route101', 10, 10, 'down'] });
    const before = pictures().filter((k) => texture && k.includes(texture)).length;
    await s.finish(weather, orders(s, ['setweather', `WEATHER_${weather.toUpperCase()}`], ['doweather']), 3000);
    await s.run(700);
    await tap('left', 'left', 'right', 'up');
    if (texture) expect(pictures().filter((k) => k.includes(texture)).length).toBeGreaterThan(before);
    await s.finish('se quita', orders(s, ['setweather', 'WEATHER_NONE'], ['doweather']), 3000);
    await s.run(700);
    if (texture) expect(pictures().filter((k) => k.includes(texture)).length).toBe(before);
    expect(s.errors).toEqual([]);
  });
});

describe('ventanas del mapa', () => {
  it('cantidad, polvo de bayas y puntos de batalla', async () => {
    s = await at('04-rustboro');
    const many = screen().chooseQuantity({ prompt: 'How many?', max: 12, unitPrice: 5 } as never);
    await s.run(120);
    await tap('up', 'up', 'right', 'down', 'a');
    expect(await s.finish('la cantidad', many)).toBeGreaterThan(1);
    await s.finish('el polvo', screen().showBerryPowder(123));
    expect(s.texts().join(' ')).toContain('123');
    await s.finish('sin polvo', screen().showBerryPowder(null));
    await s.finish('los puntos', screen().showBattlePoints(77));
    expect(s.texts().join(' ')).toContain('77');
    await s.finish('sin puntos', screen().closeBattlePoints());
    expect(s.texts().join(' ')).not.toMatch(/77|123/);
    await s.finish('la cámara', screen().setCameraPanning(16, 8));
    await s.finish('la pose', screen().playPlayerPose());
    await s.finish('la cámara vuelve', screen().setCameraPanning(0, 0));
    expect(s.errors).toEqual([]);
  });
});

describe('una pregunta con palabras', () => {
  const words = (id: number, text: string) => ({ word: id, text });
  const request = (mode: 'take' | 'make', list: number[]) => ({
    title: 'QUIZ', words: list, columns: 2, groups: [{ name: 'PEOPLE', words: [words(1, 'MOM'), words(2, 'DAD')] }, { name: 'THINGS', words: [words(3, 'BALL')] }],
    quiz: { mode, question: [1, 0xffff, 3], createText: 'Create a quiz!', selectAnswerText: 'Select the answer!' },
  }) as never;
  it('se contesta, se borra y se avisa de lo que falta', async () => {
    s = await at('04-rustboro');
    const answer = screen().composeEasyChat(request('take', [0xffff]));
    await s.run(120);
    expect(s.texts().join(' ')).toContain('MOM');
    // ACEPTAR sin respuesta avisa.
    await tap('down', 'right', 'a');
    await sees(s, 'Select the answer!');
    await tap('a', 'up', 'a');
    await tap('right', 'left', 'down', 'up', 'a');
    await tap('right', 'left', 'down', 'down', 'a');
    // BORRAR y otra vez.
    await tap('down', 'down', 'left', 'left', 'a', 'up', 'a', 'a', 'a');
    await tap('down', 'down');
    expect(await playThrough(s, 'aceptar', answer, ['right', 'a', 'a'])).toBeTruthy();
    const made = await answer;
    expect(made === null || made.length === 1).toBe(true);
    // La que se inventa: sin nada, no vale; y se puede dejar.
    const mine = screen().composeEasyChat(request('make', [0xffff, 0xffff, 0xffff]));
    await s.run(60);
    await tap('down', 'down', 'right', 'a');
    await sees(s, 'Create a quiz!');
    await tap('a', 'b');
    await sees(s, 'YES');
    await tap('a');
    expect(await s.finish('se deja', mine)).toBeNull();
  });
});

describe('la Pokédex HGSS, ficha a ficha', () => {
  it('evoluciones y formas: se mira de quién sale, en qué se convierte y cada forma', async () => {
    const all = ['ralts', 'kirlia', 'gardevoir', 'gallade', 'eevee', 'vaporeon', 'jolteon', 'castform', 'deoxys', 'unown'];
    s = await at('26i-pokedex', { features: { 'pokedex.hgss': true } as FeatureConfig, player: (p) => ({ ...p, flags: [...(p.flags as string[]), 'FLAG_SYS_NATIONAL_DEX'], pokedex: { seen: all, caught: all } }) });
    await openMenu(s, 'POKéDEX');
    await s.run(120);
    const read = new Set<string>();
    const look = async (...buttons: PadButton[]): Promise<void> => { for (const b of buttons) { await s.press(b); await s.run(60); s.texts().forEach((t) => read.add(t)); } };
    for (const from of [0, 1, 2, 3, 4, 5]) {
      await look(...Array<PadButton>(from ? 1 : 0).fill('down'), 'a');
      // Zonas → estadísticas → evoluciones → formas (START) y vuelta.
      await look('right', 'right', 'start', 'a', 'right', 'down', 'left', 'up', 'b', 'start', 'down', 'up', 'a');
      await look('b', 'b');
      if (!s.phaser.scene.isActive('MenuScene')) { await openMenu(s, 'POKéDEX'); await s.run(120); }
    }
    expect([...read].join('\n')).toMatch(/Kirlia|KIRLIA/);
    expect(s.errors).toEqual([]);
  });
});

describe('el equipo', () => {
  it('quitar un objeto que no lleva y uno que sí, y cambiar de sitio al revés', async () => {
    s = await at('04-rustboro', { player: (p) => ({ ...p, party: (p.party as object[]).slice(0, 3).map((m, i) => ({ ...m, heldItemId: i === 0 ? 'potion' : null })) }) });
    const ids = data().party.map((m) => m.uid);
    await openMenu(s, 'POKéMON');
    await s.run(90);
    const take = async (): Promise<void> => { await tap('a'); await pick(s, 'ITEM'); await pick(s, 'TAKE'); await s.run(30); for (let i = 0; i < 12 && !s.texts().includes('Choose a POKéMON.'); i++) await tap('a'); };
    await take();
    expect(data().party[0]!.heldItemId ?? null).toBeNull();
    await take();
    // El último, al sitio del primero.
    await tap('down', 'down', 'a');
    await pick(s, 'SWITCH');
    await tap('up', 'up', 'a');
    await s.run(120);
    expect(data().party.map((m) => m.uid)).toEqual([ids[2], ids[1], ids[0]]);
    await s.backToMap();
    expect(s.errors).toEqual([]);
  });
});
