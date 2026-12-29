import type { Camera3D } from './Scene3D';

/** Algo que pasa en un fotograma de un plano: suena un efecto, una música o el grito de un Pokémon, o se calla un efecto. */
export interface FilmCue {
  readonly frame: number;
  readonly sound?: string;
  readonly music?: string;
  readonly cry?: string;
  readonly quiet?: string;
}

/** Cómo entra o se va un plano: desde qué color o hacia cuál (0xRRGGBB) y en cuántos fotogramas. */
export interface FilmFade {
  readonly color: number;
  readonly frames: number;
}

/** Un plano de una película: una escena en 3D vista desde un sitio. */
export interface FilmShot {
  /** El fichero de la escena, en `assets/films/`. Puede llevar `{time}` (`day` o `night`), `{light}` (también `evening`) y `{gender}` (`male` o `female`). */
  readonly scene: string;
  readonly camera: Camera3D;
  /** Hasta qué fotograma dura; sin ello, lo que dure la escena. */
  readonly frames?: number;
  /** Lo que suena al empezar. */
  readonly sound?: string;
  readonly fanfare?: string;
  /** Lo que pasa mientras tanto. */
  readonly cues?: readonly FilmCue[];
  /** Cómo entra y cómo se va; sin decirlo, desde negro y a negro. Mientras se va, la escena sigue. */
  readonly enter?: FilmFade;
  readonly leave?: FilmFade;
  /** Desde ese fotograma, cada uno deja ver lo que quede del anterior (de 0 a 1): el rastro de las cosas que van deprisa. */
  readonly trail?: { readonly from: number; readonly weight: number };
}

/** Una escena de cine corta, plano a plano, con un fundido a negro entre ellos. */
export interface Film {
  readonly shots: readonly FilmShot[];
}

/** La película con los nombres de sus escenas ya puestos, según la hora y quién juega. */
export const filmFor = (film: Film, light: 'day' | 'evening' | 'night', gender: string): Film => ({
  shots: film.shots.map((shot) => ({ ...shot, scene: shot.scene.replace('{time}', light === 'day' ? 'day' : 'night').replace('{light}', light).replace('{gender}', gender) })),
});
