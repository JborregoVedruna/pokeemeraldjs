import { copyDirection, decideIdleAction, directionTowardsRunner, idleDelays, patrolStep, type NpcMovement } from '../../domain/world/NpcMovement';
import { DIRECTION_DELTA, type Direction } from '../../domain/world/Direction';
import { elevationsCompatible } from '../../domain/services/impl/GridOverworldEngine';
import { Collision, isDirectionBlocked, isSurfable, isTallGrass } from '../../domain/world/TileBehavior';
import { TilePosition } from '../../domain/world/TilePosition';
import type { WorldMap } from '../../domain/world/WorldMap';
import type { MovementStep } from '../../domain/scripting/Movement';
import type { GameSession, MapObjectState } from '../session/GameSession';
import type { IClockPort } from '../ports/driven/IClockPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

/** ¿Se está animando de verdad? Si quien dibuja contesta al momento (pruebas), el recorrido sigue en el próximo latido. */
const isAnimated = async (step: Promise<void>): Promise<boolean> => {
  let done = false;
  const finished = step.then(() => {
    done = true;
  });
  for (let i = 0; i < 12 && !done; i++) await null;
  const animated = !done;
  await finished;
  return animated;
};
const NO_RANGE = { x: Infinity, y: Infinity } as const;

/** Lo que acaba de hacer el jugador, para quien lo imita. */
export interface PlayerStep {
  readonly direction: Direction;
  /** Casillas que se mueve (0: solo se gira o choca). */
  readonly distance: 0 | 1 | 2;
  readonly running: boolean;
}

/**
 * Latido del mundo: cada NPC con movimiento autónomo, cuando le toca, se gira
 * o da un paso (ObjectEventMovement de event_object_movement.c). El estado se
 * actualiza al momento y la animación va aparte, así el jugador no espera.
 */
export class UpdateWorldUseCase {
  /** Un entrenador que no para ha cambiado de sitio: hay que mirar si ve al jugador. */
  private trainerMoved = false;

  constructor(
    private readonly session: GameSession,
    private readonly random: IRandomPort,
    private readonly clock: IClockPort,
    private readonly presenter: IRendererPort,
    /** ¿Se mueve el mundo ahora (sin guiones, menús ni combates)? */
    private readonly canMove: () => boolean = () => true,
  ) {}

  /** Devuelve si algún entrenador ha cambiado de orientación o de sitio (puede haber visto al jugador). */
  execute(playerRuns = false): boolean {
    const map = this.session.currentMap;
    const player = this.session.player;
    if (!map || !player) return false;
    const now = this.clock.now();
    let trainerTurned = this.trainerMoved;
    this.trainerMoved = false;

    for (const [localId, obj] of this.session.objects) {
      const movement = obj.seeking ? ({ kind: 'rotate', clockwise: true } as const) : this.movementOf(obj);
      if (!movement || !obj.visible || this.session.buriedObjects.has(localId)) continue;
      if (movement.kind === 'copy') {
        obj.copiesFrom ??= player.facing;
        continue;
      }
      if (movement.kind === 'in_place') continue;
      if (movement.kind === 'patrol') {
        if (!obj.patrolling) void this.patrol(localId, obj, movement.route);
        continue;
      }
      const delays = idleDelays(movement);
      const next = (): number => now + (delays[this.random.nextInt(delays.length)] ?? 1000);
      if (obj.nextIdleAt === undefined) {
        obj.nextIdleAt = next();
        continue;
      }
      const runner = playerRuns ? this.towardsRunner(obj, movement, player.position) : null;
      if (now < obj.nextIdleAt && (!runner || runner === obj.facing)) continue;
      obj.nextIdleAt = next();
      const action = runner
        ? ({ kind: 'turn', facing: runner } as const)
        : decideIdleAction(movement, { x: obj.x, y: obj.y, facing: obj.facing, home: obj.event.at }, obj.event.range ?? NO_RANGE, this.random, (x, y) => this.isFree(map, obj, x, y));
      if (!action) continue;
      if (action.kind === 'turn') this.turn(localId, obj, action.facing);
      else void this.walk(localId, obj, action.direction, movement.kind === 'wander' && movement.slow ? 'slow' : 'normal');
      if (obj.event.kind === 'trainer') trainerTurned = true;
    }
    return trainerTurned;
  }

  /** Los que imitan al jugador dan su paso a la vez que él (gCopyPlayerMovementFuncs). */
  copyPlayer(step: PlayerStep): void {
    const map = this.session.currentMap;
    const player = this.session.player;
    if (!map || !player) return;
    for (const [localId, obj] of this.session.objects) {
      const movement = this.movementOf(obj);
      if (movement?.kind !== 'copy' || !obj.visible || this.session.buriedObjects.has(localId)) continue;
      const direction = copyDirection(movement.facing, (obj.copiesFrom ??= player.facing), step.direction);
      const { dx, dy } = DIRECTION_DELTA[direction];
      const x = obj.x + dx * step.distance;
      const y = obj.y + dy * step.distance;
      const range = obj.event.range ?? NO_RANGE;
      const at = TilePosition.of(x, y);
      const free = step.distance > 0 && Math.abs(x - obj.event.at.x) <= range.x && Math.abs(y - obj.event.at.y) <= range.y && this.isFree(map, obj, x, y)
        && (!movement.grass || isTallGrass(map.tileAt(at).behavior) || map.tileAt(at).behavior === 'long_grass');
      if (!free) this.turn(localId, obj, direction);
      else void this.walk(localId, obj, direction, step.running ? 'fast' : 'normal', step.distance === 2);
      if (obj.event.kind === 'trainer') this.trainerMoved = true;
    }
  }

  /** El que tiene ahora: el del mapa o el que le haya puesto un guion (null, ninguno). */
  private movementOf(obj: MapObjectState): NpcMovement | null {
    return obj.movement !== undefined ? obj.movement : obj.event.movement ?? null;
  }

  /** ObjectEventIsTrainerAndCloseToPlayer: dentro del cuadrado de su alcance. */
  private towardsRunner(obj: MapObjectState, movement: NpcMovement, player: TilePosition): Direction | null {
    const sight = obj.event.kind === 'trainer' ? obj.event.sightRange ?? 0 : 0;
    const dx = player.x - obj.x;
    const dy = player.y - obj.y;
    return sight > 0 && Math.abs(dx) <= sight && Math.abs(dy) <= sight ? directionTowardsRunner(movement, dx, dy) : null;
  }

  /** Gira a un personaje, si no miraba ya hacia allí. */
  private turn(localId: number, obj: MapObjectState, facing: Direction): void {
    if (obj.facing === facing) return;
    obj.facing = facing;
    void this.presenter.faceObject(localId, facing);
  }

  /** Hace andar o saltar a un personaje una casilla. */
  private walk(localId: number, obj: MapObjectState, direction: Direction, speed: 'slow' | 'normal' | 'fast', jump = false): Promise<void> {
    const { dx, dy } = DIRECTION_DELTA[direction];
    const distance = jump ? 2 : 1;
    obj.x += dx * distance;
    obj.y += dy * distance;
    obj.facing = direction;
    const step: MovementStep = jump ? { kind: 'jump', direction, distance: 2 } : { kind: 'walk', direction, speed };
    return this.presenter.moveObject(localId, [step]);
  }

  /** Quien no para enlaza un paso con otro mientras el mundo se mueva; si se corta, el siguiente latido lo pone en marcha. */
  private async patrol(localId: number, obj: MapObjectState, route: readonly Direction[]): Promise<void> {
    obj.patrolling = true;
    try {
      while (this.canMove() && obj.visible && this.session.objects.get(localId) === obj && this.movementOf(obj)?.kind === 'patrol') {
        const map = this.session.currentMap;
        if (!map) return;
        const step = patrolStep(route, obj.leg ?? 0, { x: obj.x, y: obj.y, facing: obj.facing, home: obj.event.at }, obj.event.range ?? NO_RANGE, (x, y) => this.isFree(map, obj, x, y));
        obj.leg = step.leg;
        if (obj.event.kind === 'trainer') this.trainerMoved = true;
        if (!step.moves) obj.facing = step.direction;
        const shown = step.moves ? this.walk(localId, obj, step.direction, 'normal') : this.presenter.moveObject(localId, [{ kind: 'walk_in_place', direction: step.direction, speed: 'normal' }]);
        if (!(await isAnimated(shown))) return;
      }
    } finally {
      obj.patrolling = false;
    }
  }

  /** GetCollisionAtCoords: sólida, por un lado cerrado, a otra altura (así no entran en el agua) u ocupada. */
  private isFree(map: WorldMap, obj: MapObjectState, x: number, y: number): boolean {
    const pos = TilePosition.of(x, y);
    const player = this.session.player;
    if (!player || !map.contains(pos)) return false;
    // En su cercado no mira el suelo, solo si hay alguien.
    const { pen } = obj.event;
    if (pen) return x >= pen.left && x <= pen.right && y >= pen.top && y <= pen.bottom && !this.isTaken(obj, x, y);
    const tile = map.tileAt(pos);
    const here = map.tileAt(TilePosition.of(obj.x, obj.y));
    if (tile.collision !== Collision.Passable || !elevationsCompatible(here.elevation, tile.elevation) || (isSurfable(tile.behavior) && !isSurfable(here.behavior))) return false;
    if (isDirectionBlocked(here.behavior, tile.behavior, x > obj.x ? 'right' : x < obj.x ? 'left' : y > obj.y ? 'down' : 'up')) return false;
    if (map.warpAt(pos)) return false;
    return !(player.position.x === x && player.position.y === y) && !this.isTaken(obj, x, y);
  }

  /** ¿Hay otro personaje en esa casilla? */
  private isTaken(obj: MapObjectState, x: number, y: number): boolean {
    for (const other of this.session.objects.values()) if (other !== obj && other.visible && other.x === x && other.y === y) return true;
    return false;
  }
}
