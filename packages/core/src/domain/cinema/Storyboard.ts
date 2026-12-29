import type { Camera3D } from '../scene3d/Scene3D';

/** Un valor fijo o que cambia: fotogramas (desde que sale la capa) y cuánto vale en cada uno. Entre dos, va en línea recta. */
export type Track = number | readonly (readonly [frame: number, value: number])[];

/** Una postura de un dibujo: desde qué fotograma, cuál de los de su lámina, cuánto se corre, a qué tamaño y cuánto gira (en radianes). */
export type StoryPose = readonly [frame: number, cell: number, x: number, y: number, scale: number, turn: number];

/** Una capa de la película: un dibujo, una escena en 3D o un color liso. Las de después tapan a las de antes. */
export interface StoryLayer {
  /** Entre qué fotogramas se ve (el último no). */
  readonly from: number;
  readonly to: number;
  /** Su dibujo, dentro de `assets/`. */
  readonly image?: string;
  /** O su escena en 3D: el fichero, sin extensión, y desde dónde se mira. */
  readonly scene?: { readonly file: string; readonly camera: Camera3D };
  /** O un color liso (0xRRGGBB). */
  readonly color?: number;
  /** Dónde va el punto `origin` del dibujo (sin decirlo, su esquina). */
  readonly x?: Track;
  readonly y?: Track;
  readonly origin?: readonly [number, number];
  /** De 0 a 1. */
  readonly alpha?: Track;
  /** Se repite por toda la pantalla. */
  readonly tile?: boolean;
  /** Lo que mide cada dibujo de su lámina, que van de izquierda a derecha y de arriba abajo, y cuál toca en cada momento. */
  readonly cell?: readonly [width: number, height: number];
  readonly poses?: readonly StoryPose[];
  /** La ventana por la que se ve: izquierda, arriba, derecha y abajo. */
  readonly box?: readonly [Track, Track, Track, Track];
  /** Un agujero redondo en el centro de la pantalla, de ese radio, por el que se ve lo de debajo. */
  readonly hole?: Track;
}

/** Una película dibujada capa a capa, con su música. */
export interface Storyboard {
  readonly music: string;
  readonly frames: number;
  /** Desde qué fotograma se puede saltar. */
  readonly skipFrom: number;
  readonly layers: readonly StoryLayer[];
}

/** Cómo está una capa en un fotograma. */
export interface StoryFrame {
  readonly layer: StoryLayer;
  /** Los fotogramas que lleva puesta. */
  readonly age: number;
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
  readonly cell: number;
  readonly scale: number;
  readonly turn: number;
  readonly box: readonly [number, number, number, number] | null;
  readonly hole: number | null;
}

/** Cuánto vale en ese fotograma. Antes del primero vale como él, y después del último, como el último. */
export const trackAt = (track: Track, frame: number): number => {
  if (typeof track === 'number') return track;
  // El primero de los que aún no han llegado, y el de antes.
  const next = track.findIndex(([at]) => at > frame);
  if (next === 0) return track[0]?.[1] ?? 0;
  const [start, from] = track[next < 0 ? track.length - 1 : next - 1] ?? [0, 0];
  const [end, to] = next < 0 ? [start, from] : (track[next] as readonly [number, number]);
  return end === start ? from : from + ((to - from) * (frame - start)) / (end - start);
};

/** Las capas que se ven en ese fotograma, de abajo arriba, con todo ya calculado. */
export const storyFrame = (board: Storyboard, frame: number): StoryFrame[] => board.layers.filter(({ from, to }) => frame >= from && frame < to).flatMap((layer) => {
  const age = frame - layer.from;
  const alpha = Math.min(1, Math.max(0, trackAt(layer.alpha ?? 1, age)));
  if (alpha === 0) return [];
  // La última postura que haya empezado; si aún no ha empezado ninguna, no se ve.
  const pose = layer.poses ? layer.poses.filter(([at]) => at <= age).at(-1) : ([0, 0, 0, 0, 1, 0] as const);
  if (!pose) return [];
  const [, cell, dx, dy, scale, turn] = pose;
  return [{
    layer, age, alpha, cell, scale, turn,
    x: Math.round(trackAt(layer.x ?? 0, age) + dx), y: Math.round(trackAt(layer.y ?? 0, age) + dy),
    box: layer.box ? (layer.box.map((side) => Math.round(trackAt(side, age))) as [number, number, number, number]) : null,
    hole: layer.hole === undefined ? null : trackAt(layer.hole, age),
  }];
});
