import type { CaptureContext } from '../mechanics/PokeBalls';
import type { Brand } from '../../shared/Brand';
import type { ItemId } from '../items/Item';
import type { PokemonData, PokemonUid } from '../pokemon/PokemonInstance';
import type { StatStages } from '../pokemon/Stats';
import type { VolatileStatus } from '../pokemon/StatusCondition';
import type { Trainer } from '../trainer/Trainer';
import type { WeatherState } from './Weather';

export type BattleId = Brand<string, 'BattleId'>;
/** Marca un texto como identificador de combate. */
export const BattleId = (value: string): BattleId => value as BattleId;

export type BattleKind = 'wild' | 'trainer';
export type BattleFormat = 'single' | 'double';
export type SideId = 'player' | 'opponent';

/** Posición en el campo: lado + índice (0 en individuales, 0-1 en dobles). */
export interface BattlerRef {
  readonly side: SideId;
  readonly slot: number;
}

/** Estado de un combatiente activo (lo que se pierde al retirarlo). */
export interface ActiveBattler {
  readonly pokemonUid: PokemonUid;
  readonly stages: StatStages;
  readonly volatiles: readonly VolatileStatus[];
  readonly turnsOnField: number;
  readonly lastMoveId: string | null;
  /**
   * Contadores y datos de los estados que se pierden al salir del campo (confusión, Atadura, Drenadoras, Sustituto,
   * Otra Vez, Mofa…): clave -> número o texto.
   */
  readonly vol?: Readonly<Record<string, number | string>>;
}

export interface SideConditions {
  readonly reflectTurns: number;
  readonly lightScreenTurns: number;
  readonly safeguardTurns: number;
  readonly mistTurns: number;
  readonly tailwindTurns: number;
  readonly spikesLayers: number;
  readonly toxicSpikesLayers: number;
  readonly stealthRock: boolean;
  /** Velo Aurora y Red Viscosa (expansion). */
  readonly auroraVeilTurns?: number;
  readonly stickyWeb?: boolean;
  /** Puntas de acero de G-Maxiacero (HAZARDS_STEELSURGE). */
  readonly steelsurge?: boolean;
}

export interface BattleSide {
  readonly id: SideId;
  readonly party: readonly PokemonData[];
  readonly active: readonly (ActiveBattler | null)[];
  readonly conditions: SideConditions;
  readonly trainer: Trainer | null;
  /** Segundo entrenador del lado (BATTLE_TYPE_TWO_OPPONENTS) o compañero del jugador (BATTLE_TYPE_INGAME_PARTNER). */
  readonly trainerB?: Trainer | null;
  /**
   * De quién es cada Pokémon del equipo (0 el primer entrenador, 1 el segundo), cuando el lado tiene dos: cada uno
   * saca a los suyos en su hueco (0 el primero, 1 el segundo).
   */
  readonly owners?: readonly number[];
}

/** Mecánicas que se activan al elegir el movimiento (enum Gimmick): Megaevolución, movimiento Z, Ultraexplosión, Dinamax y Teracristalización. */
export type GimmickKind = 'mega' | 'z_move' | 'ultra_burst' | 'dynamax' | 'tera';
/** En el orden en que se miran (AssignUsableGimmicks: la primera que se puede). */
export const GIMMICK_KINDS: readonly GimmickKind[] = ['mega', 'ultra_burst', 'z_move', 'dynamax', 'tera'];

/** Acción elegida para un combatiente en la fase de selección. */
export type BattleAction =
  | { readonly kind: 'fight'; readonly actor: BattlerRef; readonly moveSlot: number; readonly target: BattlerRef; /** Palacio Batalla: no llega a usarlo (palaceUnableToUseMove). */ readonly loaf?: boolean; /** Activa esta mecánica antes de usarlo (RET_GIMMICK). */ readonly gimmick?: GimmickKind }
  | { readonly kind: 'switch'; readonly actor: BattlerRef; readonly partyIndex: number }
  | { readonly kind: 'item'; readonly actor: BattlerRef; readonly itemId: ItemId; readonly targetPartyIndex: number | null; /** Éter: el movimiento. */ readonly moveIndex?: number }
  | { readonly kind: 'run'; readonly actor: BattlerRef }
  /** Zona Safari (B_ACTION_SAFARI_*): lanzar una Safari Ball, un Pokécubo (gusto: 0 curioso, 1 encantado, 2 lo
   * ignora) o acercarse; el salvaje "observa con atención". */
  | { readonly kind: 'safari_ball'; readonly actor: BattlerRef }
  /** `pokeblockIndex`: el hueco del estuche (el caso de uso rellena nombre, color y reacción y lo gasta). */
  | { readonly kind: 'safari_pokeblock'; readonly actor: BattlerRef; readonly pokeblockIndex?: number; readonly name: string; readonly color?: number; readonly reaction: number }
  | { readonly kind: 'safari_go_near'; readonly actor: BattlerRef }
  /** Cebo y roca (SAFARI_ACTIONS_FRLG). */
  | { readonly kind: 'safari_bait'; readonly actor: BattlerRef }
  | { readonly kind: 'safari_rock'; readonly actor: BattlerRef }
  | { readonly kind: 'safari_watch'; readonly actor: BattlerRef };

/** Fases de la máquina de estados del combate. */
export type BattlePhase =
  | 'intro'
  | 'awaiting_actions'
  | 'resolving_turn'
  | 'awaiting_replacement'
  /** Ida y Vuelta, Relevo…: el jugador elige quién entra a mitad de turno (BattleState.pending). */
  | 'awaiting_switch'
  | 'awaiting_move_learn'
  /** ESTILO DE COMBATE CAMBIO: el rival va a sacar a otro y el jugador puede cambiar antes (field.shiftNext). */
  | 'awaiting_shift'
  /** Con `battle.catchAfterWinFlag`: el salvaje ha caído y se elige la Poké Ball que se le lanza. */
  | 'awaiting_catch'
  | 'finished';

export type BattleOutcome =
  | { readonly kind: 'win' }
  /** `forfeited`: el jugador se ha rendido contra un entrenador. */
  | { readonly kind: 'lose'; readonly forfeited?: boolean }
  | { readonly kind: 'draw' }
  | { readonly kind: 'fled' }
  | { readonly kind: 'opponent_fled' }
  | { readonly kind: 'caught'; readonly pokemonUid: PokemonUid }
  /** B_OUTCOME_NO_SAFARI_BALLS: se gastó la última Safari Ball sin capturarlo. */
  | { readonly kind: 'no_safari_balls' }
  /** B_OUTCOME_FORFEITED: el jugador se rindió con HUIR en un combate de instalación. */
  | { readonly kind: 'forfeited' };

export interface BattleState {
  readonly id: BattleId;
  readonly kind: BattleKind;
  readonly format: BattleFormat;
  readonly phase: BattlePhase;
  readonly turn: number;
  readonly sides: Readonly<Record<SideId, BattleSide>>;
  readonly weather: WeatherState;
  readonly escapeAttempts: number;
  /** false en combates de guion (el primer combate del profesor): no se puede huir. */
  readonly canEscape: boolean;
  /** Combatientes que han participado contra cada rival (para repartir experiencia). */
  readonly participants: Readonly<Record<string, readonly PokemonUid[]>>;
  readonly outcome: BattleOutcome | null;
  /** Combate salvaje: lo que miran las Poké Balls del lugar y del jugador. */
  readonly capture?: CaptureContext;
  /** Id de entrenador del jugador (experiencia de los intercambiados). */
  readonly playerTrainerId?: number;
  /** Datos del campo que duran entre turnos (Deseo, Premonición, Día de Pago, Copión…): clave -> valor. */
  readonly field?: Readonly<Record<string, number | string>>;
  /** Turno a medias mientras el jugador elige quién entra (fase awaiting_switch): las acciones que faltan. */
  /** Reglas de instalación del Frente: el Palacio (los movimientos los elige la naturaleza). */
  readonly rules?: { /** Arena Batalla: tres turnos y juicio. */ readonly arena?: boolean; readonly palace?: Readonly<Record<string, { readonly percents: readonly number[]; readonly flavor: string; readonly target: number }>> };
  readonly pending?: {
    readonly actor: BattlerRef;
    readonly batonPass: boolean;
    readonly shedTail: boolean;
    readonly remaining: readonly BattleAction[];
    /** Los que se retiran después de él por el mismo movimiento. */
    readonly next?: readonly { readonly ref: BattlerRef; readonly batonPass: boolean; readonly shedTail: boolean }[];
  };
}
