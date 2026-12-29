import type { Camera3D } from './Scene3D';

/** Una capa de dibujos que tapa toda la pantalla y va pasando (hojas, pétalos…), en vez de una escena en 3D. */
export interface MapOverlay {
  /** Cuántos dibujos tiene (uno al lado de otro en la imagen) y cuántos fotogramas dura cada uno. */
  readonly drawings: number;
  readonly ticks: number;
  /** Cuánto se corre cada capa en cada fotograma, en puntos. En la imagen van una debajo de otra. */
  readonly layers: readonly { readonly x: number; readonly y: number }[];
}

/** Algo que se ve encima del mapa durante una escena. */
export interface MapEffect {
  /** Su fichero, en `assets/films/`. */
  readonly scene: string;
  /** Si es una capa de dibujos; sin ello, es una escena en 3D. */
  readonly overlay?: MapOverlay;
  /** Su sitio: al poner otro en el mismo, se quita el que hubiera. */
  readonly slot: string;
  /** Dónde se ve, en puntos desde los pies del jugador; puede salir en varios sitios a la vez. */
  readonly spots: readonly (readonly [x: number, y: number])[];
  /** ¿Se repite hasta que lo quiten? */
  readonly loop?: boolean;
  /** Al acabar, el que sigue en su sitio. */
  readonly next?: number;
  /** Lo que suena, y en qué fotograma. */
  readonly sounds?: readonly { readonly id: string; readonly frame: number }[];
  /** Los sitios se cuentan desde los pies de alguien del mapa (el que diga el guion), y no desde los del jugador. */
  readonly onObject?: boolean;
}

/** Un encuadre de la cámara: adónde mira, en puntos desde el jugador, y en cuántos fotogramas llega (0, de golpe). */
export interface CameraSpot {
  readonly x: number;
  readonly y: number;
  readonly frames: number;
}

/** Alguien que baja del cielo hasta su sitio, un punto por fotograma. */
export interface MapDescent {
  readonly object: number;
  readonly height: number;
  /** Lo que suena al batir las alas: desde qué fotograma y cada cuántos. */
  readonly sound: string;
  readonly first: number;
  readonly every: number;
}

/** Lo que hace falta para las escenas que pasan encima del mapa: lo que lanzan los guiones, por su número. */
export interface MapStage {
  /** Desde dónde se ven las cosas en 3D, mirando al punto en el que están. */
  readonly camera: Camera3D;
  readonly effects: readonly MapEffect[];
  readonly spots: readonly CameraSpot[];
  readonly descents: readonly MapDescent[];
}

/** El centro de lo que se ve al mirar a un punto, sin enseñar lo de fuera del mapa (si el mapa es más grande que la pantalla). */
export const framed = (wanted: number, map: number, screen: number): number => (map <= screen ? wanted : Math.min(map - screen / 2, Math.max(screen / 2, wanted)));
