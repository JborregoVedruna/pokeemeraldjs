import { describe, expect, it } from 'vitest';
import { EMPTY_ATHLETICS, type AthleticsScreen, type AthleticsState, type MapEvent } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame, type Answers, type Spot } from './harness';

const SAVE = 'johto/29-red';
const DOME = 'PokeathlonDomeInterior1F';

interface Options {
  /** La opción de cada menú que salga, por un trozo de su texto; los demás se dejan. */
  readonly menus?: readonly string[];
  /** Lo que se elige en cada lista. */
  readonly lists?: readonly number[];
  readonly state?: Partial<AthleticsState>;
  readonly answers?: Answers;
  /** El mapa en el que se empieza. */
  readonly map?: string;
}

/** Una partida en la cúpula. `screens`: las pantallas de la competición que han salido. */
const enter = async ({ menus = [], lists = [], state, answers = {}, map = DOME }: Options = {}) => {
  const [left, picks] = [[...menus], [...lists]];
  const screens: AthleticsScreen[] = [];
  const asked: string[] = [];
  const game = await startGame(SAVE, {
    showMessage: async () => true,
    choose: async (_prompt: unknown, options: readonly string[]) => {
      asked.push(options.join('|'));
      const at = options.findIndex((o) => left[0] !== undefined && o.includes(left[0]));
      if (at >= 0) left.shift();
      return at;
    },
    chooseFromList: async () => picks.shift() ?? -1,
    athletics: async (screen: AthleticsScreen) => {
      screens.push(screen);
      return screen.kind === 'pick' ? [0, 1, 2] : null;
    },
    ...answers,
  } as never, 3, {}, JOHTO);
  await game.moveTo(SAVE, { mapId: map, position: { x: map === DOME ? 23 : 7, y: map === DOME ? 11 : 14 }, facing: 'up' } as unknown as Spot, state ? { athletics: { ...EMPTY_ATHLETICS, ...state } } : {});
  const player = () => game.app.session.requirePlayer();
  const service = game.app.scripts.athletics;
  /** Nada roto: ni textos ni órdenes que no se conozcan. */
  const clean = (): void => {
    expect(badTexts(game.said)).toEqual([]);
    expect(game.events.filter((e) => e.type === 'script.unsupported')).toEqual([]);
  };
  return { game, screens, asked, player, service, clean, run: (label: string) => game.app.scripts.run(label, null) };
};

describe.skipIf(!hasJohto)('la Cúpula del Pokéathlon', () => {
  it('se apunta uno en el mostrador, juega la copa y le dan sus puntos', async () => {
    const t = await enter({ menus: ['JOIN', 'SPEED'] });
    const before = await t.service.run('points', [], true);
    await t.run('Script_0167_000');
    expect(t.screens.map((s) => s.kind)).toEqual(['pick', 'stage', 'card', 'event', 'results', 'card', 'event', 'results', 'card', 'event', 'results', 'stage']);
    expect(t.service.state().stats.joined).toBe(1);
    expect(t.service.state().points).toBeGreaterThan(before?.value ?? 0);
    t.clean();
  }, 120_000);

  it('si se deja la elección a medias no se juega, y se vuelve al mostrador', async () => {
    const t = await enter({ menus: ['JOIN', 'SPEED'], answers: { athletics: async () => null } as never });
    await t.run('Script_0167_000');
    expect(t.service.state().stats.joined ?? 0).toBe(0);
    t.clean();
  });

  it('la tienda del día y la de tarjetas cobran en puntos', async () => {
    const t = await enter({ state: { points: 9000 }, lists: [0], menus: ['PRIZE'] });
    await t.run('Script_D49R0101_001');
    expect(t.service.state().bought).toEqual([0]);
    const spent = t.service.state().points;
    expect(spent).toBeLessThan(9000);
    const cards = await enter({ state: { points: 9000 }, lists: [0], menus: ['PRIZE'] });
    await cards.run('Script_D49R0101_002');
    expect(cards.service.state().cards).toEqual([0]);
    t.clean();
    cards.clean();
  });

  it('el puesto de zumo cobra y alguien se lo bebe', async () => {
    const t = await enter({ answers: { choosePartyMon: async () => 0 } as never });
    const money = t.player().data.money;
    // La primera vez regala la batidora; la segunda, ya vende.
    await t.run('Script_D49_019');
    await t.run('Script_D49_019');
    expect(t.player().data.party[0]?.drink, t.asked.join('\n')).toHaveLength(5);
    expect(t.player().data.money).toBeLessThan(money);
    t.clean();
  });

  it('la sala de la amistad tiene las estatuas de los campeones', async () => {
    const t = await enter({ map: 'PokeathlonDomeInteriorB1FFriendshipRoom', state: { statues: ['pikachu', 'golem', 'starmie'].map((species) => ({ species, gender: 'male' })) as never } });
    const statues = t.player();
    expect([1, 2, 3].map((n) => statues.hasFlag(`FLAG_HIDE_STATUE_${n}`))).toEqual([false, false, false]);
    expect(statues.getVar('VAR_OBJ_GFX_ID_D')).toBeGreaterThan(0);
    t.clean();
  });

  it('la batidora se abre desde la caja de los Bonguris', async () => {
    let title = '';
    const t = await enter({ answers: { chooseFromList: async (request: { title?: string }) => { title = request.title ?? ''; return -1; } } as never });
    // Hasta que la regalan en el puesto de zumo, la caja solo enseña lo que hay.
    await t.run('Script_Apricorn_Box');
    expect(title).not.toBe('APRIBLENDER');
    await t.run('Script_D49_015');
    await t.run('Script_Apricorn_Box');
    expect(title).toBe('APRIBLENDER');
    t.clean();
  });

  it('toda la gente, los carteles y los paneles de la cúpula contestan', async () => {
    const maps = ['PokeathlonDome', DOME, 'PokeathlonDomeInterior2F', 'PokeathlonDomeInteriorB1FFriendshipRoom', 'PokeathlonDomeInteriorB1FPotentialRoom', 'PokeathlonDomeInteriorB1FSolidarityRoom', 'PokeathlonDomeInteriorB1FTrustRoom'];
    const t = await enter();
    for (const map of maps) {
      const { data: { events } } = await (t.service as unknown as { repository: { getMap(id: string): Promise<unknown> } }).repository.getMap(map) as { data: { events: readonly MapEvent[] } };
      const labels = new Set(events.flatMap((e) => (e.kind === 'npc' || e.kind === 'sign') && 'scriptId' in e && e.scriptId ? [e.scriptId] : []));
      for (const label of labels) {
        const said = t.game.said.length + t.screens.length + t.asked.length;
        await t.run(label);
        expect(t.game.said.length + t.screens.length + t.asked.length, label).toBeGreaterThan(said);
      }
    }
    t.clean();
  }, 120_000);
});
