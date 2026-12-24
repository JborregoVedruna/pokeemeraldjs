import type { GameConfig } from '../config/GameConfig';

/** Los mapas del Frente Batalla que el motor tiene que reconocer, con el nombre que les da cada juego. */
export interface FrontierPlaces {
  readonly pyramidFloor: string;
  readonly pyramidTop: string;
  /** Las salas del reto de la Pica: la de las tres puertas, la normal y la de los salvajes. */
  readonly pikePaths: string;
  readonly pikeNormal: string;
  readonly pikeWild: string;
  /** Los lugares en los que el Pase del Frente se abre por el mapa. */
  readonly passSections: readonly string[];
  /** Los mapas de fuera y cuántas casillas a la derecha empieza cada uno en el dibujo del Pase. */
  readonly outside: Readonly<Record<string, number>>;
  /** Cómo empiezan los nombres de los mapas de cada instalación, en su orden. */
  readonly facilities: readonly string[];
}

/** Uno de los mapas que reconoce el motor. */
export type FrontierPlace = 'pyramidFloor' | 'pyramidTop' | 'pikePaths' | 'pikeNormal' | 'pikeWild';

/** ¿Es ese mapa alguno de esos sitios del Frente? Sin Frente en el juego, no. */
export const isFrontierPlace = (frontier: GameConfig['frontier'], mapId: unknown, ...places: readonly FrontierPlace[]): boolean =>
  mapId !== undefined && mapId !== null && places.some((p) => frontier?.places?.[p] === String(mapId));
