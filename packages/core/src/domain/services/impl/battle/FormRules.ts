import type { SideId } from '../../../battle/BattleTypes';
import type { PokemonUid } from '../../../pokemon/PokemonInstance';
import { battleWeatherForm, revertedForm, withForm } from '../../../pokemon/FormChanges';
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
    const into = battleWeatherForm(species, draft.weather.weather, mon.abilityId);
    const target = into && into !== species.id ? catalog.species.get(into) : undefined;
    if (!target) continue;
    const changed = draft.updatePokemon(ref.side, mon.uid, withForm(mon, species, target));
    draft.emit({ type: 'battle.form_changed', battleId: draft.id, at: ref, pokemon: changed });
  }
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
  const into = species ? revertedForm(species, moment) : null;
  const target = into ? catalog.species.get(into) : undefined;
  if (mon && species && target) draft.updatePokemon(side, uid, withForm(mon, species, target));
};

/** Al acabar el combate, todos (los dos equipos) vuelven a su forma base. */
export const revertAllForms = (draft: BattleDraft, catalog: BattleCatalog): void => {
  for (const side of ['player', 'opponent'] as const) {
    for (const mon of [...draft.parties[side]]) revertForm(draft, catalog, side, mon.uid, 'end_battle');
  }
};
