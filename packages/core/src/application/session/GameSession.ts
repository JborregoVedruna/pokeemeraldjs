import type { GameConfig } from '../../domain/config/GameConfig';
import type { MoveId } from '../../domain/pokemon/Move';
import type { PokemonUid } from '../../domain/pokemon/PokemonInstance';
import type { BattleSummary } from '../../domain/tv/Interviewers';
import type { BattleOpening } from '../../domain/battle/BattleOpening';
import type { BattleState } from '../../domain/battle/BattleTypes';
import { battleBackdrop, battleEnvironment, type BattleEnvironmentInput, type BattlePlace } from '../../domain/battle/BattleEnvironment';
import type { GameMenu } from '../../domain/events/DomainEvent';
import { withBagCases, type BagCase } from '../../domain/items/BagCases';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { ScriptRun, TrainerBattleAfter } from '../../domain/scripting/ScriptEngine';
import type { Direction } from '../../domain/world/Direction';
import type { NpcMovement } from '../../domain/world/NpcMovement';
import { isObjectVisible, WorldMap, type MapEvent, type MapId, type MapObjectEvent, type MetatileChange } from '../../domain/world/WorldMap';
import type { EncounterTime } from '../../domain/world/EncounterRules';
import { Collision, type TileBehavior } from '../../domain/world/TileBehavior';
import { tilesWithMachines } from '../../domain/world/MapMachines';
import { isOutdoorMapType, type OutdoorLocation } from '../../domain/world/RegionMap';

export type SessionMode = 'title' | 'overworld' | 'battle' | 'menu' | 'cutscene';

/** Estado en vivo de un objeto del mapa actual (lo modifican los scripts). */
export interface MapObjectState {
  readonly event: MapObjectEvent;
  x: number;
  y: number;
  facing: Direction;
  /** Orientación de reposo (la del mapa, o la que fije setobjectmovementtype). */
  homeFacing: Direction;
  /** Cuándo (ms del reloj) le toca la siguiente acción autónoma; undefined = aún no programada. */
  nextIdleAt?: number;
  /** El movimiento que le ha puesto un guion (setobjectmovementtype); null, quieto. Sin él, el del mapa. */
  movement?: NpcMovement | null;
  /** Por qué tramo de su recorrido va (directionSequenceIndex) y si está andándolo ahora. */
  leg?: number;
  patrolling?: boolean;
  /** Quien imita al jugador: hacia dónde miraba este cuando apareció. */
  copiesFrom?: Direction;
  /** Ya ha salido de su escondite. */
  revealed?: boolean;
  /** El aspecto que ha tomado con un movimiento `transform_*`, hasta que se vuelve a entrar en el mapa. */
  look?: string;
  visible: boolean;
  /** El Buscapelea lo ha encontrado: da vueltas hasta que se le hable. */
  seeking?: boolean;
  /** setobjectxyperm con el objeto en pantalla: dónde aparecerá la próxima vez (addobject). */
  spawn?: { x: number; y: number };
}

/** ¿Es un evento que se ve en el mapa (personaje, entrenador, objeto…)? */
const isObject = (e: MapEvent): e is MapObjectEvent => e.kind === 'npc' || e.kind === 'trainer' || e.kind === 'item_ball';

/**
 * Estado mutable de la aplicación en ejecución. Solo los casos de uso
 * lo modifican; el dominio trabaja con los valores inmutables que contiene.
 */
export class GameSession {
  /** La hora del mundo cuando corre jugando (PlayClock): la que era y a qué hora de verdad. */
  worldClock: { readonly at: number; readonly real: number } | null = null;
  mode: SessionMode = 'title';
  /** Se está enseñando el resumen de la aventura: aún no suena la música del mapa (gDisableMapMusicChangeOnMapLoad) ni sale su cartel. */
  recapping = false;
  /** Los eventos especiales encendidos en el menú principal: valen para la partida en la que se entre. */
  activeEvents: ReadonlySet<string> = new Set();
  private current: PlayerState | null = null;
  private cases: readonly BagCase[] = [];
  currentMap: WorldMap | null = null;
  battle: BattleState | null = null;
  openMenu: GameMenu | null = null;
  /** Momento (reloj de la aplicación) desde el que se cuenta el tiempo de juego aún no guardado. */
  playClockStartedAt: number | null = null;
  /** Ranura de la partida cargada o guardada por última vez (donde guarda el Salón de la Fama). */
  saveSlot: string | null = null;
  /** Dónde está cada errante (sRoamerLocation: no se guarda) y los tres últimos mapas del jugador (sLocationHistory). */
  roamerLocations: (string | null)[] = [];
  roamerHistory: string[] = [];
  /** El errante del combate en curso (gEncounteredRoamerIndex), o null. */
  roamerBattle: number | null = null;
  /** Bici Carrera: pasos seguidos en la misma dirección (0-2). */
  bikeSpeed = 0;
  /** sCurSecretBaseId: el hueco de base secreta con el que se está tratando (el de delante al usar Poder Secreto). */
  currentSecretBaseId: number | null = null;
  /** Objetos enterrados (MOVEMENT_TYPE_BURIED) de este mapa: salen al ver al jugador. */
  buriedObjects = new Set<number>();
  /** Lo que pasa en cada paso en este mapa (setstepcallback): p. ej. STEP_CB_CRACKED_FLOOR. */
  stepCallback: string | null = null;
  /** Por qué opción empieza la próxima lista con desplazamiento (sElevatorScroll y sElevatorCursorPos). */
  scrollMenuStart = 0;
  /** Se está leyendo un cartel (gMsgIsSignPost). */
  readingSign = false;
  /** La última flecha de girar que se ha pisado (gPlayerAvatar.lastSpinTile), mientras se dan vueltas. */
  spinning: TileBehavior | null = null;
  /** Suelo agrietado pisado que se hundirá al salir de él. */
  crackedPending: { x: number; y: number }[] = [];
  /** Mapa al que se cae por los agujeros (setholewarp). */
  holeWarp: string | null = null;
  /** Puertas giratorias del mapa (RotatingGate_InitPuzzle): su orientación actual (en el original, VAR_TEMP_0…). */
  rotatingGates: { readonly mapId: string; orientations: number[] } | null = null;
  /** El programa de TV que se está grabando (InterviewBefore … InterviewAfter): su tipo y las palabras escritas. */
  interviewDraft: { readonly kind: string; words: number[] } | null = null;
  /**
   * Lo que el concurso deja para la entrevista de "Bravo Trainer" (BravoTrainerPokemonProfile_BeforeInterview1/2: el
   * último movimiento, el puesto, la categoría, el rango y el Pokémon); null sin concurso reciente.
   */
  contestInterview: { readonly move: string | null; readonly place: number; readonly category: number; readonly rank: number; readonly species: string; readonly nickname: string } | null = null;
  /** El sitio que han puesto un guion o un PC para la ayuda (sHelpSystemContextId); sin él, el del mapa. */
  helpPlace: string | null = null;
  /** El que se guardó para volver a él (gHelpContextIdBackup). */
  helpBackup: string | null = null;
  /** Resultado del último combate (GetBattleOutcome). */
  lastBattleOutcome: string | null = null;
  /** El jugador está oculto (set_invisible / hideobjectat): sigue así al volver de un combate, no tras un warp. */
  playerInvisible = false;
  /** OPCIONES > ESTILO DE COMBATE: CAMBIO pregunta si cambiar cuando el rival saca a otro; FIJO, no. */
  battleStyle: 'shift' | 'set' = 'shift';
  /** Cómo fue el último combate (gBattleResults): lo que preguntan los reporteros de la televisión. */
  battleSummary: BattleSummary | null = null;
  /** Índices del equipo elegidos para un combate con pareja (ChooseHalfPartyForBattle), en orden; null = sin elegir. */
  halfParty: readonly number[] | null = null;
  /** Lo que ya tendrá puesto el próximo combate (setstartingstatus y settotemboost). */
  nextOpening: BattleOpening | undefined = undefined;
  /** Pasos desde que se llegó al mapa o acabó el último combate: con menos de 4 no hay encuentros (sWildEncounterImmunitySteps). */
  wildImmunitySteps = 0;
  /** Mapa del que se vino por el último warp (gLastUsedWarp). */
  lastWarpFrom: string | null = null;
  /** Reto del Camino Bici en curso: inicio (ms del reloj) y choques. */
  cyclingChallenge: { startMs: number; collisions: number } | null = null;
  /** A qué hora se miran las tablas de encuentros (null: el juego no las cambia con la hora). */
  encounterTime: EncounterTime | null = null;
  /** La canción de la radio que suena en vez de la del mapa. */
  radioSong: string | null = null;
  /** gChainFishingDexNavStreak: pescados seguidos. */
  fishingChain = 0;
  /** gFollowerSteps: pasos desde que es otro el primero del equipo (no se guarda). */
  leaderSteps: { uid: string | null; count: number } = { uid: null, count: 0 };
  /** Hacia dónde se cruza a pie al mapa de al lado, mientras se carga. */
  crossing: Direction | null = null;
  /** El último paso ha sido corriendo (PLAYER_AVATAR_FLAG_DASH). */
  playerRuns = false;
  /** Los salvajes a la vista, por su local id en `objects` (VisibleWildService). */
  readonly wildIds = new Set<number>();
  /** Lo que cambian las coordenadas al cruzar a pie al mapa de al lado. */
  crossingShift: { readonly dx: number; readonly dy: number } | null = null;
  /** Quien sigue al jugador, por su local id en `objects` (FollowerService), o null. */
  followerId: number | null = null;
  /** Objetos del mapa actual por local id. */
  readonly objects = new Map<number, MapObjectState>();
  /** Variables temporales de scripts (VAR_TEMP_*, VAR_RESULT…). */
  scriptTemps: Readonly<Record<string, number>> = {};
  /** El último movimiento de cada lado en el último combate (gBattleResults.lastUsedMovePlayer / Opponent). */
  lastBattleMoves: { readonly player: string; readonly opponent: string } | null = null;
  /** Script en pausa esperando a que termine algo externo (un combate). */
  suspendedScript: ScriptRun | null = null;
  /** Combate de entrenador en curso lanzado por un script: qué hacer con el script si se gana. */
  /** `secondTrainerId`: el otro entrenador de un combate contra dos que vieron al jugador a la vez. */
  pendingTrainerBattle: { readonly trainerId: string; /** trainerbattle_earlyrival. */ readonly earlyRival?: { readonly heals: boolean; readonly coached: boolean; readonly victory: readonly string[] | null }; readonly after: TrainerBattleAfter; readonly secondTrainerId?: string; /** trainerbattle_rematch: el primero de su fila. */ readonly rematchOf?: string; /** Combate de instalación (Colina Entrenador): sin dinero, experiencia ni desmayo al perder. */ readonly facility?: boolean; /** Su transición de entrada (la instalación). */ readonly transition?: string; /** El tiempo que hace en él, en vez del que haga en el mapa (`trick_room`, Espacio Raro). */ readonly weather?: string; /** Combate del Frente: el script sigue también al perder (y sin flag de entrenador). */ readonly frontier?: boolean; /** Arena Batalla: tres turnos y juicio. */ readonly arena?: boolean; /** Con el equipo entero de cada uno, y no con tres (multi_fixed_*). */ readonly whole?: true; /** Palacio Batalla: los estilos de cada naturaleza. */ readonly palace?: Readonly<Record<string, { readonly percents: readonly number[]; readonly flavor: string; readonly target: number }>> } | null = null;
  /** MATCH CALL (match_call.c: sMatchCallState): pasos hasta la próxima llamada y minuto desde el que se puede llamar. */
  matchCallSteps = 0;
  matchCallMinutes: number | null = null;

  /** El jugador, o null si aún no hay partida. Al cambiar lo que lleva, se le dan los estuches que le tocan. */
  get player(): PlayerState | null {
    return this.current;
  }
  /** Cambia al jugador. */
  set player(player: PlayerState | null) {
    this.current = player && player.data.inventory !== this.current?.data.inventory ? withBagCases(player, this.cases) : player;
  }
  /** Los estuches del juego (GameConfig.bagCases): se dan solos al guardar algo en su bolsillo. */
  set bagCases(cases: readonly BagCase[]) {
    this.cases = cases;
    if (this.current) this.current = withBagCases(this.current, cases);
  }

  /** El jugador. Falla si no hay partida. */
  requirePlayer(): PlayerState {
    if (!this.player) throw new Error('No hay partida en curso');
    return this.player;
  }

  /** Apunta la posición actual si el mapa es exterior (como el escapeWarp del original). */
  rememberOutdoor(): void {
    const map = this.currentMap;
    const player = this.player;
    if (!map || !player || !map.data.regionMapSection || !isOutdoorMapType(map.data.mapType)) return;
    this.lastOutdoor = { regionMapSection: map.data.regionMapSection, mapWidth: map.data.width, mapHeight: map.data.height, ...player.position.toJSON() };
  }

  /** Dónde está el jugador a efectos del mapa de la región. */
  outdoorLocation(): OutdoorLocation | null {
    this.rememberOutdoor();
    const map = this.currentMap;
    if (map && !isOutdoorMapType(map.data.mapType) && !this.lastOutdoor && map.data.regionMapSection) {
      return { regionMapSection: map.data.regionMapSection, mapWidth: 1, mapHeight: 1, x: 0, y: 0 };
    }
    return this.lastOutdoor;
  }

  /** Movimiento que enseña el último cambio de forma con un objeto (Rotom, Necrozma…), pendiente de `party.form_move`. */
  pendingFormMove: { readonly uid: PokemonUid; readonly moveId: MoveId } | null = null;

  /** Dónde es el combate que empieza ahora: por la casilla del jugador (la de delante si pesca), el mapa y el rival. */
  battlePlace(config: Pick<GameConfig, 'battleScenes'>, trainerClass: string | null = null, legendary: string | null = null, fishing = false): BattlePlace {
    const map = this.currentMap;
    const player = this.player;
    const at = player && (fishing ? player.position.step(player.facing) : player.position);
    const behavior = map && at && map.contains(at) ? map.tileAt(at).behavior : 'normal';
    const where: BattleEnvironmentInput = {
      behavior,
      surfing: player?.data.movementMode === 'surf',
      trainerClass,
      legendary,
      sandy: map?.data.sandyBattles === true || this.weather === 'sandstorm',
      ...(map?.data.mapType ? { mapType: map.data.mapType } : {}),
      ...(map?.data.battleScene ? { battleScene: map.data.battleScene } : {}),
      ...(map ? { mapId: map.id } : {}),
      ...(config.battleScenes ? { own: config.battleScenes } : {}),
    };
    return { environment: battleEnvironment(where), backdrop: battleBackdrop(where) };
  }

  /** El mapa de ahora. Falla si no hay ninguno. */
  requireMap(): WorldMap {
    if (!this.currentMap) throw new Error('No hay mapa cargado');
    return this.currentMap;
  }

  /** El combate de ahora. Falla si no hay ninguno. */
  requireBattle(): BattleState {
    if (!this.battle) throw new Error('No hay combate en curso');
    return this.battle;
  }

  /** Casillas cambiadas por scripts en el mapa actual (se rehacen al cargarlo: ON_LOAD). Clave "x,y". */
  readonly tileOverrides = new Map<string, MetatileChange>();

  /** Oscuridad del mapa actual (setflashlevel; 0 = luz normal). */
  flashLevel = 0;
  /** Clima actual (empieza siendo el del mapa; lo cambian scripts y casillas de clima). */
  weather = 'none';
  /** Clima en cola (setweather) a la espera de doweather. */
  queuedWeather: string | null = null;
  /** Último punto al aire libre (para situar los interiores en el mapa de la región). */
  lastOutdoor: OutdoorLocation | null = null;
  /** Especie (SPECIES_*) del último Pokémon enviado al PC por un script (para sus textos). */
  transferredSpecies: string | null = null;

  /** Objeto de la cámara (SpawnCameraObject): su casilla mientras exista. */
  cameraObject: { x: number; y: number } | null = null;
  /** Desfase de lo que se ve respecto al jugador tras RemoveCameraObject (la vista no vuelve de golpe). */
  cameraViewOffset = { x: 0, y: 0 };
  /** sFixedDiveWarp (setdivewarp): adónde se bucea o emerge en un mapa sin conexión de buceo. No se borra al cambiar de mapa. */
  fixedDiveWarp: { mapConstant: string; x: number; y: number } | null = null;
  /** Si el próximo mapa que se carga es este, conserva los objetos como están (DoMossdeepGymWarp). */
  keepObjectsFor: MapId | null = null;

  /** Reinicia el estado de objetos al entrar en un mapa (visibilidad según flags). */
  resetObjects(map: WorldMap, player: PlayerState): void {
    // SaveObjectEvents + SKIP_OBJECT_EVENT_LOAD (teletransporte al mismo mapa): los objetos siguen como estaban.
    const kept = this.keepObjectsFor === map.id ? new Map(this.objects) : null;
    this.keepObjectsFor = null;
    this.objects.clear();
    this.wildIds.clear();
    this.tileOverrides.clear();
    this.flashLevel = 0;
    this.weather = map.data.weather ?? 'none';
    this.queuedWeather = null;
    for (const e of map.data.events) {
      if (!isObject(e)) continue;
      this.objects.set(e.localId, kept?.get(e.localId) ?? { event: e, x: e.at.x, y: e.at.y, facing: e.facing, homeFacing: e.facing, visible: isObjectVisible(e, player) });
    }
  }

  /**
   * Visibilidad de los objetos según los flags actuales. En el original los objetos del mapa se crean después de
   * ON_TRANSITION: lo que ese script pone o quita (la madre delante de casa en Littleroot…) decide si aparecen.
   */
  refreshObjectVisibility(player: PlayerState): void {
    for (const state of this.objects.values()) state.visible = isObjectVisible(state.event, player);
  }

  /**
   * Mapa "efectivo" para reglas y dibujo: los objetos en su posición actual,
   * sin los ocultos y sin flag de ocultación (su visibilidad ya está resuelta).
   */
  effectiveMap(): WorldMap {
    const map = this.mapWithObjects();
    const { machines, tiles, width } = map.data;
    // Las plataformas y verjas abren y cierran casillas según dónde estén.
    return machines ? new WorldMap({ ...map.data, tiles: tilesWithMachines(tiles, width, machines, (variable) => this.player?.getVar(variable) ?? 0) }) : map;
  }

  /** El mapa con los objetos donde están y las casillas que han cambiado los scripts. */
  private mapWithObjects(): WorldMap {
    const whole = this.requireMap();
    const map = this.recapping ? new WorldMap({ ...whole.data, showMapName: false }) : whole;
    const weatherChanged = this.weather !== (map.data.weather ?? 'none');
    if (this.objects.size === 0 && this.tileOverrides.size === 0 && this.flashLevel === 0 && !weatherChanged) return map;
    const flash = { ...(this.flashLevel > 0 ? { flashLevel: this.flashLevel } : {}), ...(weatherChanged ? { weather: this.weather } : {}) };
    const events: MapEvent[] = map.data.events.flatMap((e): MapEvent[] => {
      if (!isObject(e)) return [e];
      const state = this.objects.get(e.localId);
      if (!state || !state.visible) return [];
      const { hideFlag: _omit, disguise, ...whole } = e;
      const { movement: _own, ...still } = whole;
      const rest = state.movement === undefined ? whole : state.movement === null ? still : { ...still, movement: state.movement };
      const tree = e.berryTreeId !== undefined ? this.player?.data.berryTrees?.[String(e.berryTreeId)] : undefined;
      return [{
        ...rest,
        at: { x: state.x, y: state.y },
        facing: state.facing,
        ...(state.look ? { graphicsId: state.look } : {}),
        // El gráfico var_N con el que se creó (no el de VAR_OBJ_GFX_ID de ahora).
        ...(state.event.gfxValue !== undefined ? { gfxValue: state.event.gfxValue } : {}),
        ...(disguise && !state.revealed ? { disguise } : {}),
        // Enterrado (MOVEMENT_TYPE_BURIED): está, pero no se dibuja hasta que sale.
        ...(this.buriedObjects.has(e.localId) ? { invisible: true } : {}),
        ...(e.berryTreeId !== undefined ? { berryTree: tree && tree.stage > 0 ? { item: tree.item, stage: tree.stage } : null } : {}),
      }];
    });
    for (const id of [...(this.followerId === null ? [] : [this.followerId]), ...this.wildIds]) {
      const o = this.objects.get(id);
      if (o?.visible) events.push({ ...o.event, at: { x: o.x, y: o.y }, facing: o.facing });
    }
    if (this.tileOverrides.size === 0) return new WorldMap({ ...map.data, events, ...flash });
    // Casillas cambiadas: colisión según el script y comportamiento del nuevo metatile.
    const tiles = [...map.data.tiles];
    for (const change of this.tileOverrides.values()) {
      const i = change.y * map.data.width + change.x;
      const tile = tiles[i];
      if (!tile) continue;
      const info = map.data.metatiles?.[String(change.metatile)];
      tiles[i] = {
        ...tile,
        collision: change.impassable ? Collision.Blocked : Collision.Passable,
        behavior: info?.behavior ?? tile.behavior,
        ...(change.elevation !== undefined ? { elevation: change.elevation } : {}),
      };
    }
    return new WorldMap({ ...map.data, events, tiles, tileOverrides: [...this.tileOverrides.values()], ...flash });
  }
}
