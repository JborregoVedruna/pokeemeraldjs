/** Órdenes de guion de expansion que no usa ningún juego del original: solo dicen lo que hay que hacer, sin tocar nada del intérprete. */
import { battlerAtPosition, openingStatus, positionNumber } from '../battle/BattleOpening';
import type { BattleStat } from '../pokemon/Stats';
import { readGift } from './GiftMon';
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

/** Una consulta o un cambio sobre un Pokémon del jugador; lo que conteste, a VAR_RESULT. */
const mon = (name: string, args: readonly (number | string)[], answers = false): ScriptEffect => ({ kind: 'mon_order', name, resultVar: answers ? 'VAR_RESULT' : null, args });

/** Qué enseña cada consulta de tres IV o EV, en el orden de los textos. */
const SHOWN: Readonly<Record<string, readonly string[]>> = { offensive: ['attack', 'spAttack', 'speed'], defensive: ['hp', 'defense', 'spDefense'] };

/** Los `special` que solo pasan sus variables a otra orden: el hueco va en VAR_0x8004 y el valor, en VAR_RESULT. */
export const moreSpecial = (action: string, value: OrderContext['value']): ScriptEffect | null => {
  const shown = /^mon\.(offensive|defensive)_(evs|ivs)$/.exec(action);
  if (shown) return mon('show_stats', [value('VAR_0x8004'), shown[2] ?? '', ...(SHOWN[shown[1] ?? ''] ?? [])]);
  switch (action) {
    case 'mon.set_mint': return mon('set_mint', [value('VAR_0x8004'), value('VAR_RESULT')]);
    case 'mon.set_ability': return mon('set_ability', [value('VAR_0x8004'), value('VAR_RESULT')]);
    case 'code.enter': return { kind: 'enter_code' };
    case 'code.check': return { kind: 'check_code', code: '' };
    default: return null;
  }
};

/** El efecto de una de estas órdenes; `null`, no es ninguna. */
export const moreOrder = (op: string, args: readonly ScriptArg[], { value, named }: OrderContext): ScriptEffect | null => {
  const [first, ...rest] = args;
  // totemboost_<característica><niveles> <posición>.
  const totem = /^totemboost_([a-z]+)([12])$/.exec(op);
  const stat = totem ? SHORT[totem[1] ?? ''] : undefined;
  if (stat) return boost(first, value, { [stat]: Number(totem?.[2]) });
  /** Un argumento que puede ir por su nombre: el de la constante o el número de la variable. */
  const raw = (arg: ScriptArg | undefined): number | string => (typeof arg === 'string' && !arg.startsWith('VAR_') ? arg : value(arg));
  switch (op) {
    // Entrenamiento extremo, Gigamax, teratipo, estado y PS (script_pokemon_util.c). El hueco va al final.
    case 'canhypertrain': return mon('can_hyper_train', [value(rest[0]), raw(first)], true);
    case 'hypertrain': return mon('hyper_train', [value(rest[0]), raw(first)]);
    case 'hasgigantamaxfactor': return mon('gigantamax', [value(first)], true);
    case 'togglegigantamaxfactor': return mon('toggle_gigantamax', [value(first)], true);
    case 'checkteratype': return mon('tera_type', [value(first)], true);
    case 'setteratype': return mon('set_tera_type', [value(rest[0]), raw(first)]);
    case 'setstatus1': return mon('set_status', [value(rest[0]), raw(first)]);
    case 'setko': return mon('set_ko', [value(first)]);
    // La Pokédex y las especies que se llevan. checkspecies_choose mira el que se acaba de elegir.
    case 'getseenmon': return mon('dex_seen', [named('SPECIES_', first) ?? 0], true);
    case 'getcaughtmon': return mon('dex_caught', [named('SPECIES_', first) ?? 0], true);
    case 'setseenmon': return mon('dex_set_seen', [named('SPECIES_', first) ?? 0], true);
    case 'setcaughtmon': return mon('dex_set_caught', [named('SPECIES_', first) ?? 0], true);
    case 'checkspecies_choose': return { kind: 'choose_party_mon', mode: 'party', move: null, species: String(named('SPECIES_', first)) };
    case 'checkspecies':
      if (rest[0] === 'OPEN_PARTY_SCREEN' || value(rest[0]) === 1) return { kind: 'choose_party_mon', mode: 'party', move: null, species: String(named('SPECIES_', first)) };
      return mon('in_party', [named('SPECIES_', first) ?? 0], true);
    // createmon <0 jugador, 1 rival>, <hueco>, <especie>, <nivel> y lo mismo que givemon detrás.
    case 'createmon':
      return {
        kind: 'create_mon', foe: raw(first) === 'B_SIDE_OPPONENT' || value(first) === 1, slot: value(rest[0]), species: String(named('SPECIES_', rest[1])), level: value(rest[2]),
        details: readGift(rest.slice(3), (arg, prefix) => (prefix ? named(prefix, raw(arg)) ?? raw(arg) : raw(arg))),
      };
    case 'setwilddoubleflag': return { kind: 'wild_double' };
    case 'pickpartymon': return { kind: 'pick_party_mon', mode: value(first) };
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
