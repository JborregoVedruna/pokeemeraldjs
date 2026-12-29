import type { Direction } from '../world/Direction';
import { WorldMap, type MapEvent, type MapObjectEvent } from '../world/WorldMap';
import type { MovementMode } from '../player/PlayerState';

/** Un sitio en el que un fotógrafo hace fotos (photo_data.json): dónde se pone el jugador, el dibujo de la foto en el álbum y con quién sale. */
export interface PhotoSpot {
  readonly map: string;
  readonly x: number;
  readonly y: number;
  readonly icon: number;
  /** El dibujo de quien sale al lado; sin nadie, sale el equipo entero. */
  readonly subject?: string;
}

/** Las fotos de un juego: sus sitios, por el número con que los piden los guiones, y cuántas caben en el álbum. */
export interface PhotosConfig {
  readonly max: number;
  readonly spots: readonly PhotoSpot[];
  /** El disparo de la cámara. */
  readonly shutter: string;
}

/** Una foto del álbum: no es un dibujo, sino lo que hace falta para volver a montar la escena. */
export interface Photo extends PhotoSpot {
  /** Cómo iba el jugador (a pie o en bici). */
  readonly mode: MovementMode;
  /** Los dibujos de los Pokémon que salen, en su orden; `null`, un huevo, que deja su hueco. */
  readonly mons: readonly (string | null)[];
  /** El mote del primero que podía luchar. */
  readonly lead: string;
  /** El nombre del sitio. */
  readonly place: string;
  /** Cuándo se hizo, en milisegundos. */
  readonly at: number;
}

/** Dónde se pone el equipo alrededor del jugador (sPhotoMonCoordOffsets); con alguien al lado, el único Pokémon va detrás de los dos. */
const PARTY_SPOTS = [[2, 0], [1, -1], [-1, -1], [3, -1], [0, -2], [2, -2]] as const;
const [SUBJECT_SPOT, SOLO_SPOT] = [[2, 0], [1, -1]] as const;
/** Desde qué número van en el mapa los que posan. */
const FIRST_ID = 230;
/** Los modos de andar que se ven en la foto; con los demás, el jugador sale a pie. */
const POSES: ReadonlySet<MovementMode> = new Set(['walk', 'mach_bike', 'acro_bike']);

/** Cómo sale el jugador en la foto. */
export const photoMode = (mode: MovementMode): MovementMode => (POSES.has(mode) ? mode : 'walk');

/** El mapa de una foto: el suyo, sin su nombre y con quienes posan mirando a la cámara. La gente del mapa que estorbe no sale. */
export const photoMap = (map: WorldMap, photo: Photo): WorldMap => {
  /** Alguien que posa, a tantas casillas del jugador. */
  const pose = (graphicsId: string, [dx, dy]: readonly [number, number], n: number): MapObjectEvent => ({
    kind: 'npc', localId: FIRST_ID + n, at: { x: photo.x + dx, y: photo.y + dy }, graphicsId, facing: 'down' as Direction, scriptId: null,
  });
  // Con alguien al lado sale él y un solo Pokémon; si no, todo el equipo.
  const posing: MapObjectEvent[] = photo.subject
    ? [pose(photo.subject, SUBJECT_SPOT, 0), ...photo.mons.slice(0, 1).flatMap((mon) => (mon ? [pose(mon, SOLO_SPOT, 1)] : []))]
    : photo.mons.flatMap((mon, i) => (mon && PARTY_SPOTS[i] ? [pose(mon, PARTY_SPOTS[i], i)] : []));
  // Las casillas que se ocupan, también la del jugador.
  const taken = new Set([`${photo.x},${photo.y}`, ...posing.map(({ at }) => `${at.x},${at.y}`)]);
  // Quien posa con el jugador no sale además en su sitio de siempre. Los personajes cuyo dibujo pone un guion al llegar no se sabe quiénes son sin ejecutarlo: tampoco salen.
  const kept = map.data.events.filter((e: MapEvent) => !('graphicsId' in e) || (!taken.has(`${e.at.x},${e.at.y}`) && e.graphicsId !== photo.subject && !String(e.graphicsId).startsWith('var_')));
  return new WorldMap({ ...map.data, showMapName: false, events: [...kept, ...posing] });
};

/** Las fotos con dos cambiadas de sitio. */
export const swapPhotos = (photos: readonly Photo[], a: number, b: number): Photo[] =>
  photos.map((photo, i) => (i === a ? photos[b] : i === b ? photos[a] : photo) ?? photo);

/** Las fotos sin una. */
export const withoutPhoto = (photos: readonly Photo[], index: number): Photo[] => photos.filter((_, i) => i !== index);
