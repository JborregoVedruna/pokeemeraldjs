/**
 * Lo que los guiones preguntan o hacen a un Pokémon del jugador: cintas, tipos, amistad, formas, movimientos, préstamos y la guardería. Casi todo pasa a
 * la orden `mon` del motor (`MonOrders`); la guardería, a los `special` que ya tenía.
 */
import type { MapEvent, ScriptArg, ScriptCommand } from '@pokejs/core';
import { textLabel } from './refs';
import type { RawBlock, RawCommand } from './scriptSource';

/** Una orden del motor. */
const cmd = (op: string, ...args: ScriptArg[]): ScriptCommand => ({ op, args }) as ScriptCommand;

/** Lo que hay que pedirle a quien traduce el resto del guion. */
export interface MonHelp {
  readonly value: (arg: string | undefined) => ScriptArg;
  readonly variable: (arg: string | undefined) => string;
  /** Un hueco de los textos: por su nombre (`STR_VAR_1`) y contado desde 0. */
  readonly text: (n: string | undefined) => string;
  readonly slot: (n: string | undefined) => number;
  /** Lo que dejan unas órdenes en VAR_RESULT, a esa variable. */
  readonly into: (to: string | undefined, ...commands: ScriptCommand[]) => ScriptCommand[];
  /** Con ese valor en VAR_0x8004 mientras duran. */
  readonly keeping: (value: ScriptArg, ...commands: ScriptCommand[]) => ScriptCommand[];
  /** Un guion de ayuda con esas órdenes: su nombre. */
  readonly helper: (...commands: ScriptCommand[]) => string;
}

/** El elegido en la pantalla del equipo, el movimiento elegido, lo que deja una pantalla de movimientos y la especie que se acaba de dejar en la guardería. */
export const PICKED = { mon: 'VAR_0x8011', move: 'VAR_0x8017', learned: 'VAR_0x8018', left: 'VAR_0x8019', cost: 'VAR_0x801A' } as const;
/** El banco con los nombres de los tipos (BufferTypeName) y cuántos hay. */
const TYPES = { bank: '0735', count: 18 } as const;
/** Lo que devuelve el motor al salir de la pantalla del equipo sin elegir, y lo que esperan los guiones. */
const NOBODY = { engine: 6, theirs: 255 } as const;
/** Los movimientos de cada forma de Rotom (Mon_UpdateRotomForm) y el que aprende si se queda sin ninguno. */
const ROTOM = { fallback: 'MOVE_THUNDER_SHOCK', moves: ['MOVE_OVERHEAT', 'MOVE_HYDRO_PUMP', 'MOVE_BLIZZARD', 'MOVE_AIR_SLASH', 'MOVE_LEAF_STORM'] } as const;
/** La puntuación de cada pareja de la guardería, de mejor a peor: el original contesta su sitio en la lista. */
const COMPATIBILITY = [70, 50, 20, 0] as const;
/** Los dos de la guardería, en el jardín de la casa: quién es allí la abuela, dónde salen, su dibujo, la bandera que los esconde y su cercado. */
export const DAYCARE = { keeper: 'obj_R34R0101_gsoldwoman1', pen: { left: 8, top: 5, right: 12, bottom: 10 } } as const;
const DAYCARE_MONS = [
  { at: { x: 8, y: 5 }, look: 'd', hide: 'FLAG_HIDE_DAYCARE_MON_1' }, { at: { x: 10, y: 9 }, look: 'e', hide: 'FLAG_HIDE_DAYCARE_MON_2' },
] as const;
/** El número con el que empiezan (obj_daycare_poke_1). */
const DAYCARE_ID = 250;

/** Los de la guardería, como personajes del mapa: pasean por su jardín. */
export const daycareEvents = (): MapEvent[] => DAYCARE_MONS.map(({ at, look, hide }, i) => ({
  kind: 'npc', localId: DAYCARE_ID + i, localIdName: `daycare_mon_${i}`, at, graphicsId: `var_${look}`, scriptId: null, facing: 'down', hideFlag: hide,
  movement: { kind: 'wander', axes: 'both' }, pen: DAYCARE.pen,
}));

/** El préstamo con carta que pregunta KenyaCheck. */
const KENYA = 7;
/** El número del que sale el Magikarp más grande que se ha enseñado. */
const SIZE_RECORD = 'VAR_MAGIKARP_SIZE_RECORD';
/** Los fósiles del museo y lo que sale de cada uno, en el orden en que los busca (sFossilPokemonMap); y sus nombres en el menú. */
const FOSSILS = [
  ['ITEM_OLD_AMBER', 'SPECIES_AERODACTYL'], ['ITEM_HELIX_FOSSIL', 'SPECIES_OMANYTE'], ['ITEM_DOME_FOSSIL', 'SPECIES_KABUTO'], ['ITEM_ROOT_FOSSIL', 'SPECIES_LILEEP'],
  ['ITEM_CLAW_FOSSIL', 'SPECIES_ANORITH'], ['ITEM_ARMOR_FOSSIL', 'SPECIES_SHIELDON'], ['ITEM_SKULL_FOSSIL', 'SPECIES_CRANIDOS'],
] as const;
export const FOSSIL_NAMES = { first: 159, count: FOSSILS.length } as const;

/** La lista de los dos de la guardería con su nivel: el original la monta opción a opción; el motor ya tiene la suya. */
export const withDaycareMenu = (blocks: readonly RawBlock[]): RawBlock[] => blocks.map((block) => {
  if (!block.commands.some(({ op }) => op === 'BufferDaycareMonStats')) return block;
  // Lo que va de abrir el menú a enseñarlo se cambia por una sola orden, con la variable donde deja lo elegido.
  const [from, to] = [block.commands.findIndex(({ op }) => /^MenuInit/.test(op)), block.commands.findIndex(({ op }) => op === 'MenuExec')];
  return { ...block, commands: [...block.commands.slice(0, from), { op: 'DaycareLevelMenu', args: [block.commands[from]?.args[4] ?? ''] }, ...block.commands.slice(to + 1)] };
});

/** Una de estas órdenes, o `null` si no es de las suyas. */
export const monCommand = ({ op, args }: RawCommand, help: MonHelp): ScriptCommand[] | null => {
  const [a, b, c, d] = args;
  const { value: v, variable, into, keeping, helper } = help;
  /** Una función de `mon` que deja algo en esa variable (o en ninguna). */
  const mon = (name: string, to: string | undefined, ...rest: ScriptArg[]): ScriptCommand => cmd('mon', name, to === undefined ? 0 : variable(to), ...rest);
  /** Un número en una variable, si `test` se cumple para lo que hay en otra. */
  const when = (what: string, is: ScriptArg, to: string, value: ScriptArg): ScriptCommand => cmd('call_if_eq', what, is, helper(cmd('setvar', to, value)));
  /** Lo que contesta un `special` del motor. */
  const ask = (name: string): ScriptCommand => cmd('specialvar', 'VAR_RESULT', name);
  switch (op) {
    // Elegir a uno del equipo.
    case 'PartySelectUI': case 'ChoosePartyMonForTrade': case 'ChoosePartyMonForDayCare': return [cmd('special', 'ChoosePartyMon'), cmd('waitstate'), cmd('copyvar', PICKED.mon, 'VAR_0x8004'), ...(op === 'ChoosePartyMonForDayCare' ? [cmd('setvar', variable(a), 0)] : [])];
    case 'GetPartySelection': return [cmd('copyvar', variable(a), PICKED.mon), when(PICKED.mon, NOBODY.engine, variable(a), NOBODY.theirs)];
    case 'GetDayCarePartySelection': return [cmd('copyvar', variable(a), PICKED.mon), when(PICKED.mon, NOBODY.engine, variable(a), NOBODY.theirs), cmd('setvar', variable(b), 0)];
    // Cintas, amistad y valores de concurso.
    case 'MonHasRibbon': return [mon('has_ribbon', a, v(b), c ?? '')];
    case 'GiveRibbon': return [mon('give_ribbon', undefined, v(a), b ?? '')];
    case 'MonGetFriendship': return [mon('friendship', a, v(b))];
    case 'MonAddFriendship': return [mon('add_friendship', undefined, v(b), v(a))];
    case 'MonSubtractFriendship': return [mon('add_friendship', undefined, v(b), -Number(a))];
    case 'MonAddContestValue': return [mon('add_condition', undefined, v(a), v(b), v(c))];
    // Cómo es.
    case 'MonGetGender': return [mon('gender', b, v(a))];
    case 'MonGetNature': return [mon('nature', a, v(b))];
    case 'GetMonTypes': return [mon('type', a, v(c), 0), mon('type', b, v(c), 1)];
    case 'GetEVTotal': return [mon('ev_total', a, v(b))];
    case 'GetHiddenPowerType': return [mon('hidden_power', b, v(a))];
    // La lotería: el mejor (su sitio, cuántas cifras y si está en las cajas) y su nombre.
    case 'LotoIDSearch': return [mon('lottery', b, v(d), 0), mon('lottery', c, v(d), 1), mon('lottery', a, v(d), 2)];
    case 'BufferBoxMonNick': return [mon('box_name', undefined, v(b), help.slot(a))];
    // El récord de tamaño de Magikarp.
    case 'SizeRecordCompare': return [mon('compare_size', a, v(b), SIZE_RECORD)];
    case 'SizeRecordUpdate': return [mon('size', SIZE_RECORD, v(a))];
    case 'BufferMonSize': return [mon('size', PICKED.move, v(c)), mon('write_size', undefined, 'SPECIES_MAGIKARP', PICKED.move, help.slot(a), help.slot(b))];
    case 'BufferRecordSize': return [mon('write_size', undefined, v(c), SIZE_RECORD, help.slot(a), help.slot(b))];
    // ¿Van en el equipo los dos? (el profesor Oak, por Rayquaza).
    case 'CheckKyogreGroudonInParty': return [
      mon('count_species', a, 'SPECIES_KYOGRE'), mon('count_species', PICKED.move, 'SPECIES_GROUDON'),
      cmd('call_if_ne', variable(a), 0, helper(cmd('setvar', variable(a), 1), cmd('call_if_eq', PICKED.move, 0, helper(cmd('setvar', variable(a), 0))))),
    ];
    case 'PartyMonIsMine': return [mon('from_other', b, v(a))];
    case 'FirstAliveMonHasType': return [mon('lead_has_type', b, v(a))];
    case 'BufferTypeName': return Array.from({ length: TYPES.count }, (_, n) => cmd('call_if_eq', v(b), n, helper(cmd('bufferstring', help.text(a), textLabel(TYPES.bank, n)))));
    // Cuáles hay.
    case 'CheckMonSeen': return [mon('seen', b, v(a))];
    case 'PlayerHasSpecies': return [mon('count_species', a, v(b)), cmd('call_if_gt', variable(a), 1, helper(cmd('setvar', variable(a), 1)))];
    case 'PartyHasSpecies': return [mon('count_species', b, v(a)), cmd('call_if_gt', variable(b), 1, helper(cmd('setvar', variable(b), 1)))];
    case 'CountPartyMonsOfSpecies': return [mon('count_species', a, v(b))];
    case 'GetPartySlotWithSpecies': return [mon('slot_species', a, v(b))];
    case 'CountAliveMons': return [mon('alive_without', a, v(b))];
    case 'CountAliveMonsAndPC': return [mon('alive_and_stored', a)];
    case 'CountUnownLettersRegistered': return [mon('letters', a)];
    case 'CheckSeenAllLetterUnown': return [mon('alphabet', a)];
    // Formas: las de Deoxys con el meteorito y las de Rotom con los electrodomésticos.
    case 'GetPartyMonForm': case 'GetPartyMonForm2': return [mon('form', b, v(a))];
    case 'SetPartyDeoxysForm': return [mon('change_species', undefined, 'SPECIES_DEOXYS', v(a))];
    case 'CountTranformedRotomsInParty': return [mon('changed_species', a, 'SPECIES_ROTOM'), mon('changed_slot_species', b, 'SPECIES_ROTOM')];
    case 'GetOwnedRotomForms': return args.map((to, i) => mon('owned_species', to, 'SPECIES_ROTOM', i + 1));
    case 'UpdateRotomForm': return [mon('set_form_move', undefined, v(a), v(d), v(b), ROTOM.fallback, ...ROTOM.moves)];
    // Movimientos.
    case 'MonHasMove': return [mon('knows', a, v(c), v(b))];
    case 'CountMonMoves': return [mon('count_moves', a, v(b))];
    case 'MonGetMove': return [mon('move_at', a, v(b), v(c))];
    case 'SetMonMove': return [mon('set_move', undefined, v(a), v(b), v(c))];
    case 'MonForgetMove': return [mon('forget_move', undefined, v(a), v(b))];
    case 'BufferPartyMonMoveName': return [mon('move_name', undefined, v(b), v(c), help.slot(a))];
    case 'MonCanLearnHeadbuttFromTutor': return [mon('can_learn', b, v(a), 'MOVE_HEADBUTT')];
    case 'MonHasRelearnableMoves': return [mon('relearnable', a, v(b))];
    case 'OpenLearnForgetMove': return [cmd('mon', 'choose_move', PICKED.move, v(a))];
    case 'GetLearnForgetMoveResult': return [cmd('copyvar', variable(a), PICKED.move)];
    // La ficha para elegir cuál se cambia por el nuevo (1): al salir deja 4. La otra, solo de mirar, se abre desde la pantalla del equipo.
    case 'PokemonSummaryScreen': return a === '1' ? [cmd('mon', 'choose_move', PICKED.move, v(b), v(c), 0, 4)] : [];
    case 'GetMoveSelection': return a === '1' ? [cmd('copyvar', variable(b), PICKED.move)] : [];
    case 'MoveRelearnerInit': return [cmd('mon', 'relearn', PICKED.learned, v(a))];
    case 'MoveTutorInit': return [cmd('mon', 'teach', PICKED.learned, v(a), v(b))];
    // Los que enseñan por Puntos de Batalla: si le pueden enseñar algo, la lista con los precios, cuánto cuesta y el cambio.
    case 'GetTutorMoveListPageCount': return [mon('tutor_teaches', c, v(a), v(b))];
    case 'MoveTutorChooseMove': return [mon('tutor_choose', d, v(a), v(b))];
    case 'TutorMoveGetPrice': return [mon('tutor_price', b, 0, v(a))];
    case 'TutorMoveTeachInSlot': return [mon('set_move', undefined, v(a), v(b), v(c))];
    case 'MoveRelearnerGetResult': return [cmd('copyvar', variable(a), PICKED.learned)];
    // Préstamos (el Shuckle de Orquídea y el Spearow con carta) y su devolución.
    case 'GiveLoanMon': return [mon('lend', undefined, v(a), v(b))];
    case 'CheckReturnLoanMon': return [mon('loan_check', c, v(b), v(a))];
    case 'ReturnLoanMon': return [mon('give_back', undefined, v(a))];
    case 'KenyaCheck': return [c === '0' ? mon('has_mail', a, v(b)) : mon('has_letter', a, v(b), KENYA)];
    case 'KenyaCheckPartyOrMailbox': return [mon('any_letter', a, KENYA)];
    case 'MonGiveMail': return [mon('take_mail', undefined, v(a))];
    // La guardería: 0, vacía; 1, hay huevo; 2, uno; 3, dos.
    case 'BufferDaycareMonNicks': return [cmd('special', 'GetDaycareMonNicknames')];
    case 'GetDaycareState': return into(a, ask('GetDaycareState'));
    case 'CheckDaycareEgg': return [...into(PICKED.cost, ask('GetDaycareState')), cmd('setvar', variable(a), 0), when(PICKED.cost, 1, variable(a), 1)];
    case 'ResetDaycareEgg': return [cmd('special', 'RejectEggFromDayCare')];
    case 'GiveDaycareEgg': return [cmd('special', 'GiveEggFromDaycare')];
    case 'GetDaycareCompatibility': return [...into(PICKED.cost, cmd('special', 'SetDaycareCompatibilityString')), ...COMPATIBILITY.map((score, i) => when(PICKED.cost, score, variable(a), i))];
    // Al dejarlo se apunta quién es, que es lo que se pregunta después.
    case 'PutMonInDaycare': return [...into(PICKED.left, ...keeping(v(a), ask('GetSelectedMonNicknameAndSpecies'))), ...keeping(v(a), cmd('special', 'StoreSelectedPokemonInDaycare'))];
    case 'GetTailDaycareMonSpeciesAndNick': return [cmd('copyvar', variable(a), PICKED.left)];
    case 'BufferDaycareMonGrowth': return into(a, ...keeping(v(b), ask('GetNumLevelsGainedFromDaycare')));
    case 'BufferDaycareWithdrawCost': return [...keeping(v(b), cmd('special', 'GetDaycareCostAndPrepareString')), cmd('copyvar', variable(a), 'VAR_0x8005')];
    case 'RetrieveDaycareMon': return into(a, ...keeping(v(b), ask('TakePokemonFromDaycare')));
    case 'DaycareLevelMenu': return into(a, ask('ShowDaycareLevelMenu'));
    // Los que están en la guardería, en la casa: su dibujo, y se enseñan tantos como haya (ScrCmd_UpdateDaycareMonObjects).
    case 'UpdateDaycareMonObjects': return [
      cmd('getdaycaregfx', ...DAYCARE_MONS.map(({ look }) => `VAR_OBJ_GFX_ID_${look.toUpperCase()}`), PICKED.cost, PICKED.cost),
      // El guion corre con el mapa ya puesto: se quitan los dos y se vuelven a poner los que haya.
      ...DAYCARE_MONS.flatMap((_, i) => [cmd('removeobject', DAYCARE_ID + i), cmd('call_if_ge', 'VAR_RESULT', i + 1, helper(cmd('addobject', DAYCARE_ID + i)))]),
    ];
    // Del huevo que se abre ya se encarga el motor.
    case 'EggHatchAnim': return [];
    // Los fósiles del museo de Plateada.
    case 'CountFossils': return [cmd('setvar', variable(a), 0), ...FOSSILS.flatMap(([item]) => [...into(PICKED.cost, cmd('checkitem', item, 1)), cmd('addvar', variable(a), PICKED.cost)])];
    case 'GetFossilMinimumAmount': return [cmd('setvar', variable(a), 0), ...[...FOSSILS].reverse().flatMap(([item]) => [...into(PICKED.cost, cmd('checkitem', item, 1)), when(PICKED.cost, 1, variable(a), item)])];
    case 'GetFossilPokemon': return [cmd('setvar', variable(a), 0), ...FOSSILS.map(([item, species]) => when(String(v(b)), item, variable(a), species))];
    // La bici: si se va en ella y si no se puede bajar (la cuesta de los ciclistas).
    case 'PlayerOnBikeCheck': return [...into(PICKED.cost, ask('GetPlayerAvatarBike')), cmd('setvar', variable(a), 0), cmd('call_if_ne', PICKED.cost, 0, helper(cmd('setvar', variable(a), 1)))];
    case 'SetBikeStateLock': return [cmd(a === '1' ? 'setflag' : 'clearflag', 'FLAG_SYS_CYCLING_ROAD')];
    default: return null;
  }
};
