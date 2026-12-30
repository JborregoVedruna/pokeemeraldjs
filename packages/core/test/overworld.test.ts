import { describe, expect, it } from 'vitest';
import {
  Collision,
  copyDirection,
  decideIdleAction,
  directionTowardsRunner,
  npcMovementOf,
  patrolStep,
  GridOverworldEngine,
  MapId,
  SeededRandom,
  TilePosition,
  WorldMap,
  type MapTile,
  type RandomSource,
  type WorldMapData,
} from '../src';
import { MidRandom, ROUTE_101, makePlayer, makePokemon } from './helpers';

const engine = new GridOverworldEngine();
const noEncounters = new GridOverworldEngine({ encountersEnabled: false });

/** Siempre devuelve 0: fuerza encuentros y el primer slot. */
const zeroRandom: RandomSource = { nextInt: () => 0, range: (min) => min, chance: () => true, nextUint32: () => 0 };

const tileAt = (x: number, y: number): MapTile => ROUTE_101.tileAt(TilePosition.of(x, y));
const findTile = (pred: (x: number, y: number) => boolean): { x: number; y: number } => {
  for (let y = 1; y < ROUTE_101.data.height - 2; y++) {
    for (let x = 1; x < ROUTE_101.data.width - 1; x++) if (pred(x, y)) return { x, y };
  }
  throw new Error('No se encontró una celda que cumpla la condición');
};
const passable = (x: number, y: number) => tileAt(x, y).collision === Collision.Passable && tileAt(x, y).behavior === 'normal';

const syntheticMap = (overrides: Partial<WorldMapData> = {}, special: Record<string, MapTile> = {}): WorldMap => {
  const width = 5;
  const height = 5;
  const tiles: MapTile[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) tiles.push(special[`${x},${y}`] ?? { collision: Collision.Passable, elevation: 3, behavior: 'normal' });
  }
  return new WorldMap({
    id: MapId('Test'), name: 'Test', width, height, tiles, warps: [], connections: [], encounters: [], events: [],
    music: null, weather: null, tiledAsset: '', ...overrides,
  });
};

describe('OverworldEngine', () => {
  it('si mira hacia otro lado, primero gira sin moverse', () => {
    const start = findTile(passable);
    const player = makePlayer(start, 'up');
    const r = engine.step({ player, map: ROUTE_101, direction: 'left', running: false, occupied: [] }, new MidRandom());
    expect(r.outcome.kind).toBe('turned');
    expect(r.player.position.toJSON()).toEqual(start);
    expect(r.player.facing).toBe('left');
  });

  it('avanza una celda por paso en terreno libre', () => {
    const start = findTile((x, y) => passable(x, y) && passable(x + 1, y));
    const r = noEncounters.step({ player: makePlayer(start, 'right'), map: ROUTE_101, direction: 'right', running: true, occupied: [] }, new MidRandom());
    expect(r.outcome.kind).toBe('moved');
    expect(r.player.position.toJSON()).toEqual({ x: start.x + 1, y: start.y });
    expect(r.events[0]).toMatchObject({ type: 'player.moved', running: true });
  });

  it('las celdas sólidas y los NPC bloquean', () => {
    const wall = findTile((x, y) => passable(x, y) && tileAt(x + 1, y).collision === Collision.Blocked && tileAt(x + 1, y).behavior === 'normal');
    const blocked = engine.step({ player: makePlayer(wall, 'right'), map: ROUTE_101, direction: 'right', running: false, occupied: [] }, new MidRandom());
    expect(blocked.outcome.kind).toBe('blocked');
    expect(blocked.player.position.toJSON()).toEqual(wall);

    const open = findTile((x, y) => passable(x, y) && passable(x + 1, y));
    const npc = engine.step(
      { player: makePlayer(open, 'right'), map: ROUTE_101, direction: 'right', running: false, occupied: [TilePosition.of(open.x + 1, open.y)] },
      new MidRandom(),
    );
    expect(npc.outcome.kind).toBe('blocked');
  });

  it('salta los bordillos en su dirección y cae dos celdas más allá', () => {
    const above = findTile((x, y) => passable(x, y) && tileAt(x, y + 1).behavior === 'ledge_south' && tileAt(x, y + 2).collision === Collision.Passable);
    const r = noEncounters.step({ player: makePlayer(above, 'down'), map: ROUTE_101, direction: 'down', running: false, occupied: [] }, new MidRandom());
    expect(r.outcome.kind).toBe('jumped_ledge');
    expect(r.player.position.toJSON()).toEqual({ x: above.x, y: above.y + 2 });

    // Desde abajo no se puede subir.
    const below = { x: above.x, y: above.y + 2 };
    const up = engine.step({ player: makePlayer(below, 'up'), map: ROUTE_101, direction: 'up', running: false, occupied: [] }, new MidRandom());
    expect(up.outcome.kind).toBe('blocked');
  });

  it('cruza la conexión sur hacia Littleroot y entra por el borde norte', () => {
    const exit = { x: 10, y: ROUTE_101.data.height - 1 };
    expect(tileAt(exit.x, exit.y).collision).toBe(Collision.Passable);
    const r = noEncounters.step({ player: makePlayer(exit, 'down'), map: ROUTE_101, direction: 'down', running: false, occupied: [] }, new MidRandom());
    expect(r.outcome).toMatchObject({ kind: 'connection', destinationMap: 'LittlerootTown', direction: 'down', offset: 0 });
    const destination = syntheticMap({ id: MapId('LittlerootTown'), width: 5, height: 5 } as Partial<WorldMapData>);
    const arrived = engine.arriveViaConnection(makePlayer({ x: 3, y: 19 }, 'down'), destination, 'down', 0);
    expect(arrived.position.toJSON()).toEqual({ x: 3, y: 0 });
    expect(arrived.mapId).toBe('LittlerootTown');
  });

  it('la hierba alta produce encuentros con la tabla de la ruta', () => {
    const grass = findTile((x, y) => passable(x, y) && tileAt(x + 1, y).behavior === 'tall_grass' && tileAt(x + 1, y).collision === Collision.Passable);
    const player = makePlayer(grass, 'right', [makePokemon('zigzagoon', 5)]);
    const r = engine.step({ player, map: ROUTE_101, direction: 'right', running: false, occupied: [] }, zeroRandom);
    expect(r.encounter).not.toBeNull();
    expect(r.encounter?.slot.speciesId).toBe('wurmple');
    expect(r.encounter?.level).toBe(2);
    expect(r.events.some((e) => e.type === 'encounter.triggered')).toBe(true);
  });

  it('la tasa de encuentro en hierba ronda rate·16/2880 (≈11 % con rate 20)', () => {
    const grass = findTile((x, y) => tileAt(x, y).behavior === 'tall_grass' && tileAt(x + 1, y).behavior === 'tall_grass' && tileAt(x + 1, y).collision === Collision.Passable);
    const random = new SeededRandom(77);
    const player = makePlayer(grass, 'right', [makePokemon('zigzagoon', 5)]);
    let encounters = 0;
    for (let i = 0; i < 3000; i++) {
      const r = engine.step({ player, map: ROUTE_101, direction: 'right', running: false, occupied: [] }, random);
      if (r.encounter) encounters++;
    }
    expect(encounters / 3000).toBeGreaterThan(0.08);
    expect(encounters / 3000).toBeLessThan(0.14);
  });

  it('sin ningún Pokémon capaz de luchar no hay encuentros', () => {
    const grass = findTile((x, y) => passable(x, y) && tileAt(x + 1, y).behavior === 'tall_grass' && tileAt(x + 1, y).collision === Collision.Passable);
    const r = engine.step({ player: makePlayer(grass, 'right'), map: ROUTE_101, direction: 'right', running: false, occupied: [] }, zeroRandom);
    expect(r.encounter).toBeNull();
  });

  it('el repelente evita salvajes de menor nivel que el primero del equipo', () => {
    const grass = findTile((x, y) => passable(x, y) && tileAt(x + 1, y).behavior === 'tall_grass' && tileAt(x + 1, y).collision === Collision.Passable);
    const player = makePlayer(grass, 'right', [makePokemon('zigzagoon', 10)], { repelStepsLeft: 50 });
    const r = engine.step({ player, map: ROUTE_101, direction: 'right', running: false, occupied: [] }, zeroRandom);
    expect(r.encounter).toBeNull();
    expect(r.player.data.repelStepsLeft).toBe(49);
  });

  it('las puertas con warp se activan al chocar con ellas', () => {
    const map = syntheticMap(
      { warps: [{ at: { x: 2, y: 1 }, destinationMap: MapId('House'), destinationWarpId: 0 }] },
      { '2,1': { collision: Collision.Blocked, elevation: 0, behavior: 'door' } },
    );
    const r = engine.step({ player: makePlayer({ x: 2, y: 2 }, 'up'), map, direction: 'up', running: false, occupied: [] }, new MidRandom());
    expect(r.outcome).toEqual({ kind: 'warp', destinationMap: 'House', destinationWarpId: 0 });
    // Al volver por esa puerta se aparece delante de ella mirando hacia abajo.
    const arrived = engine.arriveAtWarp(makePlayer({ x: 0, y: 0 }, 'up'), map, 0);
    expect(arrived.position.toJSON()).toEqual({ x: 2, y: 2 });
    expect(arrived.facing).toBe('down');
  });

  it('las alfombras de salida no se activan al pisarlas, sino al empujar contra el borde', () => {
    const map = syntheticMap(
      { warps: [{ at: { x: 2, y: 4 }, destinationMap: MapId('Outside'), destinationWarpId: 1 }] },
      { '2,4': { collision: Collision.Passable, elevation: 0, behavior: 'arrow_warp' } },
    );
    const onto = noEncounters.step({ player: makePlayer({ x: 2, y: 3 }, 'down'), map, direction: 'down', running: false, occupied: [] }, new MidRandom());
    expect(onto.outcome.kind).toBe('moved');
    const push = noEncounters.step({ player: onto.player, map, direction: 'down', running: false, occupied: [] }, new MidRandom());
    expect(push.outcome).toEqual({ kind: 'warp', destinationMap: 'Outside', destinationWarpId: 1 });
  });

  it('no se puede pasar entre elevaciones distintas (salvo 0 y 15)', () => {
    const map = syntheticMap({}, { '3,2': { collision: Collision.Passable, elevation: 4, behavior: 'normal' } });
    const r = engine.step({ player: makePlayer({ x: 2, y: 2 }, 'right'), map, direction: 'right', running: false, occupied: [] }, new MidRandom());
    expect(r.outcome.kind).toBe('blocked');
  });

  it('los disparadores por coordenada dependen de su variable', () => {
    const map = syntheticMap({
      events: [{ kind: 'coord_trigger', at: { x: 2, y: 3 }, scriptId: 'Test_Script', condition: { variable: 'VAR_TEST', value: 1 } }],
    });
    const inactive = noEncounters.step({ player: makePlayer({ x: 2, y: 2 }, 'down'), map, direction: 'down', running: false, occupied: [] }, new MidRandom());
    expect(inactive.events.some((e) => e.type === 'script.triggered')).toBe(false);
    const active = noEncounters.step(
      { player: makePlayer({ x: 2, y: 2 }, 'down', [], { vars: { VAR_TEST: 1 } }), map, direction: 'down', running: false, occupied: [] },
      new MidRandom(),
    );
    expect(active.events).toContainEqual({ type: 'script.triggered', mapId: 'Test', scriptId: 'Test_Script', source: 'coord' });
  });

  it('los objetos ocultos por flag no responden', () => {
    const map = syntheticMap({
      events: [{ kind: 'npc', localId: 1, at: { x: 2, y: 1 }, graphicsId: 'mom', facing: 'down', scriptId: 'Mom_Script', hideFlag: 'FLAG_HIDE_MOM' }],
    });
    expect(engine.interact(makePlayer({ x: 2, y: 2 }, 'up'), map)).not.toBeNull();
    expect(engine.interact(makePlayer({ x: 2, y: 2 }, 'up', [], { flags: ['FLAG_HIDE_MOM'] }), map)).toBeNull();
  });

  it('interactuar con un NPC o cartel delante lanza su script', () => {
    const map = syntheticMap({
      events: [
        { kind: 'npc', localId: 1, at: { x: 2, y: 1 }, graphicsId: 'youngster', facing: 'down', scriptId: 'Npc_Script' },
        { kind: 'sign', at: { x: 3, y: 2 }, scriptId: 'Sign_Script', facing: 'any' },
      ],
    });
    expect(engine.interact(makePlayer({ x: 2, y: 2 }, 'up'), map)).toMatchObject({ scriptId: 'Npc_Script', source: 'interact' });
    expect(engine.interact(makePlayer({ x: 2, y: 2 }, 'right'), map)).toMatchObject({ scriptId: 'Sign_Script', source: 'sign' });
    expect(engine.interact(makePlayer({ x: 2, y: 2 }, 'down'), map)).toBeNull();
  });

  it('una entrada que se cambia de sitio deja paso a la que compartía su casilla', () => {
    const to = (name: string) => ({ at: TilePosition.of(2, 2), destinationMap: MapId(name), destinationWarpId: 0 });
    const map = syntheticMap({ warps: [to('Uno'), to('Dos')] as never });
    expect(map.warpAt(TilePosition.of(2, 2))?.destinationMap).toBe('Dos');
    const moved = map.withWarpAt(1, { x: 4, y: 0 });
    expect([moved.warpAt(TilePosition.of(2, 2))?.destinationMap, moved.warpAt(TilePosition.of(4, 0))?.destinationMap, moved.warpById(1)?.at.x]).toEqual(['Uno', 'Dos', 4]);
    expect(map.withWarpAt(7, { x: 0, y: 0 })).toBe(map);
  });

  describe('visión de los entrenadores', () => {
    const withTrainer = (special: Record<string, MapTile> = {}, at = { x: 2, y: 0 }) =>
      syntheticMap(
        {
          events: [{ kind: 'trainer', localId: 1, at, graphicsId: 'youngster', facing: 'down', scriptId: 'S', trainerId: 'TRAINER_T', sightRange: 3 }],
        } as Partial<WorldMapData>,
        special,
      );
    const never = () => false;

    it('ve al jugador en línea recta dentro de su alcance', () => {
      const sighting = engine.findSpottingTrainer(makePlayer({ x: 2, y: 3 }, 'up'), withTrainer(), never);
      expect(sighting?.distance).toBe(3);
      expect(sighting?.direction).toBe('down');
      expect(sighting?.trainer.trainerId).toBe('TRAINER_T');
    });

    it('TRAINER_TYPE_SEE_ALL_DIRECTIONS / BURIED: ve en las cuatro direcciones', () => {
      const all = syntheticMap(
        { events: [{ kind: 'trainer', localId: 1, at: { x: 2, y: 2 }, graphicsId: 'youngster', facing: 'down', scriptId: 'S', trainerId: 'TRAINER_T', sightRange: 2, seesAllDirections: true }] } as Partial<WorldMapData>,
        {},
      );
      expect(engine.findSpottingTrainer(makePlayer({ x: 2, y: 0 }, 'down'), all, never)?.direction).toBe('up');
      expect(engine.findSpottingTrainer(makePlayer({ x: 0, y: 2 }, 'right'), all, never)?.direction).toBe('left');
      expect(engine.findSpottingTrainer(makePlayer({ x: 3, y: 3 }, 'up'), all, never)).toBeNull();
    });

    it('no ve más allá de su alcance, de lado ni a través de obstáculos', () => {
      expect(engine.findSpottingTrainer(makePlayer({ x: 2, y: 4 }, 'up'), withTrainer(), never)).toBeNull();
      expect(engine.findSpottingTrainer(makePlayer({ x: 3, y: 2 }, 'up'), withTrainer(), never)).toBeNull();
      const wall: MapTile = { collision: Collision.Blocked, elevation: 3, behavior: 'normal' };
      expect(engine.findSpottingTrainer(makePlayer({ x: 2, y: 3 }, 'up'), withTrainer({ '2,1': wall }), never)).toBeNull();
    });

    it('un entrenador ya derrotado no vuelve a retar', () => {
      expect(engine.findSpottingTrainer(makePlayer({ x: 2, y: 2 }, 'up'), withTrainer(), (id) => id === 'TRAINER_T')).toBeNull();
    });

    it('si dos entrenadores lo ven a la vez, salen los dos por su local id', () => {
      const map = syntheticMap({
        events: [
          { kind: 'trainer', localId: 5, at: { x: 2, y: 0 }, graphicsId: 'twin', facing: 'down', scriptId: 'S2', trainerId: 'TRAINER_B', sightRange: 3 },
          { kind: 'trainer', localId: 2, at: { x: 0, y: 2 }, graphicsId: 'twin', facing: 'right', scriptId: 'S1', trainerId: 'TRAINER_A', sightRange: 3 },
        ],
      } as Partial<WorldMapData>);
      const seen = engine.findSpottingTrainers(makePlayer({ x: 2, y: 2 }, 'up'), map, never);
      expect(seen.map((s) => s.trainer.trainerId)).toEqual(['TRAINER_A', 'TRAINER_B']);
    });
  });

  describe('NPC que se mueven solos', () => {
    const at = { x: 5, y: 5, facing: 'down' as const, home: { x: 5, y: 5 } };
    const free = () => true;

    it('mirar alrededor: se gira hacia una de sus direcciones', () => {
      const action = decideIdleAction({ kind: 'look', directions: ['down', 'left'] }, at, { x: 0, y: 0 }, new MidRandom(), free);
      expect(action).toEqual({ kind: 'turn', facing: 'left' });
    });

    it('girar en el sentido de las agujas del reloj', () => {
      expect(decideIdleAction({ kind: 'rotate', clockwise: true }, at, { x: 0, y: 0 }, new MidRandom(), free)).toEqual({ kind: 'turn', facing: 'left' });
    });

    it('deambular: da un paso si la casilla está libre y dentro del rango; si no, solo se gira', () => {
      const vertical = { kind: 'wander', axes: 'vertical' } as const;
      const walk = decideIdleAction(vertical, at, { x: 0, y: 1 }, zeroRandom, free);
      expect(walk).toEqual({ kind: 'walk', direction: 'down' });
      expect(decideIdleAction(vertical, at, { x: 0, y: 1 }, zeroRandom, () => false)).toBeNull();
      // Ya en el borde de su rango: no se aleja más.
      expect(decideIdleAction(vertical, { ...at, y: 6 }, { x: 0, y: 1 }, zeroRandom, free)).toBeNull();
    });

    it('recorrido de cuatro tramos: da la vuelta a su rectángulo y vuelve a empezar', () => {
      expect(npcMovementOf('MOVEMENT_TYPE_WALK_SEQUENCE_DOWN_RIGHT_UP_LEFT')).toEqual({ kind: 'patrol', route: ['down', 'right', 'up', 'left'] });
      const home = { x: 5, y: 5 };
      const go = (type: string, range: { x: number; y: number }, steps: number): string => {
        const m = npcMovementOf(type);
        if (m?.kind !== 'patrol') throw new Error(type);
        let state = { ...home, facing: 'down' as const, home };
        let leg = 0;
        let out = '';
        for (let i = 0; i < steps; i++) {
          const s = patrolStep(m.route, leg, state, range, free);
          leg = s.leg;
          out += s.direction[0];
          state = { ...state, x: state.x + (s.direction === 'left' ? -1 : s.direction === 'right' ? 1 : 0), y: state.y + (s.direction === 'up' ? -1 : s.direction === 'down' ? 1 : 0) };
        }
        return out;
      };
      expect(go('MOVEMENT_TYPE_WALK_SEQUENCE_DOWN_RIGHT_UP_LEFT', { x: 2, y: 1 }, 12)).toBe('drrulldrrull');
      expect(go('MOVEMENT_TYPE_WALK_SEQUENCE_UP_LEFT_RIGHT_DOWN', { x: 1, y: 2 }, 12)).toBe('uulrdduulrdd');
      // De un lado a otro: desde su sitio hasta el borde y vuelta.
      expect(go('MOVEMENT_TYPE_WALK_LEFT_AND_RIGHT', { x: 3, y: 1 }, 8)).toBe('lllrrrll');
    });

    it('recorrido: si algo le corta el paso, anda en el sitio', () => {
      expect(patrolStep(['up', 'down'], 0, { ...at, home: at }, { x: 1, y: 3 }, () => false)).toEqual({ direction: 'up', moves: false, leg: 0 });
    });

    it('quien imita al jugador va girado respecto a hacia donde miraba este al aparecer', () => {
      expect(copyDirection('up', 'up', 'left')).toBe('left');
      expect(copyDirection('down', 'up', 'left')).toBe('right');
      expect(copyDirection('left', 'up', 'up')).toBe('left');
      expect(copyDirection('right', 'up', 'up')).toBe('right');
      expect(copyDirection('up', 'down', 'down')).toBe('up');
    });

    it('un entrenador se vuelve hacia quien corre cerca, si mira hacia ese lado', () => {
      const look = npcMovementOf('MOVEMENT_TYPE_FACE_UP_AND_LEFT')!;
      expect(directionTowardsRunner(look, -3, 1)).toBe('left');
      expect(directionTowardsRunner(look, 1, 3)).toBe('up');
      expect(directionTowardsRunner(look, 3, -1)).toBe('up');
      expect(directionTowardsRunner(npcMovementOf('MOVEMENT_TYPE_LOOK_AROUND')!, 1, 3)).toBe('down');
      expect(directionTowardsRunner(npcMovementOf('MOVEMENT_TYPE_WANDER_AROUND')!, 1, 3)).toBeNull();
    });
  });
});

