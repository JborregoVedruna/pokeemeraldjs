import type { BattleState, FeatureConfig } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { dataWith, startGame, type Answers, type Game } from './harness';

/** En la hierba de la Ruta 101, andando de un lado a otro hasta que salga algo. */
const grass = async (features: FeatureConfig, answers: Answers = {}): Promise<Game> => {
  const g = await startGame('01-littleroot', answers, 11, features);
  await g.moveTo('01-littleroot', { mapId: 'Route101', position: { x: 15, y: 15 }, facing: 'left' });
  return g;
};
const spot = async (): Promise<{ x: number; y: number }> => {
  const map = await dataWith({}).getMap('Route101' as never);
  const grassAt = (x: number, y: number): boolean => map.data.tiles[y * map.data.width + x]?.behavior === 'tall_grass';
  for (let y = 1; y < map.data.height - 1; y++) for (let x = 1; x < map.data.width - 3; x++) if ([0, 1, 2].every((d) => grassAt(x + d, y))) return { x: x + 1, y };
  throw new Error('Sin hierba');
};
const battleIn = async (features: FeatureConfig, answers: Answers = {}): Promise<BattleState | null> => {
  let seen: BattleState | null = null;
  const g = await grass(features, { ...answers, showBattle: async (state) => { seen ??= state; } });
  await g.moveTo('01-littleroot', { mapId: 'Route101', position: await spot(), facing: 'left' });
  for (let i = 0; i < 120 && !seen; i++) await g.walk(i % 2 ? 'right' : 'left', i % 2 ? 'right' : 'left');
  return seen;
};

describe('encuentros salvajes opcionales', () => {
  it('de serie, uno solo y se puede huir', async () => {
    const state = await battleIn({});
    expect(state?.sides.opponent.active).toHaveLength(1);
    expect(state?.canEscape).toBe(true);
  });

  it('dos a la vez', async () => {
    const said: string[] = [];
    const state = await battleIn({ 'wild.doubleChance': 100 }, { playSequence: async (events) => { for (const e of events) if (e.type === 'battle.message') said.push(e.key); } });
    expect(state?.format).toBe('double');
    expect(state?.sides.opponent.active).toHaveLength(2);
    expect(said).toContain('two_wild_appeared');
  });

  it('sin huir y sin capturar', async () => {
    const state = await battleIn({ 'wild.noRunningFlag': '*', 'wild.noCatchingFlag': '*' });
    expect(state?.canEscape).toBe(false);
    expect(state?.field?.['noCatching']).toBe(1);
  });

  it('sin encuentros al azar', async () => {
    expect(await battleIn({ 'encounters.disabledFlag': '*' })).toBeNull();
    expect(await battleIn({ 'encounters.random': false })).toBeNull();
  });

  it('siempre variocolor', async () => {
    const state = await battleIn({ 'shiny.alwaysFlag': '*' });
    expect(state?.sides.opponent.party[0]?.shiny).toBe(true);
  });

  it('el acompañante lucha también contra los salvajes', async () => {
    let seen: BattleState | null = null;
    const g = await grass({ 'followerNpc.enabled': true, 'followerNpc.partnerInWildBattles': '*' }, { showBattle: async (s) => { seen ??= s; } });
    await g.moveTo('01-littleroot', { mapId: 'Route101', position: await spot(), facing: 'left' }, {
      npcFollower: { graphicsId: 'steven', script: null, can: { bike: true, leaveRoute: true, surf: true, waterfall: true, dive: true }, leavesOnWhiteOut: false, partner: 'PARTNER_STEVEN' },
    });
    const party = g.app.session.requirePlayer().data.party.map((m) => m.speciesId);
    for (let i = 0; i < 120 && !seen; i++) await g.walk(i % 2 ? 'right' : 'left', i % 2 ? 'right' : 'left');
    expect(seen!.sides.player.trainerB?.name).toMatch(/steven/i);
    expect(seen!.sides.opponent.active).toHaveLength(2);
    // Al acabar, el equipo es el del jugador y ninguno más.
    expect(g.app.session.requirePlayer().data.party.map((m) => m.speciesId)).toEqual(party);
  });
});

describe('salvajes a la vista', () => {
  const visible = (g: Game) => [...g.app.session.wildIds].map((id) => g.app.session.objects.get(id)!);

  it('apagados, no sale ninguno', async () => {
    const g = await grass({});
    for (let i = 0; i < 40; i++) await g.send({ type: 'world.tick' });
    expect(visible(g)).toHaveLength(0);
  });

  it('salen en la hierba, y al chocar con uno empieza el combate con él', async () => {
    let battle: BattleState | null = null;
    const g = await grass({ 'visibleWild.enabled': true, 'encounters.random': false }, { showBattle: async (s) => { battle ??= s; } });
    await g.moveTo('01-littleroot', { mapId: 'Route101', position: await spot(), facing: 'left' });
    for (let i = 0; i < 400 && visible(g).length === 0; i++) await g.send({ type: 'world.tick' });
    const wild = visible(g)[0]!;
    expect(wild.event.graphicsId).toMatch(/^mon:/);
    const map = g.app.session.requireMap();
    expect(map.data.tiles[wild.y * map.data.width + wild.x]?.behavior).toBe('tall_grass');
    const player = g.app.session.requirePlayer().position;
    Object.assign(wild, { x: player.x - 1, y: player.y });
    await g.walk('left');
    expect(battle!.sides.opponent.party[0]?.speciesId).toBe(wild.event.graphicsId.split(':')[1]);
    expect(visible(g)).not.toContain(wild);
  });
});

it('el sitio de pesca raro de la Ruta 119 da a Feebas', async () => {
  const game = await dataWith({}).getGameConfig();
  expect(game.rareFishing).toMatchObject({ map: 'Route119', species: 'feebas', spots: 6, total: 447 });
  const { rareFishingSpot } = await import('@pokejs/core');
  const map = await dataWith({}).getMap('Route119' as never);
  const spots: string[] = [];
  for (let y = 0; y < map.data.height; y++) for (let x = 0; x < map.data.width; x++) if (rareFishingSpot(map, { x, y }, game.rareFishing!, 1234)) spots.push(`${x},${y}`);
  expect(spots.length).toBeGreaterThan(3);
  expect(spots.length).toBeLessThanOrEqual(6);
});
