import type { PokemonType } from '../pokemon/PokemonType';
import type { Species } from '../pokemon/Species';
import type { PokemonData } from '../pokemon/PokemonInstance';
import { battlerTypes } from './BattleInfo';
import type { BattlerRef, BattleState } from './BattleTypes';

/** Dónde se guarda, en los datos del combatiente, a quién imita con Ilusión (el `uid` del compañero de equipo). */
export const ILLUSION = 'illusion';

/** GetIllusionMonPtr: el compañero cuyo aspecto lleva puesto ese combatiente, o `null` si se le ve como es. */
export const illusionOf = (state: Pick<BattleState, 'sides'>, ref: BattlerRef): PokemonData | null => {
  const side = state.sides[ref.side];
  const uid = side.active[ref.slot]?.vol?.[ILLUSION];
  return typeof uid === 'string' ? side.party.find((mon) => mon.uid === uid) ?? null : null;
};

/** El Pokémon con el aspecto de otro: su especie, su nombre, su sexo, sus colores y su Ball. Lo demás sigue siendo lo suyo. */
export const disguisedAs = (mon: PokemonData, other: PokemonData): PokemonData => ({
  ...mon,
  speciesId: other.speciesId,
  nickname: other.nickname,
  gender: other.gender,
  shiny: other.shiny,
  personality: other.personality,
  ...(other.caughtBall ? { caughtBall: other.caughtBall } : {}),
});

/** Quien ocupa ese sitio tal y como se le ve: con su Ilusión puesta, si la lleva; `null` si no hay nadie. */
export const shownPokemon = (state: Pick<BattleState, 'sides'>, ref: BattlerRef): PokemonData | null => {
  const side = state.sides[ref.side];
  const mon = side.party.find((p) => p.uid === side.active[ref.slot]?.pokemonUid);
  if (!mon) return null;
  const other = illusionOf(state, ref);
  return other ? disguisedAs(mon, other) : mon;
};

/** GetMonPublicType: los tipos que se le ven. Los de quien imita, mientras los suyos sigan siendo los de su especie. */
export const shownTypes = (state: BattleState, ref: BattlerRef, species: ReadonlyMap<string, Pick<Species, 'types'>>): readonly PokemonType[] => {
  const side = state.sides[ref.side];
  const mon = side.party.find((p) => p.uid === side.active[ref.slot]?.pokemonUid);
  const own = (mon && species.get(String(mon.speciesId))?.types) ?? [];
  const now = battlerTypes(state, ref, own);
  const other = illusionOf(state, ref);
  // Anegar o Halloween se notan aunque lleve el disfraz.
  return other && now.join() === own.join() ? species.get(String(other.speciesId))?.types ?? own : now;
};
