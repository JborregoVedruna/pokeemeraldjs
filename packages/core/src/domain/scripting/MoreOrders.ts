/** Órdenes de guion de expansion que no usa ningún juego del original: solo dicen lo que hay que hacer, sin tocar nada del intérprete. */
import { battlerAtPosition, openingStatus, positionNumber } from '../battle/BattleOpening';
import type { BattleStat } from '../pokemon/Stats';
import type { ScriptArg } from './ScriptData';
import type { ScriptEffect } from './ScriptEngine';

/** Lo que el intérprete le presta a una orden. */
export interface OrderContext {
  /** El número de un argumento: tal cual, el de la variable o el de la constante. */
  readonly value: (arg: ScriptArg | undefined) => number;
  /** El nombre de la constante con ese prefijo, aunque venga en una variable. */
  readonly named: (prefix: string, arg: ScriptArg | undefined) => ScriptArg | undefined;
}

/** Las características de settotemboost, en su orden. */
const STATS: readonly BattleStat[] = ['attack', 'defense', 'speed', 'spAttack', 'spDefense', 'accuracy', 'evasion'];
/** Las de sus atajos: `totemboost_spatk2`, el ataque especial dos niveles. */
const SHORT: Readonly<Record<string, BattleStat>> = { atk: 'attack', def: 'defense', speed: 'speed', spatk: 'spAttack', spdef: 'spDefense', acc: 'accuracy', evas: 'evasion' };

/** El que empieza el combate con otros niveles. */
const boost = (position: ScriptArg | undefined, value: OrderContext['value'], stats: Partial<Record<BattleStat, number>>): ScriptEffect => {
  const at = battlerAtPosition(typeof position === 'string' && position.startsWith('VAR_') ? value(position) : positionNumber(position));
  return { kind: 'battle_opening', opening: { boosts: [{ at, stats }] } };
};

/** El efecto de una de estas órdenes; `null`, no es ninguna. */
export const moreOrder = (op: string, args: readonly ScriptArg[], { value }: OrderContext): ScriptEffect | null => {
  const [first, ...rest] = args;
  // totemboost_<característica><niveles> <posición>.
  const totem = /^totemboost_([a-z]+)([12])$/.exec(op);
  const stat = totem ? SHORT[totem[1] ?? ''] : undefined;
  if (stat) return boost(first, value, { [stat]: Number(totem?.[2]) });
  switch (op) {
    // setstartingstatus STARTING_STATUS_X: el próximo combate empieza con eso.
    case 'setstartingstatus':
      return { kind: 'battle_opening', opening: { statuses: [openingStatus(String(first))] } };
    // settotemboost <posición>, <ataque>, <defensa>, <velocidad>, <at. esp.>, <def. esp.>, <precisión>, <evasión>.
    case 'settotemboost':
      return boost(first, value, Object.fromEntries(STATS.flatMap((name, i) => (value(rest[i]) !== 0 ? [[name, value(rest[i])]] : []))));
    default:
      return null;
  }
};
