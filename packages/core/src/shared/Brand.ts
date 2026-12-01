/** Tipo nominal: evita mezclar, por ejemplo, un SpeciesId con un MoveId. */
declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };
