import type { DomainEvent } from '../../events/DomainEvent';
import { isOnBike, type PlayerState } from '../../player/PlayerState';
import type { Direction } from '../../world/Direction';
import { ARROW_EXIT_DIRECTIONS, BEHAVIOR_SCRIPTS, Collision, LEDGE_DIRECTIONS, STAIR_WARP_DIRECTIONS, isDirectionBlocked, isSurfable, isUnderBridge, sideStairsLook, sideStairsStep, wildEncounterMethod, type BehaviorScripts, type TileBehavior } from '../../world/TileBehavior';
import { TilePosition } from '../../world/TilePosition';
import { isObjectVisible, type EncounterMethod, type EncounterTable, type MapEvent, type MapTile, type WorldMap } from '../../world/WorldMap';
import { DIRECTION_DELTA } from '../../world/Direction';
import { withBroadcast } from '../../radio/Radio';
import { attractedSlot, leadEncounterRate, lureActive, repelLevel, scaresAway, wildLevel, type EncounterContext } from '../../world/LeadPokemon';
import type { OverworldEngine, StepInput, StepOutcome, StepResult, TrainerSighting, WildEncounter } from '../OverworldEngine';
import type { RandomSource } from '../RandomSource';

/** Tope de la tasa de encuentro (MAX_ENCOUNTER_RATE en wild_encounter.c). */
const MAX_ENCOUNTER_RATE = 2880;

/** Fotogramas de un paso despacio (InitWalkSlow). */
const SLOW_STEP = 32;

/** Fotogramas de un paso en los escalones de roca (PlayerWalkSlowStairs, PlayerRunSlow y la bici con PlayerWalkFast). */
const STAIRS_STEP = { walk: 24, run: 16, bike: 8 } as const;

/** Comportamientos en los que un warp se activa aunque la celda sea sólida (se "entra" en ellos). */
const ENTERABLE_WARP: ReadonlySet<TileBehavior> = new Set(['door', 'stairs', 'warp_pad', 'teleport_warp', 'ash_warp', 'geyser_warp', 'spin_warp', 'up_escalator', 'down_escalator', 'floor_hole']);

/** Los que no se activan al pisarlos, sino empujando desde encima. */
const PUSHED_WARP: ReadonlySet<TileBehavior> = new Set<TileBehavior>(['arrow_warp', ...(Object.keys(ARROW_EXIT_DIRECTIONS) as TileBehavior[]), ...(Object.keys(STAIR_WARP_DIRECTIONS) as TileBehavior[])]);

const VERTICAL_RAIL: ReadonlySet<TileBehavior> = new Set(['vertical_rail', 'isolated_vertical_rail']);
const HORIZONTAL_RAIL: ReadonlySet<TileBehavior> = new Set(['horizontal_rail', 'isolated_horizontal_rail']);

/** CanBikeFaceDirOnMetatile: en un raíl solo se mira a lo largo del raíl. */
const canFaceOnRail = (behavior: TileBehavior, direction: Direction): boolean =>
  direction === 'left' || direction === 'right' ? !VERTICAL_RAIL.has(behavior) : !HORIZONTAL_RAIL.has(behavior);

/**
 * Casillas especiales de las bicis (bike.c): en bici no se entra en hierba alta ni donde no se
 * puede correr; los raíles solo con la Acrobática dando saltitos y a lo largo del raíl; la cuesta
 * con baches, solo con la Acrobática.
 */
const bikeCanEnter = (mode: string, behavior: TileBehavior, direction: Direction, hop: boolean, elevation: number): boolean => {
  const onBike = mode === 'mach_bike' || mode === 'acro_bike';
  if (onBike && (behavior === 'long_grass' || behavior === 'no_running' || behavior === 'hot_springs' || behavior.startsWith('log_'))) return false;
  // IsRunningDisallowedByMetatile: por los puentes de Arborada, solo por debajo (elevación impar).
  if (onBike && behavior === 'swaying_bridge' && elevation % 2 === 0) return false;
  if (VERTICAL_RAIL.has(behavior)) return mode === 'acro_bike' && hop && (direction === 'up' || direction === 'down');
  if (HORIZONTAL_RAIL.has(behavior)) return mode === 'acro_bike' && hop && (direction === 'left' || direction === 'right');
  if (behavior === 'bumpy_slope') return mode === 'acro_bike';
  return true;
};

/** Elevaciones 0 y 15 son "comodín": conectan con cualquier altura. */
export const elevationsCompatible = (from: number, to: number): boolean =>
  from === 0 || from === 15 || to === 0 || to === 15 || from === to;

/** La clase de encuentro salvaje de esa casilla, o `null` si no hay. */
const encounterMethodFor = (tile: MapTile, mode: 'surf' | 'underwater' | 'land'): EncounterMethod | null => wildEncounterMethod(tile.behavior, mode);

export interface GridOverworldOptions {
  /** Multiplicador de la tasa de encuentros (bici, flauta, habilidades...). 1 por defecto. */
  readonly encounterRateMultiplier?: number;
  /** Desactiva los encuentros (modo depuración). */
  readonly encountersEnabled?: boolean;
}

/**
 * Motor de cuadrícula: un paso = una celda. Replica las reglas de field_player_avatar.c
 * y wild_encounter.c que afectan a la jugabilidad (no a la presentación).
 */
export class GridOverworldEngine implements OverworldEngine {
  constructor(private readonly options: GridOverworldOptions = {}) {}

  /** Un paso en esa dirección: gira, choca, anda, salta o cambia de mapa, con lo que pasa al llegar. */
  step(input: StepInput, random: RandomSource): StepResult {
    const { map, direction } = input;
    // MovePlayerNotOnBike: nadando se va siempre deprisa (PlayerWalkFast) y buceando no se corre.
    const swim = input.player.data.movementMode;
    const running = !input.creep && (swim === 'surf' || (input.running && swim !== 'underwater'));
    // Paso forzado por la casilla: la duración y si se anima van en el evento.
    const forced = input.forced ? { frames: input.forced.frames, still: input.forced.still, ...(input.forced.spin ? { spin: true as const } : {}) } : input.creep ? { frames: SLOW_STEP } : {};
    let player = input.player;
    const from = player.position;
    const events: DomainEvent[] = [];

    const mode = player.data.movementMode;
    const onBike = isOnBike(mode);
    const speed = mode === 'mach_bike' ? input.bikeSpeed ?? 0 : 0;
    // En un raíl la bici no puede girarse de lado (CanBikeFaceDirOnMetatile).
    const standing = map.contains(from) ? map.tileAt(from).behavior : 'normal';
    if (onBike && player.facing !== direction && !canFaceOnRail(standing, direction)) return this.blocked(player, from, player.facing);

    // 1) Si mira hacia otro lado, primero gira en el sitio (como pulsar brevemente en el original).
    //    La Bici Carrera en marcha gira sin pararse, pero pierde velocidad (MachBikeTransition_TrySlowDown).
    const keepFacing = input.slide ? player.facing : null;
    if (input.slide) player = player.face(direction);
    //    Los pasos que obliga a dar la casilla giran y avanzan a la vez (DoForcedMovement).
    if (player.facing !== direction && !input.forced && !(mode === 'mach_bike' && speed > 0)) {
      player = player.face(direction);
      return { player, outcome: { kind: 'turned' }, encounter: null, events: [{ type: 'player.turned', facing: direction }], bikeSpeed: 0 };
    }
    const stepSpeed = player.facing !== direction ? Math.max(0, speed - 1) : speed;
    if (player.facing !== direction) player = player.face(direction);

    const target = from.step(direction);
    const fromTile = map.tileAt(from);

    // Alfombras de salida: empujar contra el borde o una pared estando encima activa el warp.
    const standingWarp = map.warpAt(from);
    const pushingOut = !map.contains(target) ? !map.connection(direction) : map.tileAt(target).collision !== Collision.Passable && !map.warpAt(target);
    if (standingWarp && ((fromTile.behavior === 'arrow_warp' && pushingOut) || STAIR_WARP_DIRECTIONS[fromTile.behavior] === direction || ARROW_EXIT_DIRECTIONS[fromTile.behavior] === direction)) {
      return {
        player,
        outcome: { kind: 'warp', destinationMap: standingWarp.destinationMap, destinationWarpId: standingWarp.destinationWarpId },
        encounter: null,
        events,
      };
    }

    // 2) Salir del mapa: conexión o bloqueo.
    if (!map.contains(target)) {
      const connection = map.connection(direction);
      if (!connection) return this.blocked(player, from, direction);
      const outcome: StepOutcome = { kind: 'connection', destinationMap: connection.mapId, direction, offset: connection.offset };
      events.push({ type: 'player.moved', from: from.toJSON(), to: target.toJSON(), facing: direction, running, ...forced });
      return { player, outcome, encounter: null, events };
    }

    const occupied = (pos: TilePosition): boolean => input.occupied.some((o) => o.equals(pos));
    // Escaleras de lado: se va a la casilla de al lado, una fila más arriba o más abajo.
    const ahead = map.tileAt(target);
    const stairs = sideStairsStep(fromTile.behavior, ahead.behavior, direction, ahead.collision !== Collision.Passable || occupied(target) || isDirectionBlocked(fromTile.behavior, ahead.behavior, direction)
      || (mode !== 'surf' && mode !== 'underwater' && !elevationsCompatible(fromTile.elevation, ahead.elevation)));
    if (stairs === 'blocked') return { ...this.blocked(player, from, direction), bikeSpeed: 0 };
    if (stairs && stairs.dy !== 0) {
      const slanted = TilePosition.of(target.x, target.y + stairs.dy);
      if (!map.contains(slanted) || occupied(slanted) || isSurfable(map.tileAt(slanted).behavior)) return { ...this.blocked(player, from, direction), bikeSpeed: 0 };
      player = player.moveTo(map.id, slanted, direction);
      events.push({ type: 'player.moved', from: from.toJSON(), to: slanted.toJSON(), facing: direction, running: running || onBike, ...forced });
      return this.afterMove(player, map, slanted, map.tileAt(slanted), events, { kind: 'moved' }, random, input.encounters);
    }
    const targetTile = ahead;

    // 3) Warp en la celda de destino (puertas: se activan al chocar con ellas; las alfombras, no).
    const warp = map.warpAt(target);
    if (warp && !PUSHED_WARP.has(targetTile.behavior) && (ENTERABLE_WARP.has(targetTile.behavior) || targetTile.collision === Collision.Passable)) {
      player = player.moveTo(map.id, target, direction);
      events.push({ type: 'player.moved', from: from.toJSON(), to: target.toJSON(), facing: direction, running, ...forced });
      return {
        player,
        outcome: { kind: 'warp', destinationMap: warp.destinationMap, destinationWarpId: warp.destinationWarpId },
        encounter: null,
        events,
      };
    }

    // 4) Bordillos: se comprueban antes que la colisión (en map.bin están marcados como sólidos).
    if (LEDGE_DIRECTIONS[targetTile.behavior] === direction) {
      const landing = target.step(direction);
      const landingTile = map.tileAt(landing);
      if (!map.contains(landing) || landingTile.collision !== Collision.Passable || occupied(landing)) {
        return this.blocked(player, from, direction);
      }
      player = player.moveTo(map.id, landing, direction);
      events.push({ type: 'player.jumped_ledge', from: from.toJSON(), to: landing.toJSON(), facing: direction });
      return this.afterMove(player, map, landing, landingTile, events, { kind: 'jumped_ledge' }, random);
    }

    // 5) Fuerza: el objeto empujable de delante avanza una casilla si la siguiente está libre.
    const pushable = input.pushable?.find((p) => p.at.equals(target));
    if (pushable) {
      const beyond = target.step(direction);
      const beyondTile = map.contains(beyond) ? map.tileAt(beyond) : null;
      const free = beyondTile !== null && beyondTile.collision === Collision.Passable && !isSurfable(beyondTile.behavior) && !occupied(beyond) && (!map.warpAt(beyond) || beyondTile.behavior === 'floor_hole') &&
        !isDirectionBlocked(targetTile.behavior, beyondTile.behavior, direction) &&
        elevationsCompatible(targetTile.elevation, beyondTile.elevation);
      if (!free) return this.blocked(player, from, direction);
      events.push({ type: 'object.pushed', localId: pushable.localId, from: target.toJSON(), to: beyond.toJSON(), direction });
      return { player, outcome: { kind: 'pushed', localId: pushable.localId, to: beyond }, encounter: null, events };
    }

    // 6) Colisiones: celda sólida, agua sin Surf, cascada hacia arriba (solo con Cascada), NPC o elevación.
    const surfing = mode === 'surf';
    //    Bajo un puente también hay agua, si el juego lo tiene así: la altura 15 es la que vale por encima y por debajo.
    const water = isSurfable(targetTile.behavior) || (surfing && input.surfUnderBridges === true && isUnderBridge(targetTile));
    // Bajar del agua: con Surf se salta a tierra de elevación 3 (CanStopSurfing de field_player_avatar.c).
    if (surfing && !water && targetTile.collision === Collision.Passable && !occupied(target) && targetTile.elevation === 3) {
      player = player.moveTo(map.id, target, direction).with({ movementMode: 'walk' });
      events.push({ type: 'player.surf_dismounted', from: from.toJSON(), to: target.toJSON(), facing: direction });
      return this.afterMove(player, map, target, targetTile, events, { kind: 'moved' }, random);
    }
    if (
      targetTile.collision !== Collision.Passable ||
      isDirectionBlocked(fromTile.behavior, targetTile.behavior, direction) ||
      (water && !surfing && mode !== 'underwater') ||
      (surfing && !water) ||
      (surfing && targetTile.behavior === 'waterfall' && direction === 'up') ||
      targetTile.behavior === 'whirlpool' ||
      occupied(target) ||
      (!surfing && mode !== 'underwater' && !elevationsCompatible(fromTile.elevation, targetTile.elevation)) ||
      !bikeCanEnter(mode, targetTile.behavior, direction, input.hop ?? false, fromTile.elevation)
    ) {
      return { ...this.blocked(player, from, direction), bikeSpeed: 0 };
    }

    // 7) Paso normal.
    player = player.moveTo(map.id, target, direction);
    // Subiendo cuenta el escalón que se deja y bajando el que se pisa.
    const onStairs = input.slowStairs && !surfing && mode !== 'underwater' && (direction === 'up' ? fromTile : direction === 'down' ? targetTile : null)?.behavior === 'rock_stairs';
    const slow = onStairs && !input.forced && !input.creep ? { frames: onBike ? STAIRS_STEP.bike : running ? STAIRS_STEP.run : STAIRS_STEP.walk } : input.singleBike && onBike ? { frames: 6 } : {};
    events.push({ type: 'player.moved', from: from.toJSON(), to: target.toJSON(), facing: direction, running: running || onBike, ...slow, ...forced });
    // Cuesta de barro (ForcedMovement_MuddySlope): solo se sube con la Bici Carrera a toda velocidad;
    // si no, se resbala hacia abajo hasta salir de ella.
    let at = target;
    let atTile = targetTile;
    if (targetTile.behavior === 'muddy_slope' && !(direction === 'up' && mode === 'mach_bike' && stepSpeed >= 2)) {
      let next = at.step('down');
      while (map.contains(next) && map.tileAt(at).behavior === 'muddy_slope' && map.tileAt(next).collision === Collision.Passable && !occupied(next)) {
        at = next;
        next = at.step('down');
      }
      if (!at.equals(target)) {
        atTile = map.tileAt(at);
        player = player.moveTo(map.id, at, direction);
        events.push({ type: 'player.slid', from: target.toJSON(), to: at.toJSON(), facing: direction });
      }
    }
    if (keepFacing) player = player.face(keepFacing);
    const result = this.afterMove(player, map, at, atTile, events, { kind: 'moved' }, random, input.encounters);
    return { ...result, bikeSpeed: mode === 'mach_bike' && at.equals(target) ? Math.min(onStairs ? 1 : 2, stepSpeed + 1) : 0 };
  }

  /** Lo que pasa al pulsar A mirando a esa casilla, o `null` si no hay nada. */
  interact(player: PlayerState, map: WorldMap, scripts: BehaviorScripts = BEHAVIOR_SCRIPTS): DomainEvent | null {
    let front = player.position.step(player.facing);
    // Junto a una escalera de lado, se habla con quien está en el escalón (GetInteractedObjectEventScript).
    if (map.contains(front) && map.contains(player.position)) {
      const dy = sideStairsLook(map.tileAt(player.position).behavior, map.tileAt(front).behavior, player.facing);
      const slanted = TilePosition.of(front.x, front.y + dy);
      if (dy !== 0 && map.contains(slanted) && map.eventsAt(slanted).some((e) => 'localId' in e && isObjectVisible(e, player))) front = slanted;
    }
    // Mostradores: se habla con quien está detrás.
    if (map.tileAt(front).behavior === 'counter') front = front.step(player.facing);
    for (const event of map.eventsAt(front).filter((e) => isObjectVisible(e, player))) {
      if ((event.kind === 'npc' || event.kind === 'trainer' || event.kind === 'item_ball') && event.scriptId) {
        return { type: 'script.triggered', mapId: map.id, scriptId: event.scriptId, source: 'interact', localId: event.localId };
      }
      if (event.kind === 'sign' && event.scriptId && (event.facing === undefined || event.facing === 'any' || event.facing === player.facing)) {
        return { type: 'script.triggered', mapId: map.id, scriptId: event.scriptId, source: 'sign' };
      }
      // Objeto escondido sin recoger (GetInteractedBackgroundEventScript).
      if (event.kind === 'hidden_item' && event.scriptId) {
        if (event.underfoot || player.hasFlag(event.flag)) return null;
        return { type: 'script.triggered', mapId: map.id, scriptId: event.scriptId, source: 'sign', hiddenItem: { item: event.item, quantity: event.quantity, flag: event.flag } };
      }
    }
    // Casillas con script propio (PC, televisión, estanterías, carteles de tienda…).
    const behavior = scripts[map.tileAt(front).behavior];
    if (behavior && (!behavior.facing || behavior.facing === player.facing)) {
      return { type: 'script.triggered', mapId: map.id, scriptId: behavior.script, source: 'sign' };
    }
    return null;
  }

  /** Disparador por coordenada activo en la casilla del jugador (p. ej. al llegar por una conexión). */
  coordScriptAt(player: PlayerState, map: WorldMap): string | null {
    for (const e of map.eventsAt(player.position)) {
      if (e.kind === 'coord_trigger' && this.conditionMet(player, e)) return e.scriptId;
    }
    return null;
  }

  /** Pone al jugador en la entrada por la que llega a un mapa. */
  arriveAtWarp(player: PlayerState, map: WorldMap, warpId: number): PlayerState {
    const warp = map.warpById(warpId) ?? map.data.warps[0];
    if (!warp) throw new Error(`El mapa ${map.id} no tiene warps (pedido ${warpId})`);
    const at = TilePosition.fromJSON(warp.at);
    // Al llegar por una puerta (animada o no: escaleras, entradas de cueva…) se sale una casilla
    // hacia abajo, mirando hacia fuera (Task_ExitDoor / Task_ExitNonAnimDoor de field_screen_effect.c).
    const tile = map.tileAt(at);
    // Task_ExitStairs y EscalatorWarpIn: se sale de espaldas a la escalera.
    const stair = STAIR_WARP_DIRECTIONS[tile.behavior];
    if (stair) return player.moveTo(map.id, at, stair === 'right' ? 'left' : 'right');
    if (tile.behavior === 'up_escalator' || tile.behavior === 'down_escalator') return player.moveTo(map.id, at, 'right');
    if (tile.behavior === 'door') {
      const front = at.step('down');
      if (map.tileAt(front).collision === Collision.Passable) return player.moveTo(map.id, front, 'down');
    }
    return player.moveTo(map.id, at, player.facing);
  }

  /** Pone al jugador en el borde del mapa vecino al que acaba de pasar. */
  arriveViaConnection(player: PlayerState, destination: WorldMap, direction: Direction, offset: number): PlayerState {
    const { x, y } = player.position;
    const { width, height } = destination.data;
    const entry =
      direction === 'down' ? TilePosition.of(x - offset, 0)
      : direction === 'up' ? TilePosition.of(x - offset, height - 1)
      : direction === 'right' ? TilePosition.of(0, y - offset)
      : TilePosition.of(width - 1, y - offset);
    return player.moveTo(destination.id, entry, direction);
  }

  // ---------------------------------------------------------------------------

  /** El primer entrenador que ve al jugador, o `null`. */
  findSpottingTrainer(player: PlayerState, map: WorldMap, isDefeated: (trainerId: string) => boolean): TrainerSighting | null {
    return this.findSpottingTrainers(player, map, isDefeated)[0] ?? null;
  }

  /** Los entrenadores que ven al jugador, el más cercano antes (CheckForTrainersWantingBattle). */
  findSpottingTrainers(player: PlayerState, map: WorldMap, isDefeated: (trainerId: string) => boolean): TrainerSighting[] {
    const found: TrainerSighting[] = [];
    const objects = map.data.events.filter((e) => (e.kind === 'npc' || e.kind === 'trainer' || e.kind === 'item_ball') && isObjectVisible(e, player));
    const occupied = (x: number, y: number): boolean => objects.some((o) => o.at.x === x && o.at.y === y);
    const target = player.position;
    for (const event of objects) {
      if (event.kind !== 'trainer' || !event.trainerId || !event.sightRange || isDefeated(event.trainerId)) continue;
      // GetTrainerApproachDistance: los normales miran a donde miran; los que ven en todas direcciones, en el orden
      // sur, norte, oeste, este.
      const directions: readonly Direction[] = event.seesAllDirections ? ['down', 'up', 'left', 'right'] : [event.facing];
      for (const direction of directions) {
        const { dx, dy } = DIRECTION_DELTA[direction];
        const ox = target.x - event.at.x;
        const oy = target.y - event.at.y;
        // El jugador debe estar justo en esa dirección, dentro del alcance.
        const distance = dx !== 0 ? ox * dx : oy * dy;
        const aligned = dx !== 0 ? oy === 0 : ox === 0;
        if (!aligned || distance < 1 || distance > event.sightRange) continue;
        let clear = true;
        for (let i = 1; i < distance && clear; i++) {
          const x = event.at.x + dx * i;
          const y = event.at.y + dy * i;
          const pos = TilePosition.of(x, y);
          clear = map.contains(pos) && map.tileAt(pos).collision === Collision.Passable && !occupied(x, y);
        }
        if (clear) {
          found.push({ trainer: { ...event, trainerId: event.trainerId }, distance, direction });
          break;
        }
      }
    }
    return found.sort((a, b) => a.trainer.localId - b.trainer.localId);
  }

  /** Un paso que no se puede dar: se queda mirando hacia allí. */
  private blocked(player: PlayerState, at: TilePosition, facing: Direction): StepResult {
    return { player, outcome: { kind: 'blocked' }, encounter: null, events: [{ type: 'player.blocked', at: at.toJSON(), facing }] };
  }

  /** Lo que pasa al pisar la casilla nueva: disparadores, entradas y encuentros. */
  private afterMove(
    initial: PlayerState,
    map: WorldMap,
    at: TilePosition,
    tile: MapTile,
    events: DomainEvent[],
    outcome: StepOutcome,
    random: RandomSource,
    context: EncounterContext = {},
  ): StepResult {
    let player = initial;
    // Disparadores por coordenada (coord_events) con condición de variable.
    for (const e of map.eventsAt(at)) {
      if (e.kind === 'coord_trigger' && this.conditionMet(player, e)) {
        events.push({ type: 'script.triggered', mapId: map.id, scriptId: e.scriptId, source: 'coord' });
        return { player, outcome, encounter: null, events };
      }
    }

    // Repelente: cuenta pasos.
    const repel = player.data.repelStepsLeft;
    if (repel > 0) player = player.with({ repelStepsLeft: repel - 1 });

    const method = this.options.encountersEnabled === false ? null : encounterMethodFor(tile, player.data.movementMode === 'surf' ? 'surf' : player.data.movementMode === 'underwater' ? 'underwater' : 'land');
    const allowed = method && !context.immune && !context.disabled && !(context.newTile && random.nextInt(100) >= 60);
    const encounter = method && allowed ? this.rollEncounter(player, map, method, random, { context }) : null;
    if (encounter) {
      events.push({
        type: 'encounter.triggered',
        mapId: map.id,
        method: encounter.method,
        speciesId: encounter.slot.speciesId,
        level: encounter.level,
      });
    }
    return { player, outcome, encounter, events };
  }

  /** ¿Tiene la variable el valor que pide el disparador? */
  private conditionMet(player: PlayerState, e: Extract<MapEvent, { kind: 'coord_trigger' }>): boolean {
    return !e.condition || player.getVar(e.condition.variable) === e.condition.value;
  }

  /** Sortea si sale un Pokémon salvaje y cuál (StandardWildEncounter). */
  rollEncounter(player: PlayerState, map: WorldMap, method: EncounterMethod, random: RandomSource, options: { readonly guaranteed?: boolean; readonly context?: EncounterContext } = {}): WildEncounter | null {
    // Sin ningún Pokémon que pueda luchar no hay encuentros (como al principio del juego).
    if (!player.firstAblePokemon()) return null;
    const context = options.context ?? {};
    const usual = map.encounterTable(method, context.time ?? null);
    if (!usual || usual.slots.length === 0) return null;
    // La radio puede cambiar algunos salvajes.
    const table = withBroadcast(usual, context.broadcast);

    // WildEncounterCheck: en bici, un 80 %; luego la flauta, el Amuleto y la habilidad del primero.
    const bike = isOnBike(player.data.movementMode) ? 0.8 : 1;
    const base = Math.floor(table.rate * 16 * bike * (this.options.encounterRateMultiplier ?? 1));
    const rate = Math.min(MAX_ENCOUNTER_RATE, leadEncounterRate(base, player, context));
    // Dulce Aroma y la pesca fuerzan el encuentro (sin tirar la tasa).
    if (!options.guaranteed && random.nextInt(MAX_ENCOUNTER_RATE) >= rate) return null;

    // Con un cebo, 2 de cada 10 veces se da la vuelta a la tabla (sale el hueco raro) y el nivel es uno más que el máximo de
    // esa especie en la tabla (ChooseWildMonIndex_*, ChooseWildMonLevel).
    const lure = lureActive(player);
    const picked = (): EncounterTable['slots'][number] | undefined => {
      const pick = pickSlot(table, random);
      if (!pick) return undefined;
      return lure && random.nextInt(10) < 2 ? table.slots[table.slots.length - 1 - pick.index] ?? pick.slot : pick.slot;
    };
    const slot = attractedSlot(player, table, method, context, random) ?? picked();
    if (!slot) return null;
    const level = lure
      ? Math.max(...table.slots.filter((s) => s.speciesId === slot.speciesId).map((s) => Math.max(s.minLevel, s.maxLevel))) + 1
      : wildLevel(player, slot.minLevel, slot.maxLevel, random);

    // El Repelente y las habilidades que espantan (WILD_CHECK_REPEL, WILD_CHECK_KEEN_EYE) no cuentan en los forzados.
    if (!options.guaranteed && (level < (repelLevel(player, context.rules) ?? 0) || scaresAway(player, level, random))) return null;
    return { method, slot, level };
  }
}

/** Selección ponderada de slot (los pesos de tierra suman 100: 20,20,10,10,10,10,5,5,4,4,1,1). */
export const pickSlot = (table: EncounterTable, random: RandomSource): { slot: EncounterTable['slots'][number]; index: number } | null => {
  const total = table.slots.reduce((acc, s) => acc + s.weight, 0);
  if (total <= 0) return null;
  let roll = random.nextInt(total);
  for (let index = 0; index < table.slots.length; index++) {
    const slot = table.slots[index];
    if (!slot) continue;
    if (roll < slot.weight) return { slot, index };
    roll -= slot.weight;
  }
  return null;
};

