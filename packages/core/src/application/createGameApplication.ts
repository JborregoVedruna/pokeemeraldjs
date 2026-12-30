import { RecordedBattleUseCase } from './use-cases/RecordedBattleUseCase';
import { passwordPhrase } from '../domain/passwords/Passwords';
import { activeContest } from '../domain/catchContest/CatchContest';
import { TrainerTowerService } from './trainertower/TrainerTowerService';
import { BringPickUseCase } from './use-cases/BringPickUseCase';
import type { MoveId } from '../domain/pokemon/Move';
import type { PokemonType } from '../domain/pokemon/PokemonType';
import type { BattlerRef } from '../domain/battle/BattleTypes';
import type { BattleState } from '../domain/battle/BattleTypes';
import { PlayClock } from './world/PlayClock';
import type { DexNavService } from './dexnav/DexNavService';
import { isOnBike } from '../domain/player/PlayerState';
import { featureOn, feature } from '../domain/config/Features';
import type { RuleChoice } from '../domain/config/RuleChoice';
import { isPullDown } from '../domain/world/TileBehavior';
import { SpinTracker } from '../domain/world/SpinTracker';
import { sortStacks } from '../domain/items/BagSort';
import { DemoBattleUseCase } from './use-cases/DemoBattleUseCase';
import { repelLevel, scaresAway } from '../domain/world/LeadPokemon';
import { maxPp } from '../domain/pokemon/Move';
import type { StorageLoc } from '../domain/storage/PokemonStorage';
import { PokeblockService } from './pokeblock/PokeblockService';
import type { PhoneService } from './phone/PhoneService';
import type { RadioService } from './radio/RadioService';
import { PokenavService } from './pokenav/PokenavService';
import { MailService } from './mail/MailService';
import { EvolutionService } from './pokemon/EvolutionService';
import { waterScriptFor } from '../domain/world/FieldInteraction';
import { SIGNPOSTS, forcedMovementFor } from '../domain/world/TileBehavior';
import type { GameConfig } from '../domain/config/GameConfig';
import type { RegionMapData } from '../domain/world/RegionMap';
import { AbilityId, type Ability } from '../domain/pokemon/Ability';
import { ok, err, domainError, type Result } from '../shared/Result';
import type { GameCommand } from './commands/GameCommand';
import type { BattleEngine } from '../domain/services/BattleEngine';
import type { OverworldEngine } from '../domain/services/OverworldEngine';
import type { PokemonFactory } from '../domain/services/PokemonFactory';
import { GameCommandBus } from './GameCommandBus';
import type { IGameCommandBus } from './ports/driving/IGameCommandBus';
import type { IAudioPort } from './ports/driven/IAudioPort';
import type { IClockPort } from './ports/driven/IClockPort';
import type { IDataRepositoryPort } from './ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from './ports/driven/IEventPublisherPort';
import type { IRandomPort } from './ports/driven/IRandomPort';
import type { IRendererPort } from './ports/driven/IRendererPort';
import type { ISaveStoragePort } from './ports/driven/ISaveStoragePort';
import { GameSession } from './session/GameSession';
import { ExecuteBattleTurnUseCase } from './use-cases/ExecuteBattleTurnUseCase';
import { LoadGameUseCase } from './use-cases/LoadGameUseCase';
import { MovePlayerUseCase } from './use-cases/MovePlayerUseCase';
import { NewGameUseCase } from './use-cases/NewGameUseCase';
import { HeldItemUseCase } from './use-cases/HeldItemUseCase';
import { ReorderPartyUseCase } from './use-cases/ReorderPartyUseCase';
import { ManageSavesUseCase } from './use-cases/ManageSavesUseCase';
import { ScriptRunner } from './scripting/ScriptRunner';
import type { SaveData, SaveSlotSummary } from './ports/driven/ISaveStoragePort';
import type { PlayerStateData } from '../domain/player/PlayerState';
import { SaveGameUseCase } from './use-cases/SaveGameUseCase';
import { RoamerService } from './world/RoamerService';
import { RecapPlayer } from './recap/RecapPlayer';
import { RecapService } from './recap/RecapService';
import { TrainerHillService } from './trainerhill/TrainerHillService';
import { outbreakEncounter } from '../domain/tv/TvNews';
import { wildLetters } from '../domain/world/LetterWilds';
import { UpdateWorldUseCase } from './use-cases/UpdateWorldUseCase';
import { StartTrainerBattleUseCase } from './use-cases/StartTrainerBattleUseCase';
import { StartWildBattleUseCase } from './use-cases/StartWildBattleUseCase';
import { UseItemUseCase } from './use-cases/UseItemUseCase';

export interface DrivenPorts {
  readonly renderer: IRendererPort;
  readonly audio: IAudioPort;
  readonly data: IDataRepositoryPort;
  readonly storage: ISaveStoragePort;
  readonly events: IEventPublisherPort;
  readonly random: IRandomPort;
  readonly clock: IClockPort;
}

export interface DomainServices {
  readonly overworld: OverworldEngine;
  readonly battle: BattleEngine;
  readonly pokemonFactory: PokemonFactory;
}

/** Consultas de solo lectura para la UI (no cambian el estado del juego). */
export interface GameQueries {
  listSaves(): Promise<readonly SaveSlotSummary[]>;
  /** La partida de una ranura tal cual (para exportarla a un JSON). */
  exportSave(slot: string): Promise<SaveData | null>;
  /** Las contraseñas que dan premio en la partida de esa ranura, con el nombre de cada premio; `null`, si aún no hay partida. */
  passwords(slot: string): Promise<readonly { readonly name: string; readonly words: readonly string[] }[] | null>;
  /** Textos del original por símbolo (strings-en.json), para la interfaz. */
  strings(): Promise<Readonly<Record<string, string>>>;
  /** Pantalla de nombre del original (disposición y textos). */
  namingScreen(): Promise<{ readonly layout: unknown; readonly texts: Readonly<Record<string, string>> } | null>;
  /** Instantánea del jugador actual (o null si no hay partida). */
  player(): PlayerStateData | null;
  /** Tiempo de juego acumulado, incluido el de la sesión actual. */
  playTimeMs(): number;
  /** La Mochila de la Pirámide del modo de nivel de ahora, en el orden de sus huecos, y ese modo (0 = nivel 50, 1 = abierto). */
  pyramidBag(): { readonly stacks: readonly { readonly itemId: string; readonly quantity: number }[]; readonly inside: boolean; readonly lvlMode: number };
  /** Configuración del juego (movimientos de campo, nombres…) para la interfaz. */
  gameConfig(): Promise<GameConfig>;
  /** Los sitios a los que se puede volar desde el mapa (vacío: no se puede). */
  mapFlights(): Promise<import('./ports/driven/IScriptPresenterPort').FlyMapRequest['destinations']>;
  /** La hora del mundo (milisegundos), la que mira todo lo que depende de ella. */
  worldTime(): number;
  /** ¿Se puede usar este objeto con lo que hay delante del jugador? */
  hasItemTarget(item: import('../domain/items/Item').Item): Promise<boolean>;
  /** El movimiento que quiere enseñar el último cambio de forma (null si no hay o ya lo sabe). */
  pendingFormMove(): Promise<string | null>;
  /** Mapa de la región (áreas de la Pokédex), o null si el juego no tiene. */
  regionMap(): Promise<RegionMapData | null>;
  /** Habilidad por id (nombre y descripción para la ficha del Pokémon). */
  ability(id: string): Promise<Ability | null>;
  /** En combate: el tipo con el que golpearía ahora un movimiento y la eficacia contra ese objetivo (null: de estado). */
  /** El movimiento que va a usar el compañero este turno y contra quién. */
  partnerPlan(state: BattleState): { readonly moveId: MoveId; readonly target: BattlerRef } | null;
  moveAgainst(state: BattleState, user: BattlerRef, moveId: MoveId, target: BattlerRef | null): { readonly type: PokemonType | null; readonly against: readonly PokemonType[] };
}

export interface GameApplication {
  /** Las reglas de combate de OPCIONES: las del juego, las de una generación o cada una por su lado. */
  readonly rules: { choose(choice: RuleChoice): Promise<void> };
  readonly commands: IGameCommandBus;
  readonly queries: GameQueries;
  readonly session: GameSession;
  /** El intérprete de scripts: para las pruebas y la consola de desarrollo. */
  readonly scripts: ScriptRunner;
  readonly events: IEventPublisherPort;
  /** POKéNAV: mapa de la región y MATCH CALL (para la interfaz externa). */
  readonly pokenav: PokenavService;
  /** El teléfono con agenda, si el juego lo tiene. */
  readonly phone: PhoneService;
  readonly radio: RadioService;
  /** Cartas: escribirlas y darlas, quitarlas, leerlas y el BUZÓN. */
  readonly mail: MailService;
  /** Estuche de Pokécubos: tirarlos y ordenarlos. */
  readonly pokeblocks: PokeblockService;
  /** El DexNav: lo que enseña su pantalla y registrar a uno. */
  readonly dexNav: Pick<DexNavService, 'available' | 'view' | 'register' | 'searching'>;
  /** Evoluciones que pide otra cosa que no es un combate, un objeto o un intercambio (girar, un script). */
  readonly evolution: Pick<EvolutionService, 'special'>;
  /** Lo que se puede hacer desde la ficha: cambiar el mote y recordar movimientos (P_SUMMARY_SCREEN_*). */
  readonly summary: {
    options(loc: StorageLoc): Promise<{ readonly rename: boolean; readonly relearn: boolean }>;
    rename(loc: StorageLoc): Promise<void>;
    /** Cambia de sitio dos movimientos. */
    swapMoves(loc: StorageLoc, a: number, b: number): void;
    /** `contest`: desde la página de concurso. */
    relearn(loc: StorageLoc, contest?: boolean): Promise<void>;
  };
}

/** Composition root del hexágono: conecta puertos, servicios y casos de uso. */
/** Efectos de los objetos clave que se usan en una pantalla. */
const ON_SCREEN: ReadonlySet<string> = new Set(['pokeblock_case', 'form_change', 'form_menu', 'fusion', 'poke_flute', 'evolution', 'dossier', 'lessons', 'case']);

/**
 * Monta el juego: junta los puertos (pantalla, sonido, datos, guardado…) con los servicios del dominio y registra las
 * órdenes. Es lo único que un anfitrión necesita para jugar.
 */
export const createGameApplication = (driven: DrivenPorts, services: DomainServices): GameApplication => {
  const session = new GameSession();
  // Lo que se cuenta al continuar la partida: ve pasar lo que se enseña en el mapa.
  const recap = new RecapService(session, driven.data, driven.clock);
  // Los combates de las instalaciones se graban, por si se quieren volver a ver.
  const recorded = new RecordedBattleUseCase(session, driven.data, driven.renderer, driven.audio);
  const ports: DrivenPorts = { ...driven, renderer: recorded.tap(recap.tap(driven.renderer)) };
  const bus = new GameCommandBus();
  /** La hora del mundo: la del dispositivo o, si el juego lo pide, la que ha corrido jugando. */
  const worldClock = new PlayClock(ports.clock, session, ports.data);

  const startWildBattle = new StartWildBattleUseCase(
    session, ports.data, services.pokemonFactory, services.battle, ports.random, ports.events, ports.renderer, ports.audio, worldClock,
  );
  const startTrainerBattle = new StartTrainerBattleUseCase(
    session, ports.data, services.pokemonFactory, services.battle, ports.random, ports.events, ports.renderer, ports.audio, ports.clock,
  );
  // Intérprete de scripts: diálogos, escenas, scripts de mapa y combates de entrenador.
  const scripts = new ScriptRunner(
    session, ports.data, ports.renderer, services.overworld, services.pokemonFactory, ports.random, ports.events,
    async (encounter, options) => (await startWildBattle.execute(encounter, options)).ok,
    ports.audio,
    async (trainer, second, partner) => (await startTrainerBattle.execute(trainer, second ?? null, partner ?? null)).ok,
    worldClock,
  );
  startWildBattle.secondWild = async (first) => {
    const map = session.effectiveMap();
    return services.overworld.rollEncounter(session.requirePlayer(), map, first.method, ports.random, { guaranteed: true, context: { time: session.encounterTime } });
  };
  void ports.data.getGameConfig().then((config) => (session.bagCases = config.bagCases ?? []), () => undefined);
  scripts.bringPick = new BringPickUseCase(session, ports.data, services.battle, ports.renderer, ports.audio, startTrainerBattle);
  scripts.trainerParty = (trainer) => startTrainerBattle.partyFor(trainer);
  startTrainerBattle.followerPartner = () => scripts.followers.battlePartner();
  startWildBattle.partner = async () => {
    const config = await scripts.gameConfig();
    return featureOn(config, 'followerNpc.partnerInWildBattles', session.requirePlayer()) ? scripts.companion() : null;
  };
  const updateWorld = new UpdateWorldUseCase(session, ports.random, ports.clock, ports.renderer, () => session.mode === 'overworld' && !session.openMenu && !scripts.isRunning && !session.suspendedScript && ports.renderer.isWorldFrozen?.() !== true);
  scripts.onPlayerStep = (step) => updateWorld.copyPlayer(step);
  const movePlayer = new MovePlayerUseCase(session, services.overworld, ports.data, ports.random, ports.events, ports.renderer, scripts, ports.audio);
  const evolution = new EvolutionService(session, ports.data, ports.renderer, ports.events, ports.audio, worldClock);
  scripts.evolution = evolution;
  evolution.onSceneClosed = () => scripts.playMapMusic();
  const demoBattle = new DemoBattleUseCase(session, ports.data, services.pokemonFactory, services.battle, ports.random, ports.renderer, ports.audio);
  scripts.demoBattle = (demo) => demoBattle.execute(demo);
  scripts.recordedBattle = () => recorded.play();
  scripts.frontier.recordBattle = () => recorded.save();
  // Los errantes (roamer.c): se mueven al cambiar de mapa y se actualizan al acabar su combate.
  const roamers = new RoamerService(session, ports.data, ports.random, services.pokemonFactory);
  scripts.roamers = roamers;
  scripts.recap = recap;
  ports.events.subscribe('map.changed', (e) => recap.changedMap(String(e.from), String(e.to)));
  ports.events.subscribe('battle.ended', (e) => session.battle && recap.battleEnded(session.battle, e.outcome.kind));
  ports.events.subscribe('game.new_game', () => recap.reset());
  ports.events.subscribe('map.changed', (e) => void roamers.onMapChanged(String(e.to), e.via));
  // La Colina Entrenador: su reloj corre con el tiempo de juego.
  scripts.trainerHill = new TrainerHillService(session, ports.data, () => {
    const base = session.player?.data.playTimeMs ?? 0;
    return session.playClockStartedAt === null ? base : base + Math.max(0, ports.clock.now() - session.playClockStartedAt);
  });
  scripts.trainerTower = new TrainerTowerService(session, ports.data, () => {
    const base = session.player?.data.playTimeMs ?? 0;
    return session.playClockStartedAt === null ? base : base + Math.max(0, ports.clock.now() - session.playClockStartedAt);
  });
  scripts.saveToSlot = async (slot) => (await saveGame.execute(slot)).ok;
  scripts.saveGame = async () => {
    if (session.saveSlot) await saveGame.execute(session.saveSlot);
  };
  const battleTurn = new ExecuteBattleTurnUseCase(session, services.battle, ports.data, ports.events, ports.renderer, ports.audio, async (outcome) => {
    await recap.backFromBattle();
    await scripts.afterBattle(outcome);
  }, evolution, ports.random);
  // Un combate que las trampas de salida ya han decidido se cierra como cualquier otro.
  startTrainerBattle.settle = (state) => battleTurn.settle(state);
  startWildBattle.settle = (state) => battleTurn.settle(state);
  battleTurn.roamers = roamers;
  battleTurn.afterWildBattle = () => scripts.afterWildBattle();
  const useItem = new UseItemUseCase(session, ports.data, ports.events, evolution, worldClock);
  const saveGame = new SaveGameUseCase(session, ports.storage, ports.clock, ports.events, recap);
  const newGame = new NewGameUseCase(session, ports.data, services.pokemonFactory, ports.random, ports.events, ports.renderer, ports.clock, scripts);
  const reorderParty = new ReorderPartyUseCase(session, ports.events);
  const heldItems = new HeldItemUseCase(session, ports.data, ports.events);
  const saves = new ManageSavesUseCase(ports.storage, ports.events);
  const loadGame = new LoadGameUseCase(session, ports.storage, ports.data, ports.events, ports.renderer, ports.clock, scripts, { service: recap, player: new RecapPlayer(driven.renderer, ports.data) });

  const done = (r: Result<unknown>): Result<void> => (r.ok ? ok(undefined) : r);

  let lastMoveAt = 0;
  // Girar sobre uno mismo hace evolucionar a algunos (EVO_SPIN).
  const spin = new SpinTracker();
  const handleMove = async (c: Extract<GameCommand, { type: 'player.move' }>): Promise<Result<void>> => {
    // Con un menú abierto (panel de la web) el jugador no se mueve.
    if (session.openMenu) return ok(undefined);
    if (scripts.isRunning || session.suspendedScript) return ok(undefined);
    const bikeSpeed = session.bikeSpeed;
    lastMoveAt = ports.clock.now();
    const stepsBefore = session.requirePlayer().stat('steps');
    const repelBefore = session.requirePlayer().data.repelStepsLeft;
    const before = session.requirePlayer().position;
    const facingBefore = session.requirePlayer().facing;
    const mapBefore = session.requirePlayer().mapId;
    // Con A pulsado y una búsqueda del DexNav en marcha, se anda despacio.
    const slowStairs = feature(await scripts.gameConfig(), 'overworld.slowStairs') && !scripts.followerVisible;
    const creeps = c.creep === true && !c.running && scripts.dexNav.searching && !isOnBike(session.requirePlayer().data.movementMode);
    // Chocar con un salvaje a la vista (mirando ya hacia él) empieza el combate.
    if (session.requirePlayer().facing === c.direction || c.running) {
      const wild = scripts.visibleWild.in(before.step(c.direction).toJSON());
      if (wild !== null && (await scripts.visibleWild.collides())) {
        session.player = session.requirePlayer().face(c.direction);
        await scripts.meetWild(wild);
        return ok(undefined);
      }
    }
    // Los personajes no esperan: también andan mientras el jugador no para (el latido solo llega cuando está quieto).
    updateWorld.execute(c.running && session.requirePlayer().data.movementMode === 'walk');
    const moved = await movePlayer.execute({ direction: c.direction, running: c.running && !scripts.dowsing, ...(slowStairs ? { slowStairs: true } : {}), ...(c.hop !== undefined ? { hop: c.hop } : {}), slide: c.slide ?? false, ...(creeps ? { creep: true } : {}), ...(c.forced ? { forced: c.forced } : {}) });
    if (!moved.ok) return moved;
    const turned = session.requirePlayer();
    if (turned.mapId === mapBefore && turned.position.equals(before) && turned.facing !== facingBefore) updateWorld.copyPlayer({ direction: turned.facing, distance: 0, running: false });
    if (turned.mapId === mapBefore && turned.position.equals(before) && turned.facing !== facingBefore && turned.data.movementMode === 'walk') spin.turn(turned.facing, ports.clock.now());
    else spin.reset();
    const { encounter, script, enteredMap } = moved.value;
    // tookStep (FieldGetPlayerInput): chocar o girarse no es un paso, y no cuenta para nada de lo que mira los pasos.
    const stood = session.requirePlayer();
    if (enteredMap || stood.mapId !== mapBefore || !stood.position.equals(before)) await scripts.afterStep(bikeSpeed);
    if (scripts.dowsing) await scripts.updateDowsing();
    // Chocar hacia arriba contra la entrada abierta de la base secreta del jugador: se entra (TryDoorWarp).
    const now = session.requirePlayer();
    if (!enteredMap && now.mapId === mapBefore && now.position.equals(before) && (await scripts.tryEnterSecretBase(c.direction))) return ok(undefined);
    if (script) {
      await scripts.dexNav.end();
      await scripts.run(script);
      return ok(undefined);
    }
    // OnStep_DexNavSearch y TryFindHiddenPokemon, en cada paso.
    if (!enteredMap && !stood.position.equals(before) && (await scripts.dexNav.afterStep({ rushes: c.running || isOnBike(stood.data.movementMode), creeps }))) return ok(undefined);
    // TryStartMiscWalkingScripts: la salida de un piso de la Pirámide (MB_BATTLE_PYRAMID_WARP) lleva al siguiente.
    if (!enteredMap && (await scripts.pyramidExitStep())) return ok(undefined);
    if (enteredMap) {
      await scripts.afterEnter();
      // Al cruzar una conexión se comprueba el disparador de la casilla de llegada.
      if (enteredMap === 'connection' && session.mode === 'overworld' && !session.suspendedScript) await scripts.checkCoordTrigger();
      return continueForced();
    }
    // UpdateRepelCounter: en el paso en que el Repelente llega a 0 sale su aviso (EventScript_SprayWoreOff) y no hay
    // encuentro.
    if (repelBefore > 0 && session.requirePlayer().data.repelStepsLeft === 0) {
      const wore = (await scripts.gameConfig()).field.scripts.repelWoreOff;
      if (wore) {
        await scripts.run(wore);
        return ok(undefined);
      }
    }
    // El veneno al andar (UpdatePoisonStepCounter), hasta la 4.ª generación.
    if (session.requirePlayer().stat('steps') !== stepsBefore && (await scripts.poisonStep())) return ok(undefined);
    // Pasos de la guardería y de los huevos (TryStartStepCountScript): si eclosiona uno, no hay encuentro.
    if (session.requirePlayer().stat('steps') !== stepsBefore && (await scripts.daycareStep())) return ok(undefined);
    // Revanchas y llamadas del MATCH CALL (TryStartMatchCall, después de los huevos).
    if (session.requirePlayer().stat('steps') !== stepsBefore && (await scripts.matchCallStep())) return ok(undefined);
    // El teléfono: si llama alguien, no hay encuentro.
    if (session.requirePlayer().stat('steps') !== stepsBefore && (await scripts.phoneStep())) return ok(undefined);
    // Los entrenadores que te ven tienen prioridad sobre los Pokémon salvajes.
    if (await scripts.checkTrainerSight()) return ok(undefined);
    // StandardWildEncounter en un piso de la Pirámide: su tasa y el salvaje de la ronda (GenerateBattlePyramidWildMon).
    if (!encounter && !enteredMap) {
      const pyramidWild = await scripts.pyramidEncounter();
      if (pyramidWild) return done(await startWildBattle.execute(pyramidWild.encounter, { opponent: pyramidWild.mon, facility: true }));
      // La sala de los salvajes del Pike (TryGenerateBattlePikeWildMon).
      const pikeWild = await scripts.pikeEncounter();
      if (pikeWild) return done(await startWildBattle.execute(pikeWild.encounter, { opponent: pikeWild.mon, facility: true }));
    }
    // Sin ninguna letra suelta no salen Unown.
    const letterWilds = encounter && String(encounter.slot.speciesId) === 'unown' ? (await ports.data.getGameConfig()).letterWilds : undefined;
    const silent = !!letterWilds && wildLetters(letterWilds, session.requirePlayer(), String(session.requirePlayer().mapId)).length === 0;
    if (encounter && !silent) {
      // En un concurso de capturas salen los suyos.
      const contestant = await scripts.contestEncounter(encounter);
      if (contestant) return done(await startWildBattle.execute(contestant));
      // TryStartRoamerEncounter: en la ruta del errante, a veces es él (con Repelente, solo si su nivel lo deja).
      const walker = session.requirePlayer();
      const repel = repelLevel(walker, await scripts.gameConfig());
      const roamer = await roamers.tryEncounter(String(walker.mapId), repel);
      if (roamer) return done(await startWildBattle.execute(encounter, { opponent: roamer, roamer: true }));
      // DoMassOutbreakEncounterTest + SetUpMassOutbreakEncounter: en la hierba de la ruta del brote, su Pokémon con sus
      // movimientos (con Repelente, solo si su nivel lo deja: IsWildLevelAllowedByRepel).
      const outbreak = scripts.outbreak();
      if (outbreak && encounter.method === 'land' && outbreakEncounter(outbreak, String(walker.mapId), (n) => ports.random.nextInt(n))
        && outbreak.level >= (repel ?? 0) && !scaresAway(walker, outbreak.level, ports.random)) {
        const [species, moves] = await Promise.all([ports.data.getSpecies(outbreak.species as never), ports.data.getAllMoves()]);
        const mon = services.pokemonFactory.create({ species, level: outbreak.level, moves, template: { speciesId: species.id, level: outbreak.level, moves: outbreak.moves as never } }, ports.random).toJSON();
        return done(await startWildBattle.execute(encounter, { opponent: mon }));
      }
      return done(await startWildBattle.execute(encounter, { mayPair: encounter.method === 'land' || encounter.method === 'water' }));
    }
    await scripts.checkFrameScripts();
    // Un paso forzado que choca es el último: si no, en el hielo se chocaría contra la pared para siempre.
    if (c.forced && session.requirePlayer().position.equals(before) && session.requirePlayer().mapId === mapBefore) return ok(undefined);
    return continueForced();
  };
  /**
   * TryDoMetatileBehaviorForcedMovement: si la casilla en la que queda el jugador empuja (corriente, hielo, flechas…),
   * el siguiente paso lo da ella, sin esperar a los botones. Si choca, se para.
   */
  const continueForced = async (): Promise<Result<void>> => {
    if (session.mode !== 'overworld' || scripts.isRunning || session.suspendedScript || session.openMenu) return ok(undefined);
    const player = session.requirePlayer();
    const map = session.effectiveMap();
    if (!map.contains(player.position)) return ok(undefined);
    const here = map.tileAt(player.position).behavior;
    // TryUpdatePlayerSpinDirection: dando vueltas se sigue, aunque no haya flecha, hasta chocar o llegar donde se para.
    if (here === 'stop_spinning') session.spinning = null;
    else if (forcedMovementFor(here)?.spin) session.spinning = here;
    const forced = forcedMovementFor(session.spinning ?? here);
    if (!forced) return ok(undefined);
    const direction = forced.direction === 'moving' ? player.facing : forced.direction;
    const before = player.position;
    const next = await handleMove({ type: 'player.move', direction, running: false, forced: { frames: forced.frames, still: forced.still, ...(forced.spin ? { spin: true as const } : {}) } });
    // Si no se ha movido (choca), se queda ahí (ForcedMovement_None).
    if (session.requirePlayer().position.equals(before) && session.requirePlayer().mapId === player.mapId) session.spinning = null;
    if (session.requirePlayer().position.equals(before) && session.requirePlayer().mapId === player.mapId) return ok(undefined);
    return next;
  };
  bus.register('player.move', handleMove);
  bus.register('world.tick', async (c) => {
    if (session.mode !== 'overworld' || session.openMenu || scripts.isRunning || session.suspendedScript) return ok(undefined);
    const spun = spin.finish(ports.clock.now());
    if (spun && (await evolution.special({ kind: 'spin', spin: spun }, false)) > 0) return ok(undefined);
    // Bicis sin pulsar nada: la Carrera sigue rodando y frena (MachBikeTransition_TrySlowDown);
    // la Acrobática, en la bajada del Camino Bici, rueda cuesta abajo.
    const rider = session.requirePlayer();
    const idle = ports.clock.now() - lastMoveAt > 180;
    const here = session.effectiveMap();
    const onPullDown = here.contains(rider.position) && isPullDown(here.tileAt(rider.position).behavior);
    if (idle && rider.data.movementMode === 'mach_bike' && session.bikeSpeed > 0) {
      const speed = session.bikeSpeed;
      await handleMove({ type: 'player.move', direction: rider.facing, running: true });
      session.bikeSpeed = Math.max(0, speed - 1);
      return ok(undefined);
    }
    if (idle && rider.data.movementMode === 'acro_bike' && onPullDown && !c.brake) {
      // Rueda hacia atrás sin girarse.
      await handleMove({ type: 'player.move', direction: 'down', running: true, slide: true });
      return ok(undefined);
    }
    await scripts.worldTick();
    // Un entrenador que mira a su alrededor puede descubrir al jugador al girarse.
    if (updateWorld.execute()) await scripts.checkTrainerSight();
    return ok(undefined);
  });
  bus.register('player.interact', async () => {
    if (session.mode !== 'overworld') return ok(undefined);
    if (scripts.isRunning || session.suspendedScript) return ok(undefined);
    const event = services.overworld.interact(session.requirePlayer(), session.effectiveMap(), (await scripts.gameConfig()).field.behaviorScripts);
    if (event?.type === 'script.triggered') {
      ports.events.publish(event);
      // SetMsgSignPostAndVarFacing: también al leerlo con A.
      const facing = session.requirePlayer();
      const front = facing.position.step(facing.facing);
      session.readingSign = event.source === 'sign' && session.effectiveMap().contains(front) && (SIGNPOSTS.has(session.effectiveMap().tileAt(front).behavior) || /^indigo_sign_/.test(session.effectiveMap().tileAt(front).behavior));
      if (event.localId !== undefined) await scripts.revealTrainer(event.localId);
      if (event.hiddenItem) await scripts.pickHiddenItem(event.scriptId, event.hiddenItem);
      else await scripts.run(event.scriptId, event.localId ?? null);
      await scripts.checkFrameScripts();
      return ok(undefined);
    }
    // Casillas con script del juego y huecos de base secreta.
    if (await scripts.interactFallback()) {
      await scripts.checkFrameScripts();
      return ok(undefined);
    }
    // En la Zona Safari a gusto del jugador, poner un objeto delante o quitarlo.
    const area = await scripts.safariAreas.script();
    if (area) {
      await scripts.run(area, null);
      return ok(undefined);
    }
    // Agua: Surf, Cascada, Buceo (según los scripts del juego).
    const water = waterScriptFor(session.requirePlayer(), session.effectiveMap(), await scripts.gameConfig(), session.fixedDiveWarp !== null);
    if (water && (await scripts.followers.allowsWater(session.requirePlayer().data.movementMode, water, await scripts.gameConfig()))) {
      await scripts.run(water, null);
      await scripts.checkFrameScripts();
    }
    return ok(undefined);
  });
  bus.register('dexnav.search', async (c) => {
    if (session.mode === 'overworld' && !scripts.isRunning && !session.suspendedScript) {
      await scripts.visibleWild.clear();
      await scripts.dexNav.start(c.species, c.area);
    }
    return ok(undefined);
  });
  bus.register('dexnav.search_registered', async () => {
    if (session.mode === 'overworld' && !scripts.isRunning && !session.suspendedScript) await scripts.dexNav.pressR();
    return ok(undefined);
  });
  bus.register('game.new', async (c) => done(await newGame.execute(c.options)));
  bus.register('party.reorder', async (c) => {
    const { [c.from]: moved, [c.to]: other } = session.requirePlayer().data.party;
    const r = reorderParty.execute(c.from, c.to);
    if (r.ok && moved && other && moved !== other) recap.reordered(moved, other);
    return r;
  });
  bus.register('party.give_item', async (c) => {
    const mon = session.requirePlayer().data.party[c.partyIndex];
    const r = await heldItems.give(c.partyIndex, c.itemId);
    if (r.ok && mon) recap.gaveItem(mon, c.itemId, r.value.previous, session.openMenu === 'bag' ? 'bag' : 'party');
    return r.ok ? ok(undefined) : r;
  });
  bus.register('party.take_item', async (c) => {
    const mon = session.requirePlayer().data.party[c.partyIndex];
    const r = await heldItems.take(c.partyIndex);
    if (r.ok && mon) recap.tookItem(mon, r.value.item);
    return r.ok ? ok(undefined) : r;
  });
  bus.register('game.delete_save', async (c) => saves.delete(c.slot));
  bus.register('game.import_save', async (c) => saves.import(c.slot, c.data));
  bus.register('battle.submit_actions', async (c) => done(await battleTurn.execute({ kind: 'actions', actions: c.actions })));
  bus.register('battle.replace', async (c) => done(await battleTurn.execute({ kind: 'replacement', partyIndex: c.partyIndex })));
  bus.register('battle.catch', async (c) => done(await battleTurn.execute({ kind: 'catch', itemId: c.itemId })));
  bus.register('battle.swap_moves', async (c) => done(await battleTurn.swapMoves(c.slot, c.a, c.b)));
  bus.register('battle.shift', async (c) => done(await battleTurn.execute({ kind: 'shift', partyIndex: c.partyIndex })));
  /** Cierra el menú que haya abierto: lo que se hace pasa en el mundo. */
  const closeMenu = (): void => {
    if (!session.openMenu) return;
    ports.events.publish({ type: 'menu.closed', menu: session.openMenu });
    session.openMenu = null;
  };
  const useItemNow = async (c: Extract<GameCommand, { type: 'item.use' }>): Promise<Result<void>> => {
    // Las cañas se usan mirando al agua y fuera del menú (como un movimiento de campo).
    const item = await ports.data.getItem(c.itemId).catch(() => null);
    // La regadera y las bayas, mirando a la tierra o a la planta.
    if (item && session.requirePlayer().inventory.quantityOf(c.itemId) > 0 && (await scripts.itemTarget(item))) {
      closeMenu();
      return scripts.useItemOnTarget(item);
    }
    if (item?.effect.kind === 'fishing') {
      if (session.requirePlayer().inventory.quantityOf(c.itemId) <= 0) return err(domainError('item.not_owned', 'No tienes ese objeto.'));
      closeMenu();
      return scripts.useRod(item.effect.rod);
    }
    if (item?.effect.kind === 'bike') {
      if (session.requirePlayer().inventory.quantityOf(c.itemId) <= 0) return err(domainError('item.not_owned', 'No tienes ese objeto.'));
      closeMenu();
      return scripts.useBike(item.effect.bike);
    }
    if (item?.effect.kind === 'exp_share') return scripts.toggleExpShare(session.openMenu === null);
    if (item?.effect.kind === 'vs_seeker') {
      if (session.requirePlayer().inventory.quantityOf(c.itemId) <= 0) return err(domainError('item.not_owned', 'No tienes ese objeto.'));
      closeMenu();
      return scripts.vsSeeker.use();
    }
    if (item?.effect.kind === 'itemfinder') {
      if (session.requirePlayer().inventory.quantityOf(c.itemId) <= 0) return err(domainError('item.not_owned', 'No tienes ese objeto.'));
      closeMenu();
      return scripts.useItemfinder();
    }
    if (item?.effect.kind === 'honey' || item?.effect.kind === 'field_script') {
      if (session.requirePlayer().inventory.quantityOf(c.itemId) <= 0) return err(domainError('item.not_owned', 'No tienes ese objeto.'));
      closeMenu();
      return scripts.useFieldItem(item);
    }
    if (item?.effect.kind === 'escape') {
      closeMenu();
      return scripts.useEscapeRope(item.id, item.name, item.pocket, item.reusable ?? false);
    }
    return useItem.execute({ itemId: c.itemId, targetUid: c.targetUid, forgetMoveIndex: c.forgetMoveIndex ?? null, moveIndex: c.moveIndex ?? null, secondUid: c.secondUid ?? null, choice: c.choice ?? null });
  };
  /** Usa un objeto y lo apunta para contarlo al continuar. */
  const handleUseItem = async (c: Extract<GameCommand, { type: 'item.use' }>): Promise<Result<void>> => {
    const item = await ports.data.getItem(c.itemId).catch(() => null);
    if (item?.effect.kind === 'escape') return recap.during(() => useItemNow(c), (from) => recap.usedItem(item, undefined, undefined, from));
    const target = session.requirePlayer().data.party.find((p) => p.uid === c.targetUid);
    const result = await useItemNow(c);
    if (result.ok && item) recap.usedItem(item, target, target && target.moves.length >= 4 ? target.moves[c.forgetMoveIndex ?? -1]?.moveId : undefined);
    return result;
  };
  bus.register('item.use', handleUseItem);
  bus.register('party.form_move', async (c) => {
    const pending = session.pendingFormMove;
    session.pendingFormMove = null;
    const player = session.requirePlayer();
    const mon = player.data.party.find((p) => p.uid === pending?.uid);
    if (!pending || !mon) return err(domainError('teach.none', 'No hay ningún movimiento pendiente'));
    const slot = { moveId: pending.moveId, pp: maxPp(await ports.data.getMove(pending.moveId), 0), ppUps: 0 };
    if (mon.moves.length >= 4 && c.forgetMoveIndex == null) return err(domainError('teach.full', 'Ya sabe cuatro movimientos'));
    const moves = mon.moves.length < 4 ? [...mon.moves, slot] : mon.moves.map((m, i) => (i === c.forgetMoveIndex ? slot : m));
    session.player = player.with({ party: player.data.party.map((p) => (p.uid === mon.uid ? { ...p, moves } : p)) });
    ports.events.publish({ type: 'party.changed', party: session.player.data.party });
    return ok(undefined);
  });
  // Objeto registrado (SELECT): se registra desde la mochila y se usa con un botón.
  bus.register('item.register', async (c) => {
    const player = session.requirePlayer();
    session.player = player.with({ registeredItem: player.data.registeredItem === c.itemId ? null : c.itemId });
    return ok(undefined);
  });
  bus.register('item.move', async (c) => {
    if (c.pocket === 'pyramid') {
      scripts.pyramid.moveItem(c.from, c.to);
      return ok(undefined);
    }
    const player = session.requirePlayer();
    session.player = player.withInventory(player.inventory.move(c.pocket, c.from, c.to));
    return ok(undefined);
  });
  bus.register('item.sort', async (c) => {
    const player = session.requirePlayer();
    const [items, moves] = await Promise.all([ports.data.getAllItems(), ports.data.getAllMoves()]);
    const nameOf = (id: string): string => {
      const item = items.get(id as never);
      return item?.effect.kind === 'teach_move' ? moves.get(item.effect.moveId as never)?.name ?? item.name : item?.name ?? id;
    };
    session.player = player.withInventory(player.inventory.arrange(c.pocket, sortStacks(player.inventory.pocket(c.pocket), c.by, (id) => items.get(id as never), nameOf)));
    return ok(undefined);
  });
  bus.register('item.toss', async (c) => {
    // Fuera de la Pirámide, su mochila está guardada aparte (al elegir qué tirar antes de guardar los objetos del equipo).
    if (c.pyramid) {
      scripts.pyramid.tossItem(String(c.itemId), c.quantity);
      return ok(undefined);
    }
    const player = session.requirePlayer();
    const item = await ports.data.getItem(c.itemId).catch(() => null);
    if (!item) return err(domainError('item.unknown', 'Objeto desconocido.'));
    if (item.pocket === 'key_items') return err(domainError('item.key_item', 'No se puede tirar.'));
    const removed = player.inventory.remove(item.pocket, c.itemId, Math.max(1, c.quantity));
    if (!removed.ok) return removed;
    session.player = player.withInventory(removed.value);
    ports.events.publish({ type: 'inventory.changed', itemId: c.itemId, quantity: removed.value.quantityOf(c.itemId), inventory: removed.value.toJSON() });
    return ok(undefined);
  });
  bus.register('item.use_registered', async () => {
    const id = session.requirePlayer().data.registeredItem;
    if (!id) return err(domainError('item.none_registered', 'No hay ningún objeto registrado.'));
    // En un concurso de capturas no se usa la mochila.
    if (activeContest(session.requirePlayer().data, (await scripts.gameConfig()).catchContest)) return ok(undefined);
    const item = await ports.data.getItem(id as never).catch(() => null);
    if (item?.effect.kind === 'counter') return scripts.sayItemCount(item.effect.of);
    // Los que se usan en el estuche o eligiendo a un Pokémon abren su pantalla sin pasar por la mochila.
    if (item && ON_SCREEN.has(item.effect.kind) && ports.renderer.useItemOnScreen) {
      if (session.mode !== 'overworld' || session.openMenu || scripts.isRunning || session.suspendedScript) return ok(undefined);
      await ports.renderer.useItemOnScreen(String(item.id));
      return ok(undefined);
    }
    return handleUseItem({ type: 'item.use', itemId: id as never, targetUid: null });
  });
  bus.register('game.save', async (c) => saveGame.execute(c.slot));
  bus.register('events.activate', async (c) => {
    session.activeEvents = new Set(c.ids);
    return ok(undefined);
  });
  bus.register('game.load', async (c) => done(await loadGame.execute(c.slot)));
  // Volar desde el mapa del POKéNAV (OW_FLAG_POKE_RIDER).
  bus.register('map.fly', async (c) => {
    closeMenu();
    return scripts.flyToSection(c.section);
  });
  bus.register('party.field_move', async (c) => {
    // Se usa fuera del menú: lo cierra primero (como al elegirlo en el original).
    closeMenu();
    const mon = session.requirePlayer().data.party[c.partyIndex];
    return recap.during(() => scripts.useFieldMove(c.partyIndex, c.fieldMove, c.targetIndex ?? null), (from) => {
      if (mon) recap.usedFieldMove(mon, c.fieldMove, from);
    });
  });
  bus.register('ui.open_menu', async (c) => {
    session.openMenu = c.menu;
    ports.events.publish({ type: 'menu.opened', menu: c.menu });
    return ok(undefined);
  });
  bus.register('pokedex.set_view', async (c) => {
    if (session.player) session.player = session.player.with({ pokedex: { ...session.player.data.pokedex, view: c.view } });
    return ok(undefined);
  });
  bus.register('pokenav.set_zoom', async (c) => {
    if (session.player) session.player = session.player.with({ regionMapZoomed: c.zoomed });
    return ok(undefined);
  });
  bus.register('safari.retire', async () => {
    const config = await ports.data.getGameConfig().catch(() => null);
    const contest = session.player ? activeContest(session.player.data, config?.catchContest) : null;
    const script = contest ? config?.catchContest?.scripts.retire : config?.safari?.scripts.retire;
    if (script && session.mode === 'overworld' && !scripts.isRunning) {
      await scripts.run(script);
      // Tras el warp a la entrada, su ON_FRAME (salir andando del mostrador).
      await scripts.checkFrameScripts();
    }
    return ok(undefined);
  });
  bus.register('pyramid.menu', async (c) => {
    if (session.mode === 'overworld' && !scripts.isRunning) await scripts.pyramidMenu(c.action);
    return ok(undefined);
  });
  bus.register('ui.close_menu', async (c) => {
    session.openMenu = null;
    ports.events.publish({ type: 'menu.closed', menu: c.menu });
    return ok(undefined);
  });

  const queries: GameQueries = {
    listSaves: () => saves.list(),
    exportSave: (slot) => saves.export(slot),
    passwords: async (slot) => {
      // Llevan dentro el número del entrenador: cada partida tiene las suyas.
      const [save, { passwords }, data] = await Promise.all([saves.export(slot), scripts.gameConfig(), ports.data.getEasyChat()]);
      return save && passwords ? passwords.rewards.map((name, reward) => ({ name, words: passwordPhrase(passwords, data, reward, save.player.trainerId) })) : null;
    },
    strings: () => ports.data.getStrings?.().catch(() => ({})) ?? Promise.resolve({}),
    namingScreen: () => ports.data.getNamingScreen?.().catch(() => null) ?? Promise.resolve(null),
    gameConfig: () => scripts.gameConfig(),
    mapFlights: () => scripts.mapFlights(),
    worldTime: () => worldClock.now(),
    hasItemTarget: async (item) => (await scripts.itemTarget(item)) !== null,
    pyramidBag: () => scripts.pyramid.view(),
    pendingFormMove: async () => {
      const pending = session.pendingFormMove;
      const mon = pending ? session.requirePlayer().data.party.find((p) => p.uid === pending.uid) : undefined;
      return pending && mon && !mon.moves.some((m) => m.moveId === pending.moveId) ? String(pending.moveId) : null;
    },
    regionMap: () => ports.data.getRegionMap().catch(() => null),
    partnerPlan: (state) => services.battle.partnerPlan(state),
    moveAgainst: (state, user, moveId, target) => ({ type: services.battle.moveType(state, user, moveId), against: target ? services.battle.typesOf(state, target) : [] }),
    ability: (id) => ports.data.getAbility(AbilityId(id)).catch(() => null),
    player: () => session.player?.toJSON() ?? null,
    playTimeMs: () => {
      const base = session.player?.data.playTimeMs ?? 0;
      return session.playClockStartedAt === null ? base : base + Math.max(0, ports.clock.now() - session.playClockStartedAt);
    },
  };

  const pokenav = new PokenavService(session, ports.data, ports.random, ports.events);
  const mail = new MailService(session, ports.data, ports.events);
  return { rules: { choose: async (choice) => ports.data.chooseRules?.(choice) }, commands: bus, queries, session, scripts, events: ports.events, pokenav, phone: scripts.phone, radio: scripts.radio, mail, pokeblocks: new PokeblockService(session, ports.events), evolution, dexNav: scripts.dexNav,
    summary: { options: (loc) => scripts.summaryOptions(loc), rename: (loc) => scripts.renameFromSummary(loc), swapMoves: (loc, a, b) => scripts.swapMoves(loc, a, b), relearn: (loc, contest) => scripts.relearnFromSummary(loc, contest) } };
};
