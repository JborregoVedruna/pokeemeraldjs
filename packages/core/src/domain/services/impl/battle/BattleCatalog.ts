import type { AbilityFlag } from '../../../pokemon/Ability';
import { gen, type BattleRule } from '../../../config/BattleRules';
import type { Item } from '../../../items/Item';
import { MoveId, type Move } from '../../../pokemon/Move';
import type { Species } from '../../../pokemon/Species';
import type { TypeChart } from '../../../pokemon/TypeChart';

/** Datos estáticos que necesita el motor de combate (los carga la aplicación). */
export interface BattleCatalog {
  readonly species: ReadonlyMap<string, Species>;
  readonly moves: ReadonlyMap<string, Move>;
  readonly items: ReadonlyMap<string, Item>;
  readonly typeChart: TypeChart;
  /** Las IA propias del juego, por su nombre (`GameDefinition.battleAi`). */
  readonly customAi?: Readonly<Record<string, import('../../../battle/CustomAi').CustomAi>>;
  /** Nombres de las habilidades (textos {B_*_ABILITY}); opcional. */
  /** Las funciones opcionales del juego que tocan al combate. */
  readonly features?: import('../../../config/Features').FeatureConfig;
  /** Lo que cambia según el sitio del combate. */
  readonly environments?: import('../../../config/GameConfig').GameConfig['battleEnvironments'];
  readonly abilities?: ReadonlyMap<string, { readonly name: string; readonly description?: string; readonly flags?: readonly AbilityFlag[]; readonly aiRating?: number }>;
}

/**
 * Un valor de gBattleEnvironmentInfo para un sitio, con la generación de su regla (vale el último cambio hasta ella).
 * @returns `null` si el sitio no tiene nada para eso.
 */
export const environmentValue = (catalog: Pick<BattleCatalog, 'environments' | 'features'>, environment: string, what: 'secretPower' | 'secretPowerAnimation' | 'naturePower' | 'camouflage', rule: BattleRule): string | null => {
  const values = catalog.environments?.[environment]?.[what];
  const from = Object.keys(values ?? {}).map(Number).filter((n) => n <= gen(catalog, rule)).sort((a, b) => b - a)[0];
  return from === undefined ? null : values?.[String(from)] ?? null;
};

/** Forcejeo: se usa cuando no quedan PP. Sin tipo (no aplica STAB ni tabla de tipos). */
export const STRUGGLE: Move = {
  id: MoveId('struggle'),
  name: 'Struggle',
  type: 'mystery',
  category: 'physical',
  power: 50,
  accuracy: 0,
  pp: 1,
  priority: 0,
  target: 'random_opponent',
  criticalHitStage: 0,
  effect: { kind: 'struggle', chance: null },
  secondaryEffects: [],
  flags: { makesContact: true, sound: false, punch: false, bite: false, protectable: true, mirrorMove: false, highCritRatio: false },
  description: 'Se usa cuando no quedan PP.',
};

/** Índice de ranura que representa Forcejeo en una BattleAction. */
export const STRUGGLE_SLOT = -1;
