import type { Brand } from '../../shared/Brand';
import type { Nature } from '../pokemon/Nature';
import type { MoveId } from '../pokemon/Move';
import type { SpeciesId } from '../pokemon/Species';
import type { EffortValues, IndividualValues } from '../pokemon/Stats';
import type { ItemId } from '../items/Item';

export type TrainerId = Brand<string, 'TrainerId'>;
/** Marca un texto como identificador de entrenador. */
export const TrainerId = (value: string): TrainerId => value as TrainerId;

/** Plantilla de Pokémon de entrenador (formato de src/data/trainers.party). */
export interface TrainerPokemonTemplate {
  readonly speciesId: SpeciesId;
  readonly level: number;
  readonly nickname?: string;
  readonly heldItemId?: ItemId;
  readonly abilityId?: string;
  readonly nature?: Nature;
  /** Sexo forzado (Gran Encanto en cabeza); no cuenta en las especies de un solo sexo. */
  readonly gender?: 'male' | 'female';
  readonly ivs?: Partial<IndividualValues>;
  readonly evs?: Partial<EffortValues>;
  /** Si se omite, se usan los 4 últimos movimientos aprendidos por nivel. */
  readonly moves?: readonly MoveId[];
  /** Dinamax y Teracristalización (Dynamax Level, Gigantamax y Tera Type de trainers.party): si los tiene, la IA los usa. */
  readonly dynamaxLevel?: number;
  readonly gigantamaxFactor?: boolean;
  readonly teraType?: string;
  /** La cápsula con sellos de su bola (SetTrMonCapsule). */
  readonly capsule?: import('../seals/Seals').BallCapsule;
  /** Con lo que sale ya encima: un problema de estado, y los PS que le quedan en tanto por ciento. */
  readonly status?: import('../pokemon/StatusCondition').MajorStatus;
  readonly hpPercent?: number;
  /** Sus papeles, si el equipo se saca de un grupo. */
  readonly tags?: readonly import('./TrainerPool').PoolTag[];
}

/** AI_FLAG_* simplificados. */
export type TrainerAiFlag = 'check_bad_move' | 'try_to_faint' | 'check_viability' | 'force_setup_first_turn' | 'risky' | 'smart_switching' | 'random'
  // Los que no usa ningún entrenador de Esmeralda.
  | 'try_to_2hko' | 'prefer_baton_pass' | 'hp_aware' | 'powerful_status' | 'negate_unaware' | 'will_suicide' | 'prefer_status_moves' | 'stall'
  | 'ace_pokemon' | 'double_ace_pokemon' | 'sequence_switching' | 'conservative' | 'prefer_highest_damage_move' | 'randomize_party_indices'
  // Lo que sabe o supone del otro equipo y lo que adivina.
  | 'omniscient' | 'ability_omniscience' | 'item_omniscience' | 'move_omniscience' | 'weigh_ability_prediction' | 'assume_stab' | 'assume_status_moves'
  | 'predict_switch' | 'predict_incoming_mon' | 'predict_move'
  | 'smart_mon_choices' | 'randomize_switchin' | 'pp_stall_prevention' | 'smart_tera' | 'attacks_partner' | 'know_opponent_party' | 'deep_partner_thinking';

/** Los de `wild.extraAiFlags` por su bit (AI_FLAG_*, los quince primeros). */
export const AI_FLAG_BITS: readonly (TrainerAiFlag | null)[] = [
  'check_bad_move', 'try_to_faint', 'check_viability', 'force_setup_first_turn', 'risky', 'try_to_2hko', 'prefer_baton_pass', null, 'hp_aware', 'powerful_status',
  'negate_unaware', 'will_suicide', 'prefer_status_moves', 'stall', 'smart_switching',
];

export interface Trainer {
  readonly id: TrainerId;
  readonly trainerClass: string;
  readonly name: string;
  readonly gender: 'male' | 'female';
  readonly party: readonly TrainerPokemonTemplate[];
  /** El equipo se saca de `party`, que es más larga. */
  readonly pool?: import('./TrainerPool').TrainerPool;
  /** Lo que cambia en otros niveles de dificultad (`difficulty.variable`). */
  readonly difficulties?: { readonly [K in 'easy' | 'normal' | 'hard']?: Partial<Pick<Trainer, 'party' | 'pool' | 'items' | 'aiFlags' | 'doubleBattle' | 'startingStatuses' | 'slides'>> };
  /** Lo que dice en mitad del combate (trainer_slide.c). */
  readonly slides?: import('./TrainerSlides').TrainerSlides;
  readonly items: readonly ItemId[];
  readonly aiFlags: readonly TrainerAiFlag[];
  readonly doubleBattle: boolean;
  /** «Starting Status»: lo que ya hay en el campo al empezar (`BattleOpening.statuses`). */
  readonly startingStatuses?: readonly string[];
  readonly baseReward: number;
  /** La Poké Ball de su clase (gTrainerClasses); sin poner, la normal. */
  readonly ball?: string;
  readonly sprite: string;
  readonly introText: string | null;
  readonly defeatText: string | null;
  /** Música mientras el entrenador se acerca (mus_encounter_*), o null si no tiene. */
  readonly encounterMusic: string | null;
  /** Música del combate (mus_vs_trainer, mus_vs_rival…). */
  readonly battleMusic: string;
  /** Música al ganar (si no se indica, la general de la configuración del juego). */
  readonly victoryMusic?: string;
  /** "Multi Party: Half": con dos entrenadores en un lado, solo saca sus tres primeros Pokémon. */
  readonly multiHalfParty?: boolean;
  /** Sprite de espaldas (los compañeros de los combates con pareja): imagen de 64×64 por fotograma. */
  readonly backSprite?: string;
  /** Entra con su retrato (B_TRANSITION_MUGSHOT): el color de su franja y cómo se coloca su foto. */
  readonly mugshot?: { readonly color: string; readonly x: number; readonly y: number; readonly scale: number };
  /** Entra con su propia presentación (una franja, el «VS», su retrato y su nombre): cómo se llaman sus dibujos (`showcase/<nombre>.png` y `_band.png`). */
  readonly showcase?: string;
}

/** Flag que marca a un entrenador como derrotado (en el original, trainer + TRAINER_FLAGS_START). */
export const trainerFlag = (trainerConstant: string): string => `FLAG_DEFEATED_${trainerConstant}`;

/** Lugar al que se vuelve tras perder un combate (heal_locations.json). */
export interface HealLocation {
  readonly id: string;
  readonly mapId: string;
  readonly x: number;
  readonly y: number;
  /** Quién cura al reaparecer tras perder (respawn_npc: LOCALID_* de la enfermera). */
  readonly healer?: string;
  /** Es la casa del jugador (IsLastHealLocationPlayerHouse): cura la madre. */
  readonly home?: true;
  /** A dónde se llega volando (o con Teletransporte): fuera del Centro Pokémon. */
  readonly fly?: { readonly mapId: string; readonly x: number; readonly y: number };
}
