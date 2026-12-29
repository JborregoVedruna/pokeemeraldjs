import type { PlayerState } from './PlayerState';

/** Un traje que el jugador lleva puesto un rato, como el de los malos para colarse en su guarida. */
export interface Outfit {
  /** La bandera que dice que lo lleva puesto. */
  readonly flag: string;
  /** El número con el que los guiones lo reconocen (0 es a pie; 1, en bici, y 2, navegando). */
  readonly state: number;
  /** Sus dibujos de mapa, por sexo y postura (`normal`, `running`…). Las posturas que falten son las de siempre. */
  readonly sprites: Readonly<Record<'male' | 'female', Readonly<Record<string, string>>>>;
  /** Con él puesto no se puede ir en bici, pescar, usar la cuerda huida ni estos movimientos fuera de combate. Sin ello, se puede todo. */
  readonly blocks?: readonly string[];
}

/** El traje que lleva puesto, o `null` si va con su ropa. */
export const outfitWorn = (outfits: readonly Outfit[] | undefined, player: PlayerState | null | undefined): Outfit | null => outfits?.find((o) => player?.hasFlag(o.flag)) ?? null;

/** Cómo va el jugador, con el número que miran los guiones: a pie, en bici, navegando o con un traje. */
export const playerLookState = (outfits: readonly Outfit[] | undefined, player: PlayerState): number => {
  const mode = player.data.movementMode;
  if (mode === 'mach_bike' || mode === 'acro_bike') return 1;
  // Bajo el agua se cuenta como navegando.
  if (mode === 'surf' || mode === 'underwater') return 2;
  return outfitWorn(outfits, player)?.state ?? 0;
};
