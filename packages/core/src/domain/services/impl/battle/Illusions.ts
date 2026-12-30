import type { BattlerRef } from '../../../battle/BattleTypes';
import { ILLUSION } from '../../../battle/Illusion';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import type { BattleDraft } from './BattleDraft';
import type { MoveExecutor } from './MoveExecutor';

/** Las formas que no se pueden imitar: Terapagos Astral y Ogerpon teracristalizado. */
const CANNOT_COPY = /^(terapagos_stellar|ogerpon_.+_tera)$/;

/**
 * GetIllusionMonPartyId: a quién imitaría ese Pokémon si saliera a ese sitio, el último de su equipo que siga en pie. Si el
 * último es él o el que ya está a su lado, a nadie.
 */
export const illusionTarget = (draft: BattleDraft, ref: BattlerRef, mon: PokemonData): PokemonData | null => {
  if (String(mon.abilityId) !== 'illusion') return null;
  const party = draft.parties[ref.side];
  // Con dos entrenadores en un lado, solo cuentan los del suyo.
  const owners = draft.side(ref.side).owners;
  const own = owners?.[party.findIndex((p) => p.uid === mon.uid)];
  const candidates = party.filter((p, i) => (!owners || owners[i] === own) && p.currentHp > 0 && !p.isEgg && !CANNOT_COPY.test(String(p.speciesId)));
  const last = candidates[candidates.length - 1];
  // Quien ya está al lado no sirve de disfraz, aunque sea el último.
  const ally = draft.pokemon({ side: ref.side, slot: 1 - ref.slot } as BattlerRef);
  return !last || last.uid === mon.uid || (ally && ally.currentHp > 0 && last.uid === ally.uid) ? null : last;
};

/** SetIllusionMon: el que acaba de salir se pone el aspecto de otro, si le toca. */
export const putOnIllusion = (draft: BattleDraft, ref: BattlerRef): void => {
  const mon = draft.pokemon(ref);
  const target = mon && illusionTarget(draft, ref, mon);
  if (target) draft.setVol(ref, ILLUSION, target.uid);
};

/** BattleScript_IllusionOff: se le ve como es, con su animación y su texto. No hace nada si no llevaba ninguna. */
export const dropIllusion = (draft: BattleDraft, exec: MoveExecutor, ref: BattlerRef): void => {
  if (!draft.illusion(ref)) return;
  draft.setVol(ref, ILLUSION, undefined);
  draft.emit({ type: 'battle.form_changed', battleId: draft.id, at: ref, pokemon: draft.pokemon(ref)!, silent: true, anim: 'illusion_off' });
  draft.message('STRINGID_ILLUSIONWOREOFF', exec.scr(draft, ref));
};

/** TryClearIllusion con todos, por el orden que se le pase: a quien ya no tiene la habilidad (cambiada, anulada o con Gas Reactivo) se le cae. */
export const checkIllusions = (draft: BattleDraft, exec: MoveExecutor, refs: readonly BattlerRef[]): void => {
  for (const ref of refs) {
    if (!draft.illusion(ref) || (draft.pokemon(ref)?.currentHp ?? 0) === 0) continue;
    const ability = exec.abilities.raw(draft, ref);
    if (ability !== 'illusion' || exec.abilities.suppressed(draft, ref, ability)) dropIllusion(draft, exec, ref);
  }
};
