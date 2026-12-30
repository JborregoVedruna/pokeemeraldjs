import type { GameConfig } from '../config/GameConfig';
import { isSurfable, isTallGrass, type TileBehavior } from '../world/TileBehavior';

/** Entornos de combate (BATTLE_ENVIRONMENT_*). Los fondos propios de un juego (`GameConfig.battleScenes`) son otros nombres. */
export type BattleEnvironment =
  | 'grass' | 'long_grass' | 'sand' | 'underwater' | 'water' | 'pond' | 'mountain' | 'cave' | 'building' | 'plain'
  | 'frontier' | 'gym' | 'leader' | 'champion'
  | (string & {});

export interface BattleEnvironmentInput {
  /** Comportamiento de la casilla del jugador (o la de delante si pesca). */
  readonly behavior: TileBehavior;
  readonly mapType?: string;
  readonly mapId?: string;
  /** Escena de combate del mapa (MAP_BATTLE_SCENE_* sin el prefijo). */
  readonly battleScene?: string;
  readonly surfing: boolean;
  /** Mapa entero de arena (Ruta 113, por la ceniza) o con tormenta de arena. */
  readonly sandy?: boolean;
  /** Clase del entrenador rival (LEADER, CHAMPION…), si es un combate de entrenador. */
  readonly trainerClass?: string | null;
  /** La especie del salvaje, por si tiene su propio fondo. */
  readonly legendary?: string | null;
  /** Los fondos propios del juego. */
  readonly own?: GameConfig['battleScenes'];
}

/** Dónde se combate. */
export interface BattlePlace {
  /** El sitio (gBattleEnvironment): lo miran Poder Secreto, Adaptación o Camuflaje, y decide cómo se entra. */
  readonly environment: BattleEnvironment;
  /** El fondo que se dibuja (GetBattleEnvironmentOverride): puede ser otro, propio del mapa o del rival. */
  readonly backdrop: BattleEnvironment;
}

/** Las clases de entrenador con fondo propio. */
const CLASSES: Readonly<Record<string, string>> = { LEADER: 'leader', CHAMPION: 'champion' };

/** El sitio (BattleSetup_GetEnvironmentId, battle_setup.c): por la casilla y el tipo de mapa. */
export const battleEnvironment = ({ behavior, mapType, surfing, sandy }: BattleEnvironmentInput): BattleEnvironment => {
  if (isTallGrass(behavior)) return 'grass';
  if (behavior === 'long_grass') return 'long_grass';
  if (behavior === 'sand' || behavior === 'deep_sand') return 'sand';
  const water = isSurfable(behavior);
  switch (mapType) {
    case 'underground':
      if (behavior === 'indoor_encounter') return 'building';
      if (water) return 'pond';
      return 'cave';
    case 'indoor':
    case 'secret_base':
      return 'building';
    case 'underwater':
      return 'underwater';
    case 'ocean_route':
      return water ? 'water' : 'plain';
    default:
      break;
  }
  // MetatileBehavior_IsDeepOrOceanWater (sin el agua tranquila de Arrecípolis).
  if (behavior === 'deep_water' || behavior === 'dive_water') return 'water';
  if (water) return 'pond';
  if (behavior === 'mountain_top') return 'mountain';
  // Haciendo Surf por debajo de un puente.
  if (surfing && /^bridge_pond/.test(behavior)) return 'pond';
  if (surfing && behavior === 'bridge_ocean') return 'water';
  return sandy ? 'sand' : 'plain';
};

/** El fondo, con las excepciones de GetBattleEnvironmentOverride (battle_bg.c): legendarios, líderes, escenas del mapa. */
export const battleBackdrop = (input: BattleEnvironmentInput): BattleEnvironment => {
  const legendary = input.legendary?.toLowerCase();
  if (legendary && input.own?.legendaries.includes(legendary)) return legendary;
  const always = input.mapId ? input.own?.maps?.[input.mapId] : undefined;
  if (always) return always;
  const own = input.trainerClass ? CLASSES[input.trainerClass] : undefined;
  if (own) return own;
  if (input.battleScene) return input.own?.scenes[input.battleScene] ?? 'building';
  return battleEnvironment(input);
};

/** Las clases de entrenador cuyo combate es de los importantes (FRIENDSHIP_EVENT_LEAGUE_BATTLE): líderes, Alto Mando y Campeón. */
export const LEAGUE_CLASSES: ReadonlySet<string> = new Set(['LEADER', 'ELITE FOUR', 'CHAMPION']);
