import { CHAMPIONS, gen } from '../../../config/BattleRules';
import type { BattlerRef, SideId } from '../../../battle/BattleTypes';
import type { PokemonUid } from '../../../pokemon/PokemonInstance';
import { battleWeatherForm, formChangeTarget, revertedForm, tryFormChange, withForm } from '../../../pokemon/FormChanges';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import type { MoveId } from '../../../pokemon/Move';
import type { BattleCatalog } from './BattleCatalog';
import type { BattleDraft } from './BattleDraft';

/**
 * Cambios de forma durante el combate que vienen de las tablas del original:
 * - con el clima (FORM_CHANGE_BATTLE_WEATHER): Castform con Predicción, Cherrim con Don Floral;
 * - de vuelta a la forma base al retirarse, al debilitarse o al acabar el combate.
 */

/** Tras salir un Pokémon o cambiar el clima: cada combatiente toma la forma que le toca. */
export const applyWeatherForms = (draft: BattleDraft, catalog: BattleCatalog): void => {
  for (const ref of draft.activeRefs()) {
    const mon = draft.pokemon(ref);
    if (!mon || mon.currentHp <= 0) continue;
    const species = catalog.species.get(mon.speciesId);
    if (!species) continue;
    const into = battleWeatherForm(species, draft.weather.weather, currentAbility(draft, ref), gen(catalog, 'weatherForms') < 5);
    const target = into && into !== species.id ? catalog.species.get(into) : undefined;
    if (!target) continue;
    const changed = draft.updatePokemon(ref.side, mon.uid, withForm(mon, species, target));
    draft.emit({ type: 'battle.form_changed', battleId: draft.id, at: ref, pokemon: changed });
  }
};

/** La habilidad que tiene ahora (se la han podido cambiar o anular). */
const currentAbility = (draft: BattleDraft, ref: BattlerRef): string => {
  const changed = draft.vol(ref, 'ability');
  return typeof changed === 'string' ? changed : String(draft.pokemon(ref)?.abilityId ?? '');
};

/** B_WEATHER_FORMS: desde la 5.ª, Castform y Cherrim vuelven a su forma normal al perder la habilidad que los cambia. */
export const revertWeatherForm = (draft: BattleDraft, catalog: BattleCatalog, ref: BattlerRef): void => {
  const mon = draft.pokemon(ref);
  const species = mon ? catalog.species.get(mon.speciesId) : undefined;
  if (!mon || !species || mon.currentHp <= 0 || gen(catalog, 'weatherForms') < 5) return;
  const changes = (species.formChanges ?? []).filter((c) => c.method === 'battle_weather');
  const needed = changes.map((c) => (c.args?.[1] ?? '').replace(/^ABILITY_/, '').toLowerCase()).filter(Boolean);
  if (needed.length === 0 || needed.includes(currentAbility(draft, ref))) return;
  const base = battleWeatherForm(species, 'none', needed[0]!);
  const target = base && base !== species.id ? catalog.species.get(base) : undefined;
  if (!target) return;
  const changed = draft.updatePokemon(ref.side, mon.uid, withForm(mon, species, target));
  draft.emit({ type: 'battle.form_changed', battleId: draft.id, at: ref, pokemon: changed });
};

/** Vuelve a su forma base sin anunciarlo (se retira, se debilita o acaba el combate). */
export const revertForm = (
  draft: BattleDraft,
  catalog: BattleCatalog,
  side: SideId,
  uid: PokemonUid,
  moment: 'battle_switch_out' | 'faint' | 'end_battle',
): void => {
  const mon = draft.pokemonByUid(side, uid);
  const species = mon ? catalog.species.get(mon.speciesId) : undefined;
  let into = species ? revertedForm(species, moment) : null;
  // TryBattleFormChange: al acabar o al debilitarse sin forma indicada, la especie con la que empezó (changedSpecies).
  const saved = draft.field[`changedSpecies:${side}:${uid}`];
  // Teracristalizado, quien cambia al final del turno (Morpeko) no vuelve al retirarse.
  if (moment === 'battle_switch_out' && draft.field[`gimmick:${side}:${uid}`] === 'tera' && species?.formChanges?.some((c) => c.method === 'battle_turn_end')) return;
  // CanBattlerFormChange(FORM_CHANGE_FAINT): la forma primigenia solo se pierde al acabar el combate.
  if (moment === 'faint' && species?.formKind === 'primal') return;
  // B_FAINTING_KEEPS_FORM: en Champions, la Megaevolución y la forma Heroica de Palafin siguen aunque se debiliten.
  if (moment === 'faint' && gen(catalog, 'faintingKeepsForm') >= CHAMPIONS && (/mega/.test(species?.formKind ?? '') || String(species?.id) === 'palafin_hero')) return;
  if (!into && (moment === 'end_battle' || moment === 'faint') && typeof saved === 'string' && saved !== species?.id) into = saved as never;
  const target = into ? catalog.species.get(into) : undefined;
  if (mon && species && target) {
    let changed = withForm(mon, species, target);
    // TryToSetBattleFormChangeMoves (END_BATTLE): Zacian y Zamazenta recuperan su movimiento.
    if (moment === 'end_battle') changed = swapFormMoves(changed, species, 'end_battle');
    draft.updatePokemon(side, uid, changed);
  }
  if (moment === 'end_battle') draft.setField(`changedSpecies:${side}:${uid}`, undefined);
};

/** TryToSetBattleFormChangeMoves: con BEGIN/END_BATTLE, el movimiento param2 pasa a ser param3 (Testarazo y Espada Indómita). */
const swapFormMoves = (mon: PokemonData, from: { formChanges?: readonly { method: string; into: string; args?: readonly string[] }[]; id: string }, method: 'begin_battle' | 'end_battle'): PokemonData => {
  const change = (from.formChanges ?? []).find((c) => c.method === method && c.args?.[1] && c.args?.[2] && c.into !== from.id);
  if (!change) return mon;
  const lower = (c: string) => c.replace(/^MOVE_/, '').toLowerCase();
  const original = lower(change.args?.[1] ?? '');
  const replacement = lower(change.args?.[2] ?? '');
  return { ...mon, moves: mon.moves.map((m) => (String(m.moveId) === original ? { ...m, moveId: replacement as MoveId } : m)) };
};

/**
 * FORM_CHANGE_BEGIN_BATTLE (TryFormChange de cada Pokémon de los dos equipos al empezar): Zacian y Zamazenta con su
 * objeto (y su movimiento), Xerneas activo, Minior en su forma de núcleo; con un salvaje, FORM_CHANGE_BEGIN_WILD_ENCOUNTER.
 */
export const applyBeginBattleForms = (draft: BattleDraft, catalog: BattleCatalog, wild: boolean): void => {
  for (const side of ['player', 'opponent'] as const) {
    for (const mon of [...draft.parties[side]]) {
      const species = catalog.species.get(mon.speciesId);
      if (!species || mon.currentHp <= 0) continue;
      const methods = side === 'opponent' && wild ? ['begin_wild_encounter', 'begin_battle'] : ['begin_battle'];
      for (const method of methods) {
        const into = formChangeTarget(species, method, { heldItemId: mon.heldItemId ? String(mon.heldItemId) : null });
        const target = into !== species.id ? catalog.species.get(into) : undefined;
        if (!target) continue;
        draft.setField(`changedSpecies:${side}:${mon.uid}`, String(species.id));
        draft.updatePokemon(side, mon.uid, swapFormMoves(withForm(mon, species, target), species, 'begin_battle'));
        break;
      }
    }
  }
};

/** Al acabar el combate, todos (los dos equipos) vuelven a su forma base. */
export const revertAllForms = (draft: BattleDraft, catalog: BattleCatalog): void => {
  // TryRevertPartyMonFormChange: los que han salido y siguen en pie cambian antes según el lugar (Burmy).
  const environment = draft.field['environment'];
  const sentOut = new Set(Object.values(draft.participants).flat());
  for (const mon of typeof environment === 'string' ? [...draft.parties.player] : []) {
    if (!sentOut.has(mon.uid) || mon.currentHp === 0) continue;
    const next = tryFormChange(mon, 'end_battle_environment', (id) => catalog.species.get(id), { environment: String(environment) });
    if (next === mon) continue;
    draft.updatePokemon('player', mon.uid, next);
    draft.setField(`changedSpecies:player:${mon.uid}`, undefined);
  }
  for (const side of ['player', 'opponent'] as const) {
    for (const mon of [...draft.parties[side]]) revertForm(draft, catalog, side, mon.uid, 'end_battle');
  }
};
