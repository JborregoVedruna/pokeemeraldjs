import { gen } from '../../domain/config/BattleRules';
import type { GameConfig } from '../../domain/config/GameConfig';
import { timeOfDay } from '../../domain/world/TimeOfDay';
import type { IClockPort } from '../ports/driven/IClockPort';

/**
 * La hora del día, para el combate que la necesita: solo con las curaciones de la 2.ª generación (B_TIME_OF_DAY_HEALING_MOVES).
 * @param config La configuración del juego, con sus reglas y sus horas.
 * @param clock El reloj del dispositivo.
 * @returns Lo que se añade a `BattleSetup.progress` (vacío si la regla no la mira).
 */
export const hourForBattle = (config: GameConfig, clock: IClockPort | null): Readonly<Record<string, string>> =>
  gen(config, 'timeOfDayHealingMoves') === 2 ? { timeOfDay: timeOfDay(new Date(clock?.now() ?? Date.now()).getHours(), config.timesOfDay) } : {};
