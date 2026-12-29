import { describe, expect, it } from 'vitest';
import { trainerFlag } from '@pokejs/core';
import { badTexts, dataWith, hasJohto, JOHTO, startGame, type Game } from './harness';

type Way = 'up' | 'down' | 'left' | 'right';
const WAYS: Readonly<Record<string, Way>> = { U: 'up', D: 'down', L: 'left', R: 'right' };

const player = (game: Game) => game.app.session.requirePlayer();
const value = (game: Game, name: string): number => player(game).getVar(name);
const spot = (game: Game): readonly [number, number] => [player(game).position.x, player(game).position.y];

/** Entra andando en un gimnasio desde su ciudad, para que se ponga como al principio; `calm`, con sus entrenadores ya vencidos. */
const enter = async (save: string, town: string, gym: string, calm = false): Promise<Game> => {
  const game = await startGame(`johto/${save}`, { showMessage: async () => true, choose: async () => 0 }, 7, {}, JOHTO);
  const map = await dataWith({}, JOHTO).getMap(town as never);
  const door = map.data.warps.find((w) => w.destinationMap === gym);
  if (!door) throw new Error(`${town} no lleva a ${gym}`);
  const inside = await dataWith({}, JOHTO).getMap(gym as never);
  const beaten = inside.data.events.flatMap((e) => (calm && e.kind === 'trainer' ? [trainerFlag(e.trainerId as never) as string] : []));
  await game.moveTo(`johto/${save}`, { mapId: town, position: { x: door.at.x, y: door.at.y + 1 }, facing: 'up' }, { flags: [...player(game).data.flags, ...beaten] });
  // Unas puertas se pisan y otras se empujan.
  for (let i = 0; i < 2 && String(player(game).data.location.mapId) === town; i++) await game.walk('up');
  await game.send({ type: 'world.tick' });
  expect(String(player(game).data.location.mapId)).toBe(gym);
  return game;
};

/** Sigue un camino: una letra por paso y, con `!`, habla a lo que hay en esa dirección. */
const follow = async (game: Game, path: string): Promise<void> => {
  for (const [, letter, talks] of path.matchAll(/([UDLR])(!?)/g)) {
    const way = WAYS[letter ?? ''] ?? 'up';
    const from = spot(game).join();
    await game.walk(way);
    // Si miraba a otro lado, la primera vez solo se gira.
    if (!talks && spot(game).join() === from) await game.walk(way);
    if (talks) await game.send({ type: 'player.interact' });
  }
};

describe.skipIf(!hasJohto)('los mecanismos de los gimnasios de Johto y Kanto', () => {
  it('Azalea: las arañas y los interruptores llevan hasta Antón', async () => {
    const game = await enter('05-gym-bugsy', 'AzaleaGymEntrance', 'AzaleaGym');
    expect([1, 2, 3, 4].map((n) => value(game, `VAR_MACHINE_SPIDER_${n}`))).toEqual([0, 1, 2, 7]);
    await game.goTo(9, 37);
    await follow(game, 'LLLLUUULLUU');
    // La primera araña lo ha subido a la fila de en medio, y él se ha bajado al otro lado.
    expect(value(game, 'VAR_MACHINE_SPIDER_1')).toBe(4);
    expect(spot(game)).toEqual([9, 23]);
    await follow(game, 'UUUUUURU!LDL!UUU');
    expect(value(game, 'VAR_MACHINE_SPIDER_4')).not.toBe(7);
    expect(spot(game)).toEqual([9, 6]);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('Endrino: por la lava no se anda, y las plataformas llevan hasta Débora', async () => {
    const game = await enter('17-gym-clair', 'Blackthorn', 'BlackthornGym', true);
    await game.goTo(13, 87);
    const map = await dataWith({}, JOHTO).getMap('BlackthornGym' as never);
    expect(map.data.tiles[77 * map.data.width + 9]?.collision).toBe(1);
    await follow(game, 'LUUUUUUUUUUUURRLRLULUUUUUUUUULLLLLUUUUUURRUUDRLRLRDDDRRRUUUUUULLUUUULUULLUUULLUUULUUUUUUURRLRLURLRLDRLURLLLLLLLLUU');
    expect(spot(game)).toEqual([12, 4]);
  });

  it('Pegaso: el ascensor sube y baja en el mismo sitio, y arriba no se vuelve a la sala', async () => {
    const game = await enter('03-gym-falkner', 'Violet', 'VioletGym');
    expect(await game.goTo(14, 5)).toBe(false);
    await game.goTo(14, 21);
    await game.walk('up');
    expect(value(game, 'VAR_MACHINE_LIFT')).toBe(1);
    expect(spot(game)).toEqual([14, 20]);
    expect(await game.goTo(14, 24)).toBe(false);
    expect(await game.goTo(14, 5)).toBe(true);
  });

  it('Cianosa: la manivela corta la cascada', async () => {
    const game = await enter('11-gym-chuck', 'Cianwood', 'CianwoodGym');
    const map = await dataWith({}, JOHTO).getMap('CianwoodGym' as never);
    const winch = map.data.events.find((e) => 'scriptId' in e && e.kind === 'sign' && String(e.scriptId).endsWith('_002'));
    await game.app.scripts.run(String(winch && 'scriptId' in winch ? winch.scriptId : 'Script_T24GYM0101_002'), null);
    expect(value(game, 'VAR_MACHINE_WINCH')).toBe(1);
    expect(value(game, 'VAR_MACHINE_FALLS')).toBe(1);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('Iris: al vencer a una médium se le apaga la vela hasta que se vuelve a entrar', async () => {
    const game = await enter('09-gym-morty', 'Ecruteak', 'EcruteakGym');
    // Se le habla desde abajo.
    await game.moveTo('johto/09-gym-morty', { mapId: 'EcruteakGym', position: { x: 18, y: 28 }, facing: 'up' });
    await game.send({ type: 'player.interact' });
    expect(player(game).data.flags).toContain(trainerFlag('TRAINER_MEDIUM_GRACE' as never));
    const looks = (): unknown[] => game.app.session.effectiveMap().data.events.flatMap((e) => (e.kind === 'trainer' ? [e.graphicsId] : []));
    expect(looks()).toEqual(['itako', 'itako_', 'itako', 'itako']);
  });

  it('Carmín: los dos interruptores de los cubos abren las verjas, y si se falla se cierra la primera', async () => {
    const game = await enter('21-gym-surge', 'Vermilion', 'VermilionGym');
    /** Mira en un cubo. */
    const look = async (can: number): Promise<void> => {
      await game.app.scripts.run(`Script_T06GYM0101_${String(can).padStart(3, '0')}`, null);
    };
    const cans = (): number[] => [value(game, 'VAR_MACHINE_CAN_1'), value(game, 'VAR_MACHINE_CAN_2')];
    const gates = (): number[] => [value(game, 'VAR_MACHINE_GATE_1'), value(game, 'VAR_MACHINE_GATE_2')];
    const [first = 0, second = 0] = cans();
    expect(Math.abs(first - second) === 5 || Math.abs(first - second) === 1).toBe(true);
    // Uno que no es: nada.
    await look((first + 1) % 15);
    expect(gates()).toEqual([0, 0]);
    // El primero y luego un fallo: se cierra y cambian de sitio.
    await look(first);
    expect(gates()).toEqual([1, 0]);
    await look(first);
    expect(gates()).toEqual([0, 0]);
    // Los dos seguidos.
    await look(cans()[0] ?? 0);
    await look(cans()[1] ?? 0);
    expect(gates()).toEqual([1, 1]);
    // Quienes cerraban el paso se han apartado.
    expect(await game.goTo(6, 5)).toBe(true);
    await look(0);
    expect(gates()).toEqual([1, 1]);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('Fucsia y Verde: los muros invisibles y las flechas están en su sitio', async () => {
    const [walls, arrows] = await Promise.all(['FuchsiaGym', 'ViridianGym'].map((id) => dataWith({}, JOHTO).getMap(id as never)));
    // Cada muro está en una casilla cerrada, y cada flecha, en una que desliza.
    expect(walls?.data.flashes?.cells).toHaveLength(60);
    for (const c of walls?.data.flashes?.cells ?? []) expect(walls?.data.tiles[c.y * walls.data.width + c.x]?.collision).toBe(1);
    expect(arrows?.data.flashes?.cells.length).toBeGreaterThan(50);
    for (const c of arrows?.data.flashes?.cells ?? []) expect(arrows?.data.tiles[c.y * arrows.data.width + c.x]?.collision).toBe(0);
  });
});
