import { readdirSync } from 'node:fs';
import {
  DOWSING_SOUNDS, WorldMap, dowsingState, rockSmashItem, rockSmashResult, trainerFlag, type FeatureConfig, type PokemonData, type WorldMapData,
} from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, dataWith, readSave, startGame, type Answers, type Game } from './harness';

const party = (save: string): PokemonData[] => (readSave(save) as { player: { party: PokemonData[] } }).player.party;
/** El equipo, con el primero sabiendo `move`. */
const knowing = (save: string, move: string): PokemonData[] =>
  party(save).map((m, i) => (i === 0 ? { ...m, moves: [{ ...m.moves[0]!, moveId: move as never }, ...m.moves.slice(1)] } : m));
type Player = ReturnType<Game['app']['session']['requirePlayer']>;
/** Con ese objeto clave en la MOCHILA. */
const holding = (player: Player, item: string): Player => {
  const added = player.inventory.add('key_items', item as never);
  return added.ok ? player.withInventory(added.value) : player;
};
/** Cambia el mapa en el que está por uno con las casillas de `behaviors` (x,y → comportamiento). */
const paint = (g: Game, behaviors: Record<string, string>): void => {
  const base = g.app.session.requireMap();
  const tiles = base.data.tiles.map((t, i) => {
    const key = `${i % base.data.width},${Math.floor(i / base.data.width)}`;
    return { ...t, collision: 0, behavior: behaviors[key] ?? 'normal' };
  });
  (g.app.session as unknown as { currentMap: WorldMap }).currentMap = new WorldMap({ ...base.data, tiles } as unknown as WorldMapData);
};
const MAPS = readdirSync(new URL('../../../packages/pokeemerald/public/data/maps/', import.meta.url)).map((f) => f.replace(/\.json$/, ''));
const SPOT = { mapId: 'Route102', position: { x: 10, y: 10 }, facing: 'up' as const };

describe('Treparrocas y Despejar', () => {
  const climb = async (features: FeatureConfig, facing: 'up' | 'right', wall: string[]): Promise<{ g: Game; steps: string[] }> => {
    const steps: string[] = [];
    const g = await startGame('01-littleroot', { showMessage: async () => true, playRockClimb: async (s) => void steps.push(`${s.kind}:${s.to.x},${s.to.y}`) }, 5, features);
    await g.moveTo('01-littleroot', { ...SPOT, facing }, { party: knowing('01-littleroot', 'rock_climb') });
    paint(g, Object.fromEntries(wall.map((w) => [w, 'rock_climb'])));
    await g.send({ type: 'player.interact' });
    return { g, steps };
  };
  it('sube la pared entera y baja al otro lado', async () => {
    const { g, steps } = await climb({ 'fieldMoves.rockClimb': true }, 'up', ['10,9', '10,8', '10,7']);
    expect(steps).toEqual(['mount:10,9', 'ride:10,8', 'ride:10,7', 'dismount:10,6']);
    expect(g.at()).toBe('Route102 10,6');
  });
  it('de lado, va en diagonal', async () => {
    const { steps } = await climb({ 'fieldMoves.rockClimb': true }, 'right', ['11,10', '12,9', '13,8']);
    expect(steps).toEqual(['mount:11,10', 'ride:12,9', 'ride:13,8', 'dismount:14,8']);
  });
  it('apagado, no existe', async () => {
    const { g, steps } = await climb({}, 'up', ['10,9']);
    expect(steps).toEqual([]);
    expect(await g.send({ type: 'party.field_move', partyIndex: 0, fieldMove: 'FIELD_MOVE_ROCK_CLIMB' })).toBe(false);
  });

  it('Despejar quita la niebla, y sin ella no se puede usar', async () => {
    const use = async (features: FeatureConfig, weather: string): Promise<{ ok: boolean; weather: string }> => {
      const g = await startGame('01-littleroot', {}, 5, features);
      await g.moveTo('01-littleroot', SPOT, { party: knowing('01-littleroot', 'defog') });
      g.app.session.weather = weather as never;
      const ok = await g.send({ type: 'party.field_move', partyIndex: 0, fieldMove: 'FIELD_MOVE_DEFOG' });
      return { ok, weather: g.app.session.weather };
    };
    expect(await use({ 'fieldMoves.defog': true }, 'fog_horizontal')).toEqual({ ok: true, weather: 'none' });
    expect((await use({ 'fieldMoves.defog': true }, 'rain')).weather).toBe('rain');
    expect(await use({}, 'fog_horizontal')).toEqual({ ok: false, weather: 'fog_horizontal' });
  });
});

describe('Objetos de las rocas', () => {
  const always = (n: number): never => ({ nextInt: () => n }) as never;
  it('con las reglas de la 6.ª generación, un tercio cada cosa; con las de la 4.ª, un 10 % de objeto', () => {
    expect([0, 1, 2].map((n) => rockSmashResult('gen6', 20, 10, undefined, false, always(n)))).toEqual(['nothing', 'encounter', 'item']);
    expect(rockSmashResult('gen6', 0, 10, undefined, false, always(1))).toBe('nothing');
    expect(rockSmashResult('gen4', 0, 10, undefined, false, always(9))).toBe('item');
    expect(rockSmashResult('gen4', 0, 10, undefined, false, always(12))).toBe('nothing');
    expect(rockSmashResult('gen4', 0, 10, { abilityId: 'keen_eye' as never }, false, always(12))).toBe('item');
    expect(rockSmashResult('gen4', 0, 10, undefined, true, always(12))).toBe('item');
  });
  it('cada sitio tiene su lista, y en los interiores no sale ninguno', async () => {
    const config = (await data.getGameConfig()).rockSmash!;
    const of = (id: string, mapType: string, rules: 'gen4' | 'gen6' = 'gen4', ability?: string): string | null => rockSmashItem(config, rules, { id, mapType }, ability ? { abilityId: ability as never } : undefined, always(0));
    expect(of('Route114', 'route')).toBe(config.gen4.default[0]);
    expect(of('Route114', 'route', 'gen4', 'super_luck')).toBe(config.gen4.default[1]);
    expect(of('SeafloorCavern_Room1', 'underground', 'gen6')).toBe(config.gen6.cliff[0]);
    expect(of('House', 'indoor')).toBeNull();
  });
  it('rompiendo una roca de verdad: el objeto llega a la MOCHILA solo si está encendido', async () => {
    const map = await data.getMap('Route111' as never);
    const rock = map.data.events.find((e) => 'scriptId' in e && e.scriptId === 'EventScript_RockSmash')!;
    const items = async (features: FeatureConfig): Promise<boolean> => {
      for (let seed = 1; seed < 14; seed++) {
        const g = await startGame('01-littleroot', { showMessage: async () => true, showBattle: async () => undefined }, seed, features);
        await g.moveTo('01-littleroot', { mapId: 'Route111', position: { x: rock.at.x, y: rock.at.y + 1 }, facing: 'up' }, { party: knowing('01-littleroot', 'rock_smash') });
        const { player } = g.app.session;
        g.app.session.player = player!.setFlag('FLAG_BADGE03_GET');
        const before = JSON.stringify(g.app.session.player!.inventory);
        await g.send({ type: 'player.interact' });
        if (JSON.stringify(g.app.session.requirePlayer().inventory) !== before) return true;
      }
      return false;
    };
    expect(await items({ 'rockSmash.items': 'gen6' })).toBe(true);
    expect(await items({})).toBe(false);
  }, 60_000);
});

describe('Objetos del suelo', () => {
  it('la bola da el objeto que dice el mapa', async () => {
    const g = await startGame('01-littleroot');
    const ball = (await data.getMap('Route102' as never)).data.events.find((e) => e.kind === 'item_ball')!;
    await g.moveTo('01-littleroot', { mapId: 'Route102', position: { x: ball.at.x, y: ball.at.y + 1 }, facing: 'up' });
    const potions = (): number => g.app.session.requirePlayer().inventory.quantityOf('potion' as never);
    const before = potions();
    await g.send({ type: 'player.interact' });
    expect(potions()).toBe(before + 1);
    expect(g.said.join(' ')).toContain('Potion');
  });
  it('todas las bolas de todos los mapas tienen su objeto', async () => {
    const constants = (await data.getScripts()).constants ?? {};
    const empty: string[] = [];
    for (const id of MAPS) {
      const map = await data.getMap(id as never).catch(() => null);
      for (const e of map?.data.events ?? []) if (e.kind === 'item_ball' && e.scriptId === 'Common_EventScript_FindItem' && !(e.item && constants[e.item.id])) empty.push(`${id} ${e.at.x},${e.at.y}`);
    }
    expect(empty).toEqual([]);
  });
});

describe('Descripción de los objetos', () => {
  const pick = async (features: FeatureConfig, twice = false): Promise<(string | null | undefined)[]> => {
    const shown: (string | null | undefined)[] = [];
    const answers: Answers = { showItemDescription: async (v) => void shown.push(v ? v.description : undefined) };
    const g = await startGame('01-littleroot', answers, 5, features);
    const map = await data.getMap('Route102' as never);
    const ball = map.data.events.find((e) => e.kind === 'item_ball')!;
    const spot = { mapId: 'Route102', position: { x: ball.at.x, y: ball.at.y + 1 }, facing: 'up' as const };
    await g.moveTo('01-littleroot', spot);
    await g.send({ type: 'player.interact' });
    if (twice) {
      const known = g.app.session.requirePlayer().data.knownItems;
      await g.moveTo('01-littleroot', spot, { knownItems: known });
      await g.send({ type: 'player.interact' });
    }
    return shown;
  };
  it('al comprar en la montaña o en la playa, la ventana del dinero se quita antes', async () => {
    const { labels } = await dataWith({ 'items.showDescription': 'first' }).getScripts();
    const of = (all: typeof labels): string => JSON.stringify(all['Route109_SeashoreHouse_EventScript_BuySodaPop']);
    expect(of(labels).indexOf('hidemoneybox')).toBeLessThan(of(labels).indexOf('giveitem'));
    expect(of((await data.getScripts()).labels).indexOf('hidemoneybox')).toBeGreaterThan(of(labels).indexOf('giveitem'));
  });
  it('siempre, solo la primera vez o nunca', async () => {
    expect(await pick({})).toEqual([]);
    const first = await pick({ 'items.showDescription': 'first' }, true);
    expect(first).toHaveLength(4);
    expect(first[0]).toMatch(/\w/);
    expect(first.slice(1)).toEqual([undefined, null, undefined]);
    const always = await pick({ 'items.showDescription': 'always' }, true);
    expect(always[2]).toBe(always[0]);
  });
});

describe('Buscapelea', () => {
  const FLAG = 'FLAG_TEMP_SEEKER';
  const seek = async (features: FeatureConfig, battery = 100): Promise<{ g: Game; ok: boolean; trainer: { id: string; localId: number } }> => {
    const config = await data.getGameConfig();
    const entries = config.rematch!.entries.slice(0, config.rematch!.specialStart);
    const map = await data.getMap('Route102' as never);
    const event = map.data.events.find((e) => e.kind === 'trainer' && entries.some((r) => r.trainers[0] === e.trainerId)) as unknown as { trainerId: string; localId: number; at: { x: number; y: number } };
    const g = await startGame('01-littleroot', {}, 5, features);
    const base = readSave('01-littleroot') as { player: { flags: string[] } };
    await g.moveTo('01-littleroot', { mapId: 'Route102', position: { x: event.at.x, y: event.at.y + 1 }, facing: 'up' }, { flags: [...base.player.flags, trainerFlag(event.trainerId)], vsSeeker: { battery, searching: null } });
    const player = g.app.session.requirePlayer();
    g.app.session.player = holding(player, 'vs_seeker');
    const ok = await g.send({ type: 'item.use', itemId: 'vs_seeker' as never, targetUid: null });
    return { g, ok, trainer: { id: event.trainerId, localId: event.localId } };
  };
  it('sin batería dice cuántos pasos faltan; apagado, no se puede usar', async () => {
    const { g } = await seek({ 'vsSeeker.chargingFlag': FLAG }, 40);
    expect(g.said.join(' ')).toContain('60');
    expect((await seek({})).ok).toBe(false);
  });
  it('el que quiere revancha da vueltas y vuelve a luchar; al cambiar de mapa se acaba', async () => {
    const { g, trainer } = await seek({ 'vsSeeker.chargingFlag': FLAG });
    const { session } = g.app;
    expect(session.objects.get(trainer.localId)?.seeking).toBe(true);
    expect(session.requirePlayer().hasFlag(FLAG)).toBe(true);
    expect(session.requirePlayer().data.rematch?.seeking).toHaveProperty(trainer.id);
    g.events.length = 0;
    await g.send({ type: 'player.interact' });
    expect(g.events.some((e) => e.type === 'battle.started')).toBe(true);
    expect(session.requirePlayer().data.rematch?.seeking ?? {}).not.toHaveProperty(trainer.id);
  });
  it('se carga andando y la búsqueda dura cien pasos', async () => {
    const { g, trainer } = await seek({ 'vsSeeker.chargingFlag': FLAG });
    const before = g.app.session.requirePlayer().data.vsSeeker!;
    expect(before).toEqual({ battery: 0, searching: 0 });
    await g.walk('down', 'down', 'up');
    expect(g.app.session.requirePlayer().data.vsSeeker!.battery).toBeGreaterThan(0);
    // El último paso de la búsqueda: deja de dar vueltas y ya no quiere revancha.
    g.app.session.player = g.app.session.requirePlayer().with({ vsSeeker: { battery: 50, searching: 99 } });
    await g.walk('down', 'down', 'up', 'left', 'right');
    expect(g.app.session.requirePlayer().data.vsSeeker!.searching).toBeNull();
    expect(g.app.session.objects.get(trainer.localId)?.seeking).toBe(false);
  });
});

describe('Zahorí de Rubí Omega y Zafiro Alfa', () => {
  it('se mueve más deprisa cuanto más cerca, y solo mirando hacia el objeto', () => {
    const at = (dx: number, dy: number, facing: 'up' | 'down' | 'left' | 'right'): string => dowsingState({ dx, dy } as never, facing);
    expect([at(1, 0, 'right'), at(2, 0, 'right'), at(4, 0, 'right'), at(7, 0, 'right')]).toEqual(['faster', 'fast', 'normal', 'slow']);
    expect(at(2, 0, 'left')).toBe('none');
    expect(dowsingState(null, 'up')).toBe('none');
    expect(DOWSING_SOUNDS.faster).toBe('se_itemfinder');
  });
  it('se pone y se guarda usándolo; apagado, es el Zahorí de siempre', async () => {
    const use = async (features: FeatureConfig): Promise<(boolean | undefined)[]> => {
      const g = await startGame('01-littleroot', {}, 5, features);
      const player = g.app.session.requirePlayer();
      g.app.session.player = holding(player, 'dowsing_machine');
      const on: (boolean | undefined)[] = [];
      for (let i = 0; i < 2; i++) {
        await g.send({ type: 'item.use', itemId: 'dowsing_machine' as never, targetUid: null });
        on.push(g.app.session.requirePlayer().data.dowsing);
      }
      return on;
    };
    expect(await use({ 'dowsing.flag': '*' })).toEqual([true, false]);
    expect(await use({})).toEqual([undefined, undefined]);
  });
});

describe('Volar desde el mapa', () => {
  it('solo con la flag, desde el exterior y a una ciudad visitada', async () => {
    const fly = async (features: FeatureConfig): Promise<{ ok: boolean; at: string }> => {
      const g = await startGame('01-littleroot', {}, 5, features);
      const base = readSave('01-littleroot') as { player: { flags: string[] } };
      const config = await dataWith(features).getGameConfig();
      const d = config.field.flyDestinations.find((x) => /PETALBURG/.test(x.section ?? ''))!;
      await g.moveTo('01-littleroot', SPOT, { flags: [...base.player.flags, d.visitedFlag] });
      const ok = await g.send({ type: 'map.fly', section: d.section! });
      return { ok, at: g.at() };
    };
    const flown = await fly({ 'fly.fromMapFlag': '*' });
    expect(flown.ok).toBe(true);
    expect(flown.at).toMatch(/^PetalburgCity /);
    expect(await fly({})).toEqual({ ok: false, at: 'Route102 10,10' });
  });
});
