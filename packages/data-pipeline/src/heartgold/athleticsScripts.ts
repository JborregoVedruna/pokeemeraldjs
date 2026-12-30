/** Las órdenes de los guiones del Pokéathlon: todas pasan a `athletics <función> <variable> <números…>` (AthleticsService). */
import type { MapEvent, ScriptArg, ScriptCommand } from '@pokejs/core';
import type { ChallengeHelp } from './challengeScripts';
import type { MonHelp } from './monScripts';
import type { RawCommand } from './scriptSource';
import type { HeartGoldSource } from './source';

/** Los dos ficheros sin los que no hay Pokéathlon: las tablas de las pruebas y el rendimiento de las especies. */
export const ATHLETICS_FILES = { tables: 'a/1/7/0', performance: 'poketool/personal/performance.narc' } as const;
/** ¿Trae el decompilado el Pokéathlon? */
export const hasAthletics = (source: HeartGoldSource): boolean => Object.values(ATHLETICS_FILES).every((path) => source.exists(`files/${path}`));

/** Una orden del motor. */
const cmd = (op: string, ...args: ScriptArg[]): ScriptCommand => ({ op, args }) as ScriptCommand;
/** El cuadro de puntos que enseña los de atleta, y el código de su cúpula: allí, cerrar el cuadro es cerrar ese. */
const [ATHLETE_POINTS, DOME] = ['2', /^D49/] as const;

/** Las tres estatuas de la sala de la amistad: su casilla, la variable con su dibujo y la bandera que las esconde (sFriendshipRoomStatuesPositions). */
export const STATUES = [
  { at: { x: 4, y: 10 }, look: 'd', hide: 'FLAG_HIDE_STATUE_1' }, { at: { x: 7, y: 5 }, look: 'e', hide: 'FLAG_HIDE_STATUE_2' }, { at: { x: 10, y: 10 }, look: 'f', hide: 'FLAG_HIDE_STATUE_3' },
] as const;
/** El número con el que empiezan, detrás de todos los del mapa. */
const STATUE_ID = 60;

/** Las estatuas, como personajes del mapa. */
export const statueEvents = (): MapEvent[] =>
  STATUES.map(({ at, look, hide }, i) => ({ kind: 'npc', localId: STATUE_ID + i, localIdName: `athletics_statue_${i}`, at, graphicsId: `var_${look}`, scriptId: null, facing: 'down', hideFlag: hide, stone: true }));

/** Una orden del Pokéathlon, o `null` si no es de las suyas. `code`: el código del mapa del guion. */
export const athleticsCommand = ({ op, args }: RawCommand, code: string, help: Pick<ChallengeHelp, 'value' | 'variable' | 'slot'> & Pick<MonHelp, 'helper'>): ScriptCommand[] | null => {
  const [a, b, c, d] = args;
  const { value: v, variable, slot } = help;
  /** Una función que deja algo en esa variable (o en ninguna). */
  const call = (name: string, to: string | undefined, ...rest: ScriptArg[]): ScriptCommand => cmd('athletics', name, to?.startsWith('VAR_') ? variable(to) : 0, ...rest);
  switch (op) {
    // Una copa. Con otra consola (el primer número a 1) no se puede: es como dejarla.
    case 'Pokeathlon': return a === '1' ? [cmd('setvar', variable(d), 1)] : [call('course', d, v(c), v(b)), call('total', args[4]), call('earned', args[5]), call('place', args[6])];
    case 'BufferPokeathlonCourseName': return [call('course_name', undefined, slot(a), v(b))];
    case 'CountAliveMonsAndPC': return [call('candidates', a)];
    // Las cuentas, los seguidores y los puntos.
    case 'GetPokeathlonStat': return [call('stat', b, v(a))];
    case 'AdjustPokeathlonStat11': return [call('fans', undefined, v(a), v(b))];
    case 'GiveAthletePoints': return [call('give_points', undefined, v(a))];
    case 'TakeAthletePoints': return [call('take_points', undefined, v(a))];
    case 'CheckAthletePoints': return [call('has_points', a, v(b))];
    case 'ShowPointsBox': return c === ATHLETE_POINTS ? [call('points_box', undefined, 1)] : null;
    case 'UpdatePointsBox': return a === ATHLETE_POINTS ? [call('points_box', undefined, 1)] : null;
    case 'HidePointsBox': return DOME.test(code) ? [call('points_box', undefined, 0)] : null;
    // Los registros, las tiendas y la sala de la amistad.
    case 'ShowPokeathlonRecords': return [call('records', undefined, v(a))];
    case 'LaunchPokeathlonRecordsApp': return [call('board', undefined, v(a))];
    case 'PokeathlonDailyMart': return [call('daily_shop', undefined)];
    case 'PokeathlonDataCardMart': return [call('card_shop', undefined)];
    case 'CheckPokeathlonDailyMartHasStock': return [call('in_stock', a)];
    case 'CountPokeathlonDataCardsBought': return [call('cards', a)];
    // Con el mapa ya puesto: se quitan las tres, se pone el dibujo de cada una y vuelven las que haya.
    case 'CreatePokeathlonFriendshipRoomStatues': return [
      ...STATUES.map((_, i) => cmd('removeobject', STATUE_ID + i)), call('statues', undefined),
      ...STATUES.map(({ hide }, i) => cmd('call_if_unset', hide, help.helper(cmd('addobject', STATUE_ID + i)))),
    ];
    // Los puestos de zumo: el de hoy, lo que cuesta y los seguidores que tiene.
    case 'GetApricornJuiceOffer': return [call('offer', b, v(a)), call('offer_price', c, v(b)), call('offer_fans', d, v(b))];
    case 'LaunchApricornBoxForJuice': return [call('drink', b, v(a))];
    default: return null;
  }
};
