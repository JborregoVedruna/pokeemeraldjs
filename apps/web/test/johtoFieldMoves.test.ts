import type { PokemonData } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { badTexts, dataWith, hasJohto, JOHTO, readSave, startGame, type Answers, type Game } from './harness';

const SAVE = 'johto/05-gym-bugsy';
type Facing = 'up' | 'down' | 'left' | 'right';
/** El equipo de la partida, con el primero sabiendo `move` (o nadie, si no se dice). */
const knowing = (move?: string): PokemonData[] => (readSave(SAVE) as { player: { party: PokemonData[] } }).player.party
  .map((m, i) => ({ ...m, moves: m.moves.map((known, j) => (i === 0 && j === 0 ? { ...known, moveId: (move ?? 'tackle') as never } : { ...known, moveId: 'tackle' as never })) }));
/** HeartGold en ese sitio; a las preguntas se contesta que sí, y se apunta lo que se ve. */
const inJohto = async (mapId: string, x: number, y: number, facing: Facing, more: Record<string, unknown>, answers: Answers = {}): Promise<{ readonly g: Game; readonly seen: string[] }> => {
  const seen: string[] = [];
  const g = await startGame(SAVE, {
    showMessage: async () => true,
    playTreeShake: async (tree, to) => void seen.push(`árbol ${tree.x},${tree.y} ${to}`), playRockClimb: async (s) => void seen.push(`${s.kind} ${s.to.x},${s.to.y}`), ...answers,
  }, 7, {}, JOHTO);
  await g.moveTo(SAVE, { mapId, position: { x, y }, facing }, more);
  return { g, seen };
};
/** Una casilla de `behavior` de un mapa con otra por la que se pasa al lado, y desde dónde se mira. */
const beside = async (mapId: string, behavior: string, from: (b: string) => boolean, only?: (x: number, y: number) => boolean): Promise<{ x: number; y: number; facing: Facing }> => {
  const map = await dataWith({}, JOHTO).getMap(mapId as never);
  const { width, height, tiles } = map.data;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? undefined : tiles[y * width + x]);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (at(x, y)?.behavior !== behavior || (only && !only(x, y))) continue;
    for (const [dx, dy, facing] of [[0, 1, 'up'], [0, -1, 'down'], [1, 0, 'left'], [-1, 0, 'right']] as const) {
      const near = at(x + dx, y + dy);
      if (near && near.collision === 0 && from(near.behavior)) return { x: x + dx, y: y + dy, facing };
    }
  }
  throw new Error(`${mapId} no tiene ${behavior}`);
};
const position = (g: Game) => g.app.session.requirePlayer().position.toJSON();
const fights = (g: Game): unknown[] => g.events.filter((e) => e.type === 'battle.started');

describe.skipIf(!hasJohto)('los movimientos de fuera del combate de Johto', () => {
  it('cada árbol de las tablas está en su sitio: se mira desde una casilla del mapa', async () => {
    const data = dataWith({}, JOHTO);
    const { shakeTrees } = await data.getGameConfig();
    expect(Object.keys(shakeTrees?.maps ?? {}).length).toBe(60);
    let [right, all] = [0, 0];
    for (const [name, trees] of Object.entries(shakeTrees!.maps)) {
      const { width, tiles } = (await data.getMap(name as never)).data;
      for (const [x, y] of [...trees.trees, ...trees.secretTrees].flat()) {
        all++;
        if (tiles[y * width + x]?.behavior === 'shake_tree') right++;
      }
    }
    expect(all).toBeGreaterThan(1500);
    expect(right / all).toBeGreaterThan(0.98);
  });

  it('Golpe Cabeza sacude el árbol, y de los que tienen a alguien cae un Pokémon', async () => {
    const { shakeTrees } = await dataWith({}, JOHTO).getGameConfig();
    const listed = new Set(shakeTrees!.maps['Route29']!.trees.flat().map((cell) => cell.join()));
    const { x, y, facing } = await beside('Route29', 'shake_tree', () => true, (tx, ty) => listed.has(`${tx},${ty}`));
    const fallen: string[] = [];
    // Diez jugadores distintos ante el mismo árbol: según su número, les cae uno, otro o nada.
    for (let id = 0; id < 10; id++) {
      const { g, seen } = await inJohto('Route29', x, y, facing, { party: knowing('headbutt'), trainerId: id });
      await g.send({ type: 'player.interact' });
      expect(seen).toHaveLength(1);
      expect(badTexts(g.said)).toEqual([]);
      if (fights(g).length > 0) fallen.push(String(g.app.session.battle?.sides.opponent.party[0]?.speciesId ?? ''));
    }
    expect(fallen.length).toBeGreaterThan(0);
    const { slots } = shakeTrees!.maps['Route29']!;
    const known = new Set([...slots.common, ...slots.rare].map((s) => String(s.speciesId)));
    expect(fallen.filter(Boolean).every((s) => known.has(s))).toBe(true);
  });

  it('sin nadie que sepa Golpe Cabeza, solo se describe el árbol', async () => {
    const { x, y, facing } = await beside('Route29', 'shake_tree', () => true);
    const { g, seen } = await inJohto('Route29', x, y, facing, { party: knowing() });
    await g.send({ type: 'player.interact' });
    expect(seen).toEqual([]);
    expect(g.said.join(' ')).toContain('headbutted');
  });

  it('el remolino corta el paso; con Torbellino y su medalla se cruza', async () => {
    const spot = await beside('Route41', 'whirlpool', (b) => ['deep_water', 'fast_water', 'pond_water'].includes(b));
    const flags = (badge: boolean): string[] => [...(readSave(SAVE) as { player: { flags: string[] } }).player.flags, ...(badge ? ['FLAG_BADGE07_GET'] : [])];
    const at = (move: string | undefined, badge: boolean) => inJohto('Route41', spot.x, spot.y, spot.facing, { party: knowing(move), movementMode: 'surf', flags: flags(badge) });
    // Andando no se entra.
    const stuck = await at(undefined, true);
    await stuck.g.walk(spot.facing);
    expect(position(stuck.g)).toEqual({ x: spot.x, y: spot.y });
    // Sin la medalla, solo se describe.
    const early = await at('whirlpool', false);
    await early.g.send({ type: 'player.interact' });
    expect(position(early.g)).toEqual({ x: spot.x, y: spot.y });
    expect(early.g.said.join(' ')).toContain('swirling');
    // Con ella, se sale por el otro lado.
    const { g } = await at('whirlpool', true);
    await g.send({ type: 'player.interact' });
    const { x, y } = position(g);
    expect(Math.abs(x - spot.x) + Math.abs(y - spot.y)).toBeGreaterThan(1);
    expect(g.app.session.requireMap().tileAt(g.app.session.requirePlayer().position).behavior).not.toBe('whirlpool');
    expect(g.app.session.requirePlayer().data.movementMode).toBe('surf');
  });

  it('Treparrocas sube la pared con la última medalla de Kanto', async () => {
    const spot = await beside('Route47', 'rock_climb', (b) => b === 'normal');
    const { flags } = (readSave(SAVE) as { player: { flags: string[] } }).player;
    const { g, seen } = await inJohto('Route47', spot.x, spot.y, spot.facing, { party: knowing('rock_climb'), flags: [...flags, 'FLAG_BADGE16_GET'] });
    await g.send({ type: 'player.interact' });
    expect([seen[0]?.split(' ')[0], seen.at(-1)?.split(' ')[0]]).toEqual(['mount', 'dismount']);
    expect(position(g)).not.toEqual({ x: spot.x, y: spot.y });
    expect(g.app.session.requireMap().tileAt(g.app.session.requirePlayer().position).behavior).not.toBe('rock_climb');
  });

  it('desde el menú del equipo, solo con el árbol o el remolino delante', async () => {
    const { x, y, facing } = await beside('Route29', 'shake_tree', () => true);
    const { g, seen } = await inJohto('Route29', x, y, facing, { party: knowing('headbutt') });
    expect(await g.send({ type: 'party.field_move', partyIndex: 0, fieldMove: 'FIELD_MOVE_HEADBUTT' })).toBe(true);
    expect(seen).toHaveLength(1);
    expect(await g.send({ type: 'party.field_move', partyIndex: 0, fieldMove: 'FIELD_MOVE_WHIRLPOOL' })).toBe(false);
  });
});
