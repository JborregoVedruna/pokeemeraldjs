import { type ItemId } from '../items/Item';
import type { PokemonType } from '../pokemon/PokemonType';
import type { BattlerRef } from '../battle/BattleTypes';
import type { CaptureContext } from '../mechanics/PokeBalls';
import type { PokemonUid } from '../pokemon/PokemonInstance';
import type { MoveId } from '../pokemon/Move';
import type { Result } from '../../shared/Result';
import type { BattleAction, BattleFormat, BattleKind, BattleState, GimmickKind } from '../battle/BattleTypes';
import type { BattleOpening } from '../battle/BattleOpening';
import type { WeatherState } from '../battle/Weather';
import type { DomainEvent } from '../events/DomainEvent';
import type { PokemonData } from '../pokemon/PokemonInstance';
import type { Trainer } from '../trainer/Trainer';

/** Lo que dice el profesor en el primer combate (battle_controller_oak_old_man.c). */
export interface CoachTexts {
  /** Al salir los dos: antes, con el recuadro del rival a la luz y después. */
  readonly start: readonly [string, string, string];
  readonly damage: string;
  readonly stats: string;
  readonly hp: string;
  readonly party: readonly string[];
  readonly noRunning: string;
  readonly win: string;
  readonly lose: string;
  /** El objeto con el que habla de los PS. */
  readonly potion: string;
}

export interface BattleSetup {
  /** gBattleEnvironment: Burmy cambia de manto según el lugar al acabar. */
  readonly environment?: string;
  readonly kind: BattleKind;
  readonly format: BattleFormat;
  readonly playerParty: readonly PokemonData[];
  readonly opponentParty: readonly PokemonData[];
  readonly opponentTrainer: Trainer | null;
  /** Dos entrenadores rivales a la vez (BATTLE_TYPE_TWO_OPPONENTS): el segundo y de quién es cada Pokémon. */
  readonly opponentTrainerB?: Trainer | null;
  readonly opponentOwners?: readonly number[];
  /**
   * Compañero del jugador (BATTLE_TYPE_INGAME_PARTNER, combates con pareja): su ficha y de quién es cada Pokémon del
   * equipo del jugador (0 el jugador, 1 el compañero). El compañero lo maneja la IA desde el hueco 1.
   */
  readonly playerPartner?: Trainer | null;
  readonly playerOwners?: readonly number[];
  readonly initialWeather: WeatherState;
  /** Turnos de Espacio Raro con los que empieza. */
  readonly trickRoom?: number;
  /** Campo que trae el clima del mapa (tormenta: eléctrico; niebla: de niebla). */
  readonly initialTerrain?: 'electric' | 'misty' | 'grassy' | 'psychic' | null;
  /** Lo que ya está puesto al empezar, por un guion o por el entrenador. */
  readonly opening?: BattleOpening;
  /** Combate de la Zona Safari: las Safari Balls que quedan, la Safari Ball y el nombre del jugador (para los textos). */
  readonly safari?: { readonly balls: number; readonly ball: string; readonly playerName: string; readonly catchMultiplier?: number; /** Con cebo y rocas en vez de Pokécubos y acercarse. */ readonly baitAndRocks?: boolean };
  /** BATTLE_TYPE_GHOST: un fantasma que no se sabe quién es (nadie puede atacar) o que se descubre al empezar. */
  readonly ghost?: 'unknown' | 'unveiled';
  /** BATTLE_TYPE_FIRST_BATTLE con el profesor al lado: lo que va diciendo. */
  readonly coach?: CoachTexts;
  /** Un combate que solo se mira: sin críticos y, si es exacto, sin fallos ni efectos por suerte en el rival. */
  readonly demo?: 'watched' | 'exact';
  /** BATTLE_TYPE_ROAMER (Latios/Latias errantes): con AI_Roaming, el salvaje huye en su turno salvo que esté atrapado. */
  readonly roamer?: boolean;
  /** Combate de instalación (BATTLE_TYPE_TRAINER_HILL / FRONTIER): sin experiencia (BattleTypeAllowsExp). */
  readonly facility?: boolean;
  /** Arena Batalla (BATTLE_TYPE_ARENA): tres turnos por enfrentamiento y juicio. */
  readonly arena?: boolean;
  /** Mecánicas cuyo objeto clave lleva el jugador en la mochila (Mega Aro, Pulsera Z…: CheckBagHasItem). */
  readonly gimmicks?: readonly GimmickKind[];
  /** El nombre del jugador (para los textos del árbitro y de la Megaevolución). */
  readonly playerName?: string;
  /** Palacio Batalla (BATTLE_TYPE_PALACE): las naturalezas y sus estilos (gNaturesInfo). */
  readonly palace?: Readonly<Record<string, { readonly percents: readonly number[]; readonly flavor: string; readonly target: number }>>;
  /** Combate salvaje: lo que miran las Poké Balls del lugar y del jugador. */
  readonly capture?: CaptureContext;
  /** Por defecto true. */
  readonly canEscape?: boolean;
  /** Reglas de los salvajes que enciende el juego (`wild.*`). */
  readonly wild?: {
    /** Ni huir ni Rugido o Teletransporte. */
    readonly noRunning?: true;
    readonly noCatching?: true;
    /** Concurso de capturas: solo se lanza esta bola, y quedan estas. */
    readonly contest?: { readonly ball: string; readonly balls: number };
    /** Con la IA de los entrenadores, según su nivel. */
    readonly smart?: true;
    /** A quién ataca cada especie si va a su lado. */
    readonly naturalEnemies?: Readonly<Record<string, string>>;
  };
  /** Topes, Repartir Experiencia de todo el equipo, sin mochila… (`battleProgress`), a `BattleState.field`. */
  readonly progress?: Readonly<Record<string, number | string>>;
  /** ESTILO DE COMBATE CAMBIO: preguntar si cambiar cuando el rival entrenador va a sacar a otro (individuales). */
  readonly shiftStyle?: boolean;
  /** Id de entrenador del jugador (los Pokémon de otro entrenador ganan ×1,5 de experiencia). */
  readonly playerTrainerId?: number;
}

/** Resultado de cada transición: nuevo estado + eventos en orden de reproducción. */
export interface BattleTransition {
  readonly state: BattleState;
  readonly events: readonly DomainEvent[];
}

/**
 * Máquina de estados pura por turnos (implementación en FASE 3).
 * No guarda estado propio: recibe un BattleState y devuelve el siguiente.
 */
export interface BattleEngine {
  start(setup: BattleSetup): BattleTransition;
  /**
   * Con quién lucharía la IA que lleva a ese combatiente y en qué orden, si puede llevar a `count` (BXPY_GetEnemyEnterMons):
   * sitios dentro del equipo de su lado. No empieza ningún combate.
   */
  pickTeam(setup: BattleSetup, ref: BattlerRef, count: number): readonly number[];
  /** Cambia de sitio dos movimientos de uno del jugador (B_MOVE_REARRANGEMENT_IN_BATTLE, hasta la 3.ª generación). */
  swapMoves(state: BattleState, slot: number, a: number, b: number): Result<BattleTransition>;
  /** Acciones que puede elegir el combatiente indicado en la fase actual. */
  legalActions(state: BattleState, actor: BattleAction['actor']): readonly BattleAction[];
  /**
   * Registra las acciones del jugador; la IA elige las del rival (menos las que se den hechas, en los combates que solo se miran) y,
   * cuando están todas, se resuelve el turno completo.
   */
  submitActions(state: BattleState, actions: readonly BattleAction[]): Result<BattleTransition>;
  /** El movimiento que va a usar el compañero este turno y contra quién, si ya se puede saber. */
  partnerPlan(state: BattleState): { readonly moveId: MoveId; readonly target: BattleAction['actor'] } | null;
  /** Sustituye a un Pokémon debilitado (fase awaiting_replacement). */
  submitReplacement(state: BattleState, partyIndex: number): Result<BattleTransition>;
  /**
   * Aprende un movimiento al subir de nivel (tras battle.move_learn_prompt) olvidando el del hueco `slot`
   * (Cmd_yesnoboxlearnmove: el nuevo con todos sus PP). Vale en cualquier fase, también al acabar el combate.
   */
  learnMove(state: BattleState, uid: PokemonUid, moveId: MoveId, slot: number): Result<BattleTransition>;
  /** Fase awaiting_catch: la Poké Ball que se le lanza al salvaje ya vencido (null: ninguna). */
  submitCatch(state: BattleState, ballId: ItemId | null): Result<BattleTransition>;
  /** Fase awaiting_shift: el jugador cambia (partyIndex) o no (null) y el rival saca al suyo. */
  submitShift(state: BattleState, partyIndex: number | null): Result<BattleTransition>;
  /** El tipo con el que golpearía ahora un movimiento y los tipos que tiene ahora un combatiente (para el menú). */
  moveType(state: BattleState, user: BattlerRef, moveId: MoveId): PokemonType | null;
  typesOf(state: BattleState, ref: BattlerRef): readonly PokemonType[];
  /** Plegaria Vital: revive con la mitad de los PS al debilitado elegido del jugador. */
  revive(state: BattleState, partyIndex: number): Result<BattleTransition>;
}
