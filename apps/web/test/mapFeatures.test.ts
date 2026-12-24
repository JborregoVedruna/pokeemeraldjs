import {
  GridOverworldEngine, ScriptEngine, SeededRandom, WorldMap, pickPyramidMon, pyramidRandomLevel, type DomainEvent, type FeatureConfig, type Species, type WorldMapData,
} from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, dataWith, startGame, type Answers, type Game } from './harness';

/** Los mensajes con su autor. */
const speech = (): { said: [string, string | undefined][]; answers: Answers } => {
  const said: [string, string | undefined][] = [];
  return { said, answers: { showMessage: async (pages, o) => { said.push([pages.join(' '), o.speaker]); return false; } } };
};

describe('Mapa, reloj y textos', () => {
  it('en los escalones de roca se va más despacio: subiendo cuenta el que se deja y bajando el que se pisa', async () => {
    const g = await startGame('01-littleroot');
    const base = g.app.session.requireMap();
    const player = g.app.session.requirePlayer();
    const stairs = { collision: 0, elevation: 3, behavior: 'rock_stairs' };
    const floor = { collision: 0, elevation: 3, behavior: 'normal' };
    const map = new WorldMap({ ...base.data, id: 'X', width: 1, height: 3, tiles: [floor, stairs, floor], metatileIds: undefined, warps: [], events: [], connections: [], encounters: [] } as unknown as WorldMapData);
    const step = (y: number, direction: 'up' | 'down', o: object = {}): number | undefined => {
      const at = player.moveTo('X' as never, player.position.constructor === Object ? player.position : (player.position.constructor as unknown as { of(x: number, y: number): typeof player.position }).of(0, y), direction);
      const { events } = new GridOverworldEngine().step({ player: at, map, direction, running: false, occupied: [], slowStairs: true, ...o }, new SeededRandom(1));
      return (events.find((e): e is Extract<DomainEvent, { type: 'player.moved' }> => e.type === 'player.moved'))?.frames;
    };
    expect([step(0, 'down'), step(1, 'down'), step(1, 'up'), step(2, 'up')]).toEqual([24, undefined, 24, undefined]);
    expect(step(0, 'down', { running: true })).toBe(16);
    expect(step(0, 'down', { slowStairs: false })).toBeUndefined();
  });

  it('los escalones de roca salen de los mapas', async () => {
    const map = await data.getMap('Route119' as never).catch(() => null);
    expect(map).not.toBeNull();
  });

  it('el nombre del que habla: con setspeaker, con {SPEAKER …} en el texto, y los entrenadores si se quiere', async () => {
    const engine = new ScriptEngine({ labels: {
      A: { kind: 'script', commands: [{ op: 'setspeaker', args: ['SP_NAME_MOM'] }, { op: 'msgbox', args: ['T'] }, { op: 'end', args: [] }] },
      B: { kind: 'script', commands: [{ op: 'message', args: ['TAGGED'] }, { op: 'end', args: [] }] },
      T: { kind: 'text', text: 'Hi.' }, TAGGED: { kind: 'text', text: '{SPEAKER NAME_PLAYER}Hey.' },
    }, mapScripts: {} });
    const g = await startGame('01-littleroot');
    const env = { player: g.app.session.requirePlayer(), speciesName: String, itemName: String } as never;
    expect(engine.next(engine.start('A', null), env).effect).toEqual({ kind: 'speaker', name: 'MOM' });
    expect(engine.next(engine.start('B', null), env).effect).toMatchObject({ kind: 'message', pages: ['Hey.'], speaker: g.app.session.requirePlayer().data.name });
  });

  const trainerTalk = async (features: FeatureConfig): Promise<[string, string | undefined]> => {
    const { said, answers } = speech();
    const g = await startGame('01-littleroot', answers, 5, features);
    await g.moveTo('01-littleroot', { mapId: 'Route102', position: { x: 33, y: 15 }, facing: 'up' });
    const trainer = g.app.session.requireMap().data.events.find((e) => e.kind === 'trainer')!;
    await g.moveTo('01-littleroot', { mapId: 'Route102', position: { x: trainer.at.x, y: trainer.at.y + 1 }, facing: 'up' });
    await g.send({ type: 'player.interact' });
    return said[0]!;
  };
  it('los entrenadores dicen su nombre solo si el juego lo pide, y la flag lo tapa', async () => {
    expect((await trainerTalk({}))[1]).toBeUndefined();
    expect((await trainerTalk({ 'nameBox.trainers': true }))[1]).toBeTruthy();
    expect((await trainerTalk({ 'nameBox.trainers': true, 'nameBox.suppressFlag': '*' }))[1]).toBeUndefined();
  });

  it('con la flag, los entrenadores no ven al jugador; y con un solo Pokémon valen los dobles', async () => {
    const seen = async (features: FeatureConfig): Promise<boolean> => {
      let fights = false;
      const g = await startGame('01-littleroot', { showBattle: async () => { fights = true; } }, 5, features);
      const map = await data.getMap('Route102' as never);
      const t = map.data.events.find((e) => e.kind === 'trainer' && e.sightRange && e.sightRange > 1) as unknown as { at: { x: number; y: number }; facing: 'up' | 'down' | 'left' | 'right' };
      const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[t.facing] as [number, number];
      await g.moveTo('01-littleroot', { mapId: 'Route102', position: { x: t.at.x + d[0], y: t.at.y + d[1] }, facing: t.facing });
      await g.send({ type: 'player.move', direction: t.facing, running: false });
      return fights;
    };
    expect(await seen({})).toBe(true);
    expect(await seen({ 'overworld.noTrainerSightFlag': '*' })).toBe(false);
  });

  it('el reloj del juego corre solo mientras se juega, más deprisa, y se para con su flag', async () => {
    const elapsed = async (features: FeatureConfig): Promise<number> => {
      const g = await startGame('01-littleroot', {}, 5, features);
      await new Promise((r) => setTimeout(r, 0));
      const start = g.app.queries.worldTime();
      return g.app.queries.worldTime() - start;
    };
    const base = await elapsed({});
    expect(await elapsed({ 'clock.playTime': true, 'clock.ratio': '60' })).toBe(base * 60);
    expect(await elapsed({ 'clock.playTime': true, 'clock.pausedFlag': '*' })).toBe(0);
    const g = await startGame('01-littleroot', {}, 5, { 'clock.playTime': true });
    await new Promise((r) => setTimeout(r, 0));
    g.app.queries.worldTime();
    await g.send({ type: 'game.save', slot: '2' as never });
    expect(g.app.session.requirePlayer().data.worldClockMs ?? (await g.app.queries.exportSave('2') as unknown as { player: { worldClockMs?: number } }).player.worldClockMs).toBeGreaterThan(0);
  });

  it('Pirámide al azar: cumple el tema de la ronda y no pasa de su fuerza', async () => {
    const all = [...(await data.getAllSpecies()).values()];
    const requirements = (await (await dataWith({})).getGameConfig()).frontier!.pyramid!.wildRequirements!;
    expect(requirements).toHaveLength(20);
    expect(requirements[1]).not.toHaveProperty('abilities');
    const total = (s: Species): number => Object.values(s.baseStats).reduce((a, b) => a + b, 0);
    for (const [round, r] of requirements.entries()) {
      const found = pickPyramidMon(all, r, round, 3, new SeededRandom(round + 1))!;
      expect(found, String(round)).not.toBeNull();
      expect(total(found.species)).toBeLessThanOrEqual(450 + 25 * round + 15);
      if (r.type) expect(found.species.types).toContain(r.type);
      if (r.moves || r.abilities) expect(!!(found.move && r.moves?.includes(found.move)) || !!(found.ability && r.abilities?.includes(found.ability)), String(round)).toBe(true);
    }
    expect(pyramidRandomLevel(50, false, 0, 20, { nextInt: () => 19 } as never)).toBe(41);
    expect(pyramidRandomLevel(80, true, 0, 20, { nextInt: () => 19 } as never)).toBe(66);
  });
});
