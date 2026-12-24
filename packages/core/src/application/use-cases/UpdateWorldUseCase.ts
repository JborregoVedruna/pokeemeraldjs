import { decideIdleAction, IDLE_DELAYS_MS } from '../../domain/world/NpcMovement';
import { Collision, isDirectionBlocked } from '../../domain/world/TileBehavior';
import { TilePosition } from '../../domain/world/TilePosition';
import type { GameSession } from '../session/GameSession';
import type { IClockPort } from '../ports/driven/IClockPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

/**
 * Latido del mundo: cada NPC con movimiento autónomo, cuando le toca, se gira
 * o da un paso (ObjectEventMovement de event_object_movement.c). El estado se
 * actualiza al momento y la animación va aparte, así el jugador no espera.
 */
export class UpdateWorldUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly random: IRandomPort,
    private readonly clock: IClockPort,
    private readonly presenter: IRendererPort,
  ) {}

  /** Devuelve si algún entrenador ha cambiado de orientación (puede haber visto al jugador). */
  execute(): boolean {
    const map = this.session.currentMap;
    const player = this.session.player;
    if (!map || !player) return false;
    const now = this.clock.now();
    let trainerTurned = false;
    const delay = () => IDLE_DELAYS_MS[this.random.nextInt(IDLE_DELAYS_MS.length)] ?? 1000;

    for (const [localId, obj] of this.session.objects) {
      const movement = obj.seeking ? ({ kind: 'rotate', clockwise: true } as const) : obj.event.movement;
      if (!movement || !obj.visible) continue;
      if (obj.nextIdleAt === undefined) {
        obj.nextIdleAt = now + delay();
        continue;
      }
      if (now < obj.nextIdleAt) continue;
      obj.nextIdleAt = now + delay();

      const isFree = (x: number, y: number): boolean => {
        const pos = TilePosition.of(x, y);
        if (!map.contains(pos)) return false;
        const tile = map.tileAt(pos);
        if (tile.collision !== Collision.Passable || tile.behavior === 'deep_water' || tile.behavior === 'pond_water' || tile.behavior === 'waterfall') return false;
        if (isDirectionBlocked(map.tileAt(TilePosition.of(obj.x, obj.y)).behavior, tile.behavior, x > obj.x ? 'right' : x < obj.x ? 'left' : y > obj.y ? 'down' : 'up')) return false;
        if (map.warpAt(pos)) return false;
        if (player.position.x === x && player.position.y === y) return false;
        for (const other of this.session.objects.values()) {
          if (other !== obj && other.visible && other.x === x && other.y === y) return false;
        }
        return true;
      };
      const action = decideIdleAction(movement, { x: obj.x, y: obj.y, facing: obj.facing, home: obj.event.at }, obj.event.range ?? { x: 0, y: 0 }, this.random, isFree);
      if (!action) continue;
      if (action.kind === 'turn') {
        obj.facing = action.facing;
        if (obj.event.kind === 'trainer') trainerTurned = true;
        void this.presenter.faceObject(localId, action.facing);
      } else {
        const step = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[action.direction];
        obj.x += step[0] ?? 0;
        obj.y += step[1] ?? 0;
        obj.facing = action.direction;
        if (obj.event.kind === 'trainer') trainerTurned = true;
        void this.presenter.moveObject(localId, [{ kind: 'walk', direction: action.direction, speed: 'normal' }]);
      }
    }
    return trainerTurned;
  }
}
