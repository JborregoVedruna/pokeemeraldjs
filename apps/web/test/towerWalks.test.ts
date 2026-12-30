import { TilePosition } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { badTexts, data, startGame, type Answers, type Game } from './harness';

/** Los retos que se recorren andando: los entrenadores de la Villa y los de la Pirámide, y su salida al piso siguiente. */
const player = (g: Game) => g.app.session.requirePlayer();
const battles = (g: Game): number => g.events.filter((e) => e.type === 'battle.started').length;
/** Se pone al lado de ese personaje, mirándolo, y le habla. */
const talkTo = async (g: Game, localId: number): Promise<void> => {
  const o = g.app.session.objects.get(localId)!;
  const map = g.app.session.effectiveMap();
  for (const [dx, dy, facing] of [[0, 1, 'up'], [0, -1, 'down'], [1, 0, 'left'], [-1, 0, 'right']] as const) {
    const at = { x: o.x + dx, y: o.y + dy };
    if (at.x < 0 || at.y < 0 || at.x >= map.data.width || map.data.tiles[at.y * map.data.width + at.x]?.collision !== 0) continue;
    g.app.session.player = player(g).moveTo(map.id, TilePosition.of(at.x, at.y), facing);
    return void (await g.send({ type: 'player.interact' }));
  }
  throw new Error(`No hay sitio junto a ${localId}`);
};

describe('la Villa del Entrenador', () => {
  it('se lucha con cada uno una vez; vencido, dice su frase', async () => {
    const g = await startGame('22q-trainer-hill-1f');
    const [id] = [...g.app.session.objects].find(([, o]) => o.event.kind === 'trainer' && o.visible)!;
    await talkTo(g, id);
    expect([battles(g), g.app.session.mode]).toEqual([1, 'overworld']);
    const spoken = g.said.length;
    await talkTo(g, id);
    expect([battles(g), g.said.length > spoken]).toEqual([1, true]);
    expect(badTexts(g.said)).toEqual([]);
  });
});

describe('la Pirámide Batalla', () => {
  /** Entra por la recepción, en nivel libre. */
  const enter = async (): Promise<Game> => {
    const eager: Answers = { showMessage: async (pages) => !/quit|cancel|retire|rest\b|record/i.test(pages.join(' ')), choose: async (_p, options) => Math.max(0, options.findIndex((o) => /CHALLENGE|OPEN LEVEL|GO ON|CONTINUE|^YES/i.test(o))) };
    const g = await startGame('23k-battle-pyramid', eager);
    await g.send({ type: 'player.interact' });
    for (let i = 0; i < 20 && !/PyramidFloor/.test(g.at()); i++) await g.walk('up');
    expect(g.at()).toMatch(/PyramidFloor/);
    return g;
  };

  it('los entrenadores del piso luchan una vez cada uno', async () => {
    const g = await enter();
    const [id] = [...g.app.session.objects].find(([, o]) => o.event.kind === 'trainer')!;
    await talkTo(g, id);
    expect(battles(g)).toBe(1);
    await talkTo(g, id);
    expect(battles(g)).toBe(1);
    expect(badTexts(g.said)).toEqual([]);
  });

  it('la salida lleva al piso siguiente', async () => {
    const g = await enter();
    const { frontier } = await data.getGameConfig();
    const map = g.app.session.requireMap();
    const exit = map.data.metatileIds!.indexOf(frontier!.pyramid!.exitMetatile);
    const floor = player(g).data.frontier!.battleNum;
    const target = { x: exit % map.data.width, y: Math.floor(exit / map.data.width) };
    expect(await g.goTo(target.x, target.y)).toBe(true);
    expect(player(g).data.frontier!.battleNum).toBe(floor + 1);
  });
});
