import type { BattlerRef, BattleState } from '../../../battle/BattleTypes';
import type { BattleDraft } from './BattleDraft';
import type { MoveExecutor } from './MoveExecutor';
import type { StatStages } from '../../../pokemon/Stats';

/** STATE_COMMANDER: metido en la boca de su compañero, ni actúa ni le pueden dar. */
export const COMMANDER_STATE = 'STATE_COMMANDER';
/** Quién da órdenes y quién se lo traga (ABILITY_COMMANDER de battle_util.c). */
const COMMANDER = { ability: 'commander', species: 'tatsugiri', host: 'dondozo' } as const;
const BOOSTED: readonly (keyof StatStages)[] = ['attack', 'defense', 'spAttack', 'spDefense', 'speed'];
/** Orden Lista (MOVE_EFFECT_ORDER_UP): lo que sube según la forma del que da las órdenes. */
const ORDER_UP: Readonly<Record<string, keyof StatStages>> = { tatsugiri: 'attack', tatsugiri_droopy: 'defense', tatsugiri_stretchy: 'speed' };

/** ¿Está dando órdenes desde dentro de su compañero? Entonces no elige nada. */
export const isCommanding = (state: BattleState, ref: BattlerRef): boolean => state.sides[ref.side].active[ref.slot]?.vol?.['semi'] === COMMANDER_STATE;

/** IsCommanderActive: el que da órdenes o el que las recibe; ninguno puede cambiar. */
export const isCommanderActive = (draft: BattleDraft, ref: BattlerRef): boolean => draft.vol(ref, 'commander') !== undefined || draft.vol(ref, 'semi') === COMMANDER_STATE;

/**
 * Comandar: con su compañero al lado, se mete en su boca y a este le suben mucho todas las características. Se mira cada
 * vez que sale alguien.
 */
export const tryCommander = (draft: BattleDraft, exec: MoveExecutor): void => {
  for (const ref of draft.activeRefs()) {
    const mon = draft.pokemon(ref);
    const ally = exec.allyOf(draft, ref);
    const host = ally ? draft.pokemon(ally) : null;
    if (!mon || !ally || !host || mon.currentHp === 0 || host.currentHp === 0) continue;
    if (draft.side(ref.side).owners || exec.abilityOf(draft, ref) !== COMMANDER.ability || exec.baseSpeciesOf(mon) !== COMMANDER.species) continue;
    if (String(host.speciesId) !== COMMANDER.host || isCommanderActive(draft, ally) || isCommanderActive(draft, ref)) continue;
    draft.setVol(ally, 'commander', String(mon.speciesId));
    exec.abilities.popup(draft, ref);
    draft.message('STRINGID_COMMANDERACTIVATES', { ...exec.scr(draft, ref), buff1: exec.nameOf(draft, ally) });
    exec.setSemiInvulnerable(draft, ref, COMMANDER_STATE);
    for (const stat of BOOSTED) exec.changeStat(draft, ally, stat, 2);
  }
};

/** El que recibe las órdenes se va del campo o se debilita: el otro vuelve a salir. */
export const releaseCommander = (draft: BattleDraft, exec: MoveExecutor, host: BattlerRef): void => {
  if (draft.vol(host, 'commander') === undefined) return;
  draft.setVol(host, 'commander', undefined);
  const commander: BattlerRef = { side: host.side, slot: 1 - host.slot };
  if (draft.vol(commander, 'semi') === COMMANDER_STATE) exec.setSemiInvulnerable(draft, commander, undefined);
};

/** La característica que sube Orden Lista, o null si nadie le da órdenes. */
export const orderUpStat = (draft: BattleDraft, user: BattlerRef): keyof StatStages | null => ORDER_UP[String(draft.vol(user, 'commander') ?? '')] ?? null;
