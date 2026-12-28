import type { PokemonData } from '../pokemon/PokemonInstance';
import type { RandomSource } from '../services/RandomSource';

/** Un Pokémon que se puede poner a vagar. */
export interface Roamer {
  readonly species: string;
  readonly level: number;
}

/** Un errante del juego y cuándo sale: si la variable vale eso (`is`) o si no lo vale (`not`). */
export interface RoamerCandidate extends Roamer {
  readonly when?: { readonly variable: string; readonly is?: number; readonly not?: number };
}

/** ¿Le toca salir, según lo que valgan las variables? */
export const roamerAllowed = ({ when }: RoamerCandidate, value: (variable: string) => number): boolean =>
  !when || ((when.is === undefined || value(when.variable) === when.is) && (when.not === undefined || value(when.variable) !== when.not));

/**
 * Pokémon errantes (roamer.c): Latios, Latias, Raikou, Entei o Suicune van de ruta en ruta. Cada juego de rutas (sRoamerLocations) empieza
 * por una ruta y sigue con sus vecinas.
 */
export interface RoamersConfig {
  /** Los que puede soltar el juego (`roamer.init`): cada uno sale si se cumple su condición, o siempre si no lleva. */
  readonly candidates: readonly RoamerCandidate[];
  readonly locationSets: readonly (readonly string[])[];
  /** TryStartRoamerEncounter: 1 entre `encounterOdds` en cada encuentro de su ruta. */
  readonly encounterOdds: number;
  /** RoamerMove: 1 entre `otherSetOdds` salta a otro juego de rutas. */
  readonly otherSetOdds: number;
  /** ROAMER_COUNT: cuántos a la vez. */
  readonly max: number;
}

/** Un errante guardado (struct Roamer): el Pokémon con sus PS y su estado de ahora, y si sigue suelto. */
export interface RoamerData {
  readonly mon: PokemonData;
  readonly active: boolean;
}

/** RoamerMoveToOtherLocationSet: la primera ruta de otro juego distinto de donde está. */
export const roamerToOtherSet = (current: string | null, config: RoamersConfig, random: RandomSource): string | null => {
  const firsts = config.locationSets.map((s) => s[0]).filter((m): m is string => !!m);
  if (firsts.length === 0) return null;
  for (let guard = 0; guard < 256; guard++) {
    const map = firsts[random.nextInt(firsts.length)]!;
    if (map !== current) return map;
  }
  return firsts[0] ?? null;
};

/**
 * RoamerMove: 1/16 a otro juego de rutas; si no, una de las vecinas del juego que empieza por su ruta (no la primera),
 * sin repetir la ruta en la que estaba el jugador hace dos mapas.
 */
export const roamerMove = (current: string | null, config: RoamersConfig, twoMapsAgo: string | null, random: RandomSource): string | null => {
  if (random.nextInt(config.otherSetOdds) === 0) return roamerToOtherSet(current, config, random);
  const set = config.locationSets.find((s) => s[0] === current);
  if (!set) return current;
  const options = set.slice(1).filter((m) => m !== twoMapsAgo);
  if (options.length === 0) return current;
  // Se elige entre los 5 huecos (los vacíos se vuelven a tirar): da lo mismo que elegir entre los que hay.
  return options[random.nextInt(options.length)] ?? current;
};
