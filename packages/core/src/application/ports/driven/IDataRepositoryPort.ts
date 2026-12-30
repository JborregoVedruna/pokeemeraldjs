import type { ContestJson } from '../../../domain/contest/ContestAi';
import type { DecorationData } from '../../../domain/decoration/Decoration';
import type { EasyChatData } from '../../../domain/easychat/EasyChat';
import type { Item, ItemId } from '../../../domain/items/Item';
import type { Ability, AbilityId } from '../../../domain/pokemon/Ability';
import type { Move, MoveId } from '../../../domain/pokemon/Move';
import type { Species, SpeciesId } from '../../../domain/pokemon/Species';
import type { TypeChart } from '../../../domain/pokemon/TypeChart';
import type { HealLocation, Trainer, TrainerId } from '../../../domain/trainer/Trainer';
import type { MapId, WorldMap } from '../../../domain/world/WorldMap';
import type { ScriptData } from '../../../domain/scripting/ScriptData';
import type { RegionMapData } from '../../../domain/world/RegionMap';
import type { MatchCallData } from '../../../domain/pokenav/MatchCall';
import type { BerryData } from '../../../domain/berries/BerryTree';
import type { RuleChoice } from '../../../domain/config/RuleChoice';
import type { GameConfig } from '../../../domain/config/GameConfig';

/**
 * Driven port de datos estáticos (JSON generados por el data-pipeline).
 * Es asíncrono para permitir carga perezosa por fetch o import dinámico.
 */
export interface IDataRepositoryPort {
  /** Pone las reglas de combate que ha elegido el jugador (RuledData), si el repositorio sabe cambiarlas. */
  chooseRules?(choice: RuleChoice): Promise<void>;
  getSpecies(id: SpeciesId): Promise<Species>;
  /** Textos del original por símbolo (strings-en.json: gText_*, gDaycareText_*…). */
  getStrings?(): Promise<Readonly<Record<string, string>>>;
  /** Pantalla de nombre: su disposición (naming_screen.json) y sus textos (naming_screen-en.json). */
  getNamingScreen?(): Promise<{ readonly layout: unknown; readonly texts: Readonly<Record<string, string>> }>;
  getAllSpecies(): Promise<ReadonlyMap<SpeciesId, Species>>;
  getMove(id: MoveId): Promise<Move>;
  getAllMoves(): Promise<ReadonlyMap<MoveId, Move>>;
  getAbility(id: AbilityId): Promise<Ability>;
  /** Los retos de combates seguidos (challenges.json), si el juego los tiene. */
  getChallenges?(): Promise<import('../../../domain/challenge/Challenge').ChallengeData>;
  /** Las escenas del Pokémon que sigue al jugador (follower_talk.json), si el juego trae las suyas (`FollowersConfig.scenes`). */
  getFollowerTalk?(): Promise<import('../../../domain/world/FollowerTalk').FollowerTalkData>;
  /** Los accesorios y los fondos para vestir a los Pokémon (wardrobe.json), si el juego los tiene. */
  getWardrobe?(): Promise<import('../../../domain/fashion/Wardrobe').WardrobeData>;
  /** Las competiciones de Pokémon (athletics.json), si el juego las tiene. */
  getAthletics?(): Promise<import('../../../domain/athletics/AthleticsRules').AthleticsData>;
  /** Todas las habilidades (para los textos de combate con {B_*_ABILITY}). */
  getAllAbilities?(): Promise<ReadonlyMap<AbilityId, Ability>>;
  getItem(id: ItemId): Promise<Item>;
  getAllItems(): Promise<ReadonlyMap<ItemId, Item>>;
  getTrainer(id: TrainerId): Promise<Trainer>;
  /** Compañero de un combate con pareja (PARTNER_*), si el juego los tiene. */
  getBattlePartner?(id: TrainerId): Promise<Trainer>;
  getTypeChart(): Promise<TypeChart>;
  getMap(id: MapId): Promise<WorldMap>;
  /** Flags que el juego original activa al empezar partida (oculta NPCs de la historia). */
  getNewGameFlags(): Promise<readonly string[]>;
  /** Scripts de eventos de los mapas exportados (scripts.json). */
  getScripts(): Promise<ScriptData>;
  /** Lugares donde se reaparece tras perder (heal_locations.json). */
  getHealLocations(): Promise<readonly HealLocation[]>;
  /** Mapa de la región (region_map.json). */
  getRegionMap(): Promise<RegionMapData>;
  /** Lo propio del juego: iniciales, rival, flags del sistema, specials con datos… (game_config.json). */
  getGameConfig(): Promise<GameConfig>;
  /** Concursos (contest.json): efectos, rivales, ganadores de inicio y la IA. */
  getContest?(): Promise<ContestJson>;
  /** Bayas y árboles iniciales (berries.json). */
  getBerries(): Promise<BerryData>;
  /** Contactos y textos del MATCH CALL (match_call.json). */
  getMatchCall(): Promise<MatchCallData>;
  /** Palabras y pantallas del sistema de frases (Easy Chat). */
  getEasyChat(): Promise<EasyChatData>;
  /** La Colina Entrenador (trainer_hill.json), si el juego la tiene. */
  getTrainerTower?(): Promise<import('../../../domain/trainertower/TrainerTower').TrainerTowerData>;
  getTrainerHill?(): Promise<import('../../../domain/trainerhill/TrainerHill').TrainerHillData>;
  /** El Frente Batalla y las Carpas (frontier.json). */
  getFrontier?(): Promise<import('../../../domain/frontier/Frontier').FrontierData>;
  /** Adornos de las bases secretas y lo que cabe de cada categoría. */
  getDecorations(): Promise<DecorationData>;
}

/** No existe lo que se ha pedido a los datos del juego. */
export class DataNotFoundError extends Error {
  constructor(
    readonly kind: string,
    readonly id: string,
  ) {
    super(`${kind} no encontrado: ${id}`);
    this.name = 'DataNotFoundError';
  }
}
