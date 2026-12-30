import { afterEach, describe, expect, it } from 'vitest';
import {
  BlockSmash, CirclePush, DiscCatch, GoalRoll, HurdleRace, LampJump, PennantRace, performanceOf, RelayRace, RingDrop, SeededRandom, SnowThrow,
  type AthleticEvent, type AthleticSetup, type AthleticsData, type AthleticsScreen, type AthleticTeamView, type PadButton,
} from '@pokejs/pokeengine';
import { go, sees } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Las diez pruebas, por su número, y cómo se cuenta cada una. */
const EVENTS: readonly (new (setup: AthleticSetup) => AthleticEvent)[] = [HurdleRace, PennantRace, CirclePush, BlockSmash, DiscCatch, LampJump, RelayRace, RingDrop, SnowThrow, GoalRoll];
const units = (index: number): 'time' | 'laps' | 'count' => (index === 0 ? 'time' : index === 6 ? 'laps' : 'count');

/** Lo que se toca por dentro: quien enseña las pantallas y el servicio. */
interface Inside {
  readonly presenter: { athletics(screen: AthleticsScreen): Promise<readonly number[] | null> };
  readonly athletics: { load(): Promise<AthleticsData>; run(name: string, args: readonly number[], silent: boolean): Promise<{ value?: number } | null> };
}
const inside = (): Inside => s.app.scripts as unknown as Inside;
const show = (screen: AthleticsScreen): Promise<readonly number[] | null> => inside().presenter.athletics(screen);

/** En la cúpula, con los datos y cuatro equipos: el del jugador y tres rivales. */
const enter = async (): Promise<{ readonly data: AthleticsData; readonly teams: readonly AthleticTeamView[] }> => {
  s = await at('johto/29-red', { heartgold: true, at: ['PokeathlonDomeInterior1F', 8, 9, 'up'] });
  const data = await inside().athletics.load();
  /** Un equipo, como lo pide la pantalla. */
  const view = (name: string, picture: string | null, team: readonly string[]): AthleticTeamView => ({ name, picture, mons: team.map((species, i) => ({ species, name: species.toUpperCase(), female: i === 1, shiny: i === 2 })) });
  return { data, teams: [view('GOLD', null, ['pikachu', 'typhlosion', 'golem']), ...(data.rivals.courses[0] ?? []).slice(0, 3).map((r) => view(r.name, r.picture, r.team))] };
};

describe('las pruebas del Pokéathlon', () => {
  for (const [index, Event] of EVENTS.entries()) {
    it(`la prueba ${index} se juega y se acaba`, { timeout: 120_000 }, async () => {
      const { data, teams } = await enter();
      const event = new Event({
        data: data.tables, random: new SeededRandom(3),
        teams: teams.map(({ mons }) => mons.map(({ species }) => { const { base, size, large } = performanceOf(data.performance, species); return { stats: base, size, large }; })),
      });
      const done = show({ kind: 'event', index, event, teams, sounds: data.sounds, units: units(index) });
      await s.until('empieza', () => (event as unknown as { frame: number }).frame > 5, 1500);
      // Un rato pulsando de todo; tiene que contar.
      const buttons: readonly PadButton[] = ['up', 'a', 'left', 'right', 'down', 'a', 'b', 'r'];
      for (let k = 0; k < 40 && !event.over; k++) {
        await s.press(buttons[k % buttons.length]!);
        await s.run(6);
      }
      expect(event.presses).toBeGreaterThan(0);
      // Lo que queda lo juegan los demás, deprisa.
      for (let k = 0; k < 9000 && !event.over; k++) event.step({ pressed: new Set(), held: new Set() });
      expect(await s.finish('la prueba', done, 3000)).toBeNull();
      expect(event.scores()).toHaveLength(4);
      expect(s.errors).toEqual([]);
    });
  }
});

describe('las pantallas del Pokéathlon', () => {
  it('se elige a tres; no vale repetir, y se puede quitar a uno o dejarlo', { timeout: 120_000 }, async () => {
    await enter();
    const { party } = s.app.session.requirePlayer().data;
    const screen: AthleticsScreen = { kind: 'pick', title: 'Speed Course', focus: 0, medal: 0, mons: [...party, ...party].map((mon, i) => ({ mon, stats: [i % 5, 4, 3, 2, 1], medals: i % 2 })) };
    const done = show(screen);
    await sees(s, 'Speed Course');
    // El segundo, otra vez el segundo (se quita), y luego tres distintos.
    await go(s, ['down', 'a', 'a', 'a', 'down', 'a', 'down', 'a']);
    await s.run(40);
    await s.press('a');
    const picked = await s.finish('elegir', done, 900);
    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
    // Con B se deja.
    const left = show(screen);
    await sees(s, 'Speed Course');
    let over = false;
    void left.then(() => { over = true; });
    for (let k = 0; k < 10 && !over; k++) await go(s, ['b']);
    expect(await s.finish('dejarlo', left, 600)).toBeNull();
    expect(s.errors).toEqual([]);
  });

  it('una copa entera desde el mostrador: cartel, resultados y ceremonia', { timeout: 200_000 }, async () => {
    const { data } = await enter();
    const { presenter, athletics } = inside();
    const kinds: string[] = [];
    // Todo de verdad menos las pruebas y elegir equipo, que ya se miran arriba.
    const real = presenter.athletics.bind(presenter);
    (athletics as unknown as { presenter: unknown }).presenter = new Proxy(presenter, {
      get: (target, key) => (key !== 'athletics' ? (target as never)[key] : (screen: AthleticsScreen) => {
        kinds.push(screen.kind);
        return screen.kind === 'event' ? Promise.resolve(null) : screen.kind === 'pick' ? Promise.resolve([0, 1, 2]) : real(screen);
      }),
    });
    let out: { value?: number } | null | undefined;
    void athletics.run('course', [0, 0], false).then((value) => { out = value; });
    for (let k = 0; k < 900 && out === undefined; k++) {
      await s.run(12);
      await s.press('a');
    }
    expect(out?.value).toBe(0);
    expect(kinds.filter((k) => k === 'card')).toHaveLength(3);
    expect(data.rivals.courses).toHaveLength(5);
    expect(s.errors).toEqual([]);
  });

  it('una lista de récords, con sus hojas, sus medallas y sus coronas', { timeout: 120_000 }, async () => {
    await enter();
    const done = show({ kind: 'table', title: 'Records', rows: Array.from({ length: 6 }, (_, i) => ({ label: `Row ${i}`, value: String(i * 10), ...(i < 3 ? { team: ['pikachu', 'golem', 'starmie'], trophy: i, medals: i * 5 } : {}) })) });
    await sees(s, 'Row 0');
    const first = s.texts();
    await go(s, ['down']);
    await s.run(30);
    expect(s.texts()).not.toEqual(first);
    let over = false;
    void done.then(() => { over = true; });
    for (let k = 0; k < 10 && !over; k++) await go(s, ['b']);
    await s.finish('la lista', done, 600);
    // Una lista vacía también se cierra.
    const empty = show({ kind: 'table', title: 'Nothing', rows: [] });
    await sees(s, 'Nothing');
    await s.press('a');
    await s.finish('la lista vacía', empty, 600);
    expect(s.errors).toEqual([]);
  });
});
