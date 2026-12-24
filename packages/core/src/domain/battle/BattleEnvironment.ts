import { isSurfable, isTallGrass, type TileBehavior } from '../world/TileBehavior';

/** Entornos de combate (BATTLE_ENVIRONMENT_*): deciden el fondo del combate. */
export type BattleEnvironment =
  | 'grass' | 'long_grass' | 'sand' | 'underwater' | 'water' | 'pond' | 'mountain' | 'cave' | 'building' | 'plain'
  | 'frontier' | 'gym' | 'leader' | 'magma' | 'aqua' | 'sidney' | 'phoebe' | 'glacia' | 'drake' | 'champion'
  | 'groudon' | 'kyogre' | 'rayquaza';

export interface BattleEnvironmentInput {
  /** Comportamiento de la casilla del jugador (o la de delante si pesca). */
  readonly behavior: TileBehavior;
  readonly mapType?: string;
  /** Escena de combate del mapa (MAP_BATTLE_SCENE_* sin el prefijo). */
  readonly battleScene?: string;
  readonly surfing: boolean;
  /** Mapa entero de arena (Ruta 113, por la ceniza) o con tormenta de arena. */
  readonly sandy?: boolean;
  /** Clase del entrenador rival (LEADER, CHAMPION…), si es un combate de entrenador. */
  readonly trainerClass?: string | null;
  /** Especie del legendario (combates de legendario: Groudon, Kyogre, Rayquaza). */
  readonly legendary?: string | null;
}

const SCENES: Readonly<Record<string, BattleEnvironment>> = {
  gym: 'gym', magma: 'magma', aqua: 'aqua', sidney: 'sidney', phoebe: 'phoebe', glacia: 'glacia', drake: 'drake', frontier: 'frontier', link: 'frontier',
};

/** BattleSetup_GetEnvironmentId (battle_setup.c): por la casilla y el tipo de mapa. */
const baseEnvironment = ({ behavior, mapType, surfing, sandy }: BattleEnvironmentInput): BattleEnvironment => {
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

/** El entorno con las excepciones de GetBattleEnvironmentOverride (battle_bg.c): legendarios, líderes, escenas del mapa. */
export const battleEnvironment = (input: BattleEnvironmentInput): BattleEnvironment => {
  const legendary = input.legendary?.toLowerCase();
  if (legendary === 'groudon' || legendary === 'kyogre' || legendary === 'rayquaza') return legendary;
  if (input.trainerClass === 'LEADER') return 'leader';
  if (input.trainerClass === 'CHAMPION') return 'champion';
  const scene = input.battleScene ? SCENES[input.battleScene] : undefined;
  if (input.battleScene && scene) return scene;
  if (input.battleScene && !scene) return 'building';
  return baseEnvironment(input);
};
