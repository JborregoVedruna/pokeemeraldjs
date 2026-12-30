import { fieldGen, type FieldRuled } from '../config/FieldRules';
import type { PokemonData } from '../pokemon/PokemonInstance';

/** Cada cuántos pasos quita PS el veneno. */
export const POISON_STEPS = 4;

/** Los PS con los que el veneno deja de hacer daño fuera del combate: hasta la 3.ª generación debilita; en la 4.ª deja 1. */
const poisonFloor = (rules: FieldRuled | undefined): number => (fieldGen(rules, 'poisonDamage') < 4 ? 0 : 1);

/** ¿Hace daño el veneno al andar? (OW_POISON_DAMAGE: desde la 5.ª generación, no). */
export const poisonHurtsWalking = (rules: FieldRuled | undefined): boolean => fieldGen(rules, 'poisonDamage') < 5;

/** ¿Está envenenado y aún en pie? */
const isPoisoned = (mon: PokemonData): boolean => !mon.isEgg && mon.currentHp > 0 && (mon.status.kind === 'poison' || mon.status.kind === 'toxic');

/** DoPoisonFieldEffect: cada envenenado pierde 1 PS. `hurt`, a cuántos les ha dolido; `done`, a cuántos les ha hecho todo lo que podía. */
export const poisonParty = (party: readonly PokemonData[], rules: FieldRuled | undefined): { readonly party: readonly PokemonData[]; readonly hurt: number; readonly done: number } => {
  const floor = poisonFloor(rules);
  let hurt = 0;
  let done = 0;
  const next = party.map((mon) => {
    if (!isPoisoned(mon)) return mon;
    const currentHp = Math.max(floor, mon.currentHp - 1);
    hurt++;
    if (currentHp === floor) done++;
    return { ...mon, currentHp };
  });
  return { party: next, hurt, done };
};

/** MonFaintedFromPoison: a los que el veneno ya no puede hacer nada más. */
export const poisonedOut = (mon: PokemonData, rules: FieldRuled | undefined): boolean =>
  !mon.isEgg && mon.currentHp === poisonFloor(rules) && (mon.status.kind === 'poison' || mon.status.kind === 'toxic');
