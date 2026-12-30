import { friendshipContext } from '../pokemon/friendshipContext';
import { fieldGen } from '../../domain/config/FieldRules';
import { Doors } from '../world/Doors';
import { checkRotatingGates, rotateOrientation } from '../../domain/world/RotatingGates';
import { radioEffect } from '../../domain/radio/Radio';
import { fluteOf, leadPokemon, type EncounterContext } from '../../domain/world/LeadPokemon';
import { adjustFriendship } from '../../domain/pokemon/Friendship';
import type { PlayerState } from '../../domain/player/PlayerState';
import { ok, err, domainError, type Result } from '../../shared/Result';
import type { Direction } from '../../domain/world/Direction';
import type { OverworldEngine, WildEncounter } from '../../domain/services/OverworldEngine';
import type { DomainEvent } from '../../domain/events/DomainEvent';
import { isObjectVisible, type MapId, type MapObjectEvent, type WorldMap } from '../../domain/world/WorldMap';
import { TilePosition } from '../../domain/world/TilePosition';
import { BEHAVIOR_SCRIPTS, Collision, SIGNPOSTS, type TileBehavior } from '../../domain/world/TileBehavior';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import type { WarpEffect } from '../ports/driven/IScriptPresenterPort';
import { NO_MAP_SCRIPTS, type MapLifecycle } from '../scripting/MapLifecycle';
import { feature, featureOn } from '../../domain/config/Features';
import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import { isOutdoorMapType } from '../../domain/world/RegionMap';
import type { IAudioPort } from '../ports/driven/IAudioPort';

export interface MovePlayerInput {
  readonly direction: Direction;
  readonly running: boolean;
  readonly hop?: boolean;
  readonly slide?: boolean;
  /** Despacio (PlayerWalkSlow), buscando con el DexNav. */
  readonly creep?: boolean;
  /** Los escalones de roca se suben y bajan más despacio. */
  readonly slowStairs?: boolean;
  /** Paso forzado por la casilla (corriente, hielo…). */
  readonly forced?: { readonly frames: number; readonly still: boolean; readonly spin?: true };
}

export interface MovePlayerOutput {
  readonly encounter: WildEncounter | null;
  /** Script de disparador por coordenada pisado en este paso. */
  readonly script: string | null;
  /** Se ha entrado en otro mapa (para lanzar sus scripts de entrada). */
  readonly enteredMap: 'warp' | 'connection' | null;
}

/** Pasos sin encuentros al llegar a un mapa o acabar un combate. */
const WILD_IMMUNITY_STEPS = 4;

/** Cómo se sale por cada casilla y cómo se llega a ella (las escaleras y las mecánicas, por la casilla de llegada). */
const LEAVE_EFFECTS: Partial<Record<TileBehavior, WarpEffect>> = {
  ash_warp: 'ash', geyser_warp: 'geyser', floor_hole: 'hole', spin_warp: 'spin', up_escalator: 'escalator_up', down_escalator: 'escalator_down',
  stairs_up_right: 'stairs_up_right', stairs_up_left: 'stairs_up_left', stairs_down_right: 'stairs_down_right', stairs_down_left: 'stairs_down_left',
};
/** El de llegada: por la escalera mecánica que baja se llega subiendo. */
const ARRIVE_EFFECTS: Partial<Record<TileBehavior, WarpEffect>> = {
  up_escalator: 'escalator_down', down_escalator: 'escalator_up',
  stairs_up_right: 'stairs_up_right', stairs_up_left: 'stairs_up_left', stairs_down_right: 'stairs_down_right', stairs_down_left: 'stairs_down_left',
};
/** Los que se ven a la vez que el mapa vuelve de negro. */
const DURING_FADE: ReadonlySet<WarpEffect> = new Set<WarpEffect>(['escalator_up', 'escalator_down', 'stairs_up_right', 'stairs_up_left', 'stairs_down_right', 'stairs_down_left']);

/** Mueve al jugador un paso y hace lo que pase al darlo. */
export class MovePlayerUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly overworld: OverworldEngine,
    private readonly data: IDataRepositoryPort,
    private readonly random: IRandomPort,
    private readonly events: IEventPublisherPort,
    private readonly renderer: IRendererPort,
    private readonly lifecycle: MapLifecycle = NO_MAP_SCRIPTS,
    private readonly audio: IAudioPort | null = null,
  ) {
    this.doors = new Doors(session, renderer, audio);
  }

  private readonly doors: Doors;

  private config: GameConfig | null = null;

  /** Cuenta el paso; cada 128, la amistad del equipo puede subir (UpdateFriendshipStepCounter, 50 %). */
  private async walked(player: PlayerState): Promise<PlayerState> {
    const next = player.incrementStat('steps');
    const uid = player.data.party[0]?.uid ?? null;
    const before = this.session.leaderSteps;
    this.session.leaderSteps = { uid, count: before.uid === uid ? Math.min(0xffff, before.count + 1) : 1 };
    if (next.stat('steps') % 128 !== 0) return next;
    const where = await friendshipContext(this.session, this.data);
    const party = next.data.party.map((p) => (this.random.nextInt(2) === 0 ? adjustFriendship(p, 'walking', where) : p));
    return next.with({ party });
  }

  /** Lo que miran los encuentros salvajes en este paso (CheckStandardWildEncounter). */
  private async encounterContext(player: PlayerState, map: WorldMap, direction: Direction): Promise<EncounterContext> {
    const lead = leadPokemon(player);
    const [species, held] = await Promise.all([
      this.data.getAllSpecies().catch(() => null),
      lead?.heldItemId ? this.data.getItem(lead.heldItemId as never).catch(() => null) : null,
    ]);
    const onAir = radioEffect(this.config?.radio, this.session.radioSong);
    const behavior = (at: TilePosition) => (map.contains(at) ? map.tileAt(at).behavior : null);
    return {
      ...(this.config ? { rules: this.config } : {}),
      immune: this.session.wildImmunitySteps < WILD_IMMUNITY_STEPS,
      time: this.session.encounterTime,
      disabled: !feature(this.config, 'encounters.random') || featureOn(this.config, 'encounters.disabledFlag', player),
      newTile: behavior(player.position) !== behavior(player.position.step(direction)),
      // La marcha y la nana de la radio hacen lo mismo que las flautas, y mandan sobre ellas.
      flute: onAir?.rate ?? fluteOf(player, this.config?.field.fluteFlags),
      broadcast: onAir?.broadcast ?? null,
      weather: this.session.weather,
      leadHoldEffect: held?.holdEffect ?? null,
      ...(species ? { typesOf: (id: string) => species.get(id as never)?.types ?? [] } : {}),
    };
  }

  /** Da un paso: lo calcula, lo enseña y cambia de mapa si toca. Falla si no se está en el mapa. */
  async execute(input: MovePlayerInput): Promise<Result<MovePlayerOutput>> {
    if (this.session.mode !== 'overworld') {
      return err(domainError('overworld.not_active', 'El jugador no está en el mapa'));
    }
    const player = this.session.requirePlayer();
    // Mapa con los objetos en su estado actual (los scripts los mueven, ocultan…).
    const map = this.session.effectiveMap();
    const objects = map.data.events.filter((e): e is MapObjectEvent => (e.kind === 'npc' || e.kind === 'trainer' || e.kind === 'item_ball') && isObjectVisible(e, player));
    // Quien sigue al jugador no le corta el paso (GetObjectObjectCollidesWith).
    const occupied = objects.filter((e) => !e.follower).map((e) => TilePosition.fromJSON(e.at));
    // TrySetUpWalkIntoSignpostScript: andar hacia arriba contra un cartel lo lee.
    const ahead = player.position.step('up');
    if (input.direction === 'up' && player.facing === 'up' && !input.forced && map.contains(ahead) && SIGNPOSTS.has(map.tileAt(ahead).behavior)) {
      this.config ??= await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
      const behavior = map.tileAt(ahead).behavior;
      const sign = map.eventsAt(ahead).find((e) => e.kind === 'sign');
      const script = behavior === 'signpost' ? (sign?.kind === 'sign' ? sign.scriptId : null) : (this.config.field.behaviorScripts ?? BEHAVIOR_SCRIPTS)[behavior]?.script ?? null;
      if (script) {
        this.session.readingSign = true;
        return ok({ encounter: null, script, enteredMap: null });
      }
    }
    // Con Fuerza activa, las rocas empujables se mueven al chocar con ellas.
    this.config ??= await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const field = this.config.field;
    const pushable = field.strengthFlag && player.hasFlag(field.strengthFlag)
      ? objects.filter((e) => e.kind === 'npc' && field.pushableGraphics.includes(e.graphicsId)).map((e) => ({ localId: e.localId, at: TilePosition.fromJSON(e.at) }))
      : [];

    // Puertas giratorias (CheckForRotatingGatePuzzleCollision): al empujar un brazo la puerta gira y se pasa; si no
    // puede girar, la casilla está bloqueada. Solo al andar en la dirección a la que ya se mira.
    const gates = this.session.rotatingGates;
    const gateCfg = this.config.rotatingGates;
    const puzzle = gates && gateCfg ? gateCfg.puzzles[gates.mapId] : undefined;
    if (gates && gateCfg && puzzle && gates.mapId === map.id && player.facing === input.direction) {
      const dest = player.position.step(input.direction);
      const blockedAt = (x: number, y: number): boolean => {
        const pos = TilePosition.of(x, y);
        return !map.contains(pos) || map.tileAt(pos).collision === Collision.Blocked;
      };
      const check = checkRotatingGates(gateCfg, puzzle, gates.orientations, input.direction, dest.x, dest.y, blockedAt);
      if (check.kind === 'blocked') occupied.push(dest);
      else if (check.kind === 'rotate') {
        gates.orientations[check.gate] = rotateOrientation(gates.orientations[check.gate] ?? 0, check.rotation);
        if (gateCfg.sound) this.audio?.playSound(gateCfg.sound);
        void this.renderer.rotateGate(check.gate, check.rotation, input.running || player.data.movementMode !== 'walk');
      }
    }

    const result = this.overworld.step(
      // IsRunningDisallowed: en la 3.ª generación, bajo techo no se corre.
      { player, map, direction: input.direction, running: input.running && (map.data.allowRunning !== false || fieldGen(this.config, 'runningIndoors') !== 3), occupied, pushable, bikeSpeed: this.session.bikeSpeed, hop: input.hop ?? input.running, slide: input.slide ?? false, ...(input.creep ? { creep: true } : {}), ...(input.slowStairs ? { slowStairs: true } : {}), ...(field.singleBike ? { singleBike: true } : {}), ...(field.surfUnderBridges ? { surfUnderBridges: true } : {}), ...(input.forced ? { forced: input.forced } : {}), encounters: await this.encounterContext(player, map, input.direction) },
      this.random,
    );
    this.session.bikeSpeed = result.bikeSpeed ?? 0;
    // Reto del Camino Bici: cada choque cuenta (Bike_TryAdvanceCyclingRoadCollisions, hasta 100).
    const challenge = this.session.cyclingChallenge;
    if (challenge && result.outcome.kind === 'blocked' && challenge.collisions < 100) challenge.collisions++;

    const outcome = result.outcome;
    this.session.playerRuns = input.running && !input.creep && player.data.movementMode === 'walk';
    const pace = { ...(input.creep ? { creeping: true } : {}), running: input.running || player.data.movementMode !== 'walk', ...(input.forced ? { forced: true } : {}) };
    if (input.forced?.spin && field.warpSounds && outcome.kind !== 'blocked') this.audio?.playSound(field.warpSounds.spinTile);
    if (result.encounter) this.session.wildImmunitySteps = 0;
    else if (outcome.kind === 'moved' || outcome.kind === 'jumped_ledge') this.session.wildImmunitySteps++;
    if (outcome.kind === 'pushed') {
      const state = this.session.objects.get(outcome.localId);
      if (state) {
        state.x = outcome.to.x;
        state.y = outcome.to.y;
      }
      if (field.pushSound) this.audio?.playSound(field.pushSound);
      this.events.publishAll(result.events);
      await this.renderer.playSequence(result.events);
      const under = map.tileAt(outcome.to).behavior;
      // HandleBoulderFallThroughHole: cae al piso de abajo, donde la flag que lleva deja de esconderla.
      if (under === 'floor_hole' && state) {
        if (field.warpSounds) this.audio?.playSound(field.warpSounds.fall);
        state.visible = false;
        this.session.player = state.event.revealFlag ? this.session.requirePlayer().clearFlag(state.event.revealFlag) : this.session.requirePlayer();
        await this.renderer.moveObject(outcome.localId, [{ kind: 'visibility', visible: false }]);
      }
      // HandleBoulderActivateVictoryRoadSwitch: el botón lanza el script de su casilla.
      const button = under === 'strength_button' ? map.eventsAt(outcome.to).find((e) => e.kind === 'coord_trigger') : undefined;
      return ok({ encounter: null, script: button?.kind === 'coord_trigger' ? button.scriptId : null, enteredMap: null });
    }
    if (outcome.kind === 'warp' || outcome.kind === 'connection') {
      // Si el mapa de destino aún no está exportado, el paso se trata como un choque.
      let next: WorldMap;
      const bump = async (): Promise<Result<MovePlayerOutput>> => {
        const blocked: DomainEvent = { type: 'player.blocked', at: player.position.toJSON(), facing: input.direction };
        this.session.player = player.face(input.direction);
        this.events.publish(blocked);
        await this.renderer.play(blocked);
        return ok({ encounter: null, script: null, enteredMap: null });
      };
      // MAP_DYNAMIC: el destino lo ha puesto un script (setdynamicwarp).
      const dynamic = outcome.kind === 'warp' && outcome.destinationMap === ('MAP_DYNAMIC' as MapId) ? player.data.dynamicWarp ?? null : null;
      try {
        next = await this.data.getMap(dynamic ? (dynamic.mapConstant as MapId) : outcome.destinationMap);
      } catch {
        this.events.publish({ type: 'game.error', code: 'map.unavailable', message: `El mapa ${outcome.destinationMap} todavía no está disponible` });
        return bump();
      }
      // Al cruzar a un mapa conectado, la casilla de llegada debe ser transitable (en el
      // original el mapa vecino se comporta como parte del mismo: no se atraviesan sus muros).
      if (outcome.kind === 'connection') {
        const landing = this.overworld.arriveViaConnection(result.player, next, outcome.direction, outcome.offset).position;
        if (!next.contains(landing) || next.tileAt(landing).collision !== Collision.Passable) return bump();
      }
      this.session.player = result.player;
      if (outcome.kind === 'warp') this.session.lastWarpFrom = map.id;
      this.session.rememberOutdoor();
      // Al entrar desde el exterior a un interior o cueva se apunta la salida (SetEscapeWarp: una casilla por debajo).
      if (outcome.kind === 'warp' && isOutdoorMapType(map.data.mapType) && !isOutdoorMapType(next.data.mapType)) {
        const at = result.player.position;
        this.session.player = result.player.with({ escape: { mapId: map.id, x: at.x, y: at.y + 1 } });
      }
      this.events.publishAll(result.events);
      const crossing = result.events.find((e) => e.type === 'player.moved');
      /** El paso, en pantalla. */
      const walk = (): Promise<unknown> => Promise.all([
        this.renderer.playSequence(result.events),
        crossing?.type === 'player.moved' && outcome.kind === 'connection' ? this.lifecycle.duringStep?.(crossing.from, crossing.to, pace) : undefined,
      ]);
      // Una puerta se abre antes de pasar y se cierra detrás (Task_DoDoorWarp).
      if (outcome.kind === 'warp' && crossing?.type === 'player.moved') await this.doors.enter(map, crossing.to.x, crossing.to.y, walk);
      else await walk();
      this.session.crossing = outcome.kind === 'connection' ? outcome.direction : null;

      const arrived = dynamic && dynamic.x !== null && dynamic.y !== null
        ? this.session.requirePlayer().moveTo(next.id, TilePosition.of(dynamic.x, dynamic.y), this.session.requirePlayer().facing)
        : outcome.kind === 'warp'
        ? this.overworld.arriveAtWarp(this.session.requirePlayer(), next, dynamic?.warpId ?? outcome.destinationWarpId)
        : this.overworld.arriveViaConnection(this.session.requirePlayer(), next, outcome.direction, outcome.offset);
      this.session.player = arrived;
      const left = crossing?.type === 'player.moved' ? crossing.to : null;
      this.session.crossingShift = outcome.kind === 'connection' && left ? { dx: arrived.position.x - left.x, dy: arrived.position.y - left.y } : null;
      // Baldosa de teletransporte (DoMossdeepGymWarp): el mapa vuelve con los objetos como estaban, y con sus sonidos.
      const teleport = outcome.kind === 'warp' && map.contains(result.player.position) && map.tileAt(result.player.position).behavior === 'teleport_warp'
        ? field.teleportWarp ?? { enterSound: '', exitSound: '' }
        : null;
      if (teleport) {
        this.session.keepObjectsFor = next.id;
        if (teleport.enterSound) this.audio?.playSound(teleport.enterSound);
      }
      // Las arenas de Lavaridge, los agujeros, las escaleras…: cómo se va y cómo se llega.
      const leaving = outcome.kind === 'warp' && map.contains(result.player.position) ? LEAVE_EFFECTS[map.tileAt(result.player.position).behavior] ?? null : null;
      const landing = outcome.kind === 'warp' && next.contains(arrived.position) ? ARRIVE_EFFECTS[next.tileAt(arrived.position).behavior] ?? null : null;
      const effect = landing ?? (leaving && !DURING_FADE.has(leaving) ? leaving : null);
      if (outcome.kind === 'warp') {
        const stop = leaving === 'escalator_up' || leaving === 'escalator_down' ? await this.lifecycle.rideEscalator?.(leaving === 'escalator_up') : undefined;
        if (leaving) await this.renderer.playWarpEffect?.(leaving, 'out');
        this.lifecycle.leaveMusic?.(next, arrived);
        await this.renderer.fadeOut(250);
        await stop?.();
      }
      const effective = await this.lifecycle.prepareMap(next);
      const door = arrived.position.step('up');
      if (outcome.kind === 'warp' && next.contains(door) && next.tileAt(door).behavior === 'door' && next.warpAt(door)) this.lifecycle.cameThroughDoor?.(door.toJSON());
      if (teleport?.exitSound) this.audio?.playSound(teleport.exitSound);
      // Si llega por una puerta que se abre, sale de dentro cuando ya se ve el mapa (Task_ExitDoor).
      const out = outcome.kind === 'warp' && !effect ? this.doors.arrival(next, this.session.requirePlayer()) : null;
      await this.renderer.showMap(effective, out?.inside ?? this.session.requirePlayer());
      await out?.hide();
      if (effect && this.renderer.playWarpEffect) await this.renderer.moveObject('player', [{ kind: 'visibility', visible: false }]);
      const previewed = outcome.kind === 'warp' && ((await this.lifecycle.previewMap?.(next, map.data.regionMapSection ?? null)) ?? false);
      if (outcome.kind === 'warp' && !previewed && !(effect && DURING_FADE.has(effect))) await this.renderer.fadeIn(250);
      await out?.comeOut();
      if (effect && DURING_FADE.has(effect)) {
        const rides = effect === 'escalator_up' || effect === 'escalator_down';
        const stop = rides ? await this.lifecycle.rideEscalator?.(effect === 'escalator_up') : undefined;
        await Promise.all([previewed ? undefined : this.renderer.fadeIn(250), this.renderer.playWarpEffect?.(effect, 'in')]);
        await stop?.();
        if (rides) {
          // EscalatorWarpIn_End: baja de la escalera hacia la derecha.
          this.session.player = arrived.moveTo(next.id, arrived.position.step('right'), 'right');
          await this.renderer.moveObject('player', [{ kind: 'walk', direction: 'right', speed: 'normal' }]);
        }
      } else if (effect) {
        await this.renderer.playWarpEffect?.(effect, 'in');
        // Sale de la arena de un salto: una casilla a la derecha.
        if (effect === 'geyser') this.session.player = arrived.moveTo(next.id, arrived.position.step('right'), 'right');
      }
      this.events.publish({
        type: 'map.changed',
        from: map.id,
        to: next.id,
        position: this.session.requirePlayer().position.toJSON(),
        facing: this.session.requirePlayer().facing,
        via: outcome.kind,
      });
      return ok({ encounter: null, script: null, enteredMap: outcome.kind });
    }

    // Se publica primero (UI externa) y se espera a la animación: así el bus queda
    // ocupado durante el paso y mantener la tecla pulsada produce un movimiento fluido.
    this.session.player = outcome.kind === 'moved' || outcome.kind === 'jumped_ledge' ? await this.walked(result.player) : result.player;
    this.session.rememberOutdoor();
    this.events.publishAll(result.events);
    const alongside = outcome.kind === 'moved' || outcome.kind === 'jumped_ledge'
      ? this.lifecycle.duringStep?.(player.position.toJSON(), result.player.position.toJSON(), { ...pace, ...(outcome.kind === 'jumped_ledge' ? { jump: true } : {}) })
      : undefined;
    await Promise.all([this.renderer.playSequence(result.events), alongside]);
    if (result.events.some((e) => e.type === 'player.surf_dismounted')) this.lifecycle.playMapMusic((16 * 8 * 1000) / 60);

    // Casillas de clima (coord_events "weather"): cambian el clima al pisarlas.
    const weatherTrigger = map.data.events.find(
      (e) => e.kind === 'weather_trigger' && e.at.x === result.player.position.x && e.at.y === result.player.position.y,
    );
    if (weatherTrigger?.kind === 'weather_trigger' && weatherTrigger.weather !== this.session.weather) {
      this.session.weather = weatherTrigger.weather;
      await this.renderer.setWeather(weatherTrigger.weather);
    }

    const trigger = result.events.find((e) => e.type === 'script.triggered');
    return ok({ encounter: result.encounter, script: trigger?.type === 'script.triggered' ? trigger.scriptId : null, enteredMap: null });
  }
}
