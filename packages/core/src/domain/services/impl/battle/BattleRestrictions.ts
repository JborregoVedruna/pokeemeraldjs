import { CHAMPIONS, gen, type BattleRule } from '../../../config/BattleRules';
import type { BattlerRef, BattleState, GimmickKind } from '../../../battle/BattleTypes';
import { activeGimmick } from './Gimmicks';
import type { PokemonType } from '../../../pokemon/PokemonType';
import type { BattleCatalog } from './BattleCatalog';
import { STRUGGLE_SLOT } from './BattleCatalog';
import { BattleDraft } from './BattleDraft';
import { isCommanderActive } from './Commander';

/**
 * Lo que puede o no elegir un combatiente al principio del turno, como en el original: movimientos que obligan
 * (Golpe, Rodar, el segundo turno de Vuelo, Otra Vez, la recarga de Hiper Rayo) y los que no se pueden elegir
 * (Anulación, Mofa, Tormento, objetos de elección, sin PP). Lo usan el motor (acciones legales) y la escena (avisos
 * al elegir: STRINGID_*).
 */

/** Movimiento que tiene que usar sí o sí este turno: índice de su ranura (Forcejeo = -1) o null si elige él. */
export const forcedMoveSlot = (state: BattleState, actor: BattlerRef): number | null => {
  const draft = new BattleDraft(state);
  const mon = draft.pokemon(actor);
  const b = draft.battler(actor);
  if (!mon || !b) return null;
  const slotOf = (id: string | null | undefined): number => {
    const i = id ? mon.moves.findIndex((m) => m.moveId === id) : -1;
    return i >= 0 ? i : 0;
  };
  // Recarga (Hiper Rayo): no elige; el turno se pierde.
  if (b.volatiles.includes('recharging')) return slotOf(b.lastMoveId);
  const lock = draft.vol(actor, 'lockMove') ?? draft.vol(actor, 'charging');
  if (typeof lock === 'string') {
    const i = mon.moves.findIndex((m) => m.moveId === lock);
    return i >= 0 ? i : STRUGGLE_SLOT;
  }
  // Otra Vez: solo ese movimiento (mientras le queden PP).
  const encore = draft.vol(actor, 'encoreMove');
  if (draft.num(actor, 'encore') > 0 && typeof encore === 'string') {
    const i = mon.moves.findIndex((m) => m.moveId === encore && m.pp > 0);
    if (i >= 0) return i;
  }
  return null;
};

/**
 * ¿Por qué no se puede elegir ese movimiento? Texto STRINGID_* (con {B_CURRENT_MOVE} y el Pokémon) o null si se
 * puede. `choiceLocked`: el movimiento al que le obliga su objeto de elección (lo sabe HeldItems).
 */
export const moveBlockReason = (state: BattleState, actor: BattlerRef, slot: number, catalog: BattleCatalog, choiceLocked: string | null = null, gimmick: GimmickKind | null = null): string | null => {
  const draft = new BattleDraft(state);
  const mon = draft.pokemon(actor);
  const b = draft.battler(actor);
  const moveSlot = mon?.moves[slot];
  if (!mon || !b || !moveSlot) return null;
  if (moveSlot.pp === 0) return 'STRINGID_NOPPLEFT';
  const move = catalog.moves.get(moveSlot.moveId);
  // Un movimiento Z solo mira los PP; con Dinamax, además, Mofa (y Mandato, forcedMoveSlot).
  if (gimmick === 'z_move') return null;
  if (gimmick === 'dynamax' || activeGimmick(draft, actor) === 'dynamax') return draft.num(actor, 'taunt') > 0 && move?.category === 'status' ? 'STRINGID_PKMNCANTUSEMOVETAUNT' : null;
  if (draft.vol(actor, 'disableMove') === moveSlot.moveId) return 'STRINGID_PKMNMOVEISDISABLED';
  if (draft.num(actor, 'taunt') > 0 && move?.category === 'status' && (move.effect.kind !== 'me_first' || gen(catalog, 'tauntMeFirst') < 5)) return 'STRINGID_PKMNCANTUSEMOVETAUNT';
  if (draft.num(actor, 'torment') > 0 && b.lastMoveId === moveSlot.moveId) return 'STRINGID_PKMNCANTUSEMOVETORMENT';
  const traits = move?.traits ?? [];
  // Luna Carmesí y Martillo Colosal: no dos veces seguidas.
  if (traits.includes('cantUseTwice') && b.lastMoveId === moveSlot.moveId) return 'STRINGID_CURRENTMOVECANTSELECT';
  // Eructo sin haber comido una baya, Atiborramiento sin llevarla y, en Champions, los que ya se sabe que fallarían.
  const champions = (rule: BattleRule): boolean => gen(catalog, rule) >= CHAMPIONS;
  switch (move?.effect.kind) {
    case 'belch':
      if (draft.num(actor, 'ateBerry') === 0 && gen(catalog, 'belchSelectable') >= 6 && !champions('belchSelectable')) return 'STRINGID_BELCHCANTSELECT';
      break;
    case 'stuff_cheeks':
      if (catalog.items.get(mon.heldItemId ?? '')?.pocket !== 'berries' && gen(catalog, 'stuffCheeksSelectable') >= 8 && !champions('stuffCheeksSelectable')) return 'STRINGID_STUFFCHEEKSCANTSELECT';
      break;
    case 'first_turn_only':
      if (b.turnsOnField > 0 && champions('firstTurnMove')) return 'STRINGID_CURRENTMOVECANTSELECT';
      break;
    case 'spit_up':
      if (draft.num(actor, 'stockpile') === 0 && champions('spitUpSelectable')) return 'STRINGID_CURRENTMOVECANTSELECT';
      break;
    case 'fail_if_not_arg_type': {
      const changed = draft.vol(actor, 'types');
      const types = typeof changed === 'string' && changed ? changed.split(',') : catalog.species.get(mon.speciesId)?.types ?? [];
      if (!(types as readonly string[]).includes(String(move.effect.params?.['type'] ?? '')) && champions('movesThatRemoveType')) return 'STRINGID_CURRENTMOVECANTSELECT';
      break;
    }
    case 'last_resort': {
      const used = String(draft.vol(actor, 'usedMoves') ?? '').split(',');
      if ((mon.moves.length < 2 || mon.moves.some((m) => m.moveId !== moveSlot.moveId && !used.includes(m.moveId))) && champions('lastResortSelectable')) return 'STRINGID_CURRENTMOVECANTSELECT';
      break;
    }
    default:
      break;
  }
  // Sellar (de un rival), Gravedad, Anticura y Golpe Garganta.
  const foes = draft.activeRefs(actor.side === 'player' ? 'opponent' : 'player');
  if (foes.some((f) => draft.num(f, 'imprison') > 0 && draft.pokemon(f)?.moves.some((m) => m.moveId === moveSlot.moveId))) return 'STRINGID_PKMNCANTUSEMOVESEALED';
  if (draft.fieldNum('gravity') > 0 && traits.includes('gravityBanned')) return 'STRINGID_GRAVITYPREVENTSUSAGE';
  if (draft.num(actor, 'healBlock') > 0 && traits.includes('healingMove')) return 'STRINGID_HEALBLOCKPREVENTSUSAGE';
  if (draft.num(actor, 'throatChop') > 0 && move?.flags.sound) return 'STRINGID_PKMNCANTUSEMOVETHROATCHOP';
  // Chaleco Asalto: nada de movimientos de estado (Yo Primero sí).
  const hold = mon.heldItemId && draft.fieldNum('magicRoom') === 0 ? catalog.items.get(mon.heldItemId)?.holdEffect : undefined;
  if (hold === 'assault_vest' && move?.category === 'status' && move.effect.kind !== 'me_first') return 'STRINGID_ASSAULTVESTDOESNTALLOW';
  if (choiceLocked && choiceLocked !== moveSlot.moveId) return 'STRINGID_ITEMALLOWSONLYYMOVE';
  return null;
};

/** ¿No puede cambiar ni huir? (Atadura, Mal de Ojo, Bloqueo, Arraigo; los Fantasma siempre pueden, Gen 6+.) */
export const isTrappedIn = (state: BattleState, actor: BattlerRef, catalog: BattleCatalog): boolean => {
  const draft = new BattleDraft(state);
  const mon = draft.pokemon(actor);
  if (!mon) return false;
  // CanBattlerEscape: con alguien dándole órdenes no se puede ir, ni siquiera un Fantasma.
  if (isCommanderActive(draft, actor)) return true;
  const changed = draft.vol(actor, 'types');
  const types = typeof changed === 'string' && changed ? (changed.split(',') as PokemonType[]) : (catalog.species.get(mon.speciesId)?.types ?? []);
  if (types.includes('ghost') && gen(catalog, 'ghostsEscape') >= 6) return false;
  const holdEffect = mon.heldItemId ? catalog.items.get(mon.heldItemId)?.holdEffect : undefined;
  if (holdEffect === 'shed_shell') return false;
  const by = draft.vol(actor, 'trappedBy');
  const trapper = typeof by === 'string' ? draft.refOf(by) : null;
  // Cerrojo Feérico (todos) y Bastión Final (el que lo usó).
  if (draft.fieldNum('fairyLock') > 0 || draft.num(actor, 'noRetreat') > 0) return true;
  // Sombratrampa, Trampa Arena e Imán de los rivales (sin Gas Reactivo).
  const ability = (r: BattlerRef): string => {
    const v = draft.vol(r, 'ability');
    return typeof v === 'string' ? v : String(draft.pokemon(r)?.abilityId ?? '');
  };
  if (ability(actor) === 'run_away' && gen(catalog, 'runAway') >= CHAMPIONS) return false;
  const gas = draft.activeRefs().some((r) => ability(r) === 'neutralizing_gas' && (draft.pokemon(r)?.currentHp ?? 0) > 0);
  const grounded = !types.includes('flying') && ability(actor) !== 'levitate' && draft.num(actor, 'magnetRise') === 0 && holdEffect !== 'air_balloon';
  if (!gas && draft.activeRefs(actor.side === 'player' ? 'opponent' : 'player').some((f) => {
    if ((draft.pokemon(f)?.currentHp ?? 0) === 0) return false;
    const a = ability(f);
    return (a === 'shadow_tag' && (ability(actor) !== 'shadow_tag' || gen(catalog, 'shadowTagEscape') < 4)) || (a === 'arena_trap' && grounded) || (a === 'magnet_pull' && types.includes('steel'));
  })) return true;
  return draft.num(actor, 'wrapTurns') > 0 || (trapper !== null && (draft.pokemon(trapper)?.currentHp ?? 0) > 0) || draft.num(actor, 'ingrain') > 0;
};
