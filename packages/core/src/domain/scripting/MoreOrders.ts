/** Órdenes de guion de expansion que no usa ningún juego del original: solo dicen lo que hay que hacer, sin tocar nada del intérprete. */
import { CUSTOM_AI_ORDERS } from '../battle/CustomAi';
import { battlerAtPosition, openingStatus, positionNumber } from '../battle/BattleOpening';
import type { BattleStat } from '../pokemon/Stats';
import { readGift } from './GiftMon';
import { macroArgs } from './MacroArgs';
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

/** Un cambio o una pregunta sobre el mundo (WorldOrders.ts); lo que conteste, en las variables que diga. */
const world = (name: string, ...args: readonly (number | string)[]): ScriptEffect => ({ kind: 'world_order', name, args });

/** Lo que se puede decir de una aparición masiva, en el orden de setdynamicoutbreak. */
const OUTBREAK_ARGS = ['species', 'level', 'move1', 'move2', 'move3', 'move4', 'probability', 'daysLeft', 'map', 'noReplacement'] as const;

/** Las órdenes sobre el mundo: la hora, el azar, las posiciones, la bolsa entera, las apariciones masivas… */
const worldOrder = (op: string, args: readonly ScriptArg[], { value, named }: OrderContext): ScriptEffect | null => {
  const [first, ...rest] = args;
  /** Un argumento con su nombre, o el número de la variable. */
  const raw = (arg: ScriptArg | undefined): number | string => (typeof arg === 'string' && !arg.startsWith('VAR_') ? arg : value(arg));
  /** El nombre de una variable de destino; sin poner, VAR_RESULT. */
  const dest = (arg: ScriptArg | undefined): string => String(arg ?? 'VAR_RESULT').replace(/^dest\s*=\s*/, '');
  switch (op) {
    case 'gettime': return world('time');
    case 'gettimeofday': return world('time_of_day');
    // randomelement a, b, …: uno de ellos. randompercentage n: sí, n de cada cien veces.
    case 'randomelement': return world('random_element', ...args.map(value));
    case 'randompercentage': return world('random_percentage', value(first));
    case 'getrandomspecies': {
      const { option, arg1, arg2 } = macroArgs(args, ['dest', 'option', 'arg1', 'arg2']);
      return world('random_species', dest(first), raw(option), arg1 === undefined ? -1 : value(arg1), arg2 === undefined ? -1 : value(arg2));
    }
    case 'getrandomitem': return world('random_item', dest(first), raw(rest[0]));
    case 'addpcitem': return world('pc_item', named('ITEM_', first) ?? 0, rest[0] === undefined ? 1 : value(macroArgs(args, ['itemId', 'quantity']).quantity));
    case 'removeallitem': return world('remove_all', named('ITEM_', first) ?? 0);
    case 'buffertrainername': return world('trainer_name', Number(String(first).replace('STR_VAR_', '')) - 1, named('TRAINER_', rest[0]) ?? 0);
    case 'buffertrainerclassname': return world('trainer_class', Number(String(first).replace('STR_VAR_', '')) - 1, named('TRAINER_', rest[0]) ?? 0);
    // getobjecttemplatexy, de dónde sale; getobjectcurrentxy, dónde está ahora. El tipo se puede cambiar a mano.
    case 'getobjecttemplatexy':
    case 'getobjectcurrentxy': {
      const [x, y] = rest.slice(-2);
      const template = rest.length > 2 ? /TEMPLATE/.test(String(rest[0])) || value(rest[0]) === 0 : op === 'getobjecttemplatexy';
      return world(template ? 'template_xy' : 'current_xy', raw(first), dest(x), dest(y));
    }
    case 'checkobjectat': return world('object_at', value(first), value(rest[0]), dest(rest[1]));
    case 'stoporasdowsing': return world('stop_dowsing');
    case 'mappreview': return world('map_preview', value(first));
    case 'forcesave': return world('save');
    case 'waitmovementall': return { kind: 'wait_movement' };
    case 'showplayer': return { kind: 'object_visible', target: 'player', visible: true, permanent: false };
    case 'hideplayer': return { kind: 'object_visible', target: 'player', visible: false, permanent: false };
    // warpteleport MAP, [warp,] x, y: girando, como las baldosas de teletransporte.
    case 'warpteleport': return {
      kind: 'warp', mapConstant: String(first), warpId: rest.length === 1 ? value(rest[0]) : null,
      x: rest.length >= 2 ? value(rest[rest.length - 2]) : null, y: rest.length >= 2 ? value(rest[rest.length - 1]) : null, effect: 'spin',
    };
    // setmetatileinrange <x1>, <y1>, <x2>, <y2>, <metatile> [, colisión] [, elevación]; 0xFF, la elevación que tuviera.
    case 'setmetatileinrange': {
      const { collision, elevation } = macroArgs(args, ['xmin', 'ymin', 'xmax', 'ymax', 'metatileId', 'collision', 'elevation']);
      const [left, top, right, bottom, metatile] = args.slice(0, 5).map(value) as [number, number, number, number, number];
      const height = elevation === undefined ? 0xff : value(elevation);
      const change = { metatile, impassable: collision !== undefined && value(collision) !== 0, ...(height !== 0xff ? { elevation: height } : {}) };
      const span = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
      return { kind: 'set_metatiles', tiles: span(top, bottom).flatMap((y) => span(left, right).map((x) => ({ x, y, ...change }))), sound: null };
    }
    // Apariciones masivas (mass_outbreak.c).
    case 'checkhasactiveoutbreak': return world('outbreak_active');
    case 'getmassoutbreakdata': return world('outbreak_data', dest(first), raw(rest[0]));
    case 'setstaticoutbreak': return world('outbreak_static', raw(first), rest[0] === undefined ? 1 : value(macroArgs(args, ['outbreakIndex', 'noReplacement']).noReplacement));
    case 'clearactiveoutbreak': return world('outbreak_edit', 'daysLeft=0');
    case 'setdynamicoutbreak':
    case 'editoutbreak':
    case 'startoutbreak': {
      // startoutbreak lleva delante el número de una ya hecha, que luego se retoca; sin él, se monta entera.
      const own = op === 'startoutbreak' ? macroArgs(args, ['outbreakIndex', 'noReplacement', ...OUTBREAK_ARGS.slice(0, -1)]) : macroArgs(args, OUTBREAK_ARGS);
      const fields = Object.entries(own).map(([name, arg]) => {
        const prefix = name === 'species' ? 'SPECIES_' : name.startsWith('move') ? 'MOVE_' : null;
        return `${name}=${prefix ? named(prefix, arg) : raw(arg)}`;
      });
      return world(op === 'editoutbreak' ? 'outbreak_edit' : 'outbreak_start', ...fields);
    }
    default: return null;
  }
};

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
    // setdynamicaifunc <nombre> y sus dos parecidas: la IA propia del juego para el próximo combate (NULL, la de siempre).
    case 'setdynamicaifunc':
    case 'setdynamicswitchaifunc':
    case 'setdynamicmonchoiceaifunc':
      return { kind: 'battle_opening', opening: { ai: { [CUSTOM_AI_ORDERS[op]!]: first === 'NULL' ? '' : String(first) } } };
    default:
      return worldOrder(op, args, { value, named });
  }
};
