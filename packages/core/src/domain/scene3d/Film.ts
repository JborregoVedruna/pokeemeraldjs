import type { Camera3D } from './Scene3D';

/** Un plano de una película: una escena en 3D vista desde un sitio. */
export interface FilmShot {
  /** El fichero de la escena, en `assets/films/`. Puede llevar `{time}` (`day` o `night`) y `{gender}` (`male` o `female`). */
  readonly scene: string;
  readonly camera: Camera3D;
  /** Hasta qué fotograma dura; sin ello, lo que dure la escena. */
  readonly frames?: number;
  /** Lo que suena al empezar. */
  readonly sound?: string;
  readonly fanfare?: string;
}

/** Una escena de cine corta, plano a plano, con un fundido a negro entre ellos. */
export interface Film {
  readonly shots: readonly FilmShot[];
}

/** La película con los nombres de sus escenas ya puestos, según la hora y quién juega. */
export const filmFor = (film: Film, time: 'day' | 'night', gender: string): Film => ({
  shots: film.shots.map((shot) => ({ ...shot, scene: shot.scene.replace('{time}', time).replace('{gender}', gender) })),
});
