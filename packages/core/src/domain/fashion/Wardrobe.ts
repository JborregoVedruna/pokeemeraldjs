/** Los accesorios y los fondos con los que se viste a los Pokémon para las fotos (save_fashion.c). Se nombran con su número (`wardrobe.*`). */
export interface WardrobeData {
  /** Cuántos caben de cada accesorio, por su número. */
  readonly limits: readonly number[];
  /** Cuántos fondos hay, y cuántos de ellos (los primeros) se regalan. */
  readonly backdrops: number;
  readonly giftBackdrops: number;
  /** Los accesorios que se regalan al azar. */
  readonly gifts: readonly number[];
  /** Lo que suena al recibir uno. */
  readonly fanfare: string;
}

/** Lo que tiene el jugador: cuántos accesorios de cada número y qué fondos, en el orden en que los consiguió. */
export interface WardrobeState {
  readonly accessories: Readonly<Record<string, number>>;
  readonly backdrops: readonly number[];
  /** Las fotos guardadas, por el marco en el que están: en el 0, la del jugador. */
  readonly photos?: Readonly<Record<number, FashionPhoto>>;
}

/** Cuántos accesorios se pueden poner a la vez. */
export const MAX_PLACED = 10;

/** Un accesorio puesto: cuál y dónde está su centro, desde la esquina del escenario. `behind`: por detrás del Pokémon. */
export interface PlacedAccessory {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly behind?: true;
}

/** Un Pokémon vestido (SaveFashionDataSub): quién es, dónde está, el fondo, lo que lleva y la palabra del título. */
export interface FashionPhoto {
  readonly mon: { readonly speciesId: string; readonly name: string; readonly shiny?: true };
  readonly at: { readonly x: number; readonly y: number };
  readonly backdrop: number;
  readonly items: readonly PlacedAccessory[];
  readonly word?: number;
}

/** Dónde está el Pokémon al empezar: en medio, sobre el suelo del fondo. */
export const MON_SPOT = { x: 56, y: 76 } as const;

/** El que empieza sin nada. */
export const EMPTY_WARDROBE: WardrobeState = { accessories: {}, backdrops: [] };

/** ¿Caben otros tantos de ese accesorio? (FashionCase_CanGiveAccessory). */
export const hasRoomFor = (data: WardrobeData, state: WardrobeState, id: number, count: number): boolean =>
  (state.accessories[id] ?? 0) + count <= (data.limits[id] ?? 0);

/** Con otros tantos, hasta los que caben (FashionCase_GiveFashionItem). */
export const withAccessory = (data: WardrobeData, state: WardrobeState, id: number, count: number): WardrobeState =>
  ({ ...state, accessories: { ...state.accessories, [id]: Math.min(data.limits[id] ?? 0, (state.accessories[id] ?? 0) + count) } });

/** Con ese fondo; si ya lo tenía, igual (FashionCase_GiveContestBackground). */
export const withBackdrop = (state: WardrobeState, id: number): WardrobeState => (state.backdrops.includes(id) ? state : { ...state, backdrops: [...state.backdrops, id] });

/** ¿Ya no le cabe ningún accesorio de los que se regalan? (FashionCase_GiftAccessoriesFull). */
export const giftsFull = (data: WardrobeData, state: WardrobeState): boolean => !data.gifts.some((id) => hasRoomFor(data, state, id, 1));

/** Los fondos de regalo que le faltan (FashionCase_GetRandomMissingBackdrop). */
export const backdropsLeft = (data: WardrobeData, state: WardrobeState): number[] =>
  Array.from({ length: data.giftBackdrops }, (_, id) => id).filter((id) => !state.backdrops.includes(id));
