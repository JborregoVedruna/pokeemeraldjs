import type { TrainerHillMon, TrainerHillTrainerData } from '../trainerhill/TrainerHill';

/**
 * La Torre Entrenador (trainer_tower.c): ocho pisos contra el reloj, en cuatro retos (uno contra uno, dobles, tres seguidos o
 * mezcla). Cada piso dice de qué clase es, sus entrenadores (con seis Pokémon, de los que sacan unos u otros según el piso) y
 * su premio.
 */
export type TowerFloorKind = 'single' | 'double' | 'knockout';

/** El entrenador de un piso; en los dobles, su clase vale por los dos. */
export interface TowerTrainerData extends Omit<TrainerHillTrainerData, 'id' | 'mons'> {
  /** Su gráfico en el mapa (número de OBJ_EVENT_GFX_*); en dobles, el de cada uno. */
  readonly gfx: number;
  readonly gfx2?: number;
  readonly mons: readonly TrainerHillMon[];
}

export interface TowerFloorData {
  readonly kind: TowerFloorKind;
  readonly prize: string;
  readonly trainers: readonly TowerTrainerData[];
}

export interface TrainerTowerData {
  /** Los pisos de cada reto (CHALLENGE_TYPE_*: individual, doble, seguidos y mezcla). */
  readonly challenges: readonly (readonly TowerFloorData[])[];
  /** Qué Pokémon saca cada uno en cada piso (sSingleBattleChallengeMonIdxs…). */
  readonly picks: Readonly<Record<TowerFloorKind, readonly (readonly number[])[]>>;
  readonly maxTime: number;
}

/** Cómo va un reto (struct TrainerTower de la partida). */
export interface TowerRecord {
  /** Fotogramas del reto en curso, sin contar lo que corre desde `runningSince` (ms de juego). */
  readonly timer: number;
  readonly runningSince: number | null;
  readonly bestTime: number;
  readonly floorsCleared: number;
  readonly spokeToOwner: boolean;
  readonly checkedFinalTime: boolean;
  readonly receivedPrize: boolean;
  readonly hasLost: boolean;
}

export interface TrainerTowerState {
  readonly challenge: number;
  readonly records: readonly TowerRecord[];
}

/** ResetTrainerTowerResults. */
export const initialTrainerTower = (challenges: number, maxTime: number): TrainerTowerState => ({
  challenge: 0,
  records: Array.from({ length: challenges }, () => ({ timer: 0, runningSince: null, bestTime: maxTime, floorsCleared: 0, spokeToOwner: false, checkedFinalTime: false, receivedPrize: false, hasLost: false })),
});

/** BuildEnemyParty: los que saca ese entrenador (en dobles, uno de cada uno). */
export const towerTeam = (data: TrainerTowerData, floor: TowerFloorData, floorIndex: number, trainer: number): readonly TrainerHillMon[] => {
  const picks = data.picks[floor.kind][floorIndex % Math.max(1, data.picks[floor.kind].length)] ?? [];
  const mon = (t: number, i: number): TrainerHillMon[] => { const m = floor.trainers[t]?.mons[i]; return m ? [m] : []; };
  if (floor.kind === 'double') return [...mon(0, picks[0] ?? 0), ...mon(1, picks[1] ?? 0)];
  if (floor.kind === 'knockout') return mon(trainer, picks[trainer] ?? 0);
  return picks.flatMap((i) => mon(trainer, i));
};
