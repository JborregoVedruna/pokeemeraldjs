import { describe, expect, it } from 'vitest';
import { Doors } from '../src/application/world/Doors';
import type { GameSession } from '../src/application/session/GameSession';
import type { DoorLook, DoorView, IScriptPresenterPort } from '../src/application/ports/driven/IScriptPresenterPort';
import { WorldMap, type DoorArt, type WorldMapData } from '../src/domain/world/WorldMap';
import { MapId, playerAt } from './playerAt';

/** Las puertas que se abren al pasar (field_door.c). */
const ART: DoorArt = { image: 'doors/a.png', sound: 'se_a', width: 1, height: 2 };
/** Un mapa de 3×3 con una puerta (metatile 7) en 1,0 y una boca de cueva (8) en 2,0. */
const world = (over: Partial<WorldMapData> = {}): WorldMap => new WorldMap({
  id: 'Here', name: 'Here', width: 3, height: 3,
  tiles: Array.from({ length: 9 }, (_, i) => ({ collision: 0, elevation: 3, behavior: i === 1 || i === 2 ? 'door' : 'normal' })),
  metatileIds: [0, 7, 8, 0, 0, 0, 0, 0, 0], doors: { 7: ART },
  warps: [{ at: { x: 1, y: 0 }, destinationMap: 'There', destinationWarpId: 0 }, { at: { x: 2, y: 0 }, destinationMap: 'There', destinationWarpId: 1 }],
  connections: [], encounters: [], events: [], music: null, weather: null, tiledAsset: 'maps/Here.tmj', ...over,
} as unknown as WorldMapData);

/** El jugador en una casilla, mirando a un lado. */
const standing = (x: number, y: number, facing: string) => playerAt(MapId('Here'), { location: { mapId: 'Here', position: { x, y }, facing } });

/** Las puertas con una pantalla y un audio que apuntan lo que se les pide. */
const kit = (map = world(), draws = true) => {
  const log: string[] = [];
  const tileOverrides = new Map<string, { metatile: number }>();
  const screen = {
    moveObject: async (_: unknown, steps: readonly { kind: string; visible?: boolean; direction?: string }[]) => void log.push(...steps.map((s) => (s.kind === 'visibility' ? `ve:${s.visible}` : `${s.kind}:${s.direction}`))),
    ...(draws ? { drawDoor: async (d: DoorView, look: DoorLook) => void log.push(`${look}@${d.x},${d.y}`) } : {}),
  };
  const doors = new Doors({ currentMap: map, tileOverrides } as unknown as GameSession, screen as unknown as IScriptPresenterPort, { playSound: (id: string) => void log.push(id) });
  return { doors, log, map, tileOverrides };
};

describe('puertas', () => {
  it('al entrar suena, se abre, pasa el jugador y se cierra detrás', async () => {
    const { doors, log, map } = kit();
    await doors.enter(map, 1, 0, async () => void log.push('pasa'));
    expect(log).toEqual(['se_a', 'open@1,0', 'pasa', 've:false', 'close@1,0']);
  });

  it('si no es de las que se abren, o la pantalla no las dibuja, solo pasa', async () => {
    const cave = kit();
    await cave.doors.enter(cave.map, 2, 0, async () => void cave.log.push('pasa'));
    const plain = kit(world(), false);
    await plain.doors.enter(plain.map, 1, 0, async () => void plain.log.push('pasa'));
    expect([cave.log, plain.log]).toEqual([['pasa'], ['pasa']]);
  });

  it('al salir, el jugador aparece dentro con la puerta abierta, sale y se cierra sin sonar', async () => {
    const { doors, log, map } = kit();
    const out = doors.arrival(map, standing(1, 1, 'down'))!;
    expect(out.inside.position.toJSON()).toEqual({ x: 1, y: 0 });
    await out.hide();
    await out.comeOut();
    expect(log).toEqual(['ve:false', 'opened@1,0', 've:true', 'walk:down', 'close@1,0']);
  });

  it('por una boca de cueva sale igual, sin puerta; y en lo demás no ha llegado por una', async () => {
    const { doors, log, map } = kit();
    const out = doors.arrival(map, standing(2, 1, 'down'))!;
    await out.hide();
    await out.comeOut();
    expect(log).toEqual(['ve:false', 've:true', 'walk:down']);
    // Mirando a otro lado, lejos de una puerta, en el borde o ante una puerta que no lleva a ningún sitio.
    expect(doors.arrival(map, standing(1, 1, 'left'))).toBeNull();
    expect(doors.arrival(map, standing(1, 2, 'down'))).toBeNull();
    expect(doors.arrival(map, standing(1, 0, 'down'))).toBeNull();
    expect(doors.arrival(world({ warps: [] }), standing(1, 1, 'down'))).toBeNull();
  });

  it('un guion las mueve de una en una, con sonido si lo pide, y cuenta las que ha puesto él', async () => {
    const { doors, log, tileOverrides } = kit();
    tileOverrides.set('0,1', { metatile: 7 });
    void doors.move(1, 0, 'open', true);
    void doors.move(0, 1, 'closed');
    await doors.wait();
    // Donde no hay puerta, o fuera del mapa, nada.
    await doors.move(1, 1, 'open', true);
    await doors.move(9, 9, 'open', true);
    expect(log).toEqual(['se_a', 'open@1,0', 'closed@0,1']);
  });
});
