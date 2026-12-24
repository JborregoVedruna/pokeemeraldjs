import { FOLLOWER_EMOTIONS, type FeatureConfig, type ScriptCommand } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { dataWith, startGame, type Answers, type Game } from './harness';

const MON: FeatureConfig = { 'followers.enabled': true };
const NPC: FeatureConfig = { 'followers.enabled': true, 'followerNpc.enabled': true };
const FOLLOWER = 254;
const COMPANION = 253;

const who = (g: Game, id = FOLLOWER) => {
  const o = g.app.session.objects.get(id);
  return o ? { at: `${o.x},${o.y}`, visible: o.visible, look: o.event.graphicsId } : null;
};
const littleroot = async (features: FeatureConfig, answers: Answers = {}, patch: Record<string, unknown> = {}): Promise<Game> => {
  const g = await startGame('01-littleroot', answers, 7, features);
  await g.moveTo('01-littleroot', { mapId: 'LittlerootTown', position: { x: 10, y: 12 }, facing: 'right' }, patch);
  return g;
};
const command = (op: string, ...args: (string | number)[]): ScriptCommand => ({ op, args });
/** Cambia lo que hace el hombre de Villa Raíz (13, 14) al hablarle. */
const teach = async (features: FeatureConfig, ...commands: ScriptCommand[]): Promise<void> => {
  const scripts = await dataWith(features).getScripts();
  (scripts.labels as Record<string, unknown>)['LittlerootTown_EventScript_FatMan'] = { kind: 'script', commands: [command('lock'), ...commands, command('release'), command('end')] };
};

describe('el Pokémon que sigue al jugador', () => {
  it('apagado, no hay nadie', async () => {
    const g = await littleroot({});
    await g.walk('right', 'right');
    expect(who(g)).toBeNull();
  });

  it('sale de su Ball al andar y va a la casilla que deja el jugador', async () => {
    const steps: string[] = [];
    const g = await littleroot(MON, { moveObject: async (id, list) => { if (id === FOLLOWER) steps.push(...list.map((s) => s.kind)); } });
    expect(who(g)).toMatchObject({ visible: false });
    await g.walk('right');
    expect(who(g)).toMatchObject({ at: '10,12', visible: true, look: 'mon:swampert' });
    await g.walk('right');
    expect(who(g)).toMatchObject({ at: '11,12', visible: true });
    expect(steps).toEqual(['pokeball', 'walk']);
    // No le corta el paso: se cambian el sitio.
    await g.walk('left', 'left');
    expect(g.at()).toBe('LittlerootTown 11,12');
    expect(who(g)?.at).toBe('12,12');
  });

  it('al hablarle, contesta según su ánimo', async () => {
    const emotes: string[] = [];
    const g = await littleroot(MON, { moveObject: async (id, list) => { for (const s of list) if (id === FOLLOWER && s.kind === 'emote') emotes.push(s.emote); } });
    await g.walk('right', 'right', 'left');
    const before = g.said.length;
    for (let i = 0; i < 12; i++) await g.send({ type: 'player.interact' });
    expect(g.said.length - before).toBe(12);
    for (const text of g.said.slice(before)) expect(text).not.toMatch(/STR_VAR|follower|\{/);
    expect(emotes).toHaveLength(12);
    for (const e of emotes) expect(FOLLOWER_EMOTIONS).toContain(e);
    expect(g.said.slice(before).join()).toMatch(/swampert/i);
  });

  it('sigue detrás al cruzar a pie a otro mapa', async () => {
    const g = await littleroot(MON);
    await g.moveTo('01-littleroot', { mapId: 'LittlerootTown', position: { x: 10, y: 2 }, facing: 'up' });
    await g.walk('up', 'up', 'up');
    expect(g.at()).toMatch(/^Route101 /);
    const at = g.app.session.requirePlayer().position;
    expect(who(g)).toMatchObject({ at: `${at.x},${at.y + 1}`, visible: true });
  });

  it('en bici vuelve a su Ball', async () => {
    const g = await littleroot(MON);
    await g.walk('right', 'right');
    g.app.session.player = g.app.session.requirePlayer().with({ movementMode: 'acro_bike' });
    await g.walk('right');
    expect(who(g)?.visible).toBe(false);
    g.app.session.player = g.app.session.requirePlayer().with({ movementMode: 'walk' });
    await g.walk('right');
    expect(who(g)?.visible).toBe(true);
  });

  it('una flag del juego los quita', async () => {
    const g = await littleroot({ ...MON, 'followers.disabledFlag': 'FLAG_SIN_SEGUIDOR' });
    await g.walk('right', 'right');
    expect(who(g)?.visible).toBe(true);
    g.app.session.player = g.app.session.requirePlayer().setFlag('FLAG_SIN_SEGUIDOR');
    await g.walk('right');
    expect(who(g)).toBeNull();
  });

  it('en una escena va detrás del jugador', async () => {
    const g = await littleroot(MON);
    const scripts = await dataWith(MON).getScripts();
    (scripts.labels as Record<string, unknown>)['Prueba_Pasos'] = { kind: 'movement', steps: ['walk_left', 'walk_left', 'step_end'] };
    await teach(MON, command('applymovement', 'LOCALID_PLAYER', 'Prueba_Pasos'), command('waitmovement', 0));
    await g.moveTo('01-littleroot', { mapId: 'LittlerootTown', position: { x: 12, y: 12 }, facing: 'right' });
    await g.walk('right', 'down');
    await g.walk('down');
    const man = [...g.app.session.objects.values()].find((o) => o.event.scriptId === 'LittlerootTown_EventScript_FatMan')!;
    Object.assign(man, { x: g.app.session.requirePlayer().position.x, y: g.app.session.requirePlayer().position.y + 1, visible: true });
    const from = g.app.session.requirePlayer().position;
    await g.send({ type: 'player.interact' });
    expect(g.app.session.requirePlayer().position.x).toBe(from.x - 2);
    expect(who(g)?.at).toBe(`${from.x - 1},${from.y}`);
  });
});

describe('un personaje que acompaña al jugador', () => {
  const recruited = async (flags: number, partner: string | 0 = 0): Promise<Game> => {
    await teach(NPC, command('setfollowernpc', 'VAR_LAST_TALKED', flags, 0, partner), command('checkfollowernpc'));
    const g = await littleroot(NPC);
    const [, man] = [...g.app.session.objects].find(([, o]) => o.event.scriptId === 'LittlerootTown_EventScript_FatMan')!;
    Object.assign(man, { x: 11, y: 12, visible: true, event: { ...man.event, hideFlag: 'FLAG_HOMBRE' } });
    await g.send({ type: 'player.interact' });
    return g;
  };

  it('deja su sitio, se pone detrás y entra en la partida', async () => {
    const g = await recruited(0x2);
    expect(who(g, COMPANION)).toMatchObject({ at: '11,12', visible: true, look: 'fat_man' });
    expect(who(g)).toBeNull();
    expect(g.app.session.requirePlayer().hasFlag('FLAG_HOMBRE')).toBe(true);
    await g.walk('left', 'left', 'left');
    expect(who(g, COMPANION)?.at).toBe('9,12');
    expect(g.app.session.requirePlayer().data.npcFollower).toMatchObject({ graphicsId: 'fat_man', can: { bike: true, surf: false } });
  });

  it('se va con destroyfollowernpc y vuelve a salir el Pokémon', async () => {
    const g = await recruited(0);
    await g.walk('left', 'left', 'right');
    await teach(NPC, command('destroyfollowernpc'));
    await g.send({ type: 'player.interact' });
    expect(who(g, COMPANION)).toBeNull();
    await g.walk('left', 'left');
    expect(who(g)?.visible).toBe(true);
  });

  it('apagado, el script no hace nada', async () => {
    await teach(MON, command('setfollowernpc', 'VAR_LAST_TALKED', 0, 0, 0));
    const g = await littleroot(MON);
    const [, man] = [...g.app.session.objects].find(([, o]) => o.event.scriptId === 'LittlerootTown_EventScript_FatMan')!;
    Object.assign(man, { x: 11, y: 12, visible: true, event: { ...man.event, hideFlag: 'FLAG_HOMBRE' } });
    await g.send({ type: 'player.interact' });
    expect(g.app.session.requirePlayer().data.npcFollower).toBeUndefined();
    expect(man.visible).toBe(true);
  });

  it('lucha al lado del jugador contra los entrenadores y, si el juego quiere, cura al acabar', async () => {
    const features: FeatureConfig = { ...NPC, 'followerNpc.healAfterBattle': '*' };
    let sides = 0;
    const g = await startGame('05-gym-roxanne', { showBattle: async (state) => { sides = state.sides.player.active.length; } }, 7, features);
    const player = g.app.session.requirePlayer();
    g.app.session.player = player.with({ npcFollower: { graphicsId: 'steven', script: null, can: { bike: true, leaveRoute: true, surf: true, waterfall: true, dive: true }, leavesOnWhiteOut: true, partner: 'PARTNER_STEVEN' } });
    await g.send({ type: 'player.interact' });
    expect(sides).toBe(2);
    for (const mon of g.app.session.requirePlayer().data.party) expect(mon.currentHp).toBe(mon.stats.hp);
  });
});

it('Pawmo, Bramblin y Rellor evolucionan al subir de nivel tras mil pasos los primeros del equipo', async () => {
  const species = await dataWith({}).getAllSpecies();
  for (const id of ['pawmo', 'bramblin', 'rellor']) expect(species.get(id as never)?.evolutions[0]?.conditions).toEqual([{ kind: 'overworld_steps', count: 1000 }]);
  const g = await littleroot({});
  await g.walk('right', 'right', 'left', 'left');
  expect(g.app.session.leaderSteps.count).toBe(3);
});
