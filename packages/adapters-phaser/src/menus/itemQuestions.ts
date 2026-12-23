import { otherAbility, text as tr, type Item, type PokemonData } from '@pokejs/core';
import { monName, type MenuContext } from './ui';

/**
 * La pregunta de las mentas ("podría afectar a sus estadísticas…") y de la Cápsula y el Parche Habilidad (con la habilidad
 * nueva). Si no haría nada, lo dice y devuelve false (Task_Mint, Task_AbilityCapsule, Task_AbilityPatch).
 */
export const askYesNoOnMon = async (ctx: MenuContext, item: Item, mon: PokemonData): Promise<boolean> => {
  const nothing = async (): Promise<boolean> => {
    await ctx.say(tr('gText_WontHaveEffect'));
    return false;
  };
  const name = monName(ctx.catalog, mon);
  if (mon.isEgg) return nothing();
  if (item.effect.kind === 'mint') {
    if ((mon.mintNature ?? mon.nature) === item.effect.nature) return nothing();
    return ctx.say(tr('party_menu.Task_Mint.sText_askText', { STR_VAR_1: name }), true);
  }
  if (item.effect.kind !== 'ability') return true;
  const species = ctx.catalog.species.get(mon.speciesId);
  const next = species ? otherAbility(species, String(mon.abilityId), item.effect.with) : null;
  if (!next) return nothing();
  const ability = await ctx.app.queries.ability(next);
  return ctx.say(tr('party_menu.sText_askText', { STR_VAR_1: name, STR_VAR_2: ability?.name ?? next }), true);
};
