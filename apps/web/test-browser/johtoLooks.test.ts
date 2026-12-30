import { afterEach, describe, expect, it } from 'vitest';
import { AthleticEvent, EMPTY_ATHLETICS, GoalRoll, performanceOf, SeededRandom, type AthleticsData, type AthleticsScreen, type AthleticTeamView } from '@pokejs/pokeengine';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Los dibujos de la escena que se ve con esa hoja. */
const drawn = (key: string): { angle: number; x: number; y: number; frame: { name: string | number } }[] =>
  s.phaser.scene.getScenes(true).flatMap((scene) => scene.children.list).filter((o) => (o as { texture?: { key: string } }).texture?.key === key && (o as { visible?: boolean }).visible) as never;
/** Lo claro que se ve un punto de la pantalla, de 0 a 255. */
const lightAt = (x: number, y: number): Promise<number> => new Promise((resolve) => {
  s.phaser.renderer.snapshotPixel(x, y, (color) => { const { red, green, blue } = color as unknown as { red: number; green: number; blue: number }; resolve(Math.max(red, green, blue)); });
  // Se dibuja uno de cada veinte fotogramas, y la foto se hace al dibujar.
  void s.run(20);
});

describe('lo que solo se ve en HeartGold', () => {
  it('las estatuas de la sala de la amistad son de piedra', { timeout: 120_000 }, async () => {
    s = await at('johto/29-red', {
      heartgold: true, at: ['PokeathlonDomeInteriorB1FPotentialRoom', 7, 2, 'up'],
      player: (player) => ({ ...player, athletics: { ...EMPTY_ATHLETICS, statues: ['pikachu', 'golem', 'starmie'].map((species) => ({ species, gender: 'male' })) } }),
    });
    // Las pone el guion de la sala, al entrar en ella.
    await s.press('up');
    await s.until('entra', () => String(s.app.session.requirePlayer().mapId).endsWith('FriendshipRoom'), 900);
    await s.run(120);
    for (const species of ['pikachu', 'golem', 'starmie']) expect([species, drawn(`char:mon:${species}:stone`).length]).toEqual([species, 1]);
    expect(s.errors).toEqual([]);
  });

  it('en el gimnasio de Iris solo se ve el suelo junto a las velas', { timeout: 120_000 }, async () => {
    s = await at('johto/09-gym-morty', { heartgold: true, at: ['EcruteakGym', 16, 40, 'up'] });
    await s.run(60);
    // El jugador, en el centro de la pantalla: a su lado, negro; cuatro casillas más arriba, la médium y su vela.
    expect(await lightAt(120 + 24, 80)).toBe(0);
    expect(await lightAt(120 + 20, 80 - 64)).toBeGreaterThan(0);
    // Al apagarla, también allí.
    await s.finish('la apaga', orders(s, ['applymovement', 3, 'Script_Trainer_MEDIUM_GEORGINA_Candle_Out'], ['waitmovement', 0]), 600);
    await s.run(20);
    expect(await lightAt(120 + 20, 80 - 64)).toBe(0);
    expect(s.errors).toEqual([]);
  });

  it('la prueba de la pelota tiene sus cuatro porterías, cada una girada a su esquina', { timeout: 120_000 }, async () => {
    s = await at('johto/29-red', { heartgold: true, at: ['PokeathlonDomeInterior1F', 8, 9, 'up'] });
    const inside = s.app.scripts as unknown as { presenter: { athletics(screen: AthleticsScreen): Promise<unknown> }; athletics: { load(): Promise<AthleticsData> } };
    const data = await inside.athletics.load();
    const teams: AthleticTeamView[] = (data.rivals.courses[0] ?? []).slice(0, 4).map((r) => ({ name: r.name, picture: r.picture, mons: r.team.map((species) => ({ species, name: species, female: false, shiny: false })) })) as never;
    const event: AthleticEvent = new GoalRoll({
      data: data.tables, random: new SeededRandom(3),
      teams: teams.map(({ mons }) => mons.map(({ species }) => { const { base, size, large } = performanceOf(data.performance, species); return { stats: base, size, large }; })),
    });
    const done = inside.presenter.athletics({ kind: 'event', index: 9, event, teams, sounds: data.sounds, units: 'count' });
    await s.until('empieza', () => (event as unknown as { frame: number }).frame > 5, 1500);
    const key = [...s.phaser.textures.getTextureKeys()].find((name) => name.includes('athletics/net'))!;
    const nets = drawn(key);
    expect(nets.map(({ angle }) => (angle + 360) % 360).sort((a, b) => a - b)).toEqual([0, 90, 180, 270]);
    expect(new Set(drawn(key.replace('net', 'post')).map(({ frame }) => String(frame.name))).size).toBe(8);
    for (let k = 0; k < 9000 && !event.over; k++) event.step({ pressed: new Set(), held: new Set() });
    await s.finish('la prueba', done, 3000);
    expect(s.errors).toEqual([]);
  });

  it('los que se dejan en la guardería pasean por su jardín', { timeout: 120_000 }, async () => {
    s = await at('johto/29-red', {
      heartgold: true, at: ['Route34', 16, 27, 'up'],
      player: (player) => {
        const [one, two] = player['party'] as Record<string, unknown>[];
        return { ...player, daycare: { slots: [{ mon: { ...one, speciesId: 'marill' }, steps: 0 }, { mon: { ...two, speciesId: 'togepi' }, steps: 0 }] } };
      },
    });
    await s.press('up');
    await s.until('entra', () => String(s.app.session.requirePlayer().mapId) === 'Route34Daycare', 900);
    await s.run(60);
    for (const species of ['marill', 'togepi']) expect([species, drawn(`char:mon:${species}`).length]).toEqual([species, 1]);
    // Al cabo de un rato se han movido, y siguen dentro del jardín.
    const spots = new Set<string>();
    for (let i = 0; i < 40; i++) {
      await s.run(60);
      for (const id of [250, 251]) {
        const { x, y } = s.app.session.objects.get(id)!;
        spots.add(`${id}:${x},${y}`);
        expect(x >= 8 && x <= 12 && y >= 5 && y <= 10).toBe(true);
      }
    }
    expect(spots.size).toBeGreaterThan(2);
    expect(s.errors).toEqual([]);
  });

  it('la carta del Spearow prestado se lee con su texto', { timeout: 120_000 }, async () => {
    s = await at('johto/29-red', { heartgold: true });
    const { presenter } = s.app.scripts as unknown as { presenter: { readMail(view: object): Promise<void> } };
    const lines = ['LETTER! Thank you!', 'ADVENTURE was fun,', 'wasn\'t it? ZUBAT was the', 'one thing I wanted to', 'avoid...'];
    const done = presenter.readMail({ itemId: 'wood_mail', words: [], lines, author: 'WEBSTER', species: 'spearow', playerGender: 'male' });
    await s.run(60);
    const seen = s.texts();
    for (const line of lines) expect(seen).toContain(line);
    await s.press('a');
    await s.finish('la carta', done, 600);
    expect(s.errors).toEqual([]);
  });
});
