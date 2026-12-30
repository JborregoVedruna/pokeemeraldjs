/**
 * Los mostradores del Frente Batalla: lo que en los guiones del campo apunta al jugador a un reto, lo lleva a su sala y lo recoge al salir. Las
 * opciones que necesitan a otro jugador se quitan de los menús; quien las ofrece sigue explicando de qué va.
 */
import type { ScriptArg, ScriptCommand } from '@pokejs/core';
import type { RawBlock, RawCommand } from './scriptSource';

/** Una orden del motor. */
const cmd = (op: string, ...args: ScriptArg[]): ScriptCommand => ({ op, args }) as ScriptCommand;

/** Lo que hay que pedirle a quien traduce el resto del guion. */
export interface ChallengeHelp {
  readonly value: (arg: string | undefined) => ScriptArg;
  /** La variable del motor de una del original. */
  readonly variable: (arg: string | undefined) => string;
  /** El mapa de este guion y el de una constante, con la esquina desde la que cuenta. */
  readonly here: string;
  readonly map: (constant: string) => { readonly name: string; readonly origin: { readonly x: number; readonly z: number } } | null;
  /** Un hueco de los textos, contado como lo cuenta `challenge`. */
  readonly slot: (n: string | undefined) => number;
  /** Decir un texto del mapa y esperar. */
  readonly say: (n: string | undefined) => ScriptCommand[];
}

/** Dónde se espera al salir de cada sala: la casilla del jugador al entrar. */
const RETURN = { x: 'VAR_ROOM_RETURN_X', y: 'VAR_ROOM_RETURN_Y' } as const;
/** Las variables de un solo mapa que lee la sala al entrar. */
const CARRIED = [2, 3, 5, 6] as const;
/** La que lleva una de ellas de viaje: al cambiar de mapa se borrarían. */
export const carried = (n: number): string => `VAR_ROOM_ENTRY_${(n & 0xff).toString(16).toUpperCase()}`;
/** Adónde se vuelve de la Torre: al vestíbulo, no al ascensor. Por la sala a la que se va. */
const LOBBIES: Readonly<Record<string, readonly [map: string, x: number, z: number]>> = { 5: ['MAP_BATTLE_TOWER', 15, 6], 6: ['MAP_BATTLE_TOWER', 11, 6] };

/** Las funciones de `challenge` por el número con que las pide el mostrador de la Torre. `null`: no hace falta; `arg`: lleva el número de la orden. */
const TOWER: Readonly<Record<string, readonly [name: string, arg?: 'arg']>> = {
  1: ['can_enter', 'arg'], 3: ['forget'], 4: ['saved'], 14: ['forfeit'], 30: ['choose'], 31: ['picked'], 32: ['repeated'], 35: ['round_won'], 39: ['rest'], 43: ['mode'],
  45: ['beaten'], 48: ['ribbon'], 49: ['pair_ribbon'], 50: ['ally', 'arg'], 51: ['allied'], 52: ['prepare'], 53: ['chosen', 'arg'], 55: ['allied'], 56: ['make_allies'],
};
/** El número de cada instalación, por el nombre de sus órdenes. */
const FACILITY: Readonly<Record<string, number>> = { Factory: 1, Hall: 2, Castle: 3, Arcade: 4 };
/** Lo que solo tiene sentido con otra consola, por cable, sin cable o por la conexión de Nintendo. */
const LINKED = /^(CommClub\w*|LinkSync\w*|OpenWifiClub\w*|GetLocalNetId|BattleTower(SendLinkData|CheckLinkPartner|SetUpMultiBattle)|Battle(Hall|Castle|Arcade)Check(Species|Team)|BattleRoomHasLeaders|GetBattleRoomLeadersRoom|OpenBattleRoomResults|FrontierAssertCleared|FrontierFieldSystemFree)$/;

/** Una orden de los mostradores, o `null` si no es de las suyas. */
export const challengeCommand = ({ op, args }: RawCommand, help: ChallengeHelp): ScriptCommand[] | null => {
  const [a, b, c, d] = args;
  const { value: v, variable } = help;
  /** Una función que deja algo en esa variable (o en ninguna). */
  const call = (name: string, to: string | undefined, ...rest: ScriptArg[]): ScriptCommand => cmd('challenge', name, to?.startsWith('VAR_') ? variable(to) : 0, ...rest);
  if (LINKED.test(op)) return (args.at(-1) ?? '').startsWith('VAR_') ? [cmd('setvar', variable(args.at(-1)), 0)] : [];
  switch (op) {
    case 'LaunchFrontier': return launch(a ?? '', help);
    // La Torre: se empieza en el mostrador, y al volver de un descanso se sigue.
    case 'FrontierFieldSystemInit': return [a === '1' ? call('resume', undefined) : call('open', undefined, 0, v(b), 0)];
    case 'BattleTowerAction': {
      const known = TOWER[a ?? ''];
      if (!known) return (c ?? '').startsWith('VAR_') ? [cmd('setvar', variable(c), 0)] : [];
      return [call(known[0], c, ...(known[1] ? [v(b)] : []))];
    }
    case 'BattleTowerGetRecordMilestone': return [call('next_trophy', a)];
    case 'BattleTowerClaimRecordMilestone': return [call('trophy', a)];
    case 'BattleTowerGetAllyMonSpeciesAndMove': return [call('ally_mon', c, v(a), v(b), 0), call('ally_mon', d, v(a), v(b), 1)];
    case 'MsgBoxFrontierBannedSpecies': return [cmd('buffernumberstring', 'STR_VAR_1', v(b)), ...help.say(a)];
    // Los Puntos de Batalla.
    case 'GetBattlePoints': return [call('battle_points', a)];
    case 'GiveBattlePoints': return [call('give_points', undefined, v(a))];
    case 'TakeBattlePoints': return [call('take_points', undefined, v(a))];
    case 'CheckBattlePoints': return [call('has_points', b, v(a))];
    case 'ShowPointsBox': return [cmd('special', 'ShowBattlePointsWindow')];
    case 'UpdatePointsBox': return [cmd('special', 'UpdateBattlePointsWindow')];
    case 'HidePointsBox': return [cmd('special', 'CloseBattlePointsWindow')];
    // El bolsillo de un objeto solo se pregunta para nombrarlo, y la Griseosfera no se puede llevar puesta fuera de su sitio.
    case 'GetItemPocket': case 'DaycareSanitizeMon': return [cmd('setvar', variable(b), 0)];
    // Los juicios y los récords.
    case 'StatJudge': return [b, c, d].map((to, i) => call('judge', to, v(a), i));
    case 'BattleHallCountUsedSpecies': return [call('used_species', a)];
    case 'BattleHallGetTotalStreak': return [call('total_streak', a)];
    case 'BufferBattleHallStreak': return [call('hall_prize', args[5], v(args[4]), ...[a, b, c, d].map(help.slot)), call('hall_prizes', args[4])];
    default: return counter(op, args, help, call);
  }
};

/** Las órdenes con el nombre de su instalación: elegir equipo, ver quién va y dar la racha por perdida. */
const counter = (op: string, args: readonly string[], { value: v }: ChallengeHelp, call: (name: string, to: string | undefined, ...rest: ScriptArg[]) => ScriptCommand): ScriptCommand[] | null => {
  const [, name = '', what = ''] = /^Battle(Factory|Hall|Castle|Arcade)(Action|GetPartySelection|ResetStreak)$/.exec(op) ?? [];
  const facility = FACILITY[name];
  if (facility === undefined) return null;
  const [a, b, c] = args;
  // La Fábrica guarda una racha por nivel; las demás, solo por reglas.
  if (what === 'ResetStreak') return [call('break', undefined, facility, v(a), v(b))];
  if (what === 'GetPartySelection') return args.map((to, i) => call('chosen', to, i));
  if (name === 'Hall') {
    // ¿Puede entrar? ¿Hay racha, y con qué especie? ¿Se rompe? Elegir.
    const actions = [['can_hall', v(b)], ['hall_alive', v(b)], ['hall_species', v(b)], ['break', 2, v(b)], ['choose_hall', v(b)]] as const;
    const known = actions[Number(a)];
    return known ? [call(known[0], c, ...known.slice(1))] : [];
  }
  return a === '0' ? [call('can_enter', c, v(b))] : [call('choose', c, 3)];
};

/** Ir a una sala y volver: se guarda dónde se estaba y lo que la sala lee al entrar. */
const launch = (room: string, { here, map }: ChallengeHelp): ScriptCommand[] => {
  const lobby = LOBBIES[room];
  const place = lobby ? map(lobby[0]) : null;
  const spot: readonly [string, ScriptArg, ScriptArg] = lobby && place ? [place.name, lobby[1] - place.origin.x, lobby[2] - place.origin.z] : [here, RETURN.x, RETURN.y];
  return [
    cmd('getplayerxy', RETURN.x, RETURN.y),
    // Ahí es donde se guarda la partida si se descansa a mitad.
    cmd('setdynamicwarp', ...spot),
    ...CARRIED.map((n) => cmd('copyvar', carried(n), `VAR_TEMP_${n}`)),
    cmd('challenge', 'enter', 0), cmd('call', `Room_Start${room}`), cmd('challenge', 'leave', 0),
    // De la Torre ya saca el propio guion.
    ...(lobby ? [] : [cmd('warpsilent', ...spot), cmd('waitstate')]),
    ...CARRIED.map((n) => cmd('copyvar', `VAR_TEMP_${n}`, carried(n))),
  ];
};

/** Las opciones de menú que se quitan, por el guion, el trozo y el texto (o el valor) de cada una. */
const REMOVED: Readonly<Record<string, (block: string, command: RawCommand) => boolean>> = {
  // La taquilla de la conexión de Nintendo.
  D31R0201: (block, { args }) => (block === '_0903' && ['143', '155'].includes(args[0] ?? '')) || (block === '_09C1' && ['143', '153', '154'].includes(args[0] ?? '')),
  // Los mostradores de jugar con un amigo: su opción es siempre la cuarta.
  ...Object.fromEntries(['D32R0301', 'D32R0401', 'D32R0501', 'D32R0601'].map((code) => [code, (_: string, { args }: RawCommand) => args[2] === '4'])),
};
/** Los trozos que van derechos a otro: no se pregunta si se juega con un amigo. */
const STRAIGHT: Readonly<Record<string, Readonly<Record<string, string>>>> = { D31R0201: { _0C39: '_0C55' } };

/** Un guion sin lo que necesita a otro jugador. */
export const withoutLink = (code: string, blocks: readonly RawBlock[]): readonly RawBlock[] => {
  const removed = REMOVED[code];
  if (!removed) return blocks;
  return blocks.map((block) => {
    const next = STRAIGHT[code]?.[block.name];
    if (next) return { ...block, commands: [{ op: 'GoTo', args: [next] }] };
    return { ...block, commands: block.commands.filter((command) => command.op !== 'MenuItemAdd' || !removed(block.name, command)) };
  });
};

/** ¿Se monta el menú de este trozo a medias con otro? Entonces hay que hacerlo opción a opción. */
export const splitMenu = (block: RawBlock): boolean => {
  const has = (pattern: RegExp): boolean => block.commands.some(({ op }) => pattern.test(op));
  const [opens, shows] = [has(/^MenuInit/), has(/^MenuExec$/)];
  // También los trozos de en medio, que solo añaden opciones.
  return opens !== shows || (!opens && has(/^MenuItemAdd$/));
};
